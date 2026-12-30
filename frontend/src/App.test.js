import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';
import packageInfo from '../package.json';
import { findCurrentPeriod } from './components/Overview';
import { formatBytes } from './utils/format';
import { RecentTable } from './components/TrafficTable';

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = jest.fn(() => ({matches:true,addEventListener:jest.fn(),removeEventListener:jest.fn()}));
  global.fetch = jest.fn(async (url) => ({ok:true,json:async()=>url==='/api/config'?{timezone:'UTC'}:{interfaces:[]}}));
});
test('mobile navigation offers all five ranges', async () => {
  render(<App />);
  expect(await screen.findByText('此网卡暂无数据')).toBeInTheDocument();
  for(const name of ['总览','小时','日','月','年']) expect(screen.getByRole('button',{name})).toBeInTheDocument();
});
test('recent rows retain zero upload and full totals', () => {
  render(<RecentTable data={[{date:{year:2026,month:12,day:1},time:{hour:12,minute:0},rx:1024,tx:0}]} />);
  expect(screen.getByRole('columnheader',{name:'总计'})).toBeInTheDocument();
  expect(screen.getAllByText('1 KB')).toHaveLength(2);
  expect(screen.getByText('0 B')).toBeInTheDocument();
});
test('today and month use vnStat source timezone and never substitute stale date', () => {
  const now=new Date('2026-12-31T17:00:00Z');
  const rows=[{date:{year:2026,month:12,day:31},rx:20},{date:{year:2027,month:1,day:1},rx:30}];
  expect(findCurrentPeriod(rows,'day',now,'Asia/Shanghai').rx).toBe(30);
  expect(findCurrentPeriod(rows,'month',now,'Asia/Shanghai').rx).toBe(30);
  expect(findCurrentPeriod(rows.slice(0,1),'day',now,'Asia/Shanghai')).toBeUndefined();
});
test('large and zero numbers preserve units', () => {
  expect(formatBytes(64*1024**4)).toBe('64 TB');
  expect(formatBytes(0)).toBe('0 B');
});

test('container ranking handles zero and unavailable values and escapes CSV formulas', () => {
  const {bytes,total,speed}=require('./components/MonitorDashboard');
  const {csvValue}=require('./utils/exportCSV');
  expect(bytes(null)).toBe('—');expect(total({rx:0,tx:0})).toBe(0);
  expect(speed(1024)).toBe('1 KB/s');expect(csvValue('=1+1')).toBe('"\'=1+1"');
});

test('monitoring component matching is limited to reserved names and Compose-generated names', () => {
  const {isMonitorComponent}=require('./components/MonitorDashboard');
  for(const name of ['vnstat-dashboard','vnstat-monitor','vnstat-transmission','nas-vnstat-monitor-1','nas_vnstat-transmission_2'])
    expect(isMonitorComponent({name})).toBe(true);
  for(const name of ['transmission','vnstat-other','vnstat-monitor-backup','my-vnstat-transmission'])
    expect(isMonitorComponent({name})).toBe(false);
  expect(isMonitorComponent({name:'vnstat-transmission',source:'transmission-rpc'})).toBe(false);
});
test('monitor services are hidden by default and toggled without hiding the actual TR card', async () => {
  const row=(name,i,source)=>({name,key:String(i),state:'running',mode:'host',networkStatus:source?'rpc':'shared',source,rpcStatus:'available',rxRate:0,txRate:2048});
  global.fetch=jest.fn(async()=>({ok:true,json:async()=>({available:true,time:Date.now()/1000,timezone:'UTC',containers:[
    row('vnstat-dashboard',1),row('vnstat-monitor',2),row('vnstat-transmission',3),
    row('transmission',4,'transmission-rpc'),row('vnstat-other',5)
  ]})}));
  const view=render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'容器监控'}));
  expect(await screen.findByText('transmission',{exact:true})).toBeInTheDocument();
  expect(screen.getByText('vnstat-other',{exact:true})).toBeInTheDocument();
  expect(screen.queryByText('vnstat-transmission',{exact:true})).not.toBeInTheDocument();
  const toggle=screen.getByRole('button',{name:'显示监控组件'});
  expect(toggle).toHaveAttribute('aria-pressed','false');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed','true');
  expect(screen.getByText('vnstat-dashboard',{exact:true})).toBeInTheDocument();
  expect(screen.getByText('vnstat-transmission',{exact:true})).toBeInTheDocument();
  expect(localStorage.getItem('vnstat_show_monitor_components')).toBe('true');
  view.unmount();
  render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'容器监控'}));
  expect(await screen.findByText('vnstat-transmission',{exact:true})).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'显示监控组件'}));
  expect(screen.queryByText('vnstat-transmission',{exact:true})).not.toBeInTheDocument();
  expect(screen.getByText('transmission',{exact:true})).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'设置',exact:true}));
  const check=screen.getByRole('checkbox',{name:'显示监控组件'});
  expect(check).not.toBeChecked();
  fireEvent.click(check);
  expect(check).toBeChecked();
  fireEvent.click(screen.getByRole('button',{name:'关闭',exact:true}));
  expect(screen.getByText('vnstat-transmission',{exact:true})).toBeInTheDocument();
});

