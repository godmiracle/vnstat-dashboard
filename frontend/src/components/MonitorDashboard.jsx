import { useEffect, useState, useRef } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Activity, Server, Download, Upload } from 'lucide-react';
import { useLanguage } from '../utils/language';
import { formatBytes } from '../utils/format';
import { downloadCSV } from '../utils/exportCSV';

export const bytes = value => value == null ? '—' : formatBytes(value);
export const total = value => value == null ? null : value.rx + value.tx;
export const speed = value => value == null ? '—' : formatBytes(value) + '/s';
const percent = n => n == null ? '—' : n.toFixed(1)+'%';

function usePolling(url, refreshToken, interval) {
  const [data,setData]=useState(null), [error,setError]=useState(false);
  useEffect(()=>{
    setData(null);setError(false);
    if (!url) return;
    const controller=new AbortController();
    let inFlight=false;
    const load=async()=>{
      if(inFlight || controller.signal.aborted) return;
      inFlight=true;
      try{
        const res=await fetch(url,{signal:controller.signal,cache:'no-store'});
        if(!res.ok) throw new Error('HTTP');
        const value=await res.json();
        if(!controller.signal.aborted){setData(value);setError(false);}
      }catch(e){if(!controller.signal.aborted)setError(true);}
      finally{inFlight=false;}
    };
    load();
    const timer=interval ? setInterval(()=>{if(document.visibilityState==='visible')load();},interval):null;
    return ()=>{controller.abort();clearInterval(timer);};
  },[url,refreshToken,interval]);
  return {data,error};
}
export function LiveInterface({selected,refreshToken,autoRefresh}){
  const {t}=useLanguage();
  const {data,error}=usePolling(selected?'/api/live/'+encodeURIComponent(selected):null,refreshToken,autoRefresh?5000:0);
  return <section className="live-section" aria-label={t('Live traffic')}>
    <h3><Activity className="h-5 w-5 text-blue-400"/>{t('Live traffic')}</h3>
    <div className="monitor-metric-grid">
      <div className="metric-card"><span><Download className="h-4 w-4 text-green-400"/>{t('Download speed')}</span><strong className="text-green-400">{speed(!error&&data?.rate?data.rate.rx:null)}</strong><small>{t('Observed peak')}: {speed(!error&&data?.peak?data.peak.rx:null)}</small></div>
      <div className="metric-card"><span><Upload className="h-4 w-4 text-blue-400"/>{t('Upload speed')}</span><strong className="text-blue-400">{speed(!error&&data?.rate?data.rate.tx:null)}</strong><small>{t('Observed peak')}: {speed(!error&&data?.peak?data.peak.tx:null)}</small></div>
    </div>
    <p className="monitor-note">{error||data?.available===false?t('Live counters unavailable'):t('Rates update every 5 seconds; peak since dashboard start (max 24h)')}</p>
  </section>;
}
const SELF_COMPONENTS = new Set(['vnstat-dashboard', 'vnstat-monitor', 'vnstat-transmission']);

// 仅隐藏本项目约定的名称（兼容 Compose 自动命名），不匹配任意 vnstat 前缀。
// 实际 Transmission RPC 业务条目始终可见。
export function isMonitorComponent(row) {
  if (row.source === 'transmission-rpc') return false;
  const name = row.name;
  return typeof name === 'string' && (SELF_COMPONENTS.has(name) ||
    /^.+[-_]vnstat-(dashboard|monitor|transmission)[-_][1-9]\d*$/.test(name));
}

// 区分零流量和不可统计；TR 即使暂时 RPC 失败仍显示，以便看到认证/故障提示。
export function hasTrafficData(row) {
  return row.source==='transmission-rpc'||row.networkStatus==='available'||
    [row.today,row.month,row.total].some(value=>
      value!=null&&Number.isFinite(value.rx)&&Number.isFinite(value.tx));
}

const STATUS = {running:'Running',exited:'Stopped',created:'Created',paused:'Paused',restarting:'Restarting',removed:'Removed',dead:'Stopped'};
const NET = {available:'Dedicated network',shared:'Shared network, not attributable',none:'No network',stopped:'Stopped',unavailable:'Network counters unavailable',rpc:'Transmission RPC · application traffic'};

