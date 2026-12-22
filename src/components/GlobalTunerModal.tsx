import React, { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import {
  centsBetween,
  getTuningById,
  GUITAR_TUNINGS,
  midiToFrequency,
} from '../audio/musicTheory';

interface GlobalTunerModalProps {
  open: boolean;
  tuningId: string;
  noiseFloorDb: number;
  monitorMuted: boolean;
  onTuningChange: (id: string) => void;
  onToggleMute: () => void;
  onClose: () => void;
}

/**
 * Dedicated Precision Monochrome Guitar Tuner accessible from any screen via [T].
 * Supports Guided 6th->1st string tuning with automatic lock-in checks,
 * live strobe drift bar, A4 calibration (432-445 Hz), and silent tuning mute.
 */
export const GlobalTunerModal: React.FC<GlobalTunerModalProps> = ({
  open,
  tuningId,
  noiseFloorDb,
  monitorMuted,
  onTuningChange,
  onToggleMute,
  onClose,
}) => {
  const tuning = getTuningById(tuningId);
  const [guidedMode, setGuidedMode] = useState(true);
  const [focusedStringNum, setFocusedStringNum] = useState(6);
  const [tunedStrings, setTunedStrings] = useState<number[]>([]);
  const [a4Hz, setA4Hz] = useState(440);

  const [readout, setReadout] = useState({
    note: '--',
    noteEs: 'Toca la 6ª cuerda',
    freq: 0,
    targetFreq: tuning.strings[0].frequency,
    cents: 0,
    clarity: 0,
    inTune: false,
    lockProgress: 0, // 0..100% hold stability for auto-check
    instruction: 'Toca una cuerda al aire o pulsa una clavija para escuchar la referencia',
  });

  const needleRef = useRef<HTMLDivElement | null>(null);
  const strobeRef = useRef<HTMLDivElement | null>(null);
  const smoothCentsRef = useRef(0);
  const strobeOffsetRef = useRef(0);
  const inTuneSinceRef = useRef<number | null>(null);
  const focusedRef = useRef(focusedStringNum);
  const guidedRef = useRef(guidedMode);
  const tunedRef = useRef(tunedStrings);

  useEffect(() => {
    focusedRef.current = focusedStringNum;
    guidedRef.current = guidedMode;
    tunedRef.current = tunedStrings;
  }, [focusedStringNum, guidedMode, tunedStrings]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleSelectTuning = (id: string) => {
    onTuningChange(id);
    setTunedStrings([]);
    setFocusedStringNum(6);
    inTuneSinceRef.current = null;
  };

  // High-precision 60fps Pre-FX tuner + strobe animation loop
  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    let lastUiTs = 0;

    const tick = (ts: number) => {
      const reading = ampEngine.readPitch(tuning, noiseFloorDb, a4Hz);
      const guidedStr =
        tuning.strings.find((s) => s.stringNumber === focusedRef.current) ?? tuning.strings[0];

      if (reading && reading.hasSignal && reading.frequency > 0 && reading.clarity >= 0.62) {
        const activeTarget = guidedRef.current
          ? guidedStr
          : tuning.strings.find((s) => s.stringNumber === reading.closestString?.stringNumber) ??
            guidedStr;

        const targetFreq = midiToFrequency(activeTarget.midi, a4Hz);
        const rawCents = centsBetween(reading.frequency, targetFreq);
        const clampedCents = Math.max(-50, Math.min(50, rawCents));

        smoothCentsRef.current = smoothCentsRef.current * 0.72 + clampedCents * 0.28;
        const pct = 50 + (smoothCentsRef.current / 50) * 46;

        // Animate strobe strip velocity proportional to cents off (freezes still when dead-on!)
        const driftSpeed = Math.abs(smoothCentsRef.current) <= 4 ? 0 : smoothCentsRef.current * 0.085;
        strobeOffsetRef.current = (strobeOffsetRef.current + driftSpeed + 240) % 24;

        if (needleRef.current) {
          needleRef.current.style.left = `${Math.max(4, Math.min(96, pct))}%`;
          needleRef.current.style.width = Math.abs(smoothCentsRef.current) <= 6 ? '8px' : '3px';
        }
        if (strobeRef.current) {
          strobeRef.current.style.backgroundPosition = `${strobeOffsetRef.current.toFixed(1)}px 0`;
        }

        const isInTune = Math.abs(rawCents) <= 6;
        let lockProgress = 0;

        if (isInTune) {
          if (inTuneSinceRef.current === null) inTuneSinceRef.current = ts;
          const heldMs = ts - inTuneSinceRef.current;
          lockProgress = Math.min(100, Math.round((heldMs / 650) * 100));

          if (heldMs >= 650 && !tunedRef.current.includes(activeTarget.stringNumber)) {
            const nextTuned = [...tunedRef.current, activeTarget.stringNumber];
            setTunedStrings(nextTuned);
            inTuneSinceRef.current = null;
            // Subtle high confirmation harmonic if not muted
            if (!monitorMuted) {
              void ampEngine.playReferenceNote(activeTarget.midi + 12, 0.2, 0.35);
            }
            if (guidedRef.current && activeTarget.stringNumber > 1) {
              setFocusedStringNum(activeTarget.stringNumber - 1);
            }
          }
        } else {
          inTuneSinceRef.current = null;
        }

        if (ts - lastUiTs > 55) {
          lastUiTs = ts;
          const rounded = Math.round(rawCents);
          const instruction = isInTune
            ? lockProgress >= 100
              ? `✓ ${activeTarget.stringNumber}ª CUERDA AFINADA`
              : `✓ AFINADA · MANTÉN UN INSTANTE (${lockProgress}%)`
            : rounded < -50
              ? `MUY GRAVE (${rounded}¢) · SUBE LA CLAVIJA ↑`
              : rounded > 50
                ? `MUY AGUDA (+${rounded}¢) · BAJA LA CLAVIJA ↓`
                : rounded < 0
                  ? `GRAVE (${rounded}¢) · APRIETA SUAVEMENTE ↑`
                  : `AGUDA (+${rounded}¢) · AFLOJA SUAVEMENTE ↓`;

          setReadout({
            note: `${reading.noteName}${reading.octave}`,
            noteEs: `${reading.noteNameEs} · Obj. ${activeTarget.stringNumber}ª (${activeTarget.name})`,
            freq: Math.round(reading.frequency * 10) / 10,
            targetFreq: Math.round(targetFreq * 10) / 10,
            cents: rounded,
            clarity: Math.round(reading.clarity * 100),
            inTune: isInTune,
            lockProgress,
            instruction,
          });
        }
      } else if (ts - lastUiTs > 220) {
        lastUiTs = ts;
        inTuneSinceRef.current = null;
        if (needleRef.current) {
          needleRef.current.style.left = '50%';
          needleRef.current.style.width = '3px';
        }
        const targetFreq = Math.round(midiToFrequency(guidedStr.midi, a4Hz) * 10) / 10;
        setReadout((prev) => ({
          ...prev,
          note: '--',
          noteEs: guidedRef.current
            ? `Toca ${guidedStr.stringNumber}ª cuerda (${guidedStr.labelEs})`
            : 'Toca cualquier cuerda',
          freq: 0,
          targetFreq,
          cents: 0,
          clarity: 0,
          inTune: false,
          lockProgress: 0,
          instruction:
            tunedRef.current.length === 6
              ? '✓ ¡6/6 CUERDAS AFINADAS! YA PUEDES EMPEZAR A TOCAR.'
              : 'Toca la cuerda al aire con golpe limpio o pulsa una clavija abajo',
        }));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, tuning, noiseFloorDb, a4Hz, monitorMuted]);

  if (!open) return null;

  const activeGuidedString =
    tuning.strings.find((s) => s.stringNumber === focusedStringNum) ?? tuning.strings[0];

  return (
    <div className="shortcuts-overlay" onClick={onClose}>
      <div
        id="global-tuner-modal"
        className="tuner-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Afinador cromático guiado"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="panel-head" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 className="panel-title" style={{ fontSize: 16 }}>
              Afinador de Precisión Pre-FX
            </h2>
            <span className="verdict-pill correct">
              {tunedStrings.length}/6 AFINADAS
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              id="btn-tuner-mute"
              type="button"
              className={`btn btn-xs ${monitorMuted ? 'btn-inv' : ''}`}
              onClick={onToggleMute}
              title="Silencia la salida de guitarra en auriculares mientras afinas"
            >
              {monitorMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
              <span>{monitorMuted ? 'Guitarra Muteada' : 'Silenciar al afinar'}</span>
            </button>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={() => {
                setTunedStrings([]);
                setFocusedStringNum(6);
              }}
              title="Reiniciar checklist de cuerdas"
            >
              <RotateCcw size={12} />
            </button>
            <button
              id="btn-close-tuner"
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={onClose}
              aria-label="Cerrar afinador"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Tuning Pills + Guided Toggle + A4 Calibration */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <div className="segmented" role="group" aria-label="Afinaciones de guitarra">
            {GUITAR_TUNINGS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={t.id === tuning.id ? 'active' : ''}
                onClick={() => handleSelectTuning(t.id)}
              >
                {t.shortName}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="segmented">
              <button type="button" className={guidedMode ? 'active' : ''} onClick={() => setGuidedMode(true)}>
                Guiado 6ª→1ª
              </button>
              <button type="button" className={!guidedMode ? 'active' : ''} onClick={() => setGuidedMode(false)}>
                Cromático Libre
              </button>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="mono">A4={a4Hz}Hz</span>
              <input
                type="range"
                className="bw-slider"
                min={432}
                max={445}
                value={a4Hz}
                onChange={(e) => setA4Hz(Number(e.target.value))}
                style={{ width: 64 }}
              />
            </label>
          </div>
        </div>

        {/* Center Strobe + Needle Display */}
        <div className="tuner-box" style={{ padding: '16px 18px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 12 }}>
            <span className="tuner-note" style={{ fontSize: 54 }}>
              {readout.note}
            </span>
            <span className="mono-strong" style={{ fontSize: 13 }}>
              {readout.noteEs}
            </span>
          </div>

          {/* Precision Strobe Strip (stops moving when dead-on) */}
          <div className="tuner-strobe-wrap" aria-hidden="true">
            <div ref={strobeRef} className="tuner-strobe-pattern" />
          </div>

          {/* Precision Needle Gauge */}
          <div className="tuner-gauge" style={{ height: 28, margin: '8px 0 8px' }} aria-hidden="true">
            <div className="tuner-center" />
            <div ref={needleRef} className="tuner-needle" />
          </div>

          {/* Lock-in hold progress bar */}
          <div className="practice-progress-track" style={{ maxWidth: 260, margin: '0 auto 8px' }}>
            <div className="practice-progress-fill" style={{ width: `${readout.lockProgress}%` }} />
          </div>

          <div
            className={readout.inTune ? 'verdict-pill correct' : 'mono-strong'}
            style={{ fontSize: 12.5, minHeight: 22 }}
          >
            {readout.instruction}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 10,
              paddingTop: 8,
              borderTop: '1px solid var(--border-hair)',
            }}
          >
            <span className="mono">
              Detectado: <strong>{readout.freq > 0 ? `${readout.freq.toFixed(1)} Hz` : '--- Hz'}</strong>
            </span>
            <span className="mono">
              Objetivo: <strong>{readout.targetFreq.toFixed(1)} Hz</strong>
            </span>
            <span className="mono">
              Desvío: <strong>{readout.cents > 0 ? `+${readout.cents}¢` : `${readout.cents}¢`}</strong>
            </span>
            <span className="mono">Claridad {readout.clarity}%</span>
          </div>
        </div>

        {/* Interactive 6-String Guided Headstock Row */}
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span className="section-kicker">
              Cuerdas ({tuning.name}) · Clic para enfocar y escuchar referencia
            </span>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={() => void ampEngine.playDemoNote(activeGuidedString.midi, 0.78, 1.5)}
              title="Envía la cuerda objetivo sintetizada al afinador para probarlo sin guitarra"
            >
              <Sparkles size={11} /> Probar {activeGuidedString.name}
            </button>
          </div>

          <div className="tuner-strings" style={{ gap: 8 }}>
            {tuning.strings.map((s) => {
              const isDone = tunedStrings.includes(s.stringNumber);
              const isCurrent = guidedMode && focusedStringNum === s.stringNumber;
              return (
                <button
                  key={s.stringNumber}
                  type="button"
                  className={`string-peg ${isDone ? 'in-tune' : isCurrent ? 'active' : ''}`}
                  style={{ padding: '9px 6px' }}
                  onClick={() => {
                    setFocusedStringNum(s.stringNumber);
                    void ampEngine.playReferenceNote(s.midi, 0.6, 1.9);
                  }}
                >
                  <span style={{ fontSize: 10, opacity: 0.72 }}>
                    {isDone ? <Check size={11} /> : `${s.stringNumber}ª`}
                  </span>
                  <strong style={{ fontSize: 14 }}>{s.name}</strong>
                  <span style={{ fontSize: 9.5, opacity: 0.7 }}>
                    {midiToFrequency(s.midi, a4Hz).toFixed(1)} Hz
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
