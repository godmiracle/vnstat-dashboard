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
