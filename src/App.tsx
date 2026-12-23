import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  ampEngine,
  type AudioDeviceOption,
  type InputAudioDiagnostics,
  type RecordedTake,
} from './audio/ampEngine';
import { getTuningById } from './audio/musicTheory';
import {
  AMP_PRESETS,
  deleteCustomPreset,
  loadCustomPresets,
  saveCustomPreset,
  type AmpPreset,
  type AmpSettings,
  type InputChannelMode,
  type PresetBank,
} from './audio/presets';
import { AmpRackView } from './components/AmpRackView';
import { ChordScaleGuideModal } from './components/ChordScaleGuideModal';
import { FalseErrorAuditView } from './components/FalseErrorAuditView';
import { GlobalTunerModal } from './components/GlobalTunerModal';
import { JamLooperView } from './components/JamLooperView';
import { PracticeView } from './components/PracticeView';
import { StudioTopBar, type StudioTab, type StudioTheme } from './components/StudioTopBar';
import { TabsPlayerView } from './components/TabsPlayerView';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import {
  analyzeFalseErrorAudit,
  loadCalibrationProfile,
  saveCalibrationProfile,
  type AuditEvent,
  type CalibrationProfile,
} from './practice/evaluationEngine';
import {
  addPracticeSeconds,
  getDailyRoutine,
  loadProgress,
  recordChordChangeBest,
  recordCleanPass,
  type PracticeProgressState,
} from './practice/progressStore';

const THEME_STORAGE_KEY = 'fretlab_theme_v2';

