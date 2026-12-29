import { Activity, Download, Upload } from 'lucide-react';
import { formatBytes } from '../utils/format';
import { toDateFromVnstat } from '../utils/timezone';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { useLanguage } from '../utils/language';

// 仅使用已记录的今日/本月周期，不把历史记录误当作当天。
export function findCurrentPeriod(rows, period, now = new Date(), sourceTZ = 'UTC') {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: sourceTZ, year:'numeric', month:'numeric', day:'numeric'}).formatToParts(now).map(p => [p.type, Number(p.value)]));
  return rows.find(({date}) => date.year === parts.year && date.month === parts.month && (period === 'month' || date.day === parts.day));
}

export default function Overview({ ifaceInfo, traffic, daily, monthly, hourly, sourceTZ }) {
  const { t, locale } = useLanguage();
  const { rx = 0, tx = 0 } = traffic.total;
  const currentDay = findCurrentPeriod(daily, 'day', new Date(), sourceTZ);
  const currentMonth = findCurrentPeriod(monthly, 'month', new Date(), sourceTZ);
  const formatDate = value => value ? toDateFromVnstat(value.date, value.time).toLocaleString(locale, {year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false}) : '—';
  const current = new Date();
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:sourceTZ||'UTC',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(current).map(p=>[p.type,Number(p.value)]));
  const yesterday = new Date(Date.UTC(parts.year,parts.month-1,parts.day-1));
  const lastMonth = new Date(Date.UTC(parts.year,parts.month-2,1));
  const previousDay = daily.find(r=>r.date.year===yesterday.getUTCFullYear()&&r.date.month===yesterday.getUTCMonth()+1&&r.date.day===yesterday.getUTCDate());
  const previousMonth = monthly.find(r=>r.date.year===lastMonth.getUTCFullYear()&&r.date.month===lastMonth.getUTCMonth()+1);
  const chart = [...(hourly||[])].reverse().map(r=>({label:toDateFromVnstat(r.date,r.time).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',hour12:false}),rx:r.rx||0,tx:r.tx||0}));
  const total = row => row ? formatBytes((row.rx || 0) + (row.tx || 0)) : '—';
  return <section className="overview-section" aria-label={t('Summary')}>
    <h2 className="overview-heading"><Activity className="h-5 w-5 text-blue-400" />{ifaceInfo.alias ? ifaceInfo.alias + ' (' + ifaceInfo.name + ')' : ifaceInfo.name}</h2>
    <div className="overview-metrics">
      <div className="metric-card hero-metric"><span>{t('Total Traffic')}</span><strong className="text-orange-400">{formatBytes(rx + tx)}</strong></div>
      <div className="metric-card"><span><Download className="h-4 w-4 text-green-400" />{t('Received')}</span><strong className="text-green-400">{formatBytes(rx)}</strong></div>
      <div className="metric-card"><span><Upload className="h-4 w-4 text-blue-400" />{t('Sent')}</span><strong className="text-blue-400">{formatBytes(tx)}</strong></div>
      <div className="metric-card"><span>{t('Today')}</span><strong>{total(currentDay)}</strong><small>{t('Previous day')}: {total(previousDay)}</small></div>
      <div className="metric-card"><span>{t('This Month')}</span><strong>{total(currentMonth)}</strong><small>{t('Previous month')}: {total(previousMonth)}</small></div>
    </div>
    {chart.length>0&&<div className="overview-trend"><h3>{t('Last 24 hours')}</h3><ResponsiveContainer width="100%" height={175}><BarChart data={chart} margin={{left:0,right:8,top:8,bottom:4}}><XAxis dataKey="label" minTickGap={40} tick={{fontSize:10}}/><YAxis width={58} tick={{fontSize:10}} tickFormatter={n=>formatBytes(n).replace(' ','')}/><Tooltip formatter={(v,name)=>[formatBytes(v),t(name)]}/><Bar dataKey="rx" name="Received" stackId="a" fill="#10B981" isAnimationActive={false}/><Bar dataKey="tx" name="Sent" stackId="a" fill="#3B82F6" isAnimationActive={false}/></BarChart></ResponsiveContainer></div>}
    <div className="overview-meta"><span>{t('Created')}: {formatDate(ifaceInfo.created)}</span><span>{t('Last Updated')}: {formatDate(ifaceInfo.updated)}</span></div>
  </section>;
}
