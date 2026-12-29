import { useState } from 'react';
import { TrendingUp, Download, Upload, Activity } from 'lucide-react';
import { toDateFromVnstat } from '../utils/timezone';
import { formatBytes } from '../utils/format';
import { downloadCSV } from '../utils/exportCSV';
import { useLanguage } from '../utils/language';

export function TrafficTable({ title, data, period, initialCount = 10 }) {
  const [expanded, setExpanded] = useState(false);
  const { t, locale } = useLanguage();
  const timestamp = period === 'hour' || period === 'five';
  const visible = expanded ? data : data.slice(0, initialCount);
  const date = row => {
    const d = toDateFromVnstat(row.date, row.time);
    if (period === 'year') return String(row.date.year);
    return d.toLocaleDateString(locale, {year:'numeric', month:'2-digit', ...(period === 'month' ? {} : {day:'2-digit'})});
  };
  const time = row => toDateFromVnstat(row.date, row.time).toLocaleTimeString(locale, {hour:'2-digit', minute:'2-digit', hour12:false});
  return <section className="traffic-list">
    <div className="section-line"><h3><TrendingUp className="h-5 w-5 text-blue-400" />{t(title)}</h3><button className="csv-button" onClick={()=>downloadCSV(period+'-traffic.csv',[[t('Date'),t('Time'),t('Received'),t('Sent'),t('Total')],...data.map(row=>[date(row),timestamp?time(row):'',row.rx||0,row.tx||0,(row.rx||0)+(row.tx||0)])])}>{t('Export CSV')}</button></div>
    <div className="traffic-table-wrap">
      <table className="traffic-table">
        <thead><tr>
          <th scope="col">{t(period === 'month' ? 'Month' : period === 'year' ? 'Year' : 'Date')} {timestamp && <span className="compact-time">/ {t('Time')}</span>}</th>
          {timestamp && <th scope="col" className="wide-time">{t('Time')}</th>}
          <th scope="col"><Download className="h-4 w-4 text-green-400" />{t('Received')}</th>
          <th scope="col"><Upload className="h-4 w-4 text-blue-400" />{t('Sent')}</th>
          <th scope="col"><Activity className="h-4 w-4 text-orange-400" />{t('Total')}</th>
        </tr></thead>
        <tbody>{visible.map((row,i) => <tr key={i}>
          <td><span>{date(row)}</span>{timestamp && <span className="compact-time compact-time-value">{time(row)}</span>}</td>
          {timestamp && <td className="wide-time">{time(row)}</td>}
          <td className="text-green-400">{formatBytes(row.rx)}</td>
          <td className="text-blue-400">{formatBytes(row.tx)}</td>
          <td className="text-orange-400">{formatBytes((row.rx || 0) + (row.tx || 0))}</td>
        </tr>)}</tbody>
      </table>
      {!visible.length && <p className="empty-records">{t('No records')}</p>}
    </div>
    {data.length > initialCount && <button className="table-expand-btn mt-3" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>{expanded ? t('Show less') : t('Show all') + ' ' + data.length + ' ' + t('entries')}</button>}
  </section>;
}
export const RecentTable = ({data}) => <TrafficTable title="Recent Traffic (5-minute intervals)" period="five" data={data} />;
export const HourlyTable = ({data}) => <TrafficTable title="Hourly Traffic" period="hour" initialCount={24} data={data} />;
export const DailyTable = ({data}) => <TrafficTable title="Daily Traffic" period="day" data={data} />;
export const MonthlyTable = ({data}) => <TrafficTable title="Monthly Traffic" period="month" data={data} />;
export const YearlyTable = ({data}) => <TrafficTable title="Yearly Traffic" period="year" data={data} />;
