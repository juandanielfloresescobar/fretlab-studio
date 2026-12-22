import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Download, Play, Save, Trash2, Waves } from 'lucide-react';
import { ampEngine, type RecordedTake } from '../audio/ampEngine';
import type { CabinetType, ReverbType } from '../audio/cabinetIR';
import { BEGINNER_CHORDS, fretToMidi } from '../audio/musicTheory';
import { AMP_PRESETS, type AmpPreset, type AmpSettings, type DriveType } from '../audio/presets';
import { ChromaticTuner } from './ChromaticTuner';
import { FretboardSvg } from './FretboardSvg';
import { RotaryKnob } from './RotaryKnob';

interface AmpRackViewProps {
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

const CABINET_LABELS: Array<{ id: CabinetType; label: string }> = [
  { id: 'tweed-1x12', label: '1x12 Tweed' },
  { id: 'british-2x12', label: '2x12 British' },
  { id: 'modern-4x12', label: '4x12 Modern' },
  { id: 'acoustic-body', label: 'Cuerpo Acústico' },
  { id: 'bypass', label: 'Bypass (Directo)' },
];

const DRIVE_LABELS: Array<{ id: DriveType; label: string }> = [
  { id: 'clean', label: 'Limpio' },
  { id: 'tube', label: 'Tubo' },
  { id: 'crunch', label: 'Crunch' },
  { id: 'high-gain', label: 'High-Gain' },
];

export const AmpRackView: React.FC<AmpRackViewProps> = ({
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
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [savingName, setSavingName] = useState('');
  const [showSaveBox, setShowSaveBox] = useState(false);

  const patch = (partial: Partial<AmpSettings>) => {
    onChangeSettings({ ...settings, ...partial });
  };

  // Real-time 60fps Pre-FX oscilloscope
  useEffect(() => {
    let rafId = 0;

    const renderScope = () => {
      const canvas = scopeCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const tel = ampEngine.readTelemetry();
          const buf = tel.waveform;

          ctx.fillStyle = '#0d0f13';
          ctx.fillRect(0, 0, w, h);

          // Center hairline
          ctx.strokeStyle = 'rgba(255,255,255,0.08)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          // Signal trace
          ctx.strokeStyle = tel.isClipping ? '#ec5d5d' : '#e69536';
          ctx.lineWidth = 1.75;
          ctx.beginPath();
          const slice = w / buf.length;
          for (let i = 0; i < buf.length; i++) {
            const x = i * slice;
            const y = h / 2 - buf[i] * (h * 0.44);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      rafId = requestAnimationFrame(renderScope);
    };

    rafId = requestAnimationFrame(renderScope);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const allPresets = [...AMP_PRESETS, ...customPresets];

  const handlePluckChord = (chordKey: keyof typeof BEGINNER_CHORDS) => {
    const ch = BEGINNER_CHORDS[chordKey];
    const midis: number[] = [];
    ch.frets.forEach((fret, idx) => {
      if (fret !== null) {
        const strNum = 6 - idx;
        midis.push(fretToMidi(strNum, fret));
      }
    });
    void ampEngine.playDemoChord(midis, 0.72, 2.0);
  };

  return (
    <div className="studio-grid-amp">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Main Amp Chassis */}
        <section className="chassis-panel" aria-label="Amplificador y presets">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Amplificador de Guitarra &amp; Gabinete IR</h2>
              <p className="panel-subtitle">
                Procesamiento en vivo con saturación valvular 4x oversampling y simulación de parlante
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {showSaveBox ? (
                <>
                  <input
                    id="input-preset-name"
                    className="field-input"
                    style={{ width: 170, height: 30 }}
                    placeholder="Nombre del preset..."
                    value={savingName}
                    onChange={(e) => setSavingName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && savingName.trim()) {
                        onSaveCustomPreset(savingName);
                        setSavingName('');
                        setShowSaveBox(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      if (!savingName.trim()) return;
                      onSaveCustomPreset(savingName);
                      setSavingName('');
                      setShowSaveBox(false);
                    }}
                  >
                    <Save size={13} /> Guardar
                  </button>
                </>
              ) : (
                <button
                  id="btn-open-save-preset"
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setShowSaveBox(true)}
                >
                  <BookmarkPlus size={14} /> Guardar mi tono
                </button>
              )}
            </div>
          </div>

          {/* Preset Strip */}
          <div className="preset-strip" role="list" aria-label="Presets de amplificador">
            {allPresets.map((preset) => {
              const isCustom = preset.id.startsWith('custom-');
              const isActive = settings.presetId === preset.id;
              return (
                <div key={preset.id} style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className={`preset-chip ${isActive ? 'active' : ''}`}
                    onClick={() => onApplyPreset(preset)}
                    title={preset.description}
                  >
                    <span className="preset-chip-cat">{preset.category}</span>
                    <span className="preset-chip-name">{preset.name}</span>
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomPreset(preset.id)}
                      aria-label={`Eliminar preset ${preset.name}`}
                      style={{
                        position: 'absolute',
                        top: 6,
                        right: 6,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--text-muted)',
                        padding: 2,
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Amp Head Faceplate */}
          <div className="amp-faceplate">
            <div className="amp-options-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button
                  id="btn-toggle-drive"
                  type="button"
                  className="pedal-toggle"
                  onClick={() => patch({ driveEnabled: !settings.driveEnabled })}
                >
                  <span className={`led-dot ${settings.driveEnabled ? 'on' : ''}`} />
                  <span>Overdrive / Canal</span>
                </button>
                <div className="segmented" role="group" aria-label="Tipo de canal">
                  {DRIVE_LABELS.map((d) => (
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
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="section-label" style={{ margin: 0 }}>
                  Gabinete IR:
                </span>
                <select
                  id="select-cabinet-ir"
                  className="io-select"
                  value={settings.cabinet}
                  onChange={(e) => patch({ cabinet: e.target.value as CabinetType })}
                >
                  {CABINET_LABELS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="amp-knobs-row">
              <RotaryKnob
                id="knob-input"
                label="Entrada"
                value={settings.inputGain}
                min={0.2}
                max={2.4}
                step={0.05}
                defaultValue={1.0}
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
                defaultValue={25}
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
                unit=" dB"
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
                unit=" dB"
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
                unit=" dB"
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

          {/* Pedalboard Strip */}
          <div className="pedalboard-grid">
            {/* Noise Gate */}
            <div className={`pedal-box ${settings.gateEnabled ? 'enabled' : ''}`}>
              <div className="pedal-head">
                <button
                  id="toggle-gate"
                  type="button"
                  className="pedal-toggle"
                  onClick={() => patch({ gateEnabled: !settings.gateEnabled })}
                >
                  <span className={`led-dot ${settings.gateEnabled ? 'on' : ''}`} />
                  <span>Noise Gate</span>
                </button>
                <span className="mono-stat">Worklet</span>
              </div>
              <div className="pedal-knobs">
                <RotaryKnob
                  id="knob-gate-thresh"
                  label="Umbral"
                  value={settings.gateThresholdDb}
                  min={-75}
                  max={-24}
                  step={1}
                  defaultValue={-54}
                  unit=" dB"
                  disabled={!settings.gateEnabled}
                  onChange={(v) => patch({ gateThresholdDb: v })}
                />
              </div>
            </div>

            {/* Compressor */}
            <div className={`pedal-box ${settings.compEnabled ? 'enabled' : ''}`}>
              <div className="pedal-head">
                <button
                  id="toggle-comp"
                  type="button"
                  className="pedal-toggle"
                  onClick={() => patch({ compEnabled: !settings.compEnabled })}
                >
                  <span className={`led-dot ${settings.compEnabled ? 'on' : ''}`} />
                  <span>Compresor</span>
                </button>
                <span className="mono-stat">Sustain</span>
              </div>
              <div className="pedal-knobs">
                <RotaryKnob
                  id="knob-comp-amt"
                  label="Nivel"
                  value={settings.compAmount}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={35}
                  unit="%"
                  disabled={!settings.compEnabled}
                  onChange={(v) => patch({ compAmount: v })}
                />
              </div>
            </div>

            {/* Chorus */}
            <div className={`pedal-box ${settings.chorusEnabled ? 'enabled' : ''}`}>
              <div className="pedal-head">
                <button
                  id="toggle-chorus"
                  type="button"
                  className="pedal-toggle"
                  onClick={() => patch({ chorusEnabled: !settings.chorusEnabled })}
                >
                  <span className={`led-dot ${settings.chorusEnabled ? 'on' : ''}`} />
                  <span>Chorus</span>
                </button>
                <span className="mono-stat">Mod</span>
              </div>
              <div className="pedal-knobs">
                <RotaryKnob
                  id="knob-chorus-mix"
                  label="Mezcla"
                  value={settings.chorusMix}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={30}
                  unit="%"
                  disabled={!settings.chorusEnabled}
                  onChange={(v) => patch({ chorusMix: v })}
                />
              </div>
            </div>

            {/* Delay */}
            <div className={`pedal-box ${settings.delayEnabled ? 'enabled' : ''}`}>
              <div className="pedal-head">
                <button
                  id="toggle-delay"
                  type="button"
                  className="pedal-toggle"
                  onClick={() => patch({ delayEnabled: !settings.delayEnabled })}
                >
                  <span className={`led-dot ${settings.delayEnabled ? 'on' : ''}`} />
                  <span>Delay</span>
                </button>
                <span className="mono-stat">Eco</span>
              </div>
              <div className="pedal-knobs">
                <RotaryKnob
                  id="knob-delay-time"
                  label="Tiempo"
                  value={settings.delayTimeMs}
                  min={90}
                  max={720}
                  step={10}
                  defaultValue={340}
                  unit="ms"
                  disabled={!settings.delayEnabled}
                  onChange={(v) => patch({ delayTimeMs: v })}
                />
                <RotaryKnob
                  id="knob-delay-mix"
                  label="Mezcla"
                  value={settings.delayMix}
                  min={0}
                  max={70}
                  step={1}
                  defaultValue={24}
                  unit="%"
                  disabled={!settings.delayEnabled}
                  onChange={(v) => patch({ delayMix: v })}
                />
              </div>
            </div>

            {/* Reverb */}
            <div className={`pedal-box ${settings.reverbEnabled ? 'enabled' : ''}`}>
              <div className="pedal-head">
                <button
                  id="toggle-reverb"
                  type="button"
                  className="pedal-toggle"
                  onClick={() => patch({ reverbEnabled: !settings.reverbEnabled })}
                >
                  <span className={`led-dot ${settings.reverbEnabled ? 'on' : ''}`} />
                  <span>Reverb</span>
                </button>
                <select
                  className="io-select"
                  style={{ height: 24, fontSize: 11, padding: '0 6px' }}
                  value={settings.reverbType}
                  onChange={(e) => patch({ reverbType: e.target.value as ReverbType })}
                  aria-label="Tipo de reverb"
                >
                  <option value="room">Room</option>
                  <option value="spring">Spring</option>
                  <option value="hall">Hall</option>
                </select>
              </div>
              <div className="pedal-knobs">
                <RotaryKnob
                  id="knob-reverb-mix"
                  label="Espacio"
                  value={settings.reverbMix}
                  min={0}
                  max={75}
                  step={1}
                  defaultValue={24}
                  unit="%"
                  disabled={!settings.reverbEnabled}
                  onChange={(v) => patch({ reverbMix: v })}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Guitar Test Bed (works with or without Behringer plugged in) */}
        <section className="chassis-panel" aria-label="Probador de tono sin guitarra">
          <div className="panel-header" style={{ marginBottom: 10 }}>
            <div>
              <h2 className="panel-title">Probador de Tono (Diapasón Interactivo)</h2>
              <p className="panel-subtitle">
                Haz clic en cualquier traste o acorde para enviar una cuerda sintetizada por tu amplificador real y el afinador
              </p>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['Em', 'Am', 'G', 'D', 'C'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handlePluckChord(ch)}
                >
                  <Play size={11} /> {ch}
                </button>
              ))}
            </div>
          </div>

          <FretboardSvg
            interactive
            onPluckFret={(_str, _fret, midi) => {
              void ampEngine.playDemoNote(midi, 0.78, 1.9);
            }}
          />

          {takes.length > 0 && (
            <div className="takes-strip">
              <span className="section-label" style={{ margin: 0 }}>
                Tus tomas grabadas:
              </span>
              {takes.slice(0, 3).map((take) => (
                <div key={take.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <audio controls src={take.url} style={{ height: 30, maxWidth: 210 }} />
                  <a
                    href={take.url}
                    download={`${take.name.replace(/\s+/g, '_')}.wav`}
                    className="btn btn-sm btn-ghost"
                  >
                    <Download size={12} /> WAV
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Live Pre-FX Oscilloscope + Chromatic Tuner + Behringer Mac Guide */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <ChromaticTuner
          noiseFloorDb={noiseFloorDb}
          tuningId={tuningId}
          onTuningChange={onTuningChange}
        />

        <section className="chassis-panel" aria-label="Osciloscopio de entrada">
          <div className="panel-header" style={{ marginBottom: 8 }}>
            <h2 className="panel-title">
              <Waves size={15} color="var(--amber)" /> Señal Pre-FX en vivo
            </h2>
            <span className="mono-stat">Sin compresión de voz</span>
          </div>
          <canvas ref={scopeCanvasRef} width={310} height={76} className="scope-canvas" />
          <p className="panel-subtitle" style={{ marginTop: 10 }}>
            <strong>Tip Behringer en Mac:</strong> si conectas la guitarra en la entrada <strong>INST 2</strong> (UM2 /
            UMC22), selecciona <strong>Ch 2 · Inst</strong> arriba para eliminar el ruido del canal de micrófono y centrar
            la señal en ambos auriculares.
          </p>
        </section>
      </div>
    </div>
  );
};
