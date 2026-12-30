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
  const rpcDir=process.env.TR_METRICS_DIR || '/trmetrics';
  async function snapshot(filename, root=dir) {
    const file=path.join(root,filename);
    const st=await fs.stat(file);
    if (!st.isFile() || st.size>8*1024*1024) throw new Error('Invalid metrics file');
    return JSON.parse(await fs.readFile(file,'utf8'));
  }
  // RPC 与 Docker 统计来自两个只读目录；只合并同名 host 容器的资源指标，
  // 不将两种流量计数叠加或混用历史。
  const stale = data => Date.now()/1000-data.time > Math.max(60,data.interval*4);
  async function rpcSnapshot() {
    try {
      const data=await snapshot('latest.json',rpcDir);
      if (!data || !Number.isFinite(data.time) || !Number.isFinite(data.interval) ||
          data.row?.source !== 'transmission-rpc' || !/^[0-9a-f]{64}$/.test(data.row.key) ||
          typeof data.row.name !== 'string') return null;
      return data;
    } catch { return null; }
  }
  app.get('/api/monitor',async (_req,res)=>{
    res.set('Cache-Control','no-store');
    let docker=null;
    try { docker=await snapshot('latest.json'); } catch {}
    const rpc=await rpcSnapshot();
    if (!docker && !rpc) return res.json({available:false});
    const data=docker || {time:rpc.time,interval:rpc.interval,timezone:rpc.timezone,host:null,containers:[]};
    // 时区不相同不混合自然日统计；保留原 Docker 页面。
    const useRPC=rpc && rpc.timezone===data.timezone;
    const containers=[...(data.containers||[])];
    const dockerStale=!docker||stale(docker);
    if (useRPC) {
      const row=rpc.row;
      const match=containers.findIndex(c=>c.name===row.name && c.mode==='host');
      const original=match>=0?containers[match]:null;
      const rpcStale=stale(rpc);
      const state=original?.state || (row.rpcStatus==='available'&&!rpcStale?'running':'unknown');
      const result={...original,...row,state,mode:original?.mode||'host',
        networkStatus:'rpc',rpcStale,
        cpu:dockerStale?null:original?.cpu??null,mem:dockerStale?null:original?.mem??null,
        memLimit:dockerStale?null:original?.memLimit??null,read:dockerStale?null:original?.read??null,
        write:dockerStale?null:original?.write??null,
        rxRate:rpcStale?null:row.rxRate,txRate:rpcStale?null:row.txRate,
        lifetime:rpcStale?null:row.lifetime};
      if (match>=0) containers[match]=result;
      else containers.push({...result,name:row.name+' (RPC)'});
    }
    res.json({...data,containers,available:true,stale:dockerStale,dockerAvailable:!!docker,
      dockerRunningCount:dockerStale?null:(data.containers||[]).filter(c=>c.state==='running').length,
      ...(useRPC?{rpcTime:rpc.time}:{} )});
  });
  app.get('/api/monitor/history/:key',async(req,res)=>{
    res.set('Cache-Control','no-store');
    if (!/^[0-9a-f]{64}$/.test(req.params.key)) return res.status(400).json({error:'Invalid key'});
    try {
      const rpc=await rpcSnapshot();
      if (rpc?.row.key===req.params.key) {
        const history=await snapshot('history.json',rpcDir);
        if (history.key!==req.params.key || history.source!=='transmission-rpc') throw new Error('Invalid RPC history');
        return res.json(history);
      }
      const data=await snapshot(path.join('history',req.params.key+'.json'));
      res.json(data);
    } catch { res.status(404).json({error:'No history'}); }
  });
  return ()=>clearInterval(timer);
}
module.exports={registerMonitor,rates};
