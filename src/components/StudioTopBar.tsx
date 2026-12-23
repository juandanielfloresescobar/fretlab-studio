import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Circle,
  Clock,
  Disc3,
  Download,
  FileMusic,
  Gauge,
  GraduationCap,
  Guitar,
  Keyboard,
  Moon,
  Plug,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Square,
  Sun,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ampEngine,
  type AudioDeviceOption,
  type InputAudioDiagnostics,
  type RecordedTake,
} from '../audio/ampEngine';
import type { InputChannelMode } from '../audio/presets';
import { formatSessionTime } from '../practice/progressStore';

export type StudioTab = 'amp' | 'practice' | 'jam' | 'tabs' | 'audit';
export type StudioTheme = 'dark' | 'light';

interface StudioTopBarProps {
  activeTab: StudioTab;
  theme: StudioTheme;
  tunerOpen: boolean;
  guideOpen: boolean;
  dailyPracticeSec: number;
  dailyGoalMin: number;
  sessionTimerRunning: boolean;
  onSelectTab: (tab: StudioTab) => void;
  onToggleTheme: () => void;
  onToggleTuner: () => void;
  onToggleGuide: () => void;
  onToggleSessionTimer: () => void;
  onToggleShortcuts: () => void;
  devices: AudioDeviceOption[];
  selectedDeviceId: string;
  channelMode: InputChannelMode;
  isConnected: boolean;
  isConnecting: boolean;
  connectError: string | null;
  inputDiagnostics: InputAudioDiagnostics | null;
  monitorMuted: boolean;
  metronomeRunning: boolean;
  isRecording: boolean;
  takes: RecordedTake[];
  auditRecommendationCount: number;
  activePresetName: string;
  activeTuningLabel: string;
  onRefreshDevices: () => void;
  onSelectDevice: (deviceId: string) => void;
  onSelectChannelMode: (mode: InputChannelMode) => void;
  onToggleConnect: () => void;
  onToggleMonitorMute: () => void;
  onToggleMetronome: () => void;
  onToggleRecord: () => void;
}

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  activeTab,
  theme,
  tunerOpen,
  guideOpen,
  dailyPracticeSec,
  dailyGoalMin,
  sessionTimerRunning,
  onSelectTab,
  onToggleTheme,
  onToggleTuner,
  onToggleGuide,
  onToggleSessionTimer,
  onToggleShortcuts,
  devices,
  selectedDeviceId,
  channelMode,
  isConnected,
  isConnecting,
  connectError,
  inputDiagnostics,
  monitorMuted,
  metronomeRunning,
  isRecording,
  takes,
  auditRecommendationCount,
  activePresetName,
  activeTuningLabel,
  onRefreshDevices,
  onSelectDevice,
  onSelectChannelMode,
  onToggleConnect,
  onToggleMonitorMute,
  onToggleMetronome,
  onToggleRecord,
}) => {
  const meterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const latencySpanRef = useRef<HTMLSpanElement | null>(null);
  const clipTagRef = useRef<HTMLSpanElement | null>(null);
  const themeRef = useRef(theme);
  const channelModeRef = useRef(channelMode);
  const isConnectedRef = useRef(isConnected);
  const [suggestedChannel, setSuggestedChannel] = useState<'ch1' | 'ch2' | null>(null);

  useEffect(() => {
    themeRef.current = theme;
    channelModeRef.current = channelMode;
    isConnectedRef.current = isConnected;
  }, [theme, channelMode, isConnected]);

  // 60fps pure monochrome B&W VU meter + automatic Ch1/Ch2 mismatch check
  useEffect(() => {
    let rafId = 0;
    let frame = 0;

    const draw = () => {
      const tel = ampEngine.readTelemetry();
      const canvas = meterCanvasRef.current;

      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const isDark = themeRef.current === 'dark';
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = isDark ? '#050505' : '#ececec';
          ctx.fillRect(0, 0, w, h);

          const normIn = Math.max(0, Math.min(1, (tel.inputDb + 64) / 64));
          const normOut = Math.max(0, Math.min(1, (tel.outputDb + 64) / 64));

          const drawBar = (y: number, barH: number, norm: number) => {
            const segments = 18;
            const segW = (w - 4) / segments;
            const lit = Math.round(norm * segments);
            for (let i = 0; i < segments; i++) {
              if (i < lit) {
                ctx.fillStyle = isDark ? '#ffffff' : '#0a0a0a';
              } else {
                ctx.fillStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
              }
              ctx.fillRect(2 + i * segW, y, Math.max(1, segW - 1.5), barH);
            }
          };

          drawBar(2, 4, normIn);
          drawBar(8, 4, normOut);
        }
      }

      if (clipTagRef.current) {
        clipTagRef.current.className = tel.isClipping ? 'clip-tag show' : 'clip-tag';
      }

      frame++;
      if (frame % 20 === 0) {
        if (latencySpanRef.current) {
          if (ampEngine.isReady) {
            const latStr = tel.latencyMs > 0 ? `${tel.latencyMs.toFixed(0)}ms` : '<10ms';
            latencySpanRef.current.textContent = `${latStr} · ${(tel.sampleRate / 1000).toFixed(1)}k`;
          } else {
            latencySpanRef.current.textContent = 'En espera';
          }
        }

        if (!isConnectedRef.current || channelModeRef.current === 'mix') {
          setSuggestedChannel((cur) => (cur === null ? null : null));
        } else if (channelModeRef.current === 'ch2' && tel.ch1Db > -48 && tel.ch1Db > tel.ch2Db + 12) {
          setSuggestedChannel((cur) => (cur === 'ch1' ? 'ch1' : 'ch1'));
        } else if (channelModeRef.current === 'ch1' && tel.ch2Db > -48 && tel.ch2Db > tel.ch1Db + 12) {
          setSuggestedChannel((cur) => (cur === 'ch2' ? 'ch2' : 'ch2'));
        } else if (
          (channelModeRef.current === 'ch1' && tel.ch1Db > -48) ||
          (channelModeRef.current === 'ch2' && tel.ch2Db > -48)
        ) {
          setSuggestedChannel((cur) => (cur === null ? null : null));
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <header className="studio-header">
      {/* Row 1: Brand, 5 Single-Screen Workspaces & Quick Studio Controls */}
      <div className="header-row">
        <div className="header-group">
          <div className="brand-lockup">
            <div className="brand-mark" aria-hidden="true">
              <Guitar size={15} />
            </div>
            <h1 className="brand-title">FRETLAB</h1>
          </div>

          <nav className="studio-nav" aria-label="Vistas del estudio">
            <button
              id="nav-tab-amp"
              type="button"
              className={`nav-tab ${activeTab === 'amp' ? 'active' : ''}`}
              onClick={() => onSelectTab('amp')}
            >
              <Sliders size={13} />
              <span>Amplificador</span>
            </button>
            <button
              id="nav-tab-practice"
              type="button"
              className={`nav-tab ${activeTab === 'practice' ? 'active' : ''}`}
              onClick={() => onSelectTab('practice')}
            >
              <GraduationCap size={13} />
              <span>Púa &amp; Ejercicios</span>
            </button>
            <button
              id="nav-tab-jam"
              type="button"
              className={`nav-tab ${activeTab === 'jam' ? 'active' : ''}`}
              onClick={() => onSelectTab('jam')}
            >
              <Disc3 size={13} />
              <span>Jam Looper</span>
            </button>
            <button
              id="nav-tab-tabs"
              type="button"
              className={`nav-tab ${activeTab === 'tabs' ? 'active' : ''}`}
              onClick={() => onSelectTab('tabs')}
            >
              <FileMusic size={13} />
              <span>Tablaturas</span>
            </button>
            <button
              id="nav-tab-audit"
              type="button"
              className={`nav-tab ${activeTab === 'audit' ? 'active' : ''}`}
              onClick={() => onSelectTab('audit')}
            >
              <ShieldCheck size={13} />
              <span>Auditoría</span>
              {auditRecommendationCount > 0 && <span className="nav-badge">{auditRecommendationCount}</span>}
            </button>
          </nav>
        </div>

        <div className="header-group">
          <button
            id="btn-open-guide"
            type="button"
            className={`btn btn-xs ${guideOpen ? 'btn-inv' : 'btn-ghost'}`}
            onClick={onToggleGuide}
            title="Guía rápida de Acordes y Escalas con sonido (Tecla G)"
          >
            <BookOpen size={12} />
            <span>Acordes</span>
          </button>

          <button
            id="btn-open-tuner"
            type="button"
            className={`btn btn-xs ${tunerOpen ? 'btn-inv' : ''}`}
            onClick={onToggleTuner}
            title="Afinador guiado de precisión (Tecla T)"
          >
            <Gauge size={12} />
            <span>Afinador</span>
          </button>

          <button
            id="btn-quick-metronome"
            type="button"
            className={`btn btn-xs ${metronomeRunning ? 'btn-inv' : 'btn-ghost'}`}
            onClick={onToggleMetronome}
            title="Metrónomo rápido (Tecla M)"
          >
            <Timer size={12} />
            <span>{metronomeRunning ? 'Click ON' : 'Click'}</span>
          </button>

          <button
            id="btn-record-take"
            type="button"
            className={`btn btn-xs ${isRecording ? 'btn-inv' : ''}`}
            onClick={onToggleRecord}
            title="Grabar toma estéreo WAV sin pérdida (Tecla R)"
          >
            {isRecording ? <Square size={10} fill="currentColor" /> : <Circle size={10} fill="currentColor" />}
            <span>{isRecording ? 'Detener' : 'WAV'}</span>
          </button>

          {takes.length > 0 && (
            <a
              href={takes[0].url}
              download={`${takes[0].name.replace(/\s+/g, '_')}.wav`}
              className="btn btn-xs btn-ghost"
              title={`Descargar ${takes[0].name}`}
            >
              <Download size={12} />
            </a>
          )}

          <button
            id="btn-toggle-theme"
            type="button"
            className="btn btn-xs"
            onClick={onToggleTheme}
            title="Cambiar entre Modo Oscuro y Modo Claro (Tecla D)"
          >
            {theme === 'dark' ? <Sun size={12} /> : <Moon size={12} />}
            <span>{theme === 'dark' ? 'Claro' : 'Oscuro'}</span>
          </button>

          <button
            id="btn-shortcuts-help"
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={onToggleShortcuts}
            title="Ver atajos de teclado (Tecla ?)"
            aria-label="Atajos de teclado"
          >
            <Keyboard size={13} />
          </button>
        </div>
      </div>

      {/* Row 2: Behringer Interface, Channel Routing, Session Timer, Monochrome Meter & Active Rig Readout */}
      <div className="header-row">
        <div className="header-group">
          <button
            id="btn-connect-guitar"
            type="button"
            className={`btn btn-xs ${isConnected ? 'btn-inv' : ''}`}
            disabled={isConnecting}
            onClick={onToggleConnect}
          >
            {isConnected ? <PlugZap size={12} /> : <Plug size={12} />}
            <span>{isConnecting ? 'Conectando...' : isConnected ? 'Behringer ON' : 'Conectar guitarra'}</span>
          </button>

          <select
            id="select-audio-device"
            className="io-select"
            value={selectedDeviceId}
            onChange={(e) => onSelectDevice(e.target.value)}
            aria-label="Interfaz de audio de entrada"
          >
            <option value="">Entrada predeterminada Mac</option>
            {devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.isBehringerOrInterface ? '★ ' : ''}
                {d.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={onRefreshDevices}
            title="Refrescar interfaces USB"
            aria-label="Refrescar interfaces USB"
          >
            <RefreshCw size={11} />
          </button>

          <div className="segmented" role="group" aria-label="Canal de entrada Behringer">
            <button type="button" className={channelMode === 'mix' ? 'active' : ''} onClick={() => onSelectChannelMode('mix')}>
              Mezcla
            </button>
            <button type="button" className={channelMode === 'ch1' ? 'active' : ''} onClick={() => onSelectChannelMode('ch1')}>
              Ch 1
            </button>
            <button
              type="button"
              className={channelMode === 'ch2' ? 'active' : ''}
              onClick={() => onSelectChannelMode('ch2')}
              title="Canal 2 (Entrada INST 2 en Behringer UM2/UMC22)"
            >
              Ch 2 · Inst
            </button>
          </div>
        </div>

        <div className="header-group">
          {/* Discreet 15-min Daily Session Timer Pill */}
          {(() => {
            const goalSec = Math.max(60, dailyGoalMin * 60);
            const pct = Math.min(100, Math.round((dailyPracticeSec / goalSec) * 100));
            const goalDone = dailyPracticeSec >= goalSec;
            return (
              <button
                id="btn-session-timer"
                type="button"
                className={`session-timer-pill ${goalDone ? 'goal-done' : ''}`}
                onClick={onToggleSessionTimer}
                title={
                  goalDone
                    ? `¡Meta diaria de ${dailyGoalMin} min alcanzada! Clic para pausar/reanudar contador.`
                    : `Tiempo tocado hoy (meta ${dailyGoalMin} min). Se activa automático al practicar o clic para iniciar/pausar.`
                }
              >
                {goalDone ? <Check size={11} /> : <Clock size={11} />}
                {sessionTimerRunning && !goalDone && <span className="led on live-breath" style={{ width: 5, height: 5 }} />}
                <span>
                  {formatSessionTime(dailyPracticeSec)}/{dailyGoalMin}m
                </span>
                <span className="session-timer-bar" style={{ width: `${pct}%` }} />
              </button>
            );
          })()}

          <span className="mono" style={{ maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <strong style={{ color: 'var(--fg-primary)' }}>{activePresetName}</strong> · {activeTuningLabel}
          </span>

          <div className="meter-box" title="Arriba: Entrada guitarra (Pre-FX) · Abajo: Salida que escuchas (Post-FX)">
            <span className={`led ${isConnected ? 'on live-breath' : ''}`} />
            <canvas ref={meterCanvasRef} width={86} height={12} className="meter-canvas" />
            <span ref={clipTagRef} className="clip-tag">
              CLIP
            </span>
            <span ref={latencySpanRef} className="mono">
              En espera
            </span>
          </div>

          <button
            id="btn-monitor-mute"
            type="button"
            className={`btn btn-xs ${monitorMuted ? 'btn-inv' : 'btn-ghost'}`}
            onClick={onToggleMonitorMute}
            title="Silencia el monitoreo web si usas Direct Monitor físico en tu Behringer"
          >
            {monitorMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
            <span>{monitorMuted ? 'Mute Web' : 'Monitoreo'}</span>
          </button>
        </div>
      </div>

      {connectError && (
        <div
          style={{
            padding: '4px 12px',
            borderTop: '1px solid var(--border-strong)',
            background: 'var(--inv-bg)',
            color: 'var(--inv-fg)',
            fontSize: 11.5,
            fontWeight: 600,
          }}
        >
          {connectError}
        </div>
      )}

      {!connectError && isConnected && inputDiagnostics?.hasBrowserProcessing && (
        <div
          role="status"
          style={{
            padding: '4px 12px',
            borderTop: '1px solid var(--border-strong)',
            background: 'var(--bg-inset)',
            color: 'var(--fg-primary)',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          Aviso de audio: el navegador mantuvo activo{' '}
          {[
            inputDiagnostics.echoCancellation ? 'Cancelación de eco' : null,
            inputDiagnostics.noiseSuppression ? 'Supresión de ruido' : null,
            inputDiagnostics.autoGainControl ? 'Control automático de ganancia' : null,
          ]
            .filter(Boolean)
            .join(' / ')}
          . En Mac cambia también el ícono naranja de micrófono a modo «Estándar» (no «Aislamiento de voz») para que no
          corte las cuerdas al vibrar.
        </div>
      )}
      {!connectError && isConnected && suggestedChannel && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '4px 12px',
            borderTop: '1px solid var(--border-strong)',
            background: 'var(--bg-inset)',
            color: 'var(--fg-primary)',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          <span>
            Detectamos señal de guitarra en{' '}
            <strong>{suggestedChannel === 'ch1' ? 'Entrada 1 (Ch 1)' : 'Entrada 2 (Ch 2 · Inst)'}</strong>, pero tienes
            seleccionado <strong>{channelMode === 'ch1' ? 'Ch 1' : 'Ch 2 · Inst'}</strong>.
          </span>
          <button
            type="button"
            className="btn btn-xs btn-inv"
            onClick={() => {
              onSelectChannelMode(suggestedChannel);
              setSuggestedChannel(null);
            }}
          >
            Cambiar a {suggestedChannel === 'ch1' ? 'Ch 1' : 'Ch 2 · Inst'}
          </button>
        </div>
      )}
    </header>
  );
};
