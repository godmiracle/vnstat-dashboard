// Test real Express routes against a fake vnStat CLI and synthetic sysfs snapshots.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const root=path.resolve(__dirname,'..');
async function run(){
 const parent=path.join(root,'.qa');await fs.mkdir(parent,{recursive:true});
 const tmp=await fs.mkdtemp(path.join(parent,'backend-test-'));
 let child;
 try{
  const fake=path.join(tmp,'vnstat');
  await fs.writeFile(fake,`#!/usr/bin/env node\nconst a=process.argv.slice(2);if(a.includes('--iflist')) console.log('Available interfaces: eth0');else console.log(JSON.stringify({interfaces:[{name:'eth0',alias:'fixture',traffic:{total:{rx:123,tx:456}}}]}));\n`,{mode:0o700});
  const sys=path.join(tmp,'sys'), iface=path.join(sys,'eth0');await fs.mkdir(path.join(iface,'statistics'),{recursive:true});
  await fs.writeFile(path.join(iface,'ifindex'),'1');await fs.writeFile(path.join(iface,'statistics','rx_bytes'),'100');await fs.writeFile(path.join(iface,'statistics','tx_bytes'),'200');
  const sock=net.createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
  child=spawn(process.execPath,[path.join(root,'backend/server.js')],{env:{...process.env,PATH:tmp+path.delimiter+process.env.PATH,PORT:String(port),HOST:'127.0.0.1',TZ:'UTC',ALLOWED_INTERFACES:'eth0',METRICS_DIR:tmp,TR_METRICS_DIR:path.join(tmp,'rpc'),MONITOR_SYS_NET:sys},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  const base='http://127.0.0.1:'+port;
  const get=async p=>{const r=await fetch(base+p);return [r.status,await r.json()]};
  for(let n=0;n<50;n++){try{await get('/healthz');break}catch{if(n===49)throw Error(logs);await new Promise(r=>setTimeout(r,100))}}
  assert.deepEqual(await get('/api/interfaces'),[200,{interfaces:[{id:'eth0',alias:'fixture'}]}]);
  const [status,data]=await get('/api/vnstat/eth0');assert.equal(status,200);assert.equal(data.interfaces[0].traffic.total.rx,123);
  assert.equal((await get('/api/vnstat/synthetic-unknown'))[0],400);
  assert.deepEqual(await get('/api/monitor'),[200,{available:false}]);
  await fs.writeFile(path.join(tmp,'latest.json'),JSON.stringify({time:Math.floor(Date.now()/1000),interval:15,containers:[],host:null}));
  assert.equal((await get('/api/monitor'))[1].available,true);
  const rpc=path.join(tmp,'rpc');await fs.mkdir(rpc);
  const key='c'.repeat(64),now=Math.floor(Date.now()/1000);
  await fs.writeFile(path.join(tmp,'latest.json'),JSON.stringify({time:now,interval:15,timezone:'UTC',containers:[{key:'b'.repeat(64),name:'transmission',mode:'host',state:'running',networkStatus:'shared',cpu:3}],host:null}));
  await fs.writeFile(path.join(rpc,'latest.json'),JSON.stringify({time:now,interval:15,timezone:'UTC',row:{key,name:'transmission',source:'transmission-rpc',rpcStatus:'available',rxRate:12,txRate:34}}));
  const tr=(await get('/api/monitor'))[1].containers[0];assert.equal(tr.source,'transmission-rpc');assert.equal(tr.cpu,3);assert.equal(tr.rxRate,12);
  await fs.writeFile(path.join(iface,'statistics','rx_bytes'),'1100');await fs.writeFile(path.join(iface,'statistics','tx_bytes'),'2200');
  await new Promise(r=>setTimeout(r,5200));
  let [_,live]=await get('/api/live/eth0');assert.equal(live.available,true);assert.ok(live.rate.rx>0);assert.ok(live.rate.tx>live.rate.rx);
  assert.equal((await get('/api/live/unknown'))[0],400);
  console.log('Express entry-point: original vnStat API, optional snapshot, real rate delta and unknown-interface guard passed.');
 }finally{
  if(child){if(child.exitCode===null){child.kill('SIGTERM');await once(child,'exit');}}
  await fs.rm(tmp,{recursive:true,force:true});
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
