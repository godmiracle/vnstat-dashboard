// 本地纯合成数据验收：不访问真实 NAS，也不写 vnStat 数据库。
// npm install --prefix .qa --no-save playwright-core
// CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/acceptance.cjs
const { chromium } = require('../.qa/node_modules/playwright-core');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../frontend/build');
const now = new Date();
const row = (d, rx, tx) => ({date:{year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate()}, time:{hour:d.getUTCHours(),minute:d.getUTCMinutes()},rx,tx,timestamp:Math.floor(d.getTime()/1000)});
const ago = n => new Date(now.getTime()-n);
const seq = (n,unit,rx=5e9) => Array.from({length:n},(_,i)=>row(ago(i*unit),rx*(i+1),i===0?0:rx*i/3)).reverse();
let fail = false, requests = 0;
const fixture = iface => ({interfaces:[{name:iface,alias:iface==='eth0'?'家庭服务器网络接口（长名称压力测试）':'备用网卡',created:row(ago(365*864e5),0,0),updated:row(now,0,0),traffic:{
  total:{rx:iface==='eth0'?48*1024**4+requests*1024**3:8*1024**4,tx:16*1024**4},fiveminute:seq(10,300000,4e6),hour:seq(24,3600000),day:seq(40,864e5),month:seq(12,31*864e5),year:seq(4,365*864e5)
}}]});
const server = http.createServer((req,res)=>{
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  if(req.url==='/api/config') return send(200,{timezone:'UTC'});
  if(req.url.startsWith('/api/live/')) return send(200,{available:true,rate:{rx:1024,tx:2048},peak:{rx:4096,tx:8192},sampledAt:Date.now()});
  if(req.url==='/api/monitor') return send(200,{available:true,time:Math.floor(Date.now()/1000),timezone:'UTC',interval:15,host:{cpu:25,mem:1024**3,memTotal:4*1024**3},containers:[
    {key:'a'.repeat(64),name:'Media fixture with very long container name',state:'running',mode:'bridge',networkStatus:'available',rxRate:1024,txRate:2048,cpu:25,mem:123456,memLimit:1024**3,read:123,write:456,today:{rx:1000,tx:2000},month:{rx:10000,tx:20000},total:{rx:100000,tx:200000}},
    {key:'b'.repeat(64),name:'Host fixture',state:'running',mode:'host',networkStatus:'shared',rxRate:null,txRate:null,cpu:0,mem:1000,today:null,month:null,total:null},
    {key:'d'.repeat(64),name:'vnstat-dashboard',state:'running',mode:'host',networkStatus:'shared',cpu:0,mem:1000},
    {key:'e'.repeat(64),name:'vnstat-monitor',state:'running',mode:'none',networkStatus:'none',cpu:0,mem:1000},
    {key:'f'.repeat(64),name:'vnstat-transmission',state:'running',mode:'host',networkStatus:'shared',cpu:0,mem:1000},
    {key:'c'.repeat(64),name:'Transmission fixture',state:'running',mode:'host',networkStatus:'rpc',source:'transmission-rpc',rpcStatus:'available',rpcStale:false,rxRate:1048576,txRate:2048,cpu:5,mem:1000,today:{rx:1024,tx:2048},month:{rx:1024,tx:2048},total:{rx:1024,tx:2048},lifetime:{rx:1048576,tx:1048576}}
  ]});
  if(req.url.startsWith('/api/monitor/history/')) return send(200,{key:req.url.split('/').pop(),history:{five:[{time:Math.floor(Date.now()/1000)-300,rx:500,tx:0}],hour:[],day:[]}});
  if(req.url==='/api/interfaces') return send(200,{interfaces:[{id:'eth0',alias:'家庭服务器网络接口（长名称压力测试）'},{id:'eth1',alias:'备用网卡'}]});
  if(req.url.startsWith('/api/vnstat/')) { requests++; return fail ? send(500,{error:'fixture failure'}) : send(200,fixture(req.url.split('/').pop()));}
  const file=path.join(root,req.url==='/'?'index.html':req.url.split('?')[0]);
  if(!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':file.endsWith('.json')?'application/json':'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  const errors=[]; let count=0;
  try {
    for(const width of [320,375,390,430,768,1024,1440]){
      const height=({320:568,375:667,390:844,430:932})[width]||900;
      const page=await browser.newPage({viewport:{width,height},timezoneId:'UTC'});
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(url);
      await page.getByText('累计流量',{exact:true}).waitFor();
      const primaryLink=page.getByRole('link',{name:'项目主页 · godmiracle'});
      const upstreamLink=page.getByRole('link',{name:'原项目 · Kshitiz-b'});
      assert.equal(await primaryLink.getAttribute('href'),'https://github.com/godmiracle/vnstat-dashboard');
      assert.equal(await upstreamLink.getAttribute('href'),'https://github.com/Kshitiz-b/vnstat-dashboard');
      assert.equal(await page.getByText('MIT · v'+require('../frontend/package.json').version,{exact:true}).count(),1);
      for(const link of [primaryLink,upstreamLink]){
        const rect=await link.boundingBox();
        assert.ok(rect.height>=43 && rect.x>=0 && rect.x+rect.width<=width+1);
      }
      for(const tab of ['总览','小时','日','月','年']){
        await page.getByRole('button',{name:tab,exact:true}).click();
        await page.locator('.traffic-table').waitFor();
        await page.waitForTimeout(150);
        const dimensions=await page.evaluate(()=>{
          const bad=[...document.querySelectorAll('.metric-card, .traffic-table, .tab-bar, .dashboard-section, .chart-panel, .date-range-bar')].filter(e=>e.scrollWidth>e.clientWidth+2 || e.getBoundingClientRect().right>innerWidth+1).map(e=>e.className);
          return {width:innerWidth,doc:document.documentElement.scrollWidth,bad};
        });
        assert.equal(dimensions.doc,width,JSON.stringify({width,tab,dimensions}));
        assert.deepEqual(dimensions.bad,[],JSON.stringify({width,tab,dimensions}));
        assert.equal(await page.getByRole('columnheader',{name:'总计'}).count(),1);
        if(width===390 && (tab==='总览'||tab==='日')) await page.screenshot({path:'.qa/mobile-'+tab+'.png',fullPage:true});
        count++;
      }
      await page.getByRole('button',{name:'容器监控',exact:true}).click();
      await page.getByText('Host fixture',{exact:true}).waitFor();
      const show=page.getByRole('button',{name:'显示监控组件'});
      assert.equal(await page.getByText('vnstat-transmission',{exact:true}).count(),0);
      assert.equal(await page.locator('.container-card').count(),3);
      await show.click();
      assert.equal(await page.locator('.container-card').count(),6);
      assert.equal(await page.getByText('vnstat-transmission',{exact:true}).count(),1);
      await page.getByText('vnstat-transmission',{exact:true}).click();
      await page.getByText('vnstat-transmission · 流量趋势',{exact:true}).waitFor();
      await show.click();
      assert.equal(await page.locator('.container-detail').count(),0);
      assert.equal(await page.locator('.container-card').count(),3);
      assert.equal(await page.getByText('Transmission fixture',{exact:true}).count(),1);
      assert.equal(await show.getAttribute('aria-pressed'),'false');
      const only=page.getByRole('button',{name:'仅显示可统计流量的容器'});
      await page.getByText('Host fixture',{exact:true}).click();
      await page.getByText('Host fixture · 流量趋势',{exact:true}).waitFor();
      await only.click();
      assert.equal(await page.getByText('Host fixture',{exact:true}).count(),0);
      assert.equal(await page.locator('.container-detail').count(),0);
      assert.equal(await page.getByText('Transmission fixture',{exact:true}).count(),1);
      assert.equal(await page.locator('.container-card').count(),2);
      if(width===390){
        const event=page.waitForEvent('download');
        await page.getByRole('button',{name:'导出 CSV',exact:true}).first().click();
        const csv=await event;
        const str=fs.readFileSync(await csv.path(),'utf8');
        assert.ok(str.includes('Transmission fixture'));
        assert.ok(!str.includes('Host fixture'));
      }
      await only.click();
      assert.equal(await page.getByText('Host fixture',{exact:true}).count(),1);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await page.getByText('Media fixture with very long container name',{exact:true}).click();
      await page.locator('.container-detail .recharts-wrapper').waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      assert.equal(await page.getByText('共享网络，无法独立归属',{exact:false}).count(),1);
      const tr=page.locator('.container-card').filter({hasText:'Transmission fixture'});
      assert.equal(await tr.getByText('1 MB/s',{exact:true}).count(),1);
      assert.equal(await tr.getByText('Transmission RPC · 应用传输量',{exact:false}).count(),1);
      await tr.click();
      await page.getByText('TR 自身累计传输量',{exact:false}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      if(width===390) {
        await page.screenshot({path:'.qa/container-mobile.png',fullPage:true});
        const download=page.waitForEvent('download');
        await page.getByRole('button',{name:'导出 CSV',exact:true}).first().click();
        const csv=await download;
        assert.equal(csv.suggestedFilename(),'containers.csv');
        const csvText=fs.readFileSync(await csv.path(),'utf8');
        assert.ok(csvText.includes('Transmission fixture'));
        assert.ok(!csvText.includes('vnstat-transmission'));
      }
      await page.getByRole('button',{name:'网卡流量',exact:true}).click();
      await page.getByRole('button',{name:'设置',exact:true}).click();
      const settings=page.getByRole('dialog');
      await settings.waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      const shape=await settings.evaluate(e=>{
        const r=e.getBoundingClientRect(), body=e.querySelector('.settings-body'), close=e.querySelector('.settings-close-button').getBoundingClientRect();
        return {width:innerWidth,height:innerHeight,x:r.left,y:r.top,right:r.right,bottom:r.bottom,bodyOverflow:body.scrollWidth>body.clientWidth+2,closeSize:Math.min(close.width,close.height)};
      });
      assert.ok(shape.x>=-1&&shape.y>=-1&&shape.right<=width+1&&shape.bottom<=shape.height+1,JSON.stringify(shape));
      assert.equal(shape.bodyOverflow,false,JSON.stringify(shape));
      assert.ok(shape.closeSize>=43);
      if(width<=640){assert.equal(Math.round(shape.x),0);assert.equal(Math.round(shape.right),width);}
      const preference=settings.getByRole('checkbox',{name:'显示监控组件'});
      assert.equal(await preference.isChecked(),false);
      await preference.check();
      assert.equal(await page.evaluate(()=>localStorage.getItem('vnstat_show_monitor_components')),'true');
      await preference.uncheck();
      const filter=settings.getByRole('checkbox',{name:'仅显示可统计流量的容器'});
      await filter.check();
      assert.equal(await page.evaluate(()=>localStorage.getItem('vnstat_only_traffic')),'true');
      await filter.uncheck();
      await settings.getByRole('checkbox',{name:'总计',exact:true}).scrollIntoViewIfNeeded();
      assert.ok(await settings.getByRole('checkbox',{name:'总计',exact:true}).isVisible());
      assert.ok(await settings.getByRole('button',{name:'关闭'}).isVisible());
      if(width===390) {
        await page.getByRole('button',{name:'浅色',exact:true}).click();
        assert.equal(await page.getByRole('button',{name:'浅色',exact:true}).getAttribute('aria-pressed'),'true');
        await page.waitForTimeout(250);
        await page.screenshot({path:'.qa/mobile-settings.png'});
        await page.getByLabel('语言').selectOption('en');
        await page.getByRole('button',{name:'Close'}).click();
        await page.getByRole('button',{name:'Summary',exact:true}).click();
        await page.getByText('Total Traffic',{exact:true}).waitFor();
        await page.getByRole('combobox',{name:'Interface',exact:true}).selectOption('eth1');
        await page.locator('.hero-metric strong').getByText('24 TB',{exact:true}).waitFor();
        fail=true;
        await page.getByRole('button',{name:'Refresh',exact:true}).click();
        await page.getByText('Refresh failed; showing last available data',{exact:false}).first().waitFor();
        assert.equal(await page.locator('.hero-metric strong').innerText(),'24 TB');
        fail=false;
        await page.getByRole('button',{name:'Retry',exact:true}).click();
        await page.getByRole('alert').waitFor({state:'hidden'});
        await page.getByRole('button',{name:'Daily',exact:true}).click();
        await page.getByRole('button',{name:'Recent 7 days',exact:true}).click();
        await page.getByText('Range Total',{exact:true}).waitFor();
        assert.equal(await page.locator('.traffic-table tbody tr').count(),7);
        await page.getByRole('button',{name:'Reset',exact:true}).click();
        assert.equal(await page.locator('.traffic-table tbody tr').count(),10);
      } else await page.getByRole('button',{name:'关闭',exact:true}).click();
      await page.close();
    }
    assert.deepEqual(errors,[]);
    console.log(count+' viewport/tab checks + 7 container viewport checks passed; settings, language, theme, interface, refresh error, date range and CSV export passed.');
  } finally { await browser.close(); server.close(); }
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
