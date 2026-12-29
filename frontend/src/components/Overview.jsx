import { Activity, Download, Upload } from 'lucide-react';
import { formatBytes } from '../utils/format';
import { toDateFromVnstat } from '../utils/timezone';
import { useLanguage } from '../utils/language';

// 仅使用已记录的今日/本月周期，不把历史记录误当作当天。
export function findCurrentPeriod(rows, period, now = new Date(), sourceTZ = 'UTC') {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: sourceTZ, year:'numeric', month:'numeric', day:'numeric'}).formatToParts(now).map(p => [p.type, Number(p.value)]));
  return rows.find(({date}) => date.year === parts.year && date.month === parts.month && (period === 'month' || date.day === parts.day));
}

export default function Overview({ ifaceInfo, traffic, daily, monthly, sourceTZ }) {
  const { t, locale } = useLanguage();
  const { rx = 0, tx = 0 } = traffic.total;
  const currentDay = findCurrentPeriod(daily, 'day', new Date(), sourceTZ);
  const currentMonth = findCurrentPeriod(monthly, 'month', new Date(), sourceTZ);
  const formatDate = value => value ? toDateFromVnstat(value.date, value.time).toLocaleString(locale, {year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false}) : '—';
  const total = row => row ? formatBytes((row.rx || 0) + (row.tx || 0)) : '—';
  return <section className="overview-section" aria-label={t('Summary')}>
    <h2 className="overview-heading"><Activity className="h-5 w-5 text-blue-400" />{ifaceInfo.alias ? ifaceInfo.alias + ' (' + ifaceInfo.name + ')' : ifaceInfo.name}</h2>
    <div className="overview-metrics">
      <div className="metric-card hero-metric"><span>{t('Total Traffic')}</span><strong className="text-orange-400">{formatBytes(rx + tx)}</strong></div>
      <div className="metric-card"><span><Download className="h-4 w-4 text-green-400" />{t('Received')}</span><strong className="text-green-400">{formatBytes(rx)}</strong></div>
      <div className="metric-card"><span><Upload className="h-4 w-4 text-blue-400" />{t('Sent')}</span><strong className="text-blue-400">{formatBytes(tx)}</strong></div>
      <div className="metric-card"><span>{t('Today')}</span><strong>{total(currentDay)}</strong></div>
      <div className="metric-card"><span>{t('This Month')}</span><strong>{total(currentMonth)}</strong></div>
    </div>
    <div className="overview-meta"><span>{t('Created')}: {formatDate(ifaceInfo.created)}</span><span>{t('Last Updated')}: {formatDate(ifaceInfo.updated)}</span></div>
  </section>;
}