function loadInitialTheme(): StudioTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>('amp');
  const [theme, setTheme] = useState<StudioTheme>(() => loadInitialTheme());
  const [tunerOpen, setTunerOpen] = useState(false);
  const [tunerSessionKey, setTunerSessionKey] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideChordId, setGuideChordId] = useState<string | undefined>(undefined);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Audio I/O
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [channelMode, setChannelMode] = useState<InputChannelMode>('mix');
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [inputDiagnostics, setInputDiagnostics] = useState<InputAudioDiagnostics | null>(null);

  // Rig state
  const [ampSettings, setAmpSettings] = useState<AmpSettings>(() => ({ ...AMP_PRESETS[0].settings }));
  const [activeBank, setActiveBank] = useState<PresetBank>('Blues');
  const [customPresets, setCustomPresets] = useState<AmpPreset[]>(() => loadCustomPresets());
  const [tuningId, setTuningId] = useState('standard');

  // Metronome, WAV Recording & 15-Min Daily Session Timer
  const [quickMetronomeOn, setQuickMetronomeOn] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [takes, setTakes] = useState<RecordedTake[]>([]);
  const [practiceActive, setPracticeActive] = useState(false);
  const [manualTimerOn, setManualTimerOn] = useState(false);

  // Practice Progress & Anti-False-Error Audit
  const [progress, setProgress] = useState<PracticeProgressState>(() => loadProgress());
  const [calibration, setCalibration] = useState<CalibrationProfile>(() => loadCalibrationProfile());
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);

  const sessionTimerRunning = manualTimerOn || practiceActive || isConnected || quickMetronomeOn;

  // Apply B&W theme attribute cleanly
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Increment real daily practice timer every second while actively playing/practicing
  useEffect(() => {
    if (!sessionTimerRunning) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setProgress((prev) => addPracticeSeconds(prev, 1));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionTimerRunning]);

  const auditSummary = useMemo(
    () => analyzeFalseErrorAudit(auditEvents, calibration),
    [auditEvents, calibration],
  );

  const allPresets = useMemo(() => [...AMP_PRESETS, ...customPresets], [customPresets]);
  const activePresetName = useMemo(
    () => allPresets.find((p) => p.id === ampSettings.presetId)?.name ?? 'Personalizado',
    [allPresets, ampSettings.presetId],
  );
  const activeTuning = getTuningById(tuningId);
  const dailyCompletedCount = useMemo(
    () => getDailyRoutine(progress).filter((s) => s.done).length,
    [progress],
  );

  const refreshDevices = useCallback(async () => {
    try {
      const list = await ampEngine.listInputDevices();
      setDevices(list);
      const preferred = list.find((d) => d.isBehringerOrInterface);
      if (preferred) {
        setSelectedDeviceId((cur) => cur || preferred.deviceId);
      }
    } catch {
      // ignore before permissions
    }
  }, []);

  useEffect(() => {
    let active = true;
    ampEngine
      .listInputDevices()
      .then((list) => {
        if (!active) return;
        setDevices(list);
        const preferred = list.find((d) => d.isBehringerOrInterface);
        if (preferred) setSelectedDeviceId((cur) => cur || preferred.deviceId);
      })
      .catch(() => {});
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
    setActiveBank(preset.bank);
    ampEngine.applySettings(next);
  }, []);

  const handleApplyRecommendedRig = useCallback((presetId: string, nextTuningId: string) => {
    const preset = AMP_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      const next = { ...preset.settings };
      setAmpSettings(next);
      setActiveBank(preset.bank);
      ampEngine.applySettings(next);
    }
    setTuningId(nextTuningId);
  }, []);

  const handleToggleConnect = async () => {
    setConnectError(null);
    if (isConnected) {
      ampEngine.disconnectInput();
      setIsConnected(false);
      setInputDiagnostics(null);
      return;
    }
    setIsConnecting(true);
    try {
      const res = await ampEngine.connectInput(selectedDeviceId || undefined, channelMode);
      setDevices(res.devices);
      if (res.activeDeviceId) setSelectedDeviceId(res.activeDeviceId);
      setInputDiagnostics(res.diagnostics);
      ampEngine.applySettings(ampSettings);
      setIsConnected(true);
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? `No se pudo abrir la interfaz: ${err.message}`
          : 'No se pudo conectar la entrada de guitarra.',
      );
      setIsConnected(false);
      setInputDiagnostics(null);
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
        const res = await ampEngine.connectInput(deviceId || undefined, channelMode);
        setInputDiagnostics(res.diagnostics);
        ampEngine.applySettings(ampSettings);
      } catch (err) {
        setConnectError(err instanceof Error ? err.message : 'Error cambiando interfaz.');
      } finally {
        setIsConnecting(false);
      }
    }
  };

  const handleToggleQuickMetronome = useCallback(async () => {
    if (quickMetronomeOn) {
      ampEngine.rhythm.stop();
      setQuickMetronomeOn(false);
      return;
    }
    await ampEngine.ensureInitialized();
    ampEngine.rhythm.setBpm(84);
    ampEngine.rhythm.setPattern('metronome');
    ampEngine.rhythm.start();
    setQuickMetronomeOn(true);
  }, [quickMetronomeOn]);

  const handleToggleRecord = useCallback(async () => {
    if (!isRecording) {
      const ok = await ampEngine.startRecording();
      if (ok) setIsRecording(true);
    } else {
      const take = ampEngine.stopRecording(takes.length + 1);
      setIsRecording(false);
      if (take) setTakes((prev) => [take, ...prev]);
    }
  }, [isRecording, takes.length]);

  const handleChangeCalibration = useCallback((next: CalibrationProfile) => {
    setCalibration(next);
    saveCalibrationProfile(next);
  }, []);

  const handleRecordAuditEvent = useCallback((event: AuditEvent) => {
    setAuditEvents((prev) => [event, ...prev].slice(0, 180));
  }, []);

  const handleRecordCleanPass = useCallback((exerciseId: string, bpm: number, stepsCount: number) => {
    setProgress((prev) => recordCleanPass(prev, exerciseId, bpm, stepsCount));
  }, []);

  const handleRecordChordChangeBest = useCallback((pairKey: string, changes: number) => {
    setProgress((prev) => recordChordChangeBest(prev, pairKey, changes));
  }, []);

  const handleOpenGuidedTuner = useCallback((targetTuningId: string) => {
    setTuningId(targetTuningId);
    setTunerSessionKey((k) => k + 1);
    setTunerOpen(true);
  }, []);

  const handleOpenChordGuide = useCallback((chordId?: string) => {
    setGuideChordId(chordId);
    setGuideOpen(true);
  }, []);

  const shortcutHandlers = useMemo(
    () => ({
      onSelectPresetIndex: (idx: number) => {
        const preset = AMP_PRESETS[idx];
        if (preset) handleApplyPreset(preset);
      },
      onTogglePlaySpace: () => window.dispatchEvent(new CustomEvent('fretlab:toggle-play')),
      onToggleMetronome: () => void handleToggleQuickMetronome(),
      onToggleRecord: () => void handleToggleRecord(),
      onJumpTuner: () => setTunerOpen((v) => !v),
      onToggleGuide: () => setGuideOpen((v) => !v),
      onToggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
      onToggleHelp: () => setShowShortcuts((s) => !s),
    }),
    [handleApplyPreset, handleToggleQuickMetronome, handleToggleRecord],
  );

  useKeyboardShortcuts(shortcutHandlers);

  return (
    <div className="studio-shell">
      <StudioTopBar
        activeTab={activeTab}
        theme={theme}
        tunerOpen={tunerOpen}
        guideOpen={guideOpen}
        dailyPracticeSec={progress.dailyPracticeSec}
        dailyGoalMin={progress.dailyGoalMin}
        sessionTimerRunning={sessionTimerRunning}
        onSelectTab={setActiveTab}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleTuner={() => setTunerOpen((v) => !v)}
        onToggleGuide={() => setGuideOpen((v) => !v)}
        onToggleSessionTimer={() => setManualTimerOn((v) => !v)}
        onToggleShortcuts={() => setShowShortcuts((s) => !s)}
        devices={devices}
        selectedDeviceId={selectedDeviceId}
        channelMode={channelMode}
        isConnected={isConnected}
        isConnecting={isConnecting}
        connectError={connectError}
        inputDiagnostics={inputDiagnostics}
        monitorMuted={ampSettings.monitorMuted}
        metronomeRunning={quickMetronomeOn}
        isRecording={isRecording}
        takes={takes}
        auditRecommendationCount={auditSummary.recommendations.length}
        activePresetName={activePresetName}
        activeTuningLabel={activeTuning.shortName}
        onRefreshDevices={() => void refreshDevices()}
        onSelectDevice={(id) => void handleSelectDevice(id)}
        onSelectChannelMode={(m) => {
          setChannelMode(m);
          ampEngine.setChannelMode(m);
        }}
        onToggleConnect={() => void handleToggleConnect()}
        onToggleMonitorMute={() => handleUpdateSettings({ ...ampSettings, monitorMuted: !ampSettings.monitorMuted })}
        onToggleMetronome={() => void handleToggleQuickMetronome()}
        onToggleRecord={() => void handleToggleRecord()}
      />

      <main className="studio-main">
        <div key={activeTab} className="view-animate">
          {activeTab === 'amp' && (
            <AmpRackView
              theme={theme}
              activeBank={activeBank}
              onSelectBank={setActiveBank}
              settings={ampSettings}
              customPresets={customPresets}
              noiseFloorDb={calibration.noiseFloorDb}
              tuningId={tuningId}
              takes={takes}
              onTuningChange={setTuningId}
              onChangeSettings={handleUpdateSettings}
              onApplyPreset={handleApplyPreset}
              onSaveCustomPreset={(name) => setCustomPresets(saveCustomPreset(name, ampSettings))}
              onDeleteCustomPreset={(id) => setCustomPresets(deleteCustomPreset(id))}
            />
          )}

          {activeTab === 'practice' && (
            <PracticeView
              calibration={calibration}
              tuningId={tuningId}
              progress={progress}
              onRecordCleanPass={handleRecordCleanPass}
              onRecordChordChangeBest={handleRecordChordChangeBest}
              onApplyRecommendedRig={handleApplyRecommendedRig}
              onOpenGuidedTuner={handleOpenGuidedTuner}
              onOpenChordGuide={handleOpenChordGuide}
              onPracticeActiveChange={setPracticeActive}
              onRecordAuditEvent={handleRecordAuditEvent}
              onFlagFalseError={(id) =>
                setAuditEvents((prev) => prev.map((ev) => (ev.id === id ? { ...ev, flaggedFalseError: true } : ev)))
              }
              onOpenAuditTab={() => setActiveTab('audit')}
            />
          )}

          {activeTab === 'jam' && (
            <JamLooperView
              theme={theme}
              noiseFloorDb={calibration.noiseFloorDb}
              tuningId={tuningId}
              onApplyRecommendedRig={handleApplyRecommendedRig}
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
              onToggleFlagFalseError={(id) =>
                setAuditEvents((prev) =>
                  prev.map((ev) => (ev.id === id ? { ...ev, flaggedFalseError: !ev.flaggedFalseError } : ev)),
                )
              }
              onClearEvents={() => setAuditEvents([])}
            />
          )}
        </div>
      </main>

      <footer className="studio-footer">
        <span>
          Atajos: <strong>1–5</strong> Blues · <strong>6–0</strong> Nu Metal · <strong>T</strong> Afinador ·{' '}
          <strong>G</strong> Acordes · <strong>Espacio</strong> Play/Stop · <strong>M</strong> Click ·{' '}
          <strong>R</strong> WAV · <strong>D</strong> Tema
        </span>
        <span>
          Rutina hoy: {dailyCompletedCount}/3 · Racha: {progress.streakDays}d · MITNC-1.0 · Cloudflare Edge
        </span>
      </footer>

      <GlobalTunerModal
        key={tunerSessionKey}
        open={tunerOpen}
        tuningId={tuningId}
        noiseFloorDb={calibration.noiseFloorDb}
        monitorMuted={ampSettings.monitorMuted}
        onTuningChange={setTuningId}
        onToggleMute={() => handleUpdateSettings({ ...ampSettings, monitorMuted: !ampSettings.monitorMuted })}
        onClose={() => setTunerOpen(false)}
      />

      <ChordScaleGuideModal
        key={`guide-${guideChordId ?? 'default'}-${guideOpen ? 'open' : 'closed'}`}
        open={guideOpen}
        initialChordId={guideChordId}
        onClose={() => setGuideOpen(false)}
      />

      {showShortcuts && (
        <div className="shortcuts-overlay" onClick={() => setShowShortcuts(false)}>
          <div className="shortcuts-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Atajos de teclado">
            <div className="panel-head">
              <h2 className="panel-title">Atajos para tocar sin soltar la guitarra</h2>
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => setShowShortcuts(false)}>
                <X size={13} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div><span className="kbd">1</span>–<span className="kbd">5</span> Presets Blues</div>
              <div><span className="kbd">6</span>–<span className="kbd">0</span> Presets Nu Metal</div>
              <div><span className="kbd">T</span> Afinador global guiado</div>
              <div><span className="kbd">G</span> Guía de Acordes &amp; Escalas</div>
              <div><span className="kbd">Espacio</span> Iniciar / Pausar</div>
              <div><span className="kbd">M</span> Metrónomo rápido</div>
              <div><span className="kbd">R</span> Grabar / Detener WAV</div>
              <div><span className="kbd">D</span> Cambiar Oscuro / Claro</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
