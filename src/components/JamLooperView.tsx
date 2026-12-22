import React, { useEffect, useRef, useState } from 'react';
import {
  Circle,
  Disc3,
  Download,
  Layers,
  Play,
  Sliders,
  Square,
  Trash2,
  Undo2,
  Volume2,
} from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import {
  guitarLooper,
  type LooperBarLength,
  type LooperSnapshot,
  type LooperState,
} from '../audio/guitarLooper';
import { JAM_TRACKS, jamEngine, type JamTickState, type JamTrackDefinition } from '../audio/jamEngine';
import { getTuningById } from '../audio/musicTheory';
import { FretboardSvg } from './FretboardSvg';
import type { StudioTheme } from './StudioTopBar';

interface JamLooperViewProps {
  theme: StudioTheme;
  noiseFloorDb: number;
  tuningId: string;
  onApplyRecommendedRig: (presetId: string, tuningId: string) => void;
}

const BAR_LENGTH_OPTIONS: { value: LooperBarLength; label: string }[] = [
  { value: 0, label: 'Libre' },
  { value: 2, label: '2c' },
  { value: 4, label: '4c' },
  { value: 8, label: '8c' },
];

const LOOPER_STATE_LABEL: Record<LooperState, string> = {
  empty: 'Listo',
  recording: '● Grabando',
  playing: '▶ En Loop',
  overdubbing: '● Overdub',
  stopped: 'En pausa',
};

