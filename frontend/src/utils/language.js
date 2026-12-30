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
  'Project homepage':'项目主页', 'Original project':'原项目', 'Select the network interface to monitor.':'选择要监控的网卡。', 'Loading…':'加载中…', 'View':'默认页面',
  'Last view':'上次打开', 'Fixed view':'固定页面', 'Display Settings':'展示设置', 'Show Estimates':'显示流量预测',
  'Graph Series':'图表指标', 'Estimate RX':'预计接收', 'Estimate TX':'预计发送', 'Estimate Total':'预计总计',
  'Theme':'主题', 'Dark':'深色', 'Light':'浅色', 'Language':'语言', 'Auto refresh':'自动刷新',
  'Close':'关闭', 'No data':'暂无数据',
  'Monitor view':'监控类型','Network interfaces':'网卡流量','Containers':'容器监控',
  'Live traffic':'实时流量','Download speed':'下载速率','Upload speed':'上传速率','Observed peak':'观测峰值',
  'Live counters unavailable':'实时网卡计数不可用','Rates update every 5 seconds; peak since dashboard start (max 24h)':'每5秒采样；峰值为服务启动后最近24小时内的观测值',
  'Last 24 hours':'近24小时趋势','Previous day':'昨日','Previous month':'上月',
  'Optional collector not enabled':'尚未启用可选容器采集器','Enable the separate collector using the repository deployment guide. No Docker socket is needed by the dashboard.':'请根据部署文档添加独立采集器。网页服务无需接入 Docker 控制接口。','Deployment guide':'部署说明',
  'Data stale':'数据已过期','Running containers':'运行中容器','Host CPU':'宿主机 CPU','Host memory':'宿主机内存',
  'Container traffic includes local and container-to-container traffic; do not add it to physical interface totals.':'容器流量包含局域网及容器间通信，不应与物理网卡流量相加。',
  'Running':'运行中','Stopped':'已停止','Paused':'已暂停','Restarting':'重启中','Removed':'已删除',
  'Transmission RPC · application traffic':'Transmission RPC · 应用传输量','RPC authentication required':'RPC 认证失败','RPC unavailable':'RPC 暂不可用','Transmission RPC reports application bytes, not network overhead.':'Transmission RPC 统计应用传输量，不含网络协议开销。','Transmission lifetime total':'TR 自身累计传输量','Data source':'数据来源','Dedicated network':'独立网络','Shared network, not attributable':'共享网络，无法独立归属','No network':'无网络','Network counters unavailable':'网卡计数不可用',
  'General':'通用设置','Monitoring settings':'监控设置','Opening behavior':'打开方式','Only affects the list; data collection continues.':'仅影响列表显示，不影响采集。',
  'Only containers with traffic statistics':'仅显示可统计流量的容器','Hidden without traffic statistics':'已隐藏无流量统计容器','Monitoring components enabled':'已启用监控组件显示','No containers match the traffic filter':'没有符合流量筛选的容器','Traffic filter keeps RPC and historical data, including zero traffic.':'保留 RPC 和有历史数据的容器，零流量也不会隐藏。',
  'Show monitoring components':'显示监控组件','Hidden monitoring components':'已隐藏监控组件','Monitoring components visible':'已显示监控组件',
  'Search containers':'搜索容器','Sort by':'排序依据','CPU':'CPU','Memory':'内存','Name':'名称','Status':'状态',
  'Received today':'今日接收','Sent today':'今日发送','Total received':'累计接收','Total sent':'累计发送','Export CSV':'导出 CSV',
  'Disk read (instance)':'磁盘读取（本实例）','Disk write (instance)':'磁盘写入（本实例）','Memory limit':'内存限制',
  'History begins when collection is enabled. Unobserved intervals are not reconstructed.':'历史从启用采集开始，未观察的区间不会补造。',
  '24 hours':'24小时','7 days':'7天','31 days':'31天',

};
export function translate(language, key) {
  return language === 'zh' ? zh[key] || key : key;
}
export const LanguageContext = createContext('zh');
export function useLanguage() {
  const language = useContext(LanguageContext);
  return { language, t: key => translate(language, key), locale: language === 'zh' ? 'zh-CN' : 'en-US' };
}
