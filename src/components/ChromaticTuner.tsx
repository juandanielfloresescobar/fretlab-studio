import React, { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import { GUITAR_TUNINGS } from '../audio/musicTheory';

interface ChromaticTunerProps {
  noiseFloorDb: number;
  tuningId: string;
  onTuningChange: (id: string) => void;
}

/**
 * Real-time chromatic guitar tuner running off the clean Pre-FX tap.
 * Updates smoothly via requestAnimationFrame to keep UI at 60fps without React thrashing.
 */
export const ChromaticTuner: React.FC<ChromaticTunerProps> = ({
  noiseFloorDb,
  tuningId,
  onTuningChange,
}) => {
  const tuning = GUITAR_TUNINGS.find((t) => t.id === tuningId) ?? GUITAR_TUNINGS[0];
  const [display, setDisplay] = useState<{
    note: string;
    noteEs: string;
    freq: number;
    cents: number;
    clarity: number;
    activeString: number | null;
    inTune: boolean;
    hint: string;
  }>({
    note: '--',
    noteEs: 'Toca una cuerda',
    freq: 0,
    cents: 0,
    clarity: 0,
    activeString: null,
    inTune: false,
    hint: 'Conecta tu Behringer o pulsa una cuerda abajo para referencia',
  });

  const needleRef = useRef<HTMLDivElement | null>(null);
  const smoothedCentsRef = useRef(0);

  useEffect(() => {
    let rafId = 0;
    let lastUiUpdate = 0;

    const tick = (ts: number) => {
      const reading = ampEngine.readPitch(tuning, noiseFloorDb);

      if (reading && reading.hasSignal && reading.frequency > 0 && reading.clarity >= 0.65) {
        const targetCents = reading.closestString
          ? Math.max(-50, Math.min(50, reading.closestString.centsFromString))
          : Math.max(-50, Math.min(50, reading.cents));

        smoothedCentsRef.current = smoothedCentsRef.current * 0.72 + targetCents * 0.28;
        const pct = 50 + (smoothedCentsRef.current / 50) * 46;

        if (needleRef.current) {
          needleRef.current.style.left = `${Math.max(4, Math.min(96, pct))}%`;
          needleRef.current.style.background =
            Math.abs(smoothedCentsRef.current) <= 7
              ? '#2fd08a'
              : Math.abs(smoothedCentsRef.current) <= 18
                ? '#e69536'
                : '#ec5d5d';
        }

        if (ts - lastUiUpdate > 65) {
          lastUiUpdate = ts;
          const rounded = Math.round(reading.closestString ? reading.closestString.centsFromString : reading.cents);
          const absC = Math.abs(rounded);
          const inTune = absC <= 7;
          const hint = inTune
            ? '¡Cuerda afinada!'
            : rounded < 0
              ? `Un poco grave (${rounded}¢) — aprieta suavemente la clavija ↑`
              : `Un poco aguda (+${rounded}¢) — afloja suavemente la clavija ↓`;

          setDisplay({
            note: `${reading.noteName}${reading.octave}`,
            noteEs: reading.noteNameEs,
            freq: Math.round(reading.frequency * 10) / 10,
            cents: rounded,
            clarity: Math.round(reading.clarity * 100),
            activeString: reading.closestString?.stringNumber ?? null,
            inTune,
            hint,
          });
        }
      } else if (ts - lastUiUpdate > 240) {
        lastUiUpdate = ts;
        if (needleRef.current) {
          needleRef.current.style.left = '50%';
          needleRef.current.style.background = '#555d6b';
        }
        setDisplay((prev) =>
          prev.note === '--'
            ? prev
            : {
                note: '--',
                noteEs: 'Esperando cuerda',
                freq: 0,
                cents: 0,
                clarity: 0,
                activeString: null,
                inTune: false,
                hint: 'Toca una cuerda al aire o pulsa una clavija para escuchar referencia',
              },
        );
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [tuning, noiseFloorDb]);

  return (
    <section className="chassis-panel" aria-label="Afinador cromático">
      <div className="panel-header" style={{ marginBottom: 10 }}>
        <div>
          <h2 className="panel-title">Afinador Pre-FX</h2>
          <p className="panel-subtitle">Lee la señal limpia antes de distorsión y reverb</p>
        </div>
        <select
          id="tuner-tuning-select"
          className="io-select"
          style={{ maxWidth: 210 }}
          value={tuning.id}
          onChange={(e) => onTuningChange(e.target.value)}
          aria-label="Seleccionar afinación"
        >
          {GUITAR_TUNINGS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="tuner-screen">
        <div className="tuner-note-row">
          <span
            className="tuner-note-big"
            style={{
              color: display.inTune ? 'var(--emerald)' : display.note === '--' ? 'var(--text-muted)' : 'var(--text-primary)',
            }}
          >
            {display.note}
          </span>
          <span className="tuner-note-es">{display.noteEs}</span>
        </div>

        <div className="tuner-gauge" aria-hidden="true">
          <div className="tuner-center-zone" />
          <div ref={needleRef} className="tuner-needle" />
        </div>

        <div
          className="tuner-hint"
          style={{
            color: display.inTune ? 'var(--emerald)' : display.freq > 0 ? 'var(--amber-bright)' : 'var(--text-secondary)',
          }}
        >
          {display.hint}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 8,
            paddingTop: 8,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <span className="mono-stat">{display.freq > 0 ? `${display.freq.toFixed(1)} Hz` : '--- Hz'}</span>
          <span className="mono-stat">
            {display.freq > 0 ? `${display.cents > 0 ? '+' : ''}${display.cents} cents` : '0 cents'}
          </span>
          <span className="mono-stat">Claridad {display.clarity}%</span>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <div className="section-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Volume2 size={12} /> Cuerdas de referencia (clic para oír)
        </div>
        <div className="tuner-strings">
          {tuning.strings.map((s) => {
            const isActive = display.activeString === s.stringNumber;
            const isTuned = isActive && display.inTune;
            return (
              <button
                key={s.stringNumber}
                type="button"
                className={`string-peg ${isTuned ? 'in-tune' : isActive ? 'active' : ''}`}
                title={`Escuchar cuerda ${s.stringNumber} (${s.labelEs})`}
                onClick={() => void ampEngine.playReferenceNote(s.midi, 0.6, 1.8)}
              >
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{s.stringNumber}ª</span>
                <strong>{s.name}</strong>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
