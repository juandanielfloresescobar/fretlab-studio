import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Download, Play, Save, Trash2 } from 'lucide-react';
import { ampEngine, type RecordedTake } from '../audio/ampEngine';
import type { CabinetType, ReverbType } from '../audio/cabinetIR';
import { BEGINNER_CHORDS, fretToMidi, getTuningById } from '../audio/musicTheory';
import {
  AMP_PRESETS,
  type AmpPreset,
  type AmpSettings,
  type DriveType,
  type PresetBank,
} from '../audio/presets';
import { ChromaticTuner } from './ChromaticTuner';
import { FretboardSvg } from './FretboardSvg';
import { RotaryKnob } from './RotaryKnob';
import type { StudioTheme } from './StudioTopBar';

interface AmpRackViewProps {
  theme: StudioTheme;
  activeBank: PresetBank;
  onSelectBank: (bank: PresetBank) => void;
  settings: AmpSettings;
  customPresets: AmpPreset[];
  noiseFloorDb: number;
  tuningId: string;
  takes: RecordedTake[];
  onTuningChange: (id: string) => void;
  onChangeSettings: (next: AmpSettings) => void;
  onApplyPreset: (preset: AmpPreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
}

const CABINET_OPTIONS: Array<{ id: CabinetType; label: string }> = [
  { id: 'blues-2x10', label: 'Blues 2x10' },
  { id: 'tweed-1x12', label: 'Tweed 1x12' },
  { id: 'british-2x12', label: 'British 2x12' },
  { id: 'recto-4x12', label: 'Recto 4x12 (Nu Metal)' },
  { id: 'modern-4x12', label: 'Modern 4x12' },
  { id: 'bypass', label: 'Bypass' },
];

const DRIVE_OPTIONS: Array<{ id: DriveType; label: string }> = [
  { id: 'clean', label: 'Limpio' },
  { id: 'tube', label: 'Tubo' },
  { id: 'crunch', label: 'Crunch' },
  { id: 'high-gain', label: 'High-Gain' },
  { id: 'nu-metal', label: 'Nu Metal' },
];

export const AmpRackView: React.FC<AmpRackViewProps> = ({
  theme,
  activeBank,
  onSelectBank,
  settings,
  customPresets,
  noiseFloorDb,
  tuningId,
  takes,
  onTuningChange,
  onChangeSettings,
  onApplyPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
}) => {
  const [showSaveBox, setShowSaveBox] = useState(false);
  const [savingName, setSavingName] = useState('');
  const [scopeMode, setScopeMode] = useState<'output' | 'input'>('output');
  const [liveMidi, setLiveMidi] = useState(0);
  const [liveNoteBadge, setLiveNoteBadge] = useState<string | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gateStatusRef = useRef<HTMLSpanElement | null>(null);
  const themeRef = useRef(theme);
  const scopeModeRef = useRef(scopeMode);
  const tuningIdRef = useRef(tuningId);
  const noiseFloorRef = useRef(noiseFloorDb);

  useEffect(() => {
    themeRef.current = theme;
    scopeModeRef.current = scopeMode;
    tuningIdRef.current = tuningId;
    noiseFloorRef.current = noiseFloorDb;
  }, [theme, scopeMode, tuningId, noiseFloorDb]);

  const patch = (partial: Partial<AmpSettings>) => {
    onChangeSettings({ ...settings, ...partial });
  };

  // Monochrome 60fps dual-trace oscilloscope (shows what you ACTUALLY hear + subtle Pre-FX reference) & live note readout
  useEffect(() => {
    let rafId = 0;
    let frame = 0;
    let lastMidi = 0;
    let lastSignalTs = 0;

    const renderScope = (ts: number) => {
      const tel = ampEngine.readTelemetry();
      const canvas = scopeCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const isDark = themeRef.current === 'dark';
          const w = canvas.width;
          const h = canvas.height;
          const primaryBuf = scopeModeRef.current === 'output' ? tel.outputWaveform : tel.waveform;
          const secondaryBuf = scopeModeRef.current === 'output' ? tel.waveform : tel.outputWaveform;

          ctx.fillStyle = isDark ? '#050505' : '#ececec';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          // Faint secondary ghost trace so you can immediately compare raw input vs audible amp output
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.2)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          const sliceSec = w / secondaryBuf.length;
          for (let i = 0; i < secondaryBuf.length; i++) {
            const x = i * sliceSec;
            const y = h / 2 - secondaryBuf[i] * (h * 0.44);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();

          // Crisp primary waveform
          ctx.strokeStyle = isDark ? '#ffffff' : '#0a0a0a';
          ctx.lineWidth = tel.isClipping ? 2.4 : 1.65;
          ctx.beginPath();
          const slice = w / primaryBuf.length;
          for (let i = 0; i < primaryBuf.length; i++) {
            const x = i * slice;
            const y = h / 2 - primaryBuf[i] * (h * 0.44);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      frame++;
      if (frame % 6 === 0) {
        if (gateStatusRef.current) {
          const lrTag =
            tel.outputDb > -65
              ? Math.abs(tel.outputLeftDb - tel.outputRightDb) <= 1.5
                ? ' · L=R'
                : ` · L${Math.round(tel.outputLeftDb)}/R${Math.round(tel.outputRightDb)}`
              : '';
          gateStatusRef.current.textContent = tel.monitorMuted
            ? 'MUTE WEB'
            : tel.gateEnabled
              ? `${tel.gateOpen ? 'GATE ABIERTA' : 'GATE CERRADA'}${lrTag}`
              : `SUSTAIN LIBRE${lrTag}`;
        }

        const reading = ampEngine.readPitch(getTuningById(tuningIdRef.current), noiseFloorRef.current);
        if (reading && reading.hasSignal && reading.nearestMidi > 0 && reading.clarity >= 0.58) {
          lastSignalTs = ts;
          if (reading.nearestMidi !== lastMidi) {
            lastMidi = reading.nearestMidi;
            setLiveMidi(reading.nearestMidi);
            setLiveNoteBadge(`${reading.noteNameEs} (${reading.noteName}${reading.octave}) · ${Math.round(reading.frequency)} Hz`);
          }
        } else if (lastMidi !== 0 && ts - lastSignalTs > 260) {
          lastMidi = 0;
          setLiveMidi(0);
          setLiveNoteBadge(null);
        }
      }

      rafId = requestAnimationFrame(renderScope);
    };
    rafId = requestAnimationFrame(renderScope);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const visiblePresets =
    activeBank === 'Personal'
      ? customPresets
      : AMP_PRESETS.filter((p) => p.bank === activeBank);

  const handlePluckChord = (chordKey: keyof typeof BEGINNER_CHORDS) => {
    const ch = BEGINNER_CHORDS[chordKey];
    const tuning = getTuningById(tuningId);
    const midis: number[] = [];
    ch.frets.forEach((fret, idx) => {
      if (fret !== null) {
        midis.push(fretToMidi(6 - idx, fret, tuning));
      }
    });
    void ampEngine.playDemoChord(midis, 0.72, 1.9);
  };

  return (
    <div className="view-grid-amp">
      {/* Left Main Amp Column: Presets + Amp Head + 5 Stompboxes + Test Fretboard */}
      <div className="col-stack">
        {/* Preset Banks (Blues [1–5] · Nu Metal [6–0] · Personal) */}
        <section className="panel" aria-label="Bancos de presets Blues y Nu Metal">
          <div className="panel-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 className="panel-title">Presets</h2>
              <div className="segmented" role="group" aria-label="Banco de sonido">
                <button
                  id="bank-blues"
                  type="button"
                  className={activeBank === 'Blues' ? 'active' : ''}
                  onClick={() => onSelectBank('Blues')}
                >
                  Blues [1–5]
                </button>
                <button
                  id="bank-numetal"
                  type="button"
                  className={activeBank === 'Nu Metal' ? 'active' : ''}
                  onClick={() => onSelectBank('Nu Metal')}
                >
                  Nu Metal [6–0]
                </button>
                <button
                  id="bank-personal"
                  type="button"
                  className={activeBank === 'Personal' ? 'active' : ''}
                  onClick={() => onSelectBank('Personal')}
                >
                  Mis Tonos ({customPresets.length})
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {showSaveBox ? (
                <>
                  <input
                    className="field-input"
                    style={{ width: 148, height: 24 }}
                    placeholder="Nombre del tono..."
                    value={savingName}
                    onChange={(e) => setSavingName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && savingName.trim()) {
                        onSaveCustomPreset(savingName);
                        setSavingName('');
                        setShowSaveBox(false);
                        onSelectBank('Personal');
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-xs btn-inv"
                    onClick={() => {
                      if (!savingName.trim()) return;
                      onSaveCustomPreset(savingName);
                      setSavingName('');
                      setShowSaveBox(false);
                      onSelectBank('Personal');
                    }}
                  >
                    <Save size={11} /> Guardar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-xs btn-ghost"
                  onClick={() => setShowSaveBox(true)}
                >
                  <BookmarkPlus size={12} /> Guardar tono
                </button>
              )}
            </div>
          </div>

          {visiblePresets.length === 0 ? (
            <div className="mono" style={{ padding: '10px 4px' }}>
              Aún no guardaste tonos propios. Ajusta las perillas y pulsa "Guardar tono".
            </div>
          ) : (
            <div className="preset-grid">
              {visiblePresets.map((preset) => {
                const isActive = settings.presetId === preset.id;
                const isCustom = preset.bank === 'Personal';
                return (
                  <div key={preset.id} style={{ position: 'relative', minWidth: 0 }}>
                    <button
                      type="button"
                      className={`preset-btn ${isActive ? 'active' : ''}`}
                      title={preset.description}
                      onClick={() => onApplyPreset(preset)}
                    >
                      <div className="preset-meta">
                        <span>{preset.bank}</span>
                        <span>{preset.shortcut ? `[${preset.shortcut}]` : '★'}</span>
                      </div>
                      <div className="preset-name">{preset.name}</div>
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomPreset(preset.id)}
                        aria-label={`Eliminar ${preset.name}`}
                        style={{
                          position: 'absolute',
                          top: 4,
                          right: 4,
                          border: 'none',
                          background: 'transparent',
                          color: isActive ? 'var(--inv-fg)' : 'var(--fg-muted)',
                          padding: 2,
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Amp Head + Knobs */}
        <section className="panel" aria-label="Cabezal de amplificador">
          <div className="amp-faceplate">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button
                  id="btn-toggle-drive"
                  type="button"
                  className="pedal-toggle"
                  onClick={() => patch({ driveEnabled: !settings.driveEnabled })}
                >
                  <span className={`led ${settings.driveEnabled ? 'on' : ''}`} />
                  <span>CANAL</span>
                </button>
                <div className="segmented" role="group" aria-label="Tipo de saturación">
                  {DRIVE_OPTIONS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={settings.driveType === d.id ? 'active' : ''}
                      onClick={() => patch({ driveType: d.id, driveEnabled: d.id !== 'clean' })}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <button
                  id="btn-tight-cut"
                  type="button"
                  className={`btn btn-xs ${settings.tightLowCut ? 'btn-inv' : 'btn-ghost'}`}
                  onClick={() => patch({ tightLowCut: !settings.tightLowCut })}
                  title="Pre-filtro 145 Hz para mantener graves apretados en Palm Mute (Drop D / Drop C)"
                >
                  TIGHT CUT
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="section-kicker">IR:</span>
                <select
                  id="select-cabinet-ir"
                  className="io-select"
                  value={settings.cabinet}
                  onChange={(e) => patch({ cabinet: e.target.value as CabinetType })}
                >
                  {CABINET_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="knobs-row">
              <RotaryKnob
                id="knob-input"
                label="Entrada"
                value={settings.inputGain}
                min={0.2}
                max={3.5}
                step={0.05}
                defaultValue={1.3}
                unit="x"
                onChange={(v) => patch({ inputGain: v })}
              />
              <RotaryKnob
                id="knob-drive"
                label="Ganancia"
                value={settings.drive}
                min={0}
                max={100}
                step={1}
                defaultValue={30}
                unit="%"
                disabled={!settings.driveEnabled && settings.driveType === 'clean'}
                onChange={(v) => patch({ drive: v })}
              />
              <RotaryKnob
                id="knob-bass"
                label="Graves"
                value={settings.bass}
                min={-12}
                max={12}
                step={0.5}
                defaultValue={0}
                unit="dB"
                onChange={(v) => patch({ bass: v })}
              />
              <RotaryKnob
                id="knob-mid"
                label="Medios"
                value={settings.mid}
                min={-12}
                max={12}
                step={0.5}
                defaultValue={0}
                unit="dB"
                onChange={(v) => patch({ mid: v })}
              />
              <RotaryKnob
                id="knob-treble"
                label="Agudos"
                value={settings.treble}
                min={-12}
                max={12}
                step={0.5}
                defaultValue={0}
                unit="dB"
                onChange={(v) => patch({ treble: v })}
              />
              <RotaryKnob
                id="knob-master"
                label="Master"
                value={settings.master}
                min={0}
                max={100}
                step={1}
                defaultValue={75}
                unit="%"
                onChange={(v) => patch({ master: v })}
              />
            </div>
          </div>
        </section>

        {/* Compact 5-Pedal Stompbox Row */}
        <section className="pedal-strip" aria-label="Pedalera de efectos">
          <div className={`pedal-card ${settings.gateEnabled ? 'enabled' : ''}`}>
            <div className="pedal-head">
              <button type="button" className="pedal-toggle" onClick={() => patch({ gateEnabled: !settings.gateEnabled })}>
                <span className={`led ${settings.gateEnabled ? 'on' : ''}`} />
                <span>GATE</span>
              </button>
              <span className="mono">{settings.gateThresholdDb}dB</span>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={-75}
              max={-24}
              value={settings.gateThresholdDb}
              disabled={!settings.gateEnabled}
              onChange={(e) => patch({ gateThresholdDb: Number(e.target.value) })}
              aria-label="Umbral Noise Gate"
            />
          </div>

          <div className={`pedal-card ${settings.compEnabled ? 'enabled' : ''}`}>
            <div className="pedal-head">
              <button type="button" className="pedal-toggle" onClick={() => patch({ compEnabled: !settings.compEnabled })}>
                <span className={`led ${settings.compEnabled ? 'on' : ''}`} />
                <span>COMP</span>
              </button>
              <span className="mono">{settings.compAmount}%</span>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={0}
              max={100}
              value={settings.compAmount}
              disabled={!settings.compEnabled}
              onChange={(e) => patch({ compAmount: Number(e.target.value) })}
              aria-label="Nivel Compresor"
            />
          </div>

          <div className={`pedal-card ${settings.chorusEnabled ? 'enabled' : ''}`}>
            <div className="pedal-head">
              <button type="button" className="pedal-toggle" onClick={() => patch({ chorusEnabled: !settings.chorusEnabled })}>
                <span className={`led ${settings.chorusEnabled ? 'on' : ''}`} />
                <span>CHORUS</span>
              </button>
              <span className="mono">{settings.chorusMix}%</span>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={0}
              max={100}
              value={settings.chorusMix}
              disabled={!settings.chorusEnabled}
              onChange={(e) => patch({ chorusMix: Number(e.target.value) })}
              aria-label="Mezcla Chorus"
            />
          </div>

          <div className={`pedal-card ${settings.delayEnabled ? 'enabled' : ''}`}>
            <div className="pedal-head">
              <button type="button" className="pedal-toggle" onClick={() => patch({ delayEnabled: !settings.delayEnabled })}>
                <span className={`led ${settings.delayEnabled ? 'on' : ''}`} />
                <span>DELAY</span>
              </button>
              <span className="mono">{settings.delayTimeMs}ms</span>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <input
                type="range"
                className="bw-slider"
                style={{ width: '50%' }}
                min={90}
                max={720}
                step={10}
                value={settings.delayTimeMs}
                disabled={!settings.delayEnabled}
                onChange={(e) => patch({ delayTimeMs: Number(e.target.value) })}
                aria-label="Tiempo Delay"
              />
              <input
                type="range"
                className="bw-slider"
                style={{ width: '50%' }}
                min={0}
                max={70}
                value={settings.delayMix}
                disabled={!settings.delayEnabled}
                onChange={(e) => patch({ delayMix: Number(e.target.value) })}
                aria-label="Mezcla Delay"
              />
            </div>
          </div>

          <div className={`pedal-card ${settings.reverbEnabled ? 'enabled' : ''}`}>
            <div className="pedal-head">
              <button type="button" className="pedal-toggle" onClick={() => patch({ reverbEnabled: !settings.reverbEnabled })}>
                <span className={`led ${settings.reverbEnabled ? 'on' : ''}`} />
                <span>REVERB</span>
              </button>
              <select
                className="io-select"
                style={{ height: 20, fontSize: 10, padding: '0 4px' }}
                value={settings.reverbType}
                onChange={(e) => patch({ reverbType: e.target.value as ReverbType })}
                aria-label="Tipo de reverb"
              >
                <option value="spring">Spring</option>
                <option value="room">Room</option>
                <option value="hall">Hall</option>
              </select>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={0}
              max={75}
              value={settings.reverbMix}
              disabled={!settings.reverbEnabled}
              onChange={(e) => patch({ reverbMix: Number(e.target.value) })}
              aria-label="Mezcla Reverb"
            />
          </div>
        </section>

        {/* Bottom Compact Test Fretboard & Chord Audition */}
        <section className="panel panel-flex" style={{ flex: 1 }} aria-label="Probador de tono interactivo">
          <div className="panel-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <h2 className="panel-title">Probador de Tono (Clic o toca tu guitarra)</h2>
              {liveNoteBadge && (
                <span className="verdict-pill correct" style={{ fontSize: 10 }}>
                  ♪ {liveNoteBadge}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(['E7', 'A7', 'B7', 'D5Drop', 'F5Drop', 'G5Drop'] as const).map((ch) => (
                <button key={ch} type="button" className="btn btn-xs" onClick={() => handlePluckChord(ch)}>
                  <Play size={9} /> {BEGINNER_CHORDS[ch].symbol.replace(' (Drop D)', '')}
                </button>
              ))}
              {takes.length > 0 && (
                <a
                  href={takes[0].url}
                  download={`${takes[0].name.replace(/\s+/g, '_')}.wav`}
                  className="btn btn-xs btn-inv"
                >
                  <Download size={10} /> {takes[0].name}
                </a>
              )}
            </div>
          </div>

          <FretboardSvg
            compact
            tuningId={tuningId}
            detectedMidi={liveMidi}
            interactive
            onPluckFret={(_s, _f, midi) => void ampEngine.playDemoNote(midi, 0.78, 1.8)}
          />
        </section>
      </div>

      {/* Right Column: Tuner + Live Output Scope */}
      <div className="col-stack">
        <ChromaticTuner
          noiseFloorDb={noiseFloorDb}
          tuningId={tuningId}
          onTuningChange={onTuningChange}
        />

        <section className="panel" aria-label="Osciloscopio de salida y entrada">
          <div className="panel-head" style={{ marginBottom: 5 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <h2 className="panel-title">{scopeMode === 'output' ? 'Lo que escuchas' : 'Entrada cruda'}</h2>
              <span ref={gateStatusRef} className="mono" style={{ fontSize: 9.5 }}>
                SUSTAIN LIBRE
              </span>
            </div>
            <div className="segmented" role="group" aria-label="Fuente del osciloscopio">
              <button
                id="btn-scope-output"
                type="button"
                className={scopeMode === 'output' ? 'active' : ''}
                onClick={() => setScopeMode('output')}
                title="Muestra exactamente la onda de audio que sale hacia tus auriculares"
              >
                Salida
              </button>
              <button
                id="btn-scope-input"
                type="button"
                className={scopeMode === 'input' ? 'active' : ''}
                onClick={() => setScopeMode('input')}
                title="Muestra la señal directa de tu guitarra antes del amplificador"
              >
                Entrada
              </button>
            </div>
          </div>
          <canvas ref={scopeCanvasRef} width={280} height={52} className="scope-canvas" />
          <p className="mono" style={{ margin: '5px 0 0', lineHeight: 1.32, fontSize: 10 }}>
            <strong>Behringer:</strong> usa <strong>Ch 1</strong>, <strong>Ch 2</strong> o <strong>Mezcla</strong> según
            tu entrada y <strong>apaga Direct Monitor</strong> (si queda activo, Entrada 1 suena solo a la izquierda).{' '}
            <strong>Mac:</strong> ícono naranja de micrófono → <strong>Estándar</strong>.
          </p>
        </section>
      </div>
    </div>
  );
};