test('traffic filter preserves zero rates, historical data and RPC diagnostics',()=>{
  const {hasTrafficData}=require('./components/MonitorDashboard');
  expect(hasTrafficData({networkStatus:'shared',today:null,total:null})).toBe(false);
  expect(hasTrafficData({networkStatus:'none'})).toBe(false);
  expect(hasTrafficData({networkStatus:'available',rxRate:0,txRate:0})).toBe(true);
  expect(hasTrafficData({networkStatus:'stopped',total:{rx:0,tx:0}})).toBe(true);
  expect(hasTrafficData({source:'transmission-rpc',rpcStatus:'authentication',rpcStale:true})).toBe(true);
  expect(hasTrafficData({networkStatus:'unavailable',total:{rx:null,tx:null}})).toBe(false);
});
test('traffic filter hides Lucky without hiding TR, saves preference and syncs settings',async()=>{
  const row=(name,key,networkStatus,extra={})=>({name,key,state:'running',mode:'host',networkStatus,...extra});
  global.fetch=jest.fn(async()=>({ok:true,json:async()=>({available:true,time:Date.now()/1000,timezone:'UTC',containers:[
    row('lucky-app-1','1','shared'),row('transmission','2','rpc',{source:'transmission-rpc',rpcStatus:'authentication'}),
    row('zero-container','3','available',{rxRate:0,txRate:0}),
    row('old-container','4','stopped',{total:{rx:25,tx:0}})
  ]})}));
  const view=render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'容器监控'}));
  expect(await screen.findByText('lucky-app-1',{exact:true})).toBeInTheDocument();
  const toggle=screen.getByRole('button',{name:'仅显示可统计流量的容器'});
  expect(toggle).toHaveAttribute('aria-pressed','false');
  fireEvent.click(toggle);
  expect(screen.queryByText('lucky-app-1',{exact:true})).not.toBeInTheDocument();
  for(const name of ['transmission','zero-container','old-container'])expect(screen.getByText(name,{exact:true})).toBeInTheDocument();
  expect(screen.getByText('RPC 认证失败',{exact:false})).toBeInTheDocument();
  expect(localStorage.getItem('vnstat_only_traffic')).toBe('true');
  view.unmount();
  render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'容器监控'}));
  expect(await screen.findByText('transmission',{exact:true})).toBeInTheDocument();
  expect(screen.queryByText('lucky-app-1',{exact:true})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'设置',exact:true}));
  const checkbox=screen.getByRole('checkbox',{name:'仅显示可统计流量的容器'});
  expect(checkbox).toBeChecked();
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole('button',{name:'关闭',exact:true}));
  expect(screen.getByText('lucky-app-1',{exact:true})).toBeInTheDocument();
});


test('footer prioritizes the maintained fork, credits upstream and displays package version', async () => {
  render(<App />);
  await screen.findByText('此网卡暂无数据');
  const project = screen.getByRole('link', {name: '项目主页 · godmiracle'});
  const upstream = screen.getByRole('link', {name: '原项目 · Kshitiz-b'});
  expect(project).toHaveAttribute('href','https://github.com/godmiracle/vnstat-dashboard');
  expect(upstream).toHaveAttribute('href','https://github.com/Kshitiz-b/vnstat-dashboard');
  for (const link of [project, upstream]) {
    expect(link).toHaveAttribute('target','_blank');
    expect(link).toHaveAttribute('rel','noopener noreferrer');
  }
  expect(screen.getByText(`MIT · v${packageInfo.version}`)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'容器监控'}));
  await screen.findByText('尚未启用可选容器采集器');
  expect(screen.getByRole('link',{name:'项目主页 · godmiracle'})).toBeInTheDocument();
});