export const JamLooperView: React.FC<JamLooperViewProps> = ({
  theme,
  noiseFloorDb,
  tuningId,
  onApplyRecommendedRig,
}) => {
  const [selectedId, setSelectedId] = useState(JAM_TRACKS[0].id);
  const track: JamTrackDefinition = JAM_TRACKS.find((t) => t.id === selectedId) ?? JAM_TRACKS[0];

  // Jam Backing Track State
  const [isPlaying, setIsPlaying] = useState(false);
  const [bpm, setBpm] = useState(track.defaultBpm);
  const [drumVol, setDrumVol] = useState(65);
  const [bassVol, setBassVol] = useState(60);
  const [tick, setTick] = useState<JamTickState>({
    barIndex: 0,
    beat: 0,
    chord: track.bars[0].chord,
  });
  const [liveMidi, setLiveMidi] = useState(0);

  // Ditto-style Real Guitar Looper State
  const [loopBars, setLoopBars] = useState<LooperBarLength>(4);
  const [loopVol, setLoopVol] = useState(85);
  const [looperSnap, setLooperSnap] = useState<LooperSnapshot>(() => guitarLooper.getSnapshot());
  const [looperError, setLooperError] = useState<string | null>(null);

  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef(theme);
  const exportUrlRef = useRef<string | null>(null);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  const selectTrack = (next: JamTrackDefinition) => {
    jamEngine.stop();
    setIsPlaying(false);
    setSelectedId(next.id);
    setBpm(next.defaultBpm);
    setTick({ barIndex: 0, beat: 0, chord: next.bars[0].chord });
  };

  const togglePlay = async () => {
    if (isPlaying) {
      jamEngine.stop();
      setIsPlaying(false);
      return;
    }
    jamEngine.setTrack(track);
    jamEngine.setBpm(bpm);
    jamEngine.setVolumes(drumVol / 100, bassVol / 100);
    setIsPlaying(true);
    await jamEngine.start((nextTick) => setTick(nextTick));
  };

  useEffect(() => {
    jamEngine.setBpm(bpm);
  }, [bpm]);

  useEffect(() => {
    jamEngine.setVolumes(drumVol / 100, bassVol / 100);
  }, [drumVol, bassVol]);

  useEffect(() => {
    guitarLooper.setVolume(loopVol / 100);
  }, [loopVol]);

  useEffect(() => {
    guitarLooper.subscribe(() => {
      setLooperSnap(guitarLooper.getSnapshot());
    });
    return () => {
      guitarLooper.subscribe(null);
      const cur = guitarLooper.getSnapshot();
      if (cur.state === 'playing') {
        guitarLooper.togglePlayStop();
      } else if (cur.state === 'recording' || cur.state === 'overdubbing') {
        guitarLooper.clear();
      }
      if (exportUrlRef.current) {
        URL.revokeObjectURL(exportUrlRef.current);
        exportUrlRef.current = null;
      }
      jamEngine.stop();
    };
  }, []);

  useEffect(() => {
    const handler = () => {
      if (jamEngine.isRunning) {
        jamEngine.stop();
        setIsPlaying(false);
      } else {
        jamEngine.setTrack(track);
        jamEngine.setBpm(bpm);
        jamEngine.setVolumes(drumVol / 100, bassVol / 100);
        setIsPlaying(true);
        void jamEngine.start((nextTick) => setTick(nextTick));
      }
    };
    window.addEventListener('fretlab:toggle-play', handler);
    return () => window.removeEventListener('fretlab:toggle-play', handler);
  }, [track, bpm, drumVol, bassVol]);

  // 60fps Monochrome Looper Waveform + Live Playhead Renderer
  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const canvas = waveCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const isDark = themeRef.current === 'dark';
          const w = canvas.width;
          const h = canvas.height;
          const midY = h / 2;
          const snap = guitarLooper.getSnapshot();

          ctx.fillStyle = isDark ? '#111111' : '#ffffff';
          ctx.fillRect(0, 0, w, h);

          // Center hairline
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, midY);
          ctx.lineTo(w, midY);
          ctx.stroke();

          if (snap.state === 'empty') {
            ctx.fillStyle = isDark ? 'rgba(255,255,255,0.44)' : 'rgba(0,0,0,0.46)';
            ctx.font = '500 11px JetBrains Mono, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(
              'Pulsa "Grabar Loop" para capturar tu guitarra post-ampli y crear capas (Overdub)',
              w / 2,
              midY,
            );
          } else if (snap.state === 'recording') {
            // Sweeping monochrome capture progress bar
            const fillW = Math.max(4, snap.progress * w);
            ctx.fillStyle = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)';
            ctx.fillRect(0, 0, fillW, h);

            // Live input waveform overlay while capturing
            const tel = ampEngine.readTelemetry();
            const wave = tel.waveform;
            ctx.strokeStyle = isDark ? '#ffffff' : '#0a0a0a';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            const stride = Math.max(1, Math.floor(wave.length / w));
            for (let x = 0; x < w; x++) {
              const sample = wave[Math.min(wave.length - 1, x * stride)] ?? 0;
              const y = midY + sample * (h * 0.42);
              if (x === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();

            // Record head bar
            ctx.fillStyle = isDark ? '#ffffff' : '#0a0a0a';
            ctx.fillRect(Math.min(w - 2, fillW), 0, 2, h);
          } else {
            // Render recorded loop peak bars
            const peaks = snap.waveformPeaks;
            const bins = peaks.length;
            const barW = w / bins;
            const playX = snap.progress * w;

            for (let i = 0; i < bins; i++) {
              const x = i * barW;
              const amp = Math.max(0.05, peaks[i]);
              const barH = amp * (h * 0.84);
              const passed = snap.state === 'playing' || snap.state === 'overdubbing' ? x <= playX : false;
              ctx.fillStyle = passed
                ? isDark
                  ? '#ffffff'
                  : '#0a0a0a'
                : isDark
                  ? 'rgba(255,255,255,0.34)'
                  : 'rgba(0,0,0,0.28)';
              ctx.fillRect(x + 0.8, midY - barH / 2, Math.max(1.5, barW - 1.6), barH);
            }

            // Moving playhead line
            if (snap.state === 'playing' || snap.state === 'overdubbing') {
              ctx.fillStyle = isDark ? '#ffffff' : '#0a0a0a';
              ctx.fillRect(Math.max(0, Math.min(w - 2, playX)), 0, 2, h);
            }

            // Dashed top border during Overdub so state is crystal clear in B&W
            if (snap.state === 'overdubbing') {
              ctx.strokeStyle = isDark ? '#ffffff' : '#0a0a0a';
              ctx.setLineDash([5, 4]);
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(0, 2);
              ctx.lineTo(w, 2);
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Live played guitar note over the Jam scale map
  useEffect(() => {
    const tuning = getTuningById(tuningId);
    let rafId = 0;
    let lastTs = 0;
    const loop = (ts: number) => {
      if (ts - lastTs > 85) {
        lastTs = ts;
        const r = ampEngine.readPitch(tuning, noiseFloorDb);
        if (r && r.hasSignal && r.nearestMidi > 0 && r.clarity >= 0.65) {
          setLiveMidi(r.nearestMidi);
        } else {
          setLiveMidi(0);
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [tuningId, noiseFloorDb]);

  const handlePrimaryPedal = async () => {
    setLooperError(null);
    const curState = guitarLooper.getSnapshot().state;
    if (curState === 'empty') {
      const ok = await guitarLooper.startRecording(loopBars, bpm);
      if (!ok) {
        setLooperError('El motor de audio no pudo abrir el looper. Intenta de nuevo.');
      }
      return;
    }
    if (curState === 'recording') {
      guitarLooper.finishInitialRecording();
      return;
    }
    if (curState === 'overdubbing') {
      guitarLooper.commitOverdub();
      return;
    }
    await guitarLooper.toggleOverdub();
  };

  const handleExportLoopWav = () => {
    const url = guitarLooper.exportWavUrl();
    if (!url) return;
    if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
    exportUrlRef.current = url;
    const link = document.createElement('a');
    link.href = url;
    link.download = `fretlab_loop_${track.id}_${bpm}bpm.wav`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const primaryPedalLabel =
    looperSnap.state === 'empty'
      ? 'Grabar Loop'
      : looperSnap.state === 'recording'
        ? 'Cerrar Loop'
        : looperSnap.state === 'overdubbing'
          ? 'Guardar Capa'
          : 'Overdub (+1)';

  const currentRootPc = ((track.bars[tick.barIndex % track.bars.length].rootMidi % 12) + 12) % 12;

  return (
    <div className="view-grid-split">
      {/* Left: Jam Track Selector */}
      <aside className="panel panel-flex" aria-label="Bases de Jam Blues y Nu Metal">
        <div className="panel-head">
          <h2 className="panel-title">
            <Disc3 size={14} /> Bases de Jam
          </h2>
          <span className="mono">{JAM_TRACKS.length} grooves</span>
        </div>

        <div className="scroll-list">
          {JAM_TRACKS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`list-card ${item.id === track.id ? 'active' : ''}`}
              onClick={() => selectTrack(item)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="mono">{item.bank.toUpperCase()}</span>
                <span className="mono">{item.defaultBpm} BPM</span>
              </div>
              <div className="list-title">{item.title}</div>
              <div className="list-sub">
                {item.keyLabel} · {getTuningById(item.tuningId).shortName}
              </div>
            </button>
          ))}
        </div>

        <button
          id="btn-jam-apply-rig"
          type="button"
          className="btn"
          style={{ marginTop: 8, width: '100%' }}
          onClick={() => onApplyRecommendedRig(track.recommendedPresetId, track.tuningId)}
        >
          <Sliders size={12} /> Cargar tono y afinación del Jam
        </button>
      </aside>

      {/* Right: Jam Backing + Ditto Real Guitar Looper + Improvisation Scale Map */}
      <section className="panel panel-flex" style={{ gap: 8 }} aria-label="Reproductor de Jam, Pedal Looper y escala">
        {/* Header Row */}
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div style={{ minWidth: 0 }}>
            <h2 className="panel-title">{track.title}</h2>
            <div className="mono">{track.scaleName}</div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }} aria-label="Pulso">
              {[0, 1, 2, 3].map((b) => (
                <span key={b} className={`led ${isPlaying && tick.beat === b ? 'on' : ''}`} />
              ))}
            </div>
            <button
              id="btn-jam-play"
              type="button"
              className={`btn btn-xs ${isPlaying ? 'btn-inv' : ''}`}
              onClick={() => void togglePlay()}
            >
              {isPlaying ? <Square size={10} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
              <span>{isPlaying ? 'Detener Jam [Espacio]' : 'Iniciar Jam [Espacio]'}</span>
            </button>
          </div>
        </div>

        {/* Jam Transport Sliders Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '5px 10px',
            background: 'var(--bg-inset)',
            borderRadius: 'var(--r-md)',
            flexWrap: 'wrap',
          }}
        >
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="mono-strong">BPM {bpm}</span>
            <input
              type="range"
              className="bw-slider"
              min={52}
              max={165}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              style={{ width: 96 }}
            />
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="mono">Batería {drumVol}%</span>
            <input
              type="range"
              className="bw-slider"
              min={0}
              max={100}
              value={drumVol}
              onChange={(e) => setDrumVol(Number(e.target.value))}
              style={{ width: 78 }}
            />
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="mono">Bajo {bassVol}%</span>
            <input
              type="range"
              className="bw-slider"
              min={0}
              max={100}
              value={bassVol}
              onChange={(e) => setBassVol(Number(e.target.value))}
              style={{ width: 78 }}
            />
          </label>

          <span className="verdict-pill correct">
            COMPÁS {tick.barIndex + 1}/{track.bars.length} · {tick.chord}
          </span>
        </div>

        {/* Live Bar / Chord Progression Grid (6 cols = 2 clean rows for 12-bar Blues) */}
        <div className="jam-bars-grid">
          {track.bars.map((bar, idx) => (
            <div key={idx} className={`jam-bar-cell ${isPlaying && tick.barIndex === idx ? 'active' : ''}`}>
              <span className="mono">#{idx + 1}</span>
              <span className="jam-chord-name">{bar.chord}</span>
            </div>
          ))}
        </div>

        {/* Ditto-style Real Guitar Looper Pedal */}
        <div className="looper-pedal-box" aria-label="Pedal Looper de guitarra real">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="section-kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Layers size={11} /> Pedal Looper (Tu Guitarra)
              </span>
              <span
                id="looper-state-badge"
                className={`verdict-pill ${looperSnap.state === 'recording' || looperSnap.state === 'overdubbing' ? 'correct' : 'close'}`}
              >
                {LOOPER_STATE_LABEL[looperSnap.state]}
              </span>
              {looperSnap.layerCount > 0 && (
                <span className="mono">
                  {looperSnap.layerCount} {looperSnap.layerCount === 1 ? 'capa' : 'capas'} ·{' '}
                  {looperSnap.durationSec.toFixed(1)}s
                </span>
              )}
              {looperError && <span className="mono-strong">{looperError}</span>}
            </div>

            <div className="segmented" role="group" aria-label="Duración del loop en compases">
              {BAR_LENGTH_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={looperSnap.state !== 'empty'}
                  className={loopBars === opt.value ? 'active' : ''}
                  onClick={() => setLoopBars(opt.value)}
                  title={opt.value === 0 ? 'Duración libre (cierras manual)' : `Cuantizado a ${opt.value} compases a ${bpm} BPM`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <canvas ref={waveCanvasRef} width={760} height={42} className="looper-wave-canvas" />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                id="btn-looper-record"
                type="button"
                className={`btn btn-xs ${looperSnap.state === 'recording' || looperSnap.state === 'overdubbing' ? 'btn-inv' : ''}`}
                onClick={() => void handlePrimaryPedal()}
              >
                <Circle
                  size={10}
                  fill={looperSnap.state === 'recording' || looperSnap.state === 'overdubbing' ? 'currentColor' : 'none'}
                />
                <span>{primaryPedalLabel}</span>
              </button>

              <button
                id="btn-looper-play"
                type="button"
                className={`btn btn-xs ${looperSnap.state === 'playing' ? 'btn-inv' : 'btn-ghost'}`}
                disabled={looperSnap.state === 'empty'}
                onClick={() => guitarLooper.togglePlayStop()}
              >
                {looperSnap.state === 'playing' ? <Square size={10} fill="currentColor" /> : <Play size={10} fill="currentColor" />}
                <span>{looperSnap.state === 'playing' ? 'Pausar' : 'Reproducir'}</span>
              </button>

              <button
                id="btn-looper-undo"
                type="button"
                className="btn btn-xs btn-ghost"
                disabled={!looperSnap.hasUndo && looperSnap.state !== 'overdubbing'}
                onClick={() => guitarLooper.undoLastLayer()}
                title="Deshacer última capa grabada"
              >
                <Undo2 size={11} /> Undo
              </button>

              <button
                id="btn-looper-clear"
                type="button"
                className="btn btn-xs btn-ghost"
                disabled={looperSnap.state === 'empty'}
                onClick={() => guitarLooper.clear()}
                title="Borrar loop por completo"
              >
                <Trash2 size={11} /> Limpiar
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} title={`Volumen del Loop: ${loopVol}%`}>
                <Volume2 size={11} />
                <span className="mono">{loopVol}%</span>
                <input
                  type="range"
                  className="bw-slider"
                  min={0}
                  max={120}
                  value={loopVol}
                  onChange={(e) => setLoopVol(Number(e.target.value))}
                  aria-label="Volumen del loop de guitarra"
                  style={{ width: 64 }}
                />
              </label>

              <button
                id="btn-looper-export"
                type="button"
                className="btn btn-xs btn-ghost"
                disabled={looperSnap.layerCount === 0}
                onClick={handleExportLoopWav}
                title="Descargar tu loop de guitarra en WAV estéreo"
              >
                <Download size={11} /> WAV
              </button>
            </div>
          </div>
        </div>

        {/* Live Improvisation Scale Fretboard */}
        <div style={{ marginTop: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span className="section-kicker">
              Mapa de improvisación · R = Raíz actual · Clic en el mástil para probar notas (también entra al Looper)
            </span>
            <span className="mono">Afinación: {getTuningById(tuningId).shortName}</span>
          </div>
          <FretboardSvg
            compact
            tuningId={tuningId}
            scalePitchClasses={track.scalePitchClasses}
            rootPitchClass={currentRootPc}
            detectedMidi={liveMidi}
            interactive
            onPluckFret={(_s, _f, midi) => void ampEngine.playDemoNote(midi, 0.72, 1.5)}
          />
        </div>
      </section>
    </div>
  );
};
