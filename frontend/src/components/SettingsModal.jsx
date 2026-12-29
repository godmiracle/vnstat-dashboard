import { useEffect } from "react";
import { useLanguage, translate } from '../utils/language';
import { X, Settings, Network, Clock, Sun, Moon, Monitor } from "lucide-react";

export default function SettingsModal({
    isOpen,
    onClose,

    selected,
    setSelected,

    interfaces,
    ifaceLoading,

    config,
    setConfig,

    displaySettings,
    setDisplaySettings,

    estimatesEnabled,
    updateGraphSeries,

    tabs,

    theme,
    setTheme, language, setLanguage, autoRefresh, setAutoRefresh,
}) {
    const { t } = useLanguage();
        useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                onClose();
            }
        };

        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [isOpen, onClose]);

    useEffect(() => {
        if (!isOpen) return;

        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = "";
        };
    }, [isOpen]);
    
    if (!isOpen) return null;

    return (
        <div className="settings-overlay" onClick={onClose}>
            <div className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>

                <div className="settings-header">
                    <div className="settings-header-title">
                        <Settings className="icon icon-accent" />
                        <h2 id="settings-title">{t('Settings')}</h2>
                    </div>
                    <button
                    onClick={onClose}
                    className="settings-close-button" aria-label={t('Close')}
                    >
                    <X className="icon icon-accent" />
                </button>
                </div>
                

                <div className="settings-body">
                    <div className="settings-section">
                        <label className="settings-row">{t('Language')}
                            <select className="settings-select" value={language} onChange={e => setLanguage(e.target.value)}>
                               <option value="zh">简体中文</option><option value="en">English</option>
                            </select>
                        </label>
                        <label className="settings-checkbox-row mt-3">
                            <input type="checkbox" checked={autoRefresh} onChange={e => setAutoRefresh(e.target.checked)} />{t('Auto refresh')}
                        </label>
                    </div>

                    {/* Interface Section */}
                    <div className="settings-section">
                        <div className="settings-section-title">
                            <Network className="icon icon-accent" />
                            <h3>{t('Interface')}</h3>
                        </div>

                        <p className="settings-help-text">
                            {t('Select the network interface to monitor.')}
                        </p>
                        {ifaceLoading ? (
                            <span className="settings-loading-text">{t('Loading…')}</span>
                        ) : (
                            <select
                                value={selected}
                                onChange={e => setSelected(e.target.value)}
                                className="settings-select settings-select-full"
                                disabled={ifaceLoading || interfaces.length === 0}
                            >
                                {interfaces.length > 0 ? (
                                    interfaces.map(iface => (
                                        <option key={iface.id} value={iface.id}>
                                            {iface.alias ? `${iface.alias} (${iface.id})` : iface.id}
                                        </option>
                                    ))
                                ) : (
                                    <option disabled>{t('No interfaces found')}</option>
                                )}
                            </select>
                        )}
                    </div>

                    {/* View Section */}
                    <div className="settings-section">
                        <div className="settings-section-title">
                            <Clock className="icon icon-muted" />
                            <span className="settings-eyebrow">{t('View')}</span>
                        </div>

                        <div className="settings-row">
                            <select
                                value={config.mode}
                                onChange={e => setConfig(prev => ({ ...prev, mode: e.target.value }))}
                                className="settings-select"
                            >
                                <option value="last">{t('Last view')}</option>
                                <option value="fixed">{t('Fixed view')}</option>
                            </select>

                            {config.mode === 'fixed' && (
                                <select
                                    value={config.defaultTab}
                                    onChange={e => setConfig(prev => ({ ...prev, defaultTab: e.target.value }))}
                                    className="settings-select"
                                >
                                    {tabs.map(t => (
                                        <option key={t.id} value={t.id}>{translate(language, t.label)}</option>
                                    ))}
                                </select>
                            )}
                        </div>
                    </div>

                    {/* Display Settings */}
                    <div className="settings-section">
                        <label className="settings-eyebrow settings-eyebrow-block">
                            {t('Display Settings')}
                        </label>

                        <label className="settings-checkbox-row">
                            <input
                                type="checkbox"
                                checked={estimatesEnabled}
                                onChange={(e) =>
                                    setDisplaySettings(prev => ({
                                        ...prev,
                                        showEstimates: e.target.checked
                                    }))
                                }
                            />
                            {t('Show Estimates')}
                        </label>
                    </div>

                    {/* Graph Series */}
                    <div className="settings-section">
                        <h4 className="settings-subheading">{t('Graph Series')}</h4>

                        <div className="settings-checkbox-list">

                            <label className="settings-checkbox-row">
                                <input
                                    type="checkbox"
                                    checked={displaySettings.graphSeries.rx}
                                    onChange={(e) =>
                                        updateGraphSeries('rx', e.target.checked)
                                    }
                                />
                                {t('RX')}
                            </label>

                            <label className="settings-checkbox-row">
                                <input
                                    type="checkbox"
                                    checked={displaySettings.graphSeries.tx}
                                    onChange={(e) =>
                                        updateGraphSeries('tx', e.target.checked)
                                    }
                                />
                                {t('TX')}
                            </label>

                            <label className="settings-checkbox-row">
                                <input
                                    type="checkbox"
                                    checked={displaySettings.graphSeries.total}
                                    onChange={(e) =>
                                        updateGraphSeries('total', e.target.checked)
                                    }
                                />
                                {t('Total')}
                            </label>

                            {estimatesEnabled && (
                                <>
                                    <label className="settings-checkbox-row">
                                        <input
                                            type="checkbox"
                                            checked={displaySettings.graphSeries.estimateRx}
                                            onChange={(e) =>
                                                updateGraphSeries('estimateRx', e.target.checked)
                                            }
                                        />
                                        {t('Estimate RX')}
                                    </label>

                                    <label className="settings-checkbox-row">
                                        <input
                                            type="checkbox"
                                            checked={displaySettings.graphSeries.estimateTx}
                                            onChange={(e) =>
                                                updateGraphSeries('estimateTx', e.target.checked)
                                            }
                                        />
                                        {t('Estimate TX')}
                                    </label>

                                    <label className="settings-checkbox-row">
                                        <input
                                            type="checkbox"
                                            checked={displaySettings.graphSeries.estimateTotal}
                                            onChange={(e) =>
                                                updateGraphSeries('estimateTotal', e.target.checked)
                                            }
                                        />
                                        {t('Estimate Total')}
                                    </label>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Theme Section */}
                    <div className="settings-section">
                        <div className="settings-section-title">
                            <Monitor className="icon icon-accent" />
                            <h3>{t('Theme')}</h3>
                        </div>

                        <div className="settings-theme-options">
                            <button
                                className={`settings-theme-option ${theme === 'dark' ? 'settings-theme-option-active' : ''}`}
                                onClick={() => setTheme('dark')}
                            >
                                <Moon className="icon" />
                                <span>{t('Dark')}</span>
                            </button>
                            <button
                                className={`settings-theme-option ${theme === 'light' ? 'settings-theme-option-active' : ''}`}
                                onClick={() => setTheme('light')}
                            >
                                <Sun className="icon" />
                                <span>{t('Light')}</span>
                            </button>
                        </div>
                    </div>

                </div>
            </div>
        </div>
    )
};