export default function MonitorDashboard({refreshToken,autoRefresh,showComponents,setShowComponents,onlyTraffic,setOnlyTraffic}){
  const {t,locale}=useLanguage();
  const {data,error}=usePolling('/api/monitor',refreshToken,autoRefresh?15000:0);
  const [query,setQuery]=useState(''), [sort,setSort]=useState('today'), [selected,setSelected]=useState(null),[period,setPeriod]=useState('five');
  const detailRef=useRef(null), cardRefs=useRef(new Map());
  useEffect(()=>{
    if(selected) detailRef.current?.scrollIntoView({block:'start',behavior:'auto'});
  },[selected]);
  const {data:history,error:historyError}=usePolling(selected?'/api/monitor/history/'+selected:null,refreshToken,autoRefresh?60000:0);
  useEffect(()=>{
    if(data?.containers?.some(r=>r.key===selected&&((!showComponents&&isMonitorComponent(r))||(onlyTraffic&&!hasTrafficData(r)))))setSelected(null);
  },[showComponents,onlyTraffic,selected,data]);
  if(error&&!data)return <main className="dashboard-section"><h2>{t('Containers')}</h2><p>{t('Unable to load data')}</p></main>;
  if(!data)return <main className="dashboard-section"><p>{t('Loading…')}</p></main>;
  if(!data.available)return <main className="dashboard-section"><h2>{t('Containers')}</h2><p>{t('Optional collector not enabled')}</p><p className="monitor-note">{t('Enable the separate collector using the repository deployment guide. No Docker socket is needed by the dashboard.')}</p><a className="github-icon" href="https://github.com/godmiracle/vnstat-dashboard/blob/main/docs/容器监控.md" target="_blank" rel="noreferrer">{t('Deployment guide')}</a></main>;
  const rows=data.containers||[];
  const passesFilters=r=>(showComponents||!isMonitorComponent(r))&&(!onlyTraffic||hasTrafficData(r));
  const current=rows.find(r=>r.key===selected&&passesFilters(r));
  const selfCount=rows.filter(isMonitorComponent).length;
  const trafficHiddenCount=rows.filter(r=>(showComponents||!isMonitorComponent(r))&&!hasTrafficData(r)).length;
  const toggleComponents=()=>{
    const next=!showComponents;
    if(!next&&current&&isMonitorComponent(current))setSelected(null);
    setShowComponents(next);
  };
  const freshness=error||data.stale;
  const rpcFresh=!error&&rows.some(r=>r.source==='transmission-rpc'&&!r.rpcStale&&r.rpcStatus==='available');
  const validRate = r => !error && r.rxRate!=null && r.txRate!=null && (r.source==='transmission-rpc' ? !r.rpcStale && r.rpcStatus==='available' : !freshness && r.state==='running' && r.networkStatus==='available');
  const metric=r=>sort==='rate'?(validRate(r)?r.rxRate+r.txRate:null):sort==='cpu'?(freshness?null:r.cpu):sort==='mem'?(freshness?null:r.mem):total(r[sort]);
  const visible=[...rows].filter(r=>passesFilters(r)&&r.name.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>(metric(b)??-1)-(metric(a)??-1)||a.name.localeCompare(b.name));
  const host=!freshness?data.host:null;
  const raw=history?.key===selected?history.history?.[period]||[]:[];
  const duration=period==='five'?86400:period==='hour'?7*86400:31*86400;
  const chart=raw.filter(r=>r.time>=(current?.source==='transmission-rpc'?(data.rpcTime||data.time):data.time)-duration).map(r=>({...r,label:new Date(r.time*1000).toLocaleString(locale,{timeZone:data.timezone,month:'numeric',day:'numeric',...(period==='day'?{}:{hour:'2-digit',minute:'2-digit',hour12:false})})}));
  return <main className="dashboard-section monitor-content">
    <div className="section-line"><h2>{t('Containers')}</h2><span className="refresh-status">{freshness&&!rpcFresh?t('Data stale'):new Date(Math.max(data.time,rpcFresh?(data.rpcTime||0):0)*1000).toLocaleTimeString(locale)}</span></div>
    <div className="monitor-metric-grid monitor-host">
      <div className="metric-card"><span>{t('Running containers')}</span><strong>{freshness?'—':(data.dockerRunningCount??rows.filter(r=>r.state==='running').length)}</strong></div>
      <div className="metric-card"><span>{t('Host CPU')}</span><strong>{percent(host?.cpu)}</strong></div>
      <div className="metric-card"><span>{t('Host memory')}</span><strong>{bytes(host?.mem)}</strong><small>{bytes(host?.memTotal)}</small></div>
    </div>
    <p className="monitor-note">{t('Container traffic includes local and container-to-container traffic; do not add it to physical interface totals.')}</p>
    <div className="monitor-tools">
      <input aria-label={t('Search containers')} placeholder={t('Search containers')} value={query} onChange={e=>setQuery(e.target.value)}/>
      <select aria-label={t('Sort by')} value={sort} onChange={e=>setSort(e.target.value)}>
        {['today','month','total','rate','cpu','mem'].map((key,i)=><option key={key} value={key}>{t(['Today','This Month','Total Traffic','Live traffic','CPU','Memory'][i])}</option>)}
      </select>
      <button onClick={()=>downloadCSV('containers.csv',[[t('Name'),t('Status'),t('Received today'),t('Sent today'),t('Total received'),t('Total sent'),t('CPU'),t('Memory'),t('Data source')],...visible.map(r=>[r.name,r.state,r.today?.rx,r.today?.tx,r.total?.rx,r.total?.tx,freshness?null:r.cpu,freshness?null:r.mem,r.source==='transmission-rpc'?'Transmission RPC':'Docker'])])}>{t('Export CSV')}</button>
    </div>
    <div className="monitor-component-control">
      {selfCount>0&&<button type="button" aria-pressed={showComponents} onClick={toggleComponents}>{t('Show monitoring components')}</button>}
      <button type="button" aria-pressed={onlyTraffic} onClick={()=>setOnlyTraffic(!onlyTraffic)}>{t('Only containers with traffic statistics')}</button>
      {selfCount>0&&<small>{showComponents?t('Monitoring components enabled'):t('Hidden monitoring components')}: {selfCount}</small>}
      {onlyTraffic&&<small>{t('Hidden without traffic statistics')}: {trafficHiddenCount}</small>}
    </div>
    <div className="container-list">
      {!visible.length&&<p>{t(onlyTraffic?'No containers match the traffic filter':'No records')}</p>}
      {visible.map(r=><button type="button" key={r.key} ref={el=>{if(el)cardRefs.current.set(r.key,el);else cardRefs.current.delete(r.key);}} className={'container-card'+(r.key===selected?' chosen':'')} onClick={()=>{setPeriod('five');setSelected(r.key===selected?null:r.key)}}>
        <div className="section-line"><strong><Server className="h-4 w-4"/>{r.name}</strong><span className="container-state">{t(STATUS[r.state]||r.state)}</span></div>
        <small>{t(NET[r.networkStatus]||'Network counters unavailable')} {r.mode?'· '+r.mode:''}{r.source==='transmission-rpc' && (r.rpcStale || r.rpcStatus!=='available')?' · '+t(r.rpcStatus==='authentication'?'RPC authentication required':'RPC unavailable'):''}</small>
        <div className="container-stats"><div><span>{t('Today')}</span><strong>{bytes(total(r.today))}</strong></div><div><span>{t('This Month')}</span><strong>{bytes(total(r.month))}</strong></div><div><span>{t('Total Traffic')}</span><strong>{bytes(total(r.total))}</strong></div></div>
        <div className="container-stats"><div><span>{t('Download speed')}</span><strong className="text-green-400">{speed(validRate(r)?r.rxRate:null)}</strong></div><div><span>{t('Upload speed')}</span><strong className="text-blue-400">{speed(validRate(r)?r.txRate:null)}</strong></div><div><span>{t('CPU')} · {t('Memory')}</span><strong>{percent(freshness?null:r.cpu)} · {bytes(freshness?null:r.mem)}</strong></div></div>
      </button>)}
    </div>
    {current&&<section ref={detailRef} className="period-panel container-detail">
      <div className="section-line"><h3>{current.name} · {t('Traffic Analysis')}</h3><button onClick={()=>{cardRefs.current.get(selected)?.scrollIntoView({block:'center',behavior:'auto'});setSelected(null);}}>{t('Close')}</button></div>
      <div className="container-stats"><div><span>{t('Disk read (instance)')}</span><strong>{bytes(freshness?null:current.read)}</strong></div><div><span>{t('Disk write (instance)')}</span><strong>{bytes(freshness?null:current.write)}</strong></div><div><span>{t('Memory limit')}</span><strong>{bytes(freshness?null:current.memLimit)}</strong></div></div>
      <p className="monitor-note">{t('History begins when collection is enabled. Unobserved intervals are not reconstructed.')}</p>
      {current.source==='transmission-rpc'&&<p className="monitor-note">{t('Transmission RPC reports application bytes, not network overhead.')} {t('Transmission lifetime total')}: {bytes(total(error?null:current.lifetime))}</p>}
      <div className="monitor-tools">{[['five','24 hours'],['hour','7 days'],['day','31 days']].map(([id,label])=><button key={id} aria-pressed={period===id} onClick={()=>setPeriod(id)}>{t(label)}</button>)}<button onClick={()=>downloadCSV(current.source==='transmission-rpc'?'transmission-rpc-history.csv':'container-history.csv',[[t('Date'),t('Received'),t('Sent'),t('Total'),t('Data source')],...chart.map(r=>[new Date(r.time*1000).toISOString(),r.rx,r.tx,r.rx+r.tx,current.source==='transmission-rpc'?'Transmission RPC':'Docker'])])}>{t('Export CSV')}</button></div>
      {historyError||!chart.length?<p>{t('No records')}</p>:<div className="monitor-chart"><ResponsiveContainer width="100%" height={240}><BarChart data={chart} margin={{left:0,right:8,top:8,bottom:8}}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="label" minTickGap={38} tick={{fontSize:10}}/><YAxis width={58} tickFormatter={n=>formatBytes(n).replace(' ','')} tick={{fontSize:10}}/><Tooltip formatter={(value,name)=>[formatBytes(value),t(name)]}/><Bar dataKey="rx" name="Received" fill="#10B981" stackId="a" isAnimationActive={false}/><Bar dataKey="tx" name="Sent" fill="#3B82F6" stackId="a" isAnimationActive={false}/></BarChart></ResponsiveContainer></div>}
    </section>}
  </main>;
}
