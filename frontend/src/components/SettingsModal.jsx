import { useEffect, useRef } from 'react';
import { useLanguage, translate } from '../utils/language';
import { X, Settings, Network, Clock, Sun, Moon, Monitor, SlidersHorizontal } from 'lucide-react';

export default function SettingsModal({
  isOpen, onClose, selected, setSelected, interfaces, ifaceLoading,
  config, setConfig, setDisplaySettings, displaySettings, estimatesEnabled,
  updateGraphSeries, tabs, theme, setTheme, language, setLanguage, autoRefresh,
  setAutoRefresh, showMonitorComponents, setShowMonitorComponents, onlyTraffic, setOnlyTraffic,
}) {
  const { t } = useLanguage();
  const dialogRef=useRef(null), closeRef=useRef(null), closeAction=useRef(onClose);
  closeAction.current=onClose;
  useEffect(()=>{
    if(!isOpen) return;
    const originalFocus=document.activeElement;
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    closeRef.current?.focus();
    const handleKeyDown=e=>{
      if(e.key==='Escape'){closeAction.current();return;}
      if(e.key!=='Tab')return;
      const controls=Array.from(dialogRef.current?.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled)')||[]);
      if(!controls.length)return;
      const first=controls[0],last=controls[controls.length-1],active=document.activeElement;
      if(e.shiftKey&&active===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&active===last){e.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',handleKeyDown);
    return ()=>{
      document.removeEventListener('keydown',handleKeyDown);
      document.body.style.overflow=previousOverflow;
      if(originalFocus?.isConnected)originalFocus.focus();
    };
  },[isOpen]);

  if(!isOpen)return null;
  const series=[['rx','RX'],['tx','TX'],['total','Total'],...(estimatesEnabled?[
    ['estimateRx','Estimate RX'],['estimateTx','Estimate TX'],['estimateTotal','Estimate Total']
  ]:[])];
  return <div className="settings-overlay" onClick={onClose}>
    <div ref={dialogRef} className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={e=>e.stopPropagation()}>
      <header className="settings-header">
        <div className="settings-header-title"><Settings className="icon icon-accent"/><h2 id="settings-title">{t('Settings')}</h2></div>
        <button ref={closeRef} type="button" onClick={onClose} className="settings-close-button" aria-label={t('Close')}><X className="icon icon-accent"/></button>
      </header>
      <div className="settings-body">
        <section className="settings-section">
          <div className="settings-section-title"><Monitor className="icon icon-accent"/><h3>{t('General')}</h3></div>
          <label className="settings-row settings-field">
            <span>{t('Language')}</span>
            <select className="settings-select" value={language} onChange={e=>setLanguage(e.target.value)}>
              <option value="zh">简体中文</option><option value="en">English</option>
            </select>
          </label>
          <label className="settings-checkbox-row settings-field"><input type="checkbox" checked={autoRefresh} onChange={e=>setAutoRefresh(e.target.checked)}/>{t('Auto refresh')}</label>
          <div className="settings-row settings-field">
            <span>{t('Theme')}</span>
            <div className="settings-theme-options">
              <button type="button" aria-pressed={theme==='dark'} className={'settings-theme-option'+(theme==='dark'?' settings-theme-option-active':'')} onClick={()=>setTheme('dark')}><Moon className="icon"/><span>{t('Dark')}</span></button>
              <button type="button" aria-pressed={theme==='light'} className={'settings-theme-option'+(theme==='light'?' settings-theme-option-active':'')} onClick={()=>setTheme('light')}><Sun className="icon"/><span>{t('Light')}</span></button>
            </div>
          </div>
        </section>
        <section className="settings-section">
          <div className="settings-section-title"><Network className="icon icon-accent"/><h3>{t('Monitoring settings')}</h3></div>
          <label className="settings-field settings-stacked">
            <span>{t('Interface')}</span>
            <small className="settings-help-text">{t('Select the network interface to monitor.')}</small>
            {ifaceLoading?<span className="settings-loading-text">{t('Loading…')}</span>:<select aria-label={t('Interface')} value={selected} onChange={e=>setSelected(e.target.value)} className="settings-select settings-select-full" disabled={!interfaces.length}>
              {interfaces.length?interfaces.map(iface=><option key={iface.id} value={iface.id}>{iface.alias?iface.alias+' ('+iface.id+')':iface.id}</option>):<option disabled>{t('No interfaces found')}</option>}
            </select>}
          </label>
          <label className="settings-checkbox-row settings-field"><input type="checkbox" checked={showMonitorComponents} onChange={e=>setShowMonitorComponents(e.target.checked)}/>{t('Show monitoring components')}</label>
          <label className="settings-checkbox-row settings-field"><input type="checkbox" checked={onlyTraffic} onChange={e=>setOnlyTraffic(e.target.checked)}/>{t('Only containers with traffic statistics')}</label>
          <small className="settings-help-text">{t('Traffic filter keeps RPC and historical data, including zero traffic.')}</small>
          <small className="settings-help-text">{t('Only affects the list; data collection continues.')}</small>
        </section>
        <section className="settings-section">
          <div className="settings-section-title"><Clock className="icon icon-accent"/><h3>{t('View')}</h3></div>
          <label className="settings-row settings-field"><span>{t('Opening behavior')}</span>
            <select className="settings-select" value={config.mode} onChange={e=>setConfig(prev=>({...prev,mode:e.target.value}))}>
              <option value="last">{t('Last view')}</option><option value="fixed">{t('Fixed view')}</option>
            </select>
          </label>
          {config.mode==='fixed'&&<label className="settings-row settings-field"><span>{t('Time range')}</span><select className="settings-select" value={config.defaultTab} onChange={e=>setConfig(prev=>({...prev,defaultTab:e.target.value}))}>
            {tabs.map(tab=><option key={tab.id} value={tab.id}>{translate(language,tab.label)}</option>)}
          </select></label>}
        </section>
        <section className="settings-section">
          <div className="settings-section-title"><SlidersHorizontal className="icon icon-accent"/><h3>{t('Display Settings')}</h3></div>
          <label className="settings-checkbox-row settings-field"><input type="checkbox" checked={estimatesEnabled} onChange={e=>setDisplaySettings(prev=>({...prev,showEstimates:e.target.checked}))}/>{t('Show Estimates')}</label>
          <h4 className="settings-subheading">{t('Graph Series')}</h4>
          <div className="settings-checkbox-list">{series.map(([id,label])=><label key={id} className="settings-checkbox-row"><input type="checkbox" checked={displaySettings.graphSeries[id]} onChange={e=>updateGraphSeries(id,e.target.checked)}/>{t(label)}</label>)}</div>
        </section>
      </div>
    </div>
  </div>;
}
