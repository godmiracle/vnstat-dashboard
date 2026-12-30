import React, { useState, useEffect, useRef } from 'react';
import './App.css';
import packageInfo from '../package.json';
import './dashboard.css';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceArea
} from 'recharts';
import { Settings, Activity, Calendar, Clock, TrendingUp, Server, Github, RefreshCw } from 'lucide-react';
import { RecentTable, HourlyTable, DailyTable, MonthlyTable, YearlyTable } from './components/TrafficTable';
import EstimateCard from './components/EstimateCard';
import EstimateDot from './components/EstimateDot';
import { LanguageContext, translate } from './utils/language';
import Overview from './components/Overview';
import MonitorDashboard, { LiveInterface } from './components/MonitorDashboard';
import './monitor.css';
import SettingsModal from './components/SettingsModal';
import { calculateTrafficEstimate } from './utils/trafficEstimate';
import { formatBytes } from './utils/format';
import { fetchTimezone, toDateFromVnstat } from './utils/timezone';

const DATE_MED = { month: 'short', day: '2-digit', year: 'numeric' };


function parseDateStr(str, isEnd) {
  if (!str) return null;
  if (str.includes('T')) return new Date(str);
  if (/^\d{4}$/.test(str)) {
    const y = parseInt(str);
    return isEnd ? new Date(y, 12, 0, 23, 59, 59) : new Date(y, 0, 1);
  }
  if (/^\d{4}-\d{2}$/.test(str)) {
    const [y, m] = str.split('-').map(Number);
    return isEnd ? new Date(y, m, 0, 23, 59, 59) : new Date(y, m - 1, 1);
  }
  return isEnd ? new Date(str + 'T23:59:59') : new Date(str + 'T00:00:00');
}

function filterByDateRange(data, range, getEntryDate) {
  if (!range || (!range.from && !range.to)) return data;
  const fromDate = parseDateStr(range.from, false);
  const toDate = parseDateStr(range.to, true);
  return data.filter(row => {
    const d = getEntryDate(row);
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  });
}

const TABS = [
  { id: 'Summary', label: 'Summary', icon: Activity },
  { id: 'Hourly', label: 'Hourly', icon: Clock },
  { id: 'Daily', label: 'Daily', icon: Calendar },
  { id: 'Monthly', label: 'Monthly', icon: Calendar },
  { id: 'Yearly', label: 'Yearly', icon: TrendingUp }
];

