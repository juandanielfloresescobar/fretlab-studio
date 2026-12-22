import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ampEngine, type AudioDeviceOption, type RecordedTake } from './audio/ampEngine';
import {
  AMP_PRESETS,
  deleteCustomPreset,
  loadCustomPresets,
  saveCustomPreset,
  type AmpPreset,
  type AmpSettings,
  type InputChannelMode,
} from './audio/presets';
import { AmpRackView } from './components/AmpRackView';
import { FalseErrorAuditView } from './components/FalseErrorAuditView';
import { PracticeView } from './components/PracticeView';
import { StudioTopBar, type StudioTab } from './components/StudioTopBar';
import { TabsPlayerView } from './components/TabsPlayerView';
import {
  analyzeFalseErrorAudit,
  loadCalibrationProfile,
  saveCalibrationProfile,
  type AuditEvent,
  type CalibrationProfile,
} from './practice/evaluationEngine';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>('amp');

  // Audio I/O state
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [channelMode, setChannelMode] = useState<InputChannelMode>('mix');
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  // Amp settings & custom presets
  const [ampSettings, setAmpSettings] = useState<AmpSettings>(() => ({ ...AMP_PRESETS[0].settings }));
  const [customPresets, setCustomPresets] = useState<AmpPreset[]>(() => loadCustomPresets());
  const [tuningId, setTuningId] = useState('standard');

  // WAV takes
  const [isRecording, setIsRecording] = useState(false);
  const [takes, setTakes] = useState<RecordedTake[]>([]);

  // Anti-False-Error Calibration & Continuous Audit Log
  const [calibration, setCalibration] = useState<CalibrationProfile>(() => loadCalibrationProfile());
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);

  const auditSummary = useMemo(
    () => analyzeFalseErrorAudit(auditEvents, calibration),
    [auditEvents, calibration],
  );

  const refreshDevices = useCallback(async () => {
    try {
      const list = await ampEngine.listInputDevices();
      setDevices(list);
      // Pre-highlight Behringer / USB interface if found and none selected
      if (!selectedDeviceId) {
        const preferred = list.find((d) => d.isBehringerOrInterface);
        if (preferred) {
          setSelectedDeviceId(preferred.deviceId);
        }
      }
    } catch {
      // ignore if permissions not yet granted
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    let active = true;
    ampEngine
      .listInputDevices()
      .then((list) => {
        if (!active) return;
        setDevices(list);
        const preferred = list.find((d) => d.isBehringerOrInterface);
        if (preferred) {
          setSelectedDeviceId((cur) => cur || preferred.deviceId);
        }
      })
      .catch(() => {
        // ignore if media permissions are not granted yet
      });
    return () => {
      active = false;
    };
  }, []);

  const handleUpdateSettings = useCallback((next: AmpSettings) => {
    setAmpSettings(next);
    ampEngine.applySettings(next);
  }, []);

  const handleApplyPreset = useCallback((preset: AmpPreset) => {
    const next = { ...preset.settings };
    setAmpSettings(next);
    ampEngine.applySettings(next);
  }, []);

  const handleSaveCustomPreset = useCallback(
    (name: string) => {
      const updated = saveCustomPreset(name, ampSettings);
      setCustomPresets(updated);
    },
    [ampSettings],
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    const updated = deleteCustomPreset(id);
    setCustomPresets(updated);
  }, []);

  const handleToggleConnect = async () => {
    setConnectError(null);
    if (isConnected) {
      ampEngine.disconnectInput();
      setIsConnected(false);
      return;
    }

    setIsConnecting(true);
    try {
      const res = await ampEngine.connectInput(selectedDeviceId || undefined, channelMode);
      setDevices(res.devices);
      if (res.activeDeviceId) {
        setSelectedDeviceId(res.activeDeviceId);
      }
      ampEngine.applySettings(ampSettings);
      setIsConnected(true);
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? `No se pudo abrir la entrada de audio: ${err.message}. Verifica permisos de micrófono en Safari/Chrome para tu Behringer.`
          : 'No se pudo conectar la entrada de guitarra.',
      );
      setIsConnected(false);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSelectDevice = async (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    if (isConnected) {
      setIsConnecting(true);
      setConnectError(null);
      try {
        await ampEngine.connectInput(deviceId || undefined, channelMode);
        ampEngine.applySettings(ampSettings);
      } catch (err) {
        setConnectError(err instanceof Error ? err.message : 'Error cambiando interfaz de audio.');
      } finally {
        setIsConnecting(false);
      }
    }
  };

  const handleSelectChannelMode = (mode: InputChannelMode) => {
    setChannelMode(mode);
    ampEngine.setChannelMode(mode);
  };

  const handleToggleMonitorMute = () => {
    const next = { ...ampSettings, monitorMuted: !ampSettings.monitorMuted };
    handleUpdateSettings(next);
  };

  const handleToggleRecord = async () => {
    if (!isRecording) {
      const ok = await ampEngine.startRecording();
      if (ok) setIsRecording(true);
    } else {
      const take = ampEngine.stopRecording(takes.length + 1);
      setIsRecording(false);
      if (take) {
        setTakes((prev) => [take, ...prev]);
      }
    }
  };

  const handleChangeCalibration = useCallback((next: CalibrationProfile) => {
    setCalibration(next);
    saveCalibrationProfile(next);
  }, []);

  const handleRecordAuditEvent = useCallback((event: AuditEvent) => {
    setAuditEvents((prev) => [event, ...prev].slice(0, 180));
  }, []);

  const handleToggleFlagFalseError = useCallback((eventId: string) => {
    setAuditEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, flaggedFalseError: !ev.flaggedFalseError } : ev)),
    );
  }, []);

  const handleFlagFalseErrorTrue = useCallback((eventId: string) => {
    setAuditEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, flaggedFalseError: true } : ev)),
    );
  }, []);

  return (
    <div className="studio-shell">
      <StudioTopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        devices={devices}
        selectedDeviceId={selectedDeviceId}
        channelMode={channelMode}
        isConnected={isConnected}
        isConnecting={isConnecting}
        connectError={connectError}
        monitorMuted={ampSettings.monitorMuted}
        isRecording={isRecording}
        takes={takes}
        auditRecommendationCount={auditSummary.recommendations.length}
        onRefreshDevices={() => void refreshDevices()}
        onSelectDevice={(id) => void handleSelectDevice(id)}
        onSelectChannelMode={handleSelectChannelMode}
        onToggleConnect={() => void handleToggleConnect()}
        onToggleMonitorMute={handleToggleMonitorMute}
        onToggleRecord={() => void handleToggleRecord()}
      />

      <main className="studio-main">
        {activeTab === 'amp' && (
          <AmpRackView
            settings={ampSettings}
            customPresets={customPresets}
            noiseFloorDb={calibration.noiseFloorDb}
            tuningId={tuningId}
            takes={takes}
            onTuningChange={setTuningId}
            onChangeSettings={handleUpdateSettings}
            onApplyPreset={handleApplyPreset}
            onSaveCustomPreset={handleSaveCustomPreset}
            onDeleteCustomPreset={handleDeleteCustomPreset}
          />
        )}

        {activeTab === 'practice' && (
          <PracticeView
            calibration={calibration}
            tuningId={tuningId}
            onRecordAuditEvent={handleRecordAuditEvent}
            onFlagFalseError={handleFlagFalseErrorTrue}
            onOpenAuditTab={() => setActiveTab('audit')}
          />
        )}

        {activeTab === 'tabs' && (
          <TabsPlayerView noiseFloorDb={calibration.noiseFloorDb} tuningId={tuningId} />
        )}

        {activeTab === 'audit' && (
          <FalseErrorAuditView
            calibration={calibration}
            events={auditEvents}
            onChangeCalibration={handleChangeCalibration}
            onSyncNoiseGateDb={(db) => handleUpdateSettings({ ...ampSettings, gateThresholdDb: db, gateEnabled: true })}
            onToggleFlagFalseError={handleToggleFlagFalseError}
            onClearEvents={() => setAuditEvents([])}
          />
        )}
      </main>

      <footer className="studio-footer">
        FretLab Studio · 100% procesamiento local en navegador · Optimizado para Cloudflare Static Assets · Licencia{' '}
        <strong>MITNC-1.0</strong> (ver <code>LICENSE</code>)
      </footer>
    </div>
  );
};

export default App;
