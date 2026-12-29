import { render, screen } from '@testing-library/react';
import App from './App';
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