function App() {

  const [mode,setMode] = useState('interface');
  const [language, setLanguage] = useState(() => localStorage.getItem('vnstat_language') || 'zh');
  const [showMonitorComponents,setShowMonitorComponents]=useState(()=>{
    try { return localStorage.getItem('vnstat_show_monitor_components')==='true'; }
    catch { return false; }
  });
  useEffect(()=>{
    try { localStorage.setItem('vnstat_show_monitor_components',String(showMonitorComponents)); } catch {}
  },[showMonitorComponents]);
  const [onlyTraffic,setOnlyTraffic]=useState(()=>{
    try { return localStorage.getItem('vnstat_only_traffic')==='true'; }
    catch { return false; }
  });
  useEffect(()=>{
    try { localStorage.setItem('vnstat_only_traffic',String(onlyTraffic)); } catch {}
  },[onlyTraffic]);
  const [autoRefresh, setAutoRefresh] = useState(() => localStorage.getItem('vnstat_auto_refresh') !== 'false');
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [refreshError, setRefreshError] = useState(false);
  const [lastFetched, setLastFetched] = useState(null);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 640px)').matches);
  const t = (en) => translate(language, en);
  const locale = language === 'zh' ? 'zh-CN' : 'en-US';
  useEffect(() => {
    localStorage.setItem('vnstat_language', language);
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  }, [language]);
  useEffect(() => {
    localStorage.setItem('vnstat_auto_refresh', String(autoRefresh));
  }, [autoRefresh]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)');
    const update = () => setCompact(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const DEFAULT_TAB = 'Summary';
  const CONFIG_KEY = 'vnstat_config';
  const LAST_TAB_KEY = 'vnstat_last_tab';
  const LAST_INTERFACE_KEY = 'vnstat_last_interface';
  const DISPLAY_SETTINGS_KEY = 'vnstat_display_settings';

  // Config state (source of truth)
  const [config, setConfig] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(CONFIG_KEY));
      return stored || { mode: 'last', defaultTab: 'Summary' };
    } catch {
      return { mode: 'last', defaultTab: 'Summary' };
    }
  });

  // Tab state (derived from config initially)
  const [tab, setTab] = useState(() => {
    if (config.mode === 'fixed') return config.defaultTab;
    return localStorage.getItem(LAST_TAB_KEY) || DEFAULT_TAB;
  });

  // Display settings
  const [displaySettings, setDisplaySettings] = useState(() => {
    const defaultSettings = {
      showEstimates: false,
      graphSeries: {
        rx: true,
        tx: true,
        total: true,
        estimateRx: false,
        estimateTx: false,
        estimateTotal: false,
      },
    };


    try {
      const stored = JSON.parse(localStorage.getItem(DISPLAY_SETTINGS_KEY));

      if (!stored) {
        return defaultSettings;
      }

      return {
        ...defaultSettings,
        ...stored,
        graphSeries: {
          ...defaultSettings.graphSeries,
          ...(stored.graphSeries || {}),
        },
      };
    } catch {
      return defaultSettings;
    }
  });

  const updateGraphSeries = (key, value) => {
    setDisplaySettings(prev => ({
      ...prev,
      graphSeries: {
        ...prev.graphSeries,
        [key]: value,
      },
    }));
  };

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selected, setSelected] = useState(() => localStorage.getItem(LAST_INTERFACE_KEY) || '');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [interfaces, setInterfaces] = useState([]);
  const [ifaceLoading, setIfaceLoading] = useState(true);
  const [sourceTZ, setSourceTZ] = useState(null);
  const estimatesEnabled = displaySettings.showEstimates;


  const [dateRanges, setDateRanges] = useState({
    hourly: { from: '', to: '' },
    daily: { from: '', to: '' },
    monthly: { from: '', to: '' },
    yearly: { from: '', to: '' },
  });
  const [dragVisualFrom, setDragVisualFrom] = useState(null);
  const [dragVisualTo, setDragVisualTo] = useState(null);
  const dragRef = useRef({ from: null, to: null });
  const chartDataRef = useRef([]);

  // Theme state
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('vnstat_theme') || 'dark';
  });

  useEffect(() => {
    if (theme === 'light') {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }
    localStorage.setItem('vnstat_theme', theme);
  }, [theme]);

  // Persist config
  useEffect(() => {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  }, [config]);

  // Persist last opened tab
  useEffect(() => {
    localStorage.setItem(LAST_TAB_KEY, tab);
  }, [tab]);

  // Persist last selected interface
  useEffect(() => {
    if (selected) {
      localStorage.setItem(LAST_INTERFACE_KEY, selected);
    }
  }, [selected]);

  // React to config changes (MAIN FIX)
  useEffect(() => {
    if (config.mode === 'fixed') {
      setTab(config.defaultTab);
    } else if (config.mode === 'last') {
      const last = localStorage.getItem(LAST_TAB_KEY);
      if (last) setTab(last);
      else setTab(DEFAULT_TAB);
    }
  }, [config]);

  // Persist view settings
  useEffect(() => {
    localStorage.setItem(
      DISPLAY_SETTINGS_KEY,
      JSON.stringify(displaySettings)
    );
  }, [displaySettings]);

  useEffect(() => {
    fetchTimezone().then(setSourceTZ);
  }, []);

  useEffect(() => {
    fetch('/api/interfaces')
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.interfaces)) {
          setInterfaces(data.interfaces);
        }
      })
      .catch(err => console.error('Failed to fetch interfaces:', err))
      .finally(() => setIfaceLoading(false));
  }, []);

  useEffect(() => {
    if (interfaces.length === 0) return;
    if (!selected || !interfaces.some(iface => iface.id === selected)) {
      const storedInterface = localStorage.getItem(LAST_INTERFACE_KEY);
      setSelected(storedInterface && interfaces.some(iface => iface.id === storedInterface)
        ? storedInterface
        : interfaces[0]?.id);
    }
  }, [interfaces, selected]);

  // 只读取当前网卡：取消旧请求，刷新失败保留同网卡上次成功的数据。
  useEffect(() => {
    if (sourceTZ == null || !selected || !interfaces.some(iface => iface.id === selected)) return;
    setRefreshError(false);
    const controller = new AbortController();
    let timer;
    let active = true;
    let pending = false;
    const load = async () => {
      if (pending || !active) return;
      pending = true;
      setLoading(true);
      try {
        const res = await fetch('/api/vnstat/' + encodeURIComponent(selected), { signal: controller.signal, cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const result = await res.json();
        if (!result?.interfaces?.[0]?.traffic?.total || result.interfaces[0].name !== selected) throw new Error('Invalid interface data');
        if (!active) return;
        setData(result);
        setLastFetched({ interface: selected, time: Date.now() });
        setRefreshError(false);
      } catch (error) {
        if (active && error.name !== 'AbortError') setRefreshError(true);
      } finally {
        pending = false;
        if (active) setLoading(false);
      }
    };
    load();
    // vnStat 自身决定采集周期；这里仅定时重读缓存数据，后台标签暂停请求。
    if (autoRefresh) timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 60000);
    return () => { active = false; controller.abort(); window.clearInterval(timer); };
  }, [selected, sourceTZ, interfaces, autoRefresh, refreshIndex]);

  useEffect(() => {
    const handleUp = () => {
      const { from, to } = dragRef.current;
      if (from != null && to != null && from !== to) {
        const data = chartDataRef.current;
        const i1 = Math.min(from, to);
        const i2 = Math.max(from, to);
        const startRow = data[i1];
        const endRow = data[i2];
        if (startRow && endRow) {
          const tabKey = tab.toLowerCase();
          const toISO = (date, time) => {
            if (tabKey === 'hourly') {
              const d = toDateFromVnstat(date, time);
              return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
            }
            if (tabKey === 'monthly') {
              const d = toDateFromVnstat(date, time);
              return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
            }
            if (tabKey === 'yearly')
              return `${date.year}`;
            const d = toDateFromVnstat(date, time);
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
          };
          setDateRanges(prev => ({
            ...prev,
            [tabKey]: {
              from: toISO(startRow._date, startRow._time),
              to: toISO(endRow._date, endRow._time),
            }
          }));
        }
      }
      dragRef.current = { from: null, to: null };
      setDragVisualFrom(null);
      setDragVisualTo(null);
    };
    window.addEventListener('mouseup', handleUp);
    return () => window.removeEventListener('mouseup', handleUp);
  }, [tab]);

  const ifaceInfo = data?.interfaces?.[0]?.name === selected ? data.interfaces[0] : null;
  const traffic = ifaceInfo ? ifaceInfo.traffic : null;
  const hourly = traffic && traffic.hour
    ? [...traffic.hour]
      .filter(row => row.time && typeof row.time.hour === 'number')
      .sort((a, b) => toDateFromVnstat(b.date, b.time) - toDateFromVnstat(a.date, a.time))
      .slice(0, 24)
    : [];

  const daily = traffic && traffic.day
    ? [...traffic.day].sort((a, b) => toDateFromVnstat(b.date, b.time) - toDateFromVnstat(a.date, a.time))
    : [];

  const monthly = traffic && traffic.month
    ? [...traffic.month].sort((a, b) => toDateFromVnstat(b.date, b.time) - toDateFromVnstat(a.date, a.time))
    : [];

  const yearly = traffic && traffic.year
    ? [...traffic.year].sort((a, b) => b.date.year - a.date.year)
    : [];

  const fivemin = traffic && traffic.fiveminute
    ? [...traffic.fiveminute].sort((a,b) => toDateFromVnstat(b.date,b.time) - toDateFromVnstat(a.date,a.time)).slice(0,10)
    : [];

  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const toLocalDatetime = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const toLocalDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const toLocalMonth = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

  const filterBounds = {
    hourly: hourly.length > 0 ? {
      min: toLocalDatetime(toDateFromVnstat(hourly[hourly.length - 1].date, hourly[hourly.length - 1].time)),
      max: toLocalDatetime(new Date(Math.min(toDateFromVnstat(hourly[0].date, hourly[0].time).getTime(), now.getTime())))
    } : null,
    daily: daily.length > 0 ? {
      min: toLocalDate(toDateFromVnstat(daily[daily.length - 1].date, daily[daily.length - 1].time)),
      max: toLocalDate(new Date(Math.min(toDateFromVnstat(daily[0].date, daily[0].time).getTime(), now.getTime())))
    } : null,
    monthly: monthly.length > 0 ? {
      min: toLocalMonth(toDateFromVnstat(monthly[monthly.length - 1].date, monthly[monthly.length - 1].time)),
      max: toLocalMonth(new Date(Math.min(toDateFromVnstat(monthly[0].date, monthly[0].time).getTime(), now.getTime())))
    } : null,
    yearly: yearly.length > 0 ? {
      min: Math.min(...yearly.map(r => r.date.year)),
      max: Math.min(Math.max(...yearly.map(r => r.date.year)), now.getFullYear())
    } : null
  };

  const hourlyEstimate = hourly.length > 0 ? calculateTrafficEstimate(hourly[0], 'hour', ifaceInfo) : null;
  const dailyEstimate = daily.length > 0 ? calculateTrafficEstimate(daily[0], 'day', ifaceInfo) : null;
  const monthlyEstimate = monthly.length > 0 ? calculateTrafficEstimate(monthly[0], 'month', ifaceInfo) : null;
  const yearlyEstimate = yearly.length > 0 ? calculateTrafficEstimate(yearly[0], 'year', ifaceInfo) : null;

  const getLabel = (row, type) => {
    if (type === 'hourly') {
      return toDateFromVnstat(row.date, row.time).toLocaleString(locale, {
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        hour12: false
      });
    }
    if (type === 'daily') return toDateFromVnstat(row.date, row.time).toLocaleDateString(locale, DATE_MED);
    if (type === 'monthly') return toDateFromVnstat(row.date, row.time).toLocaleDateString(locale, { year: 'numeric', month: 'short' });
    if (type === 'yearly') return `${row.date.year}`;
    return '';
  };

  const getHourlyDate = (row) => toDateFromVnstat(row.date, row.time);
  const getDailyDate = (row) => toDateFromVnstat(row.date, row.time);
  const getMonthlyDate = (row) => toDateFromVnstat(row.date, row.time);
  const getYearlyDate = (row) => toDateFromVnstat(row.date, row.time);

  const filteredHourly = filterByDateRange(hourly, dateRanges.hourly, getHourlyDate);
  const filteredDaily = filterByDateRange(daily, dateRanges.daily, getDailyDate);
  const filteredMonthly = filterByDateRange(monthly, dateRanges.monthly, getMonthlyDate);
  const filteredYearly = filterByDateRange(yearly, dateRanges.yearly, getYearlyDate);

  const currentFiltered = tab === 'Hourly' ? filteredHourly :
    tab === 'Daily' ? filteredDaily :
      tab === 'Monthly' ? filteredMonthly :
        tab === 'Yearly' ? filteredYearly : [];
  const currentRangeTotal = currentFiltered.reduce((a, r) => ({
    rx: a.rx + (r.rx || 0), tx: a.tx + (r.tx || 0)
  }), { rx: 0, tx: 0 });
  const hasActiveFilter = !!(dateRanges[tab.toLowerCase()]?.from || dateRanges[tab.toLowerCase()]?.to);

  const tabData = tab === "Hourly" ? [...filteredHourly.slice(-24)].reverse() :
    tab === "Daily" ? [...(hasActiveFilter ? filteredDaily : filteredDaily.slice(0, 31))].reverse() :
      tab === "Monthly" ? [...(hasActiveFilter ? filteredMonthly : filteredMonthly.slice(0, 12))].reverse() :
        tab === "Yearly" ? [...filteredYearly].reverse() : [];

  const graphData = (rows, type, estimate) => rows.map((row, index) => {
    const isEstimateTarget = estimate && index === rows.length - 1;

    return {
      name: getLabel(row, type),
      RX: row.rx ? row.rx : 0,
      TX: row.tx ? row.tx : 0,
      Total: (row.rx || 0) + (row.tx || 0),
      estimateRX: isEstimateTarget ? estimate.rx : null,
      estimateTX: isEstimateTarget ? estimate.tx : null,
      estimateTotal: isEstimateTarget ? estimate.total : null,
    };
  });

  const graphSeries = [
    {
      dataKey: 'RX',
      enabled: displaySettings.graphSeries.rx,
      stroke: '#10B981',
      strokeWidth: 3,
      dot: { fill: '#10B981', strokeWidth: 2, r: 4 },
      activeDot: { r: 6, stroke: '#10B981', strokeWidth: 2 },
    },
    {
      dataKey: 'TX',
      enabled: displaySettings.graphSeries.tx,
      stroke: '#3B82F6',
      strokeWidth: 3,
      dot: { fill: '#3B82F6', strokeWidth: 2, r: 4 },
      activeDot: { r: 6, stroke: '#3B82F6', strokeWidth: 2 },
    },
    {
      dataKey: 'Total',
      enabled: displaySettings.graphSeries.total,
      stroke: '#F97316',
      strokeWidth: 3,
      dot: { fill: '#F97316', strokeWidth: 2, r: 4 },
      activeDot: { r: 6, stroke: '#F97316', strokeWidth: 2 },
    },
    {
      dataKey: 'estimateRX',
      enabled: estimatesEnabled && displaySettings.graphSeries.estimateRx,
      stroke: '#F59E0B',
      strokeWidth: 0,
      dot: (props) => (
        <EstimateDot
          {...props}
          fill="#F59E0B"
          stroke="#FDE68A"
          r={6}
        />
      ),
      activeDot: { r: 8, stroke: '#FDE68A', strokeWidth: 2 },
    },
    {
      dataKey: 'estimateTX',
      enabled: estimatesEnabled && displaySettings.graphSeries.estimateTx,
      stroke: '#C084FC',
      strokeWidth: 0,
      dot: (props) => (
        <EstimateDot
          {...props}
          fill="#C084FC"
          stroke="#E9D5FF"
          r={6}
        />
      ),
      activeDot: { r: 8, stroke: '#E9D5FF', strokeWidth: 2 },
    },
    {
      dataKey: 'estimateTotal',
      enabled: estimatesEnabled && displaySettings.graphSeries.estimateTotal,
      stroke: '#FACC15',
      strokeWidth: 0,
      dot: (props) => (
        <EstimateDot
          {...props}
          fill="#FACC15"
          stroke="#FEF3C7"
          r={7}
        />
      ),
      activeDot: { r: 9, stroke: '#FEF3C7', strokeWidth: 2 },
    },
  ];

  const getChartEstimate = () => {
    if (hasActiveFilter) return null;
    if (tab === 'Hourly') return hourlyEstimate;
    if (tab === 'Daily') return dailyEstimate;
    if (tab === 'Monthly') return monthlyEstimate;
    if (tab === 'Yearly') return yearlyEstimate;
    return null;
  };

  const currentGraphData = tabData.map(row => ({
    name: getLabel(row, tab.toLowerCase()),
    RX: row.rx || 0,
    TX: row.tx || 0,
    _date: row.date,
    _time: row.time,
  }));

  useEffect(() => {
    chartDataRef.current = currentGraphData;
  }, [currentGraphData]);

  const refAreaFrom = dragVisualFrom != null && dragVisualTo != null && currentGraphData.length > 0
    ? currentGraphData[Math.max(0, Math.min(dragVisualFrom, dragVisualTo))]?.name
    : undefined;
  const refAreaTo = dragVisualFrom != null && dragVisualTo != null && currentGraphData.length > 0
    ? currentGraphData[Math.min(currentGraphData.length - 1, Math.max(dragVisualFrom, dragVisualTo))]?.name
    : undefined;

  const isFilterDisabled =
    (tab === 'Hourly' && hourly.length <= 1) ||
    (tab === 'Daily' && daily.length <= 1) ||
    (tab === 'Monthly' && monthly.length <= 1) ||
    (tab === 'Yearly' && yearly.length <= 1);

  const CustomTooltip = ({ active, payload, label }) => {
    const visiblePayload = payload
      ? payload.filter(entry => entry.value !== null && entry.value !== undefined)
      : [];
    const labelMap = {
      estimateRX: 'RX Estimate',
      estimateTX: 'TX Estimate',
      estimateTotal: 'Total Estimate',
    };
    const colorMap = {
      RX: '#10B981',
      TX: '#3B82F6',
      Total: '#F97316',
      estimateRX: '#F59E0B',
      estimateTX: '#C084FC',
      estimateTotal: '#FACC15',
    };

    if (active && visiblePayload.length) {
      return (
        <div className="bg-gray-800 border border-gray-700 rounded-lg p-3 shadow-xl">
          <p className="text-gray-300 text-sm mb-2">{label}</p>
          {visiblePayload.map((entry, index) => (
            <div key={index} className="flex items-center gap-2 text-sm">
              <div
                aria-hidden="true"
                style={{
                  width: '0.75rem',
                  height: '0.75rem',
                  borderRadius: '9999px',
                  backgroundColor: colorMap[entry.dataKey] || entry.color,
                  flexShrink: 0,
                }}
              />
              <span className="text-gray-300">{t(labelMap[entry.dataKey] || entry.dataKey)}:</span>
              <span className="text-white font-medium">{formatBytes(entry.value)}</span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  const isDark = theme === 'dark';
  const chartColors = {
    grid: isDark ? '#374151' : '#e5e7eb',
    axis: isDark ? '#9CA3AF' : '#6b7280',
    rx: '#10B981',
    tx: '#3B82F6',
    refFill: '#3b82f6',
  };

  return (
    <LanguageContext.Provider value={language}>
    <div className="min-h-screen bg-gray-950 text-white dashboard">
      <div className="container dashboard-shell">
        <header className="dashboard-header">
          <div className="dashboard-heading">
            <Activity className="brand-icon" aria-hidden="true" />
            <div><h1>{t('Network Traffic')}</h1><p>vnStat Dashboard</p></div>
          </div>
          <div className="header-actions">
            <button className="settings-button" aria-label={t('Refresh')} title={t('Refresh')} disabled={mode==='interface' && (loading || !selected)} onClick={() => setRefreshIndex(n => n + 1)}><RefreshCw className="h-5 w-5" /></button>
            <button className="settings-button" aria-label={t('Settings')} onClick={() => setSettingsOpen(true)}><Settings className="h-5 w-5" /></button>
          </div>
        </header>
        <nav className="monitor-mode" aria-label={t('Monitor view')}>
          <button aria-pressed={mode==='interface'} onClick={()=>setMode('interface')}>{t('Network interfaces')}</button>
          <button aria-pressed={mode==='containers'} onClick={()=>setMode('containers')}>{t('Containers')}</button>
        </nav>
        {mode==='interface' && <div className="interface-bar">
          <label className="interface-select-label"><Server className="h-5 w-5" /><span className="interface-caption">{t('Interface')}</span>
            <select aria-label={t('Interface')} className="settings-select" value={selected} disabled={ifaceLoading || !interfaces.length} onChange={e => setSelected(e.target.value)}>
              {!interfaces.length && <option value="">{t('No interfaces found')}</option>}
              {interfaces.map(iface => <option key={iface.id} value={iface.id}>{iface.alias ? iface.alias + ' (' + iface.id + ')' : iface.id}</option>)}
            </select>
          </label>
          <span className="refresh-status" role="status">{loading ? t('Refreshing…') : refreshError ? t('Refresh failed') : lastFetched?.interface === selected ? t('Fetched') + ' ' + new Date(lastFetched.time).toLocaleTimeString(locale, {hour: '2-digit', minute: '2-digit', hour12: false}) : ''}</span>
        </div>}

        <SettingsModal
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}

          selected={selected}
          setSelected={setSelected}

          interfaces={interfaces}
          ifaceLoading={ifaceLoading}

          config={config}
          setConfig={setConfig}

          displaySettings={displaySettings}
          setDisplaySettings={setDisplaySettings}

          estimatesEnabled={estimatesEnabled}
          updateGraphSeries={updateGraphSeries}

          tabs={TABS}

          theme={theme}
          setTheme={setTheme}
          language={language} setLanguage={setLanguage}
          autoRefresh={autoRefresh} setAutoRefresh={setAutoRefresh}
          showMonitorComponents={showMonitorComponents} setShowMonitorComponents={setShowMonitorComponents}
          onlyTraffic={onlyTraffic} setOnlyTraffic={setOnlyTraffic}
        />

        {mode==='containers' ? <MonitorDashboard refreshToken={refreshIndex} autoRefresh={autoRefresh} showComponents={showMonitorComponents} setShowComponents={setShowMonitorComponents} onlyTraffic={onlyTraffic} setOnlyTraffic={setOnlyTraffic}/> : <>
        {/* Tab Navigation */}
        <nav className="dashboard-nav" aria-label={t('Time range')}>
            <div className="tab-bar">
              {TABS.map(t => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    aria-pressed={t.id === tab}
                    className={`tab-button${t.id === tab ? ' active' : ''}`}
                  >
                    <Icon className="h-4 w-4" />
                    {translate(language, t.label)}
                  </button>
                );
              })}
            </div>
        </nav>

        {/* Main Content */}
        <main className="dashboard-content">
          {refreshError && <div className="refresh-warning" role="alert">{t(ifaceInfo ? 'Refresh failed; showing last available data' : 'Unable to load data')} <button onClick={() => setRefreshIndex(n => n + 1)}>{t('Retry')}</button></div>}
          {(loading || ifaceLoading) && !ifaceInfo ? (
            <div className="flex items-center justify-center h-96">
              <div className="flex items-center gap-3">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
                <span className="text-gray-400">{t('Loading network data...')}</span>
              </div>
            </div>
          ) : !ifaceInfo ? (
            <div className="flex items-center justify-center h-96">
              <div className="text-center">
                <Server className="h-12 w-12 text-gray-500 mx-auto mb-4" />
                <p className="text-gray-400">{t('No data available for this interface')}</p>
              </div>
            </div>
          ) : tab === "Summary" ? (
            <div className="dashboard-section">
              <LiveInterface selected={selected} refreshToken={refreshIndex} autoRefresh={autoRefresh}/>
              <Overview hourly={hourly} ifaceInfo={ifaceInfo} traffic={traffic} daily={daily} monthly={monthly} sourceTZ={sourceTZ} />
              {estimatesEnabled && (dailyEstimate || monthlyEstimate || yearlyEstimate) && (
                <div className="mb-8">
                  <h3 className="text-xl font-semibold mb-4 flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-orange-400" />
                    {t('Estimated Usage')}
                  </h3>
                  <div className="estimate-grid">
                    <EstimateCard title={t('Today')} estimate={dailyEstimate} />
                    <EstimateCard title={t('This Month')} estimate={monthlyEstimate} accent="text-purple-400" />
                    <EstimateCard title={t('This Year')} estimate={yearlyEstimate} accent="text-orange-400" />
                  </div>
                </div>
              )}

              <RecentTable data={fivemin} />
            </div>
          ) : (
            <div className="dashboard-section">
              <h2 className="text-2xl font-bold mb-6 flex items-center gap-3">
                <TrendingUp className="h-6 w-6 text-blue-400" />
                {t(tab)} · {t('Traffic Analysis')}
              </h2>

              <div className={`date-range-bar${isFilterDisabled ? ' disabled' : ''}`}>
                <Calendar className="h-4 w-4 text-gray-400 shrink-0" />
                {tab === 'Hourly' ? (
                  <>
                    <label className="date-field"><span>{t('From')}</span><input
                      type="datetime-local"
                      className="date-range-input"
                      aria-label={t('From')}
                      value={dateRanges.hourly?.from || ''}
                      min={filterBounds.hourly?.min}
                      max={filterBounds.hourly?.max}
                      disabled={isFilterDisabled}
                      onChange={(e) => setDateRanges(prev => ({ ...prev, hourly: { ...prev.hourly, from: e.target.value } }))}
                    /></label>
                    <span className="date-range-separator">&mdash;</span>
                    <label className="date-field"><span>{t('To')}</span><input
                      type="datetime-local"
                      className="date-range-input"
                      aria-label={t('To')}
                      value={dateRanges.hourly?.to || ''}
                      min={filterBounds.hourly?.min}
                      max={filterBounds.hourly?.max}
                      disabled={isFilterDisabled}
                      onChange={(e) => setDateRanges(prev => ({ ...prev, hourly: { ...prev.hourly, to: e.target.value } }))}
                    /></label>
                  </>
                ) : tab === 'Monthly' ? (
                  <>
                    <label className="date-field"><span>{t('From')}</span><input
                      type="month"
                      className="date-range-input"
                      aria-label={t('From')}
                      value={dateRanges.monthly?.from || ''}
                      min={filterBounds.monthly?.min}
                      max={filterBounds.monthly?.max}
                      disabled={isFilterDisabled}
                      onChange={(e) => setDateRanges(prev => ({ ...prev, monthly: { ...prev.monthly, from: e.target.value } }))}
                    /></label>
                    <span className="date-range-separator">&mdash;</span>
                    <label className="date-field"><span>{t('To')}</span><input
                      type="month"
                      className="date-range-input"
                      aria-label={t('To')}
                      value={dateRanges.monthly?.to || ''}
                      min={filterBounds.monthly?.min}
                      max={filterBounds.monthly?.max}
                      disabled={isFilterDisabled}
                      onChange={(e) => setDateRanges(prev => ({ ...prev, monthly: { ...prev.monthly, to: e.target.value } }))}
                    /></label>
                  </>
                ) : tab === 'Yearly' ? (
                  <>
                    <label className="date-field"><span>{t('From')}</span><input
                      type="number"
                      className="date-range-input date-range-year"
                      aria-label={t('From')}
                      value={dateRanges.yearly?.from || ''}
                      min={filterBounds.yearly?.min}
                      max={filterBounds.yearly?.max}
                      disabled={isFilterDisabled}
                      placeholder="From"
                      onChange={(e) => setDateRanges(prev => ({ ...prev, yearly: { ...prev.yearly, from: e.target.value } }))}
                    /></label>
                    <span className="date-range-separator">&mdash;</span>
                    <label className="date-field"><span>{t('To')}</span><input
                      type="number"
                      className="date-range-input date-range-year"
                      aria-label={t('To')}
                      value={dateRanges.yearly?.to || ''}
                      min={filterBounds.yearly?.min}
                      max={filterBounds.yearly?.max}
                      disabled={isFilterDisabled}
                      placeholder="To"
                      onChange={(e) => setDateRanges(prev => ({ ...prev, yearly: { ...prev.yearly, to: e.target.value } }))}
                    /></label>
                  </>
                ) : (
                  <>
                    <label className="date-field"><span>{t('From')}</span><input
                      type="date"
                      className="date-range-input"
                      aria-label={t('From')}
                      value={dateRanges.daily?.from || ''}
                      min={filterBounds.daily?.min}
                      max={filterBounds.daily?.max}
                      disabled={isFilterDisabled}
                      onChange={(e) => setDateRanges(prev => ({ ...prev, daily: { ...prev.daily, from: e.target.value } }))}
                    /></label>
                    <span className="date-range-separator">&mdash;</span>
                    <label className="date-field"><span>{t('To')}</span><input
                      type="date"
                      className="date-range-input"
                      aria-label={t('To')}
                      value={dateRanges.daily?.to || ''}
                      min={filterBounds.daily?.min}
                      max={filterBounds.daily?.max}
                      disabled={isFilterDisabled}
                      onChange={(e) => setDateRanges(prev => ({ ...prev, daily: { ...prev.daily, to: e.target.value } }))}
                    /></label>
                  </>
                )}
                {isFilterDisabled ? (
                  <span className="date-range-hint">{t('Not enough data to filter')}</span>
                ) : (
                  <button
                    className="date-range-btn date-range-btn-reset"
                    onClick={() => {
                      setDateRanges(prev => ({
                        ...prev,
                        [tab.toLowerCase()]: { from: '', to: '' }
                      }));
                      dragRef.current = { from: null, to: null };
                      setDragVisualFrom(null);
                      setDragVisualTo(null);
                    }}
                  >
                    {t('Reset')}
                  </button>
                )}
              </div>

              {!isFilterDisabled && <div className="quick-ranges">
                {(tab === 'Hourly' ? [6, 12, 24] : tab === 'Daily' ? [7, 30, 90] : tab === 'Monthly' ? [3, 6, 12] : [3, 5, 10]).map(count => (
                  <button key={count} onClick={() => {
                    const rows = {Hourly: hourly, Daily: daily, Monthly: monthly, Yearly: yearly}[tab];
                    const displayDate = row => {
                      const d = toDateFromVnstat(row.date, row.time);
                      return tab === 'Hourly' ? toLocalDatetime(d) : tab === 'Daily' ? toLocalDate(d) : tab === 'Monthly' ? toLocalMonth(d) : String(row.date.year);
                    };
                    const newest = rows[0];
                    const oldest = rows[Math.min(count, rows.length)-1];
                    if (newest && oldest) setDateRanges(prev => ({...prev, [tab.toLowerCase()]: {from: displayDate(oldest), to: displayDate(newest)}}));
                  }}>{t('Recent')} {count} {t({Hourly:'hours', Daily:'days', Monthly:'months', Yearly:'years'}[tab])}</button>
                ))}
              </div>}
              <div className={`chart-panel bg-gray-800 rounded-lg border border-gray-700${dragVisualFrom != null ? ' select-none' : ''}`}>
                <ResponsiveContainer width="100%" height={compact ? 250 : 360}>
                  <LineChart
                    data={graphData(tabData, tab.toLowerCase(), getChartEstimate())}
                    margin={{ top: 12, right: compact ? 10 : 24, left: 0, bottom: 5 }}
                    onMouseDown={(e) => {
                      if (!compact && !isFilterDisabled && e?.activeTooltipIndex != null && currentGraphData.length > 0) {
                        dragRef.current.from = e.activeTooltipIndex;
                        dragRef.current.to = e.activeTooltipIndex;
                        setDragVisualFrom(e.activeTooltipIndex);
                        setDragVisualTo(e.activeTooltipIndex);
                      }
                    }}
                    onMouseMove={(e) => {
                      if (!compact && !isFilterDisabled && dragRef.current.from != null && e?.activeTooltipIndex != null) {
                        dragRef.current.to = e.activeTooltipIndex;
                        setDragVisualTo(e.activeTooltipIndex);
                      }
                    }}
                  >

                    <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                    <XAxis
                      dataKey="name"
                      minTickGap={compact ? 32 : 24}
                      tickFormatter={label => compact ? label.replace(/^\d{4}年/, '').replace(/^\d{4}[/-]/, '') : label}
                      stroke={chartColors.axis}
                      fontSize={compact ? 10 : 12}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={value => compact ? formatBytes(value).replace(' ', '') : formatBytes(value)}
                      stroke={chartColors.axis}
                      fontSize={compact ? 10 : 12}
                      tickLine={false}
                      width={compact ? 54 : 80}
                    />
                    <Tooltip content={<CustomTooltip />} />
                    {graphSeries
                      .filter(series => series.enabled)
                      .map(series => (
                        <Line
                          key={series.dataKey}
                          type="monotone"
                          dataKey={series.dataKey}
                          stroke={series.stroke}
                          strokeWidth={series.strokeWidth}
                          dot={compact && !series.dataKey.startsWith('estimate') ? false : series.dot}
                          activeDot={series.activeDot}
                          isAnimationActive={false}
                          animationEasing="ease-out"
                        />
                      ))}
                    {refAreaFrom && refAreaTo && (
                      <ReferenceArea
                        x1={refAreaFrom}
                        x2={refAreaTo}
                        fill={chartColors.refFill}
                        fillOpacity={0.15}
                        stroke={chartColors.refFill}
                        strokeOpacity={0.3}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {tab !== 'Hourly' && ({Daily:daily, Monthly:monthly, Yearly:yearly}[tab]?.length > 0) && (() => {
                const row = {Daily: daily, Monthly: monthly, Yearly: yearly}[tab][0];
                const estimate = {Daily: dailyEstimate, Monthly: monthlyEstimate, Yearly: yearlyEstimate}[tab];
                return <div className="period-panel"><h3>{t('Latest recorded period')} · {getLabel(row, tab.toLowerCase())}</h3>
                  <div className="metric-row">
                    <div><span>{t('Received')}</span><strong className="text-green-400">{formatBytes(row.rx)}</strong></div>
                    <div><span>{t('Sent')}</span><strong className="text-blue-400">{formatBytes(row.tx)}</strong></div>
                    <div><span>{t('Total')}</span><strong className="text-orange-400">{formatBytes((row.rx || 0) + (row.tx || 0))}</strong></div>
                    {estimatesEnabled && estimate && <div><span>{t('Estimate')}</span><strong className="text-yellow-400">{formatBytes(estimate.total)}</strong></div>}
                  </div></div>;
              })()}
              {hasActiveFilter && <div className="period-panel"><h3>{t('Range Total')}</h3>
                <div className="metric-row">
                  <div><span>{t('Received')}</span><strong className="text-green-400">{formatBytes(currentRangeTotal.rx)}</strong></div>
                  <div><span>{t('Sent')}</span><strong className="text-blue-400">{formatBytes(currentRangeTotal.tx)}</strong></div>
                  <div><span>{t('Total')}</span><strong className="text-orange-400">{formatBytes(currentRangeTotal.rx + currentRangeTotal.tx)}</strong></div>
                </div></div>}
              <div>
                {tab === 'Hourly' && <HourlyTable data={filteredHourly} />}
                {tab === 'Daily' && <DailyTable data={filteredDaily} />}
                {tab === 'Monthly' && <MonthlyTable data={filteredMonthly} />}
                {tab === 'Yearly' && <YearlyTable data={filteredYearly} />}
              </div>
            </div>
          )}
        </main></>}
        <footer className="dashboard-footer">
          <div className="dashboard-footer-links">
            <a className="github-icon dashboard-project-link" href="https://github.com/godmiracle/vnstat-dashboard" target="_blank" rel="noopener noreferrer"><Github className="h-4 w-4" aria-hidden="true" /> {t('Project homepage')} · godmiracle</a>
            <a className="github-icon" href="https://github.com/Kshitiz-b/vnstat-dashboard" target="_blank" rel="noopener noreferrer">{t('Original project')} · Kshitiz-b</a>
          </div>
          <span>MIT · v{packageInfo.version}</span>
        </footer>
      </div>
    </div>
    </LanguageContext.Provider>
  );
}

export default App;
