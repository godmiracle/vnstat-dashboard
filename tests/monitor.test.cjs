const {test}=require('node:test');
const assert=require('node:assert/strict');
const {rates,registerMonitor}=require('../backend/monitor');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
test('counter reset, missing baseline and interface recreation never misreport rate',()=>{
 const old={rx:10n,tx:20n,index:'1',time:1000};
 assert.deepEqual(rates(old,{rx:110n,tx:220n,index:'1',time:6000}),{rx:20,tx:40});
 assert.equal(rates(old,{rx:0n,tx:220n,index:'1',time:6000}),null);
 assert.equal(rates(old,{rx:110n,tx:220n,index:'2',time:6000}),null);
 assert.equal(rates(old,{rx:110n,tx:220n,index:'1',time:22000}),null);
});
test('monitor reader endpoints accept only snapshot key and report missing collector', async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'vnstat-test-'));
 process.env.METRICS_DIR=temp;
 const routes={};const app={get:(url,fn)=>routes[url]=fn};
 const stop=registerMonitor(app,[]);
 function res(){return {code:200,value:null,set(){return this},status(v){this.code=v;return this},json(v){this.value=v;return this}}}
 try{
  let r=res();await routes['/api/monitor']({},r);assert.equal(r.value.available,false);
  await fs.writeFile(path.join(temp,'latest.json'),JSON.stringify({time:Math.floor(Date.now()/1000),interval:15,containers:[]}));
  r=res();await routes['/api/monitor']({},r);assert.equal(r.value.available,true);assert.equal(r.value.stale,false);
  r=res();await routes['/api/monitor/history/:key']({params:{key:'../../etc/passwd'}},r);assert.equal(r.code,400);
  r=res();routes['/api/live/:iface']({params:{iface:'../bad'}},r);assert.equal(r.code,400);
 }finally{stop();await fs.rm(temp,{recursive:true,force:true});delete process.env.METRICS_DIR;}
});
test('RPC replaces host row without mixing Docker history or resource counters', async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'vnstat-rpc-test-'));
 const rpc=await fs.mkdtemp(path.join(os.tmpdir(),'vnstat-tr-test-'));
 process.env.METRICS_DIR=temp;process.env.TR_METRICS_DIR=rpc;
 const routes={};const stop=registerMonitor({get:(url,fn)=>routes[url]=fn},[]);
 const now=Math.floor(Date.now()/1000), key='a'.repeat(64), other='b'.repeat(64);
 const result=()=>({code:200,value:null,set(){return this},status(v){this.code=v;return this},json(v){this.value=v;return this}});
 try {
  await fs.writeFile(path.join(temp,'latest.json'),JSON.stringify({time:now,interval:15,timezone:'UTC',containers:[{key:other,name:'transmission',mode:'host',state:'running',networkStatus:'shared',cpu:5,mem:100,total:{rx:999,tx:999}}]}));
  await fs.writeFile(path.join(rpc,'latest.json'),JSON.stringify({time:now,interval:15,timezone:'UTC',row:{key,name:'transmission',source:'transmission-rpc',rpcStatus:'available',rxRate:12,txRate:34,total:{rx:2,tx:3}}}));
  await fs.writeFile(path.join(rpc,'history.json'),JSON.stringify({key,source:'transmission-rpc',timezone:'UTC',history:{day:[]}}));
  let r=result();await routes['/api/monitor']({},r);assert.equal(r.value.containers.length,1);
  const tr=r.value.containers[0];assert.equal(tr.key,key);assert.equal(tr.cpu,5);assert.equal(tr.rxRate,12);assert.deepEqual(tr.total,{rx:2,tx:3});
  r=result();await routes['/api/monitor/history/:key']({params:{key}},r);assert.equal(r.value.source,'transmission-rpc');
  r=result();await routes['/api/monitor/history/:key']({params:{key:other}},r);assert.equal(r.code,404);
  await fs.writeFile(path.join(rpc,'latest.json'),JSON.stringify({time:now-1000,interval:15,timezone:'UTC',row:{key,name:'transmission',source:'transmission-rpc',rpcStatus:'available',rxRate:12,txRate:34}}));
  r=result();await routes['/api/monitor']({},r);assert.equal(r.value.containers[0].rxRate,null);assert.equal(r.value.containers[0].rpcStale,true);
  await fs.writeFile(path.join(temp,'latest.json'),JSON.stringify({time:now,interval:15,timezone:'UTC',containers:[{key:other,name:'transmission',mode:'bridge',state:'running',networkStatus:'available',rxRate:99}]}));
  r=result();await routes['/api/monitor']({},r);assert.equal(r.value.containers.length,2);assert.equal(r.value.containers[0].rxRate,99);
 } finally {
  stop();delete process.env.METRICS_DIR;delete process.env.TR_METRICS_DIR;
  await fs.rm(temp,{recursive:true,force:true});await fs.rm(rpc,{recursive:true,force:true});
 }
});
