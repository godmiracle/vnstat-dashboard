import { createContext, useContext } from 'react';

const zh = {
  'Network Traffic':'网络流量', 'Refresh':'刷新', 'Settings':'设置', 'Interface':'网卡',
  'No interfaces found':'未发现网卡', 'Refreshing…':'刷新中…', 'Refresh failed':'刷新失败', 'Fetched':'已读取',
  'Refresh failed; showing last available data':'刷新失败，显示上次成功数据', 'Unable to load data':'加载失败', 'Retry':'重试',
  'Time range':'时间范围', 'Summary':'总览', 'Hourly':'小时', 'Daily':'日', 'Monthly':'月', 'Yearly':'年',
  'Loading network data...':'正在获取统计数据…', 'No data available for this interface':'此网卡暂无数据',
  'Total Traffic':'累计流量', 'Received':'接收', 'Sent':'发送', 'Total':'总计', 'Created':'开始统计', 'Last Updated':'数据更新',
  'Today':'今日', 'This Month':'本月', 'This Year':'今年', 'Estimated Usage':'预计用量',
  'Recent Traffic (5-minute intervals)':'最近流量（5分钟）', 'Hourly Traffic':'小时流量', 'Daily Traffic':'每日流量',
  'Monthly Traffic':'每月流量', 'Yearly Traffic':'每年流量', 'Date':'日期', 'Time':'时间', 'Month':'月份', 'Year':'年份',
  'Show less':'收起', 'Show all':'展开全部', 'entries':'条', 'No records':'暂无记录',
  'Traffic Analysis':'流量趋势', 'From':'开始时间', 'To':'结束时间', 'Not enough data to filter':'数据不足，无法筛选', 'Reset':'重置',
  'Recent':'最近', 'hours':'小时记录', 'days':'日记录', 'months':'月记录', 'years':'年记录', 'Latest recorded period':'最近统计周期',
  'Range Total':'所选范围总计', 'Estimate':'预计', 'RX':'接收', 'TX':'发送', 'RX Estimate':'预计接收', 'TX Estimate':'预计发送', 'Total Estimate':'预计总计',
  'Original project':'原项目', 'Select the network interface to monitor.':'选择要监控的网卡。', 'Loading…':'加载中…', 'View':'默认页面',
  'Last view':'上次打开', 'Fixed view':'固定页面', 'Display Settings':'展示设置', 'Show Estimates':'显示流量预测',
  'Graph Series':'图表指标', 'Estimate RX':'预计接收', 'Estimate TX':'预计发送', 'Estimate Total':'预计总计',
  'Theme':'主题', 'Dark':'深色', 'Light':'浅色', 'Language':'语言', 'Auto refresh':'每分钟自动刷新',
  'Close':'关闭', 'No data':'暂无数据',
};
export function translate(language, key) {
  return language === 'zh' ? zh[key] || key : key;
}
export const LanguageContext = createContext('zh');
export function useLanguage() {
  const language = useContext(LanguageContext);
  return { language, t: key => translate(language, key), locale: language === 'zh' ? 'zh-CN' : 'en-US' };
}
