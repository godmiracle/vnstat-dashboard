const fs = require('node:fs/promises');
const path = require('node:path');

function rates(prev, current) {
  if (!prev || !current || prev.index !== current.index || current.time <= prev.time ||
      current.time - prev.time > 20000 || current.rx < prev.rx || current.tx < prev.tx) return null;
  const seconds = (current.time - prev.time) / 1000;
  return { rx: Number(current.rx - prev.rx) / seconds, tx: Number(current.tx - prev.tx) / seconds };
}

function registerMonitor(app, interfaces) {
  const known = new Set(interfaces.filter(name => /^[a-zA-Z0-9:_-]{1,64}$/.test(name)));
  const state = new Map();
  const base = process.env.MONITOR_SYS_NET || '/sys/class/net';
  async function sample(name) {
    try {
      const root = path.join(base, name);
      const [rx, tx, index] = await Promise.all([
        fs.readFile(path.join(root, 'statistics/rx_bytes'), 'utf8'),
        fs.readFile(path.join(root, 'statistics/tx_bytes'), 'utf8'),
        fs.readFile(path.join(root, 'ifindex'), 'utf8'),
      ]);
      const current = {rx: BigInt(rx.trim()), tx: BigInt(tx.trim()), index: index.trim(), time: Date.now()};
      const old = state.get(name);
      const rate = rates(old?.last, current);
      const series = (old?.series || []).filter(x => current.time - x.time <= 24*3600000);
      if (rate) series.push({...rate,time:current.time});
      // 内存只保留最近 24 小时采样（最多 17280 个点/网卡）。
      state.set(name,{last:current,rate,series});
    } catch { state.delete(name); }
  }
  let inFlight = false;
  async function tick() {
    if (inFlight) return;
    inFlight = true;
    try { await Promise.all([...known].map(sample)); } finally { inFlight = false; }
  }
  tick();
  const timer = setInterval(tick,5000);
  timer.unref();
  app.get('/api/live/:iface',(req,res)=>{
    if (!known.has(req.params.iface)) return res.status(400).json({error:'Invalid interface'});
    const stored=state.get(req.params.iface);
    if (!stored || Date.now()-stored.last.time>20000) return res.json({available:false});
    const peak=stored.series.reduce((v,x)=>({rx:Math.max(v.rx,x.rx),tx:Math.max(v.tx,x.tx)}),{rx:0,tx:0});
    res.set('Cache-Control','no-store').json({available:true,rate:stored.rate,peak:stored.series.length?peak:null,sampledAt:stored.last.time,since:stored.series[0]?.time});
  });

  const dir=process.env.METRICS_DIR || '/metrics';
  async function snapshot(filename) {
    const file=path.join(dir,filename);
    const st=await fs.stat(file);
    if (!st.isFile() || st.size>8*1024*1024) throw new Error('Invalid metrics file');
    return JSON.parse(await fs.readFile(file,'utf8'));
  }
  app.get('/api/monitor',async (_req,res)=>{
    res.set('Cache-Control','no-store');
    try {
      const data=await snapshot('latest.json');
      res.json({...data,available:true,stale:Date.now()/1000-data.time>Math.max(60,data.interval*4)});
    } catch { res.json({available:false}); }
  });
  app.get('/api/monitor/history/:key',async(req,res)=>{
    res.set('Cache-Control','no-store');
    if (!/^[0-9a-f]{64}$/.test(req.params.key)) return res.status(400).json({error:'Invalid key'});
    try {
      const data=await snapshot(path.join('history',req.params.key+'.json'));
      res.json(data);
    } catch { res.status(404).json({error:'No history'}); }
  });
  return ()=>clearInterval(timer);
}
module.exports={registerMonitor,rates};
