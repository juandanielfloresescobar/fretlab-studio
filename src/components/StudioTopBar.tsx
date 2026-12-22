import React, { useEffect, useRef } from 'react';
import {
  Activity,
  Circle,
  Download,
  FileMusic,
  GraduationCap,
  Guitar,
  Headphones,
  Plug,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ampEngine, type AudioDeviceOption, type RecordedTake } from '../audio/ampEngine';
import type { InputChannelMode } from '../audio/presets';

export type StudioTab = 'amp' | 'practice' | 'tabs' | 'audit';

interface StudioTopBarProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  devices: AudioDeviceOption[];
  selectedDeviceId: string;
  channelMode: InputChannelMode;
  isConnected: boolean;
  isConnecting: boolean;
  connectError: string | null;
  monitorMuted: boolean;
  isRecording: boolean;
  takes: RecordedTake[];
  auditRecommendationCount: number;
  onRefreshDevices: () => void;
  onSelectDevice: (deviceId: string) => void;
  onSelectChannelMode: (mode: InputChannelMode) => void;
  onToggleConnect: () => void;
  onToggleMonitorMute: () => void;
  onToggleRecord: () => void;
}

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  activeTab,
  onSelectTab,
  devices,
  selectedDeviceId,
  channelMode,
  isConnected,
  isConnecting,
  connectError,
  monitorMuted,
  isRecording,
  takes,
  auditRecommendationCount,
  onRefreshDevices,
  onSelectDevice,
  onSelectChannelMode,
  onToggleConnect,
  onToggleMonitorMute,
  onToggleRecord,
}) => {
  const meterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const latencySpanRef = useRef<HTMLSpanElement | null>(null);
  const clipDotRef = useRef<HTMLSpanElement | null>(null);

  // 60fps zero-react-rerender VU meter + latency readout
  useEffect(() => {
    let rafId = 0;
    let peakHold = -100;
    let peakHoldFrames = 0;
    let frame = 0;

    const draw = () => {
      const tel = ampEngine.readTelemetry();
      const canvas = meterCanvasRef.current;

      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // Background track
          ctx.fillStyle = '#0c0e12';
          ctx.fillRect(0, 0, w, h);

          const normIn = Math.max(0, Math.min(1, (tel.inputDb + 64) / 64));
          const normOut = Math.max(0, Math.min(1, (tel.outputDb + 64) / 64));

          if (tel.inputDb > peakHold) {
            peakHold = tel.inputDb;
            peakHoldFrames = 24;
          } else if (peakHoldFrames > 0) {
            peakHoldFrames--;
          } else {
            peakHold = Math.max(-100, peakHold - 1.2);
          }

          // Top bar: Pre-FX Input (Behringer)
          const drawBar = (y: number, barH: number, norm: number) => {
            const segments = 22;
            const segW = (w - 4) / segments;
            const lit = Math.round(norm * segments);
            for (let i = 0; i < segments; i++) {
              if (i < lit) {
                ctx.fillStyle = i >= 19 ? '#ec5d5d' : i >= 14 ? '#e69536' : '#2fd08a';
              } else {
                ctx.fillStyle = 'rgba(255,255,255,0.08)';
              }
              ctx.fillRect(2 + i * segW, y, Math.max(1, segW - 1.5), barH);
            }
          };

          drawBar(2, 5, normIn);
          drawBar(9, 5, normOut);
        }
      }

      if (clipDotRef.current) {
        clipDotRef.current.className = tel.isClipping ? 'led-dot red' : isConnected ? 'led-dot green' : 'led-dot';
      }

      frame++;
      if (frame % 20 === 0 && latencySpanRef.current) {
        if (ampEngine.isReady) {
          const latStr = tel.latencyMs > 0 ? `${tel.latencyMs.toFixed(1)} ms` : '<10 ms';
          latencySpanRef.current.textContent = `${latStr} · ${(tel.sampleRate / 1000).toFixed(1)} kHz`;
        } else {
          latencySpanRef.current.textContent = 'Audio en espera';
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isConnected]);

  return (
    <header className="studio-topbar">
      <div className="studio-topbar-inner">
        <div className="studio-brand">
          <div className="brand-mark" aria-hidden="true">
            <Guitar size={19} />
          </div>
          <div>
            <h1 className="brand-title">FretLab Studio</h1>
            <div className="brand-sub">Ampli Web · Práctica Anti-Falsos-Errores · Tabs</div>
          </div>
        </div>

        <nav className="studio-nav" aria-label="Espacios de trabajo">
          <button
            id="nav-tab-amp"
            type="button"
            className={`nav-tab ${activeTab === 'amp' ? 'active' : ''}`}
            onClick={() => onSelectTab('amp')}
          >
            <Sliders size={15} />
            <span>Amplificador</span>
          </button>
          <button
            id="nav-tab-practice"
            type="button"
            className={`nav-tab ${activeTab === 'practice' ? 'active' : ''}`}
            onClick={() => onSelectTab('practice')}
          >
            <GraduationCap size={15} />
            <span>Ejercicios</span>
          </button>
          <button
            id="nav-tab-tabs"
            type="button"
            className={`nav-tab ${activeTab === 'tabs' ? 'active' : ''}`}
            onClick={() => onSelectTab('tabs')}
          >
            <FileMusic size={15} />
            <span>Tablaturas</span>
          </button>
          <button
            id="nav-tab-audit"
            type="button"
            className={`nav-tab ${activeTab === 'audit' ? 'active' : ''}`}
            onClick={() => onSelectTab('audit')}
          >
            <ShieldCheck size={15} />
            <span>Anti-Falsos-Errores</span>
            {auditRecommendationCount > 0 && <span className="nav-badge">{auditRecommendationCount}</span>}
          </button>
        </nav>

        <div className="io-group">
          <button
            id="btn-record-take"
            type="button"
            className={`btn btn-sm ${isRecording ? 'btn-danger' : ''}`}
            onClick={onToggleRecord}
            title="Grabar tu guitarra procesada por el ampli en formato WAV sin pérdida"
          >
            {isRecording ? <Square size={12} fill="currentColor" /> : <Circle size={12} fill="#ec5d5d" color="#ec5d5d" />}
            <span>{isRecording ? 'Detener toma' : 'Grabar WAV'}</span>
          </button>
          {takes.length > 0 && (
            <a
              href={takes[0].url}
              download={`${takes[0].name.replace(/\s+/g, '_')}.wav`}
              className="btn btn-sm btn-ghost"
              title={`Descargar última grabación: ${takes[0].name}`}
            >
              <Download size={13} />
              <span>{takes[0].name}</span>
            </a>
          )}
        </div>
      </div>

      {/* Persistent Behringer / Audio Interface IO Bar */}
      <div className="io-bar">
        <div className="io-bar-inner">
          <div className="io-group">
            <button
              id="btn-connect-guitar"
              type="button"
              className={`btn btn-sm ${isConnected ? 'btn-connected' : 'btn-primary'}`}
              disabled={isConnecting}
              onClick={onToggleConnect}
            >
              {isConnected ? <PlugZap size={14} /> : <Plug size={14} />}
              <span>{isConnecting ? 'Conectando...' : isConnected ? 'Guitarra conectada' : 'Conectar guitarra (Behringer)'}</span>
            </button>

            <select
              id="select-audio-device"
              className="io-select"
              value={selectedDeviceId}
              onChange={(e) => onSelectDevice(e.target.value)}
              aria-label="Interfaz de audio de entrada"
              title="Selecciona tu interfaz USB (Behringer UMC / UM2 / USB Audio Codec)"
            >
              <option value="">Entrada predeterminada del Mac</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.isBehringerOrInterface ? '★ ' : ''}
                  {d.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={onRefreshDevices}
              title="Actualizar lista de interfaces USB"
              aria-label="Actualizar interfaces de audio"
            >
              <RefreshCw size={13} />
            </button>

            <div className="segmented" role="group" aria-label="Canal de entrada Behringer">
              <button
                type="button"
                className={channelMode === 'mix' ? 'active' : ''}
                onClick={() => onSelectChannelMode('mix')}
                title="Mezcla ambos canales al centro en ambos auriculares"
              >
                Mezcla
              </button>
              <button
                type="button"
                className={channelMode === 'ch1' ? 'active' : ''}
                onClick={() => onSelectChannelMode('ch1')}
                title="Solo Canal 1 (Izquierda · Entrada 1)"
              >
                Ch 1
              </button>
              <button
                type="button"
                className={channelMode === 'ch2' ? 'active' : ''}
                onClick={() => onSelectChannelMode('ch2')}
                title="Solo Canal 2 (Derecha · Entrada INST 2 en Behringer UM2/UMC22)"
              >
                Ch 2 · Inst
              </button>
            </div>
          </div>

          <div className="io-group">
            <div className="meter-wrap" title="Arriba: entrada Pre-FX · Abajo: salida ampli">
              <span ref={clipDotRef} className="led-dot" />
              <canvas ref={meterCanvasRef} width={112} height={16} className="meter-canvas" />
              <Activity size={13} color="var(--text-muted)" />
              <span ref={latencySpanRef} className="mono-stat">
                Audio en espera
              </span>
            </div>

            <button
              id="btn-monitor-mute"
              type="button"
              className={`btn btn-sm ${monitorMuted ? 'btn-danger' : 'btn-ghost'}`}
              onClick={onToggleMonitorMute}
              title="Silencia el monitoreo web si activaste Direct Monitor en la interfaz Behringer"
            >
              {monitorMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              <span>{monitorMuted ? 'Monitor silenciado' : 'Auriculares ON'}</span>
            </button>

            <span className="mono-stat" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Headphones size={12} color="var(--amber)" /> Cable Mac
            </span>
          </div>
        </div>

        {connectError && (
          <div
            style={{
              maxWidth: 1440,
              margin: '0 auto',
              padding: '0 20px 8px',
              color: 'var(--crimson)',
              fontSize: 12.5,
            }}
          >
            {connectError}
          </div>
        )}
      </div>
    </header>
  );
};
