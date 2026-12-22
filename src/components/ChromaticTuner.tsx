import React, { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import { getTuningById, GUITAR_TUNINGS } from '../audio/musicTheory';

interface ChromaticTunerProps {
  noiseFloorDb: number;
  tuningId: string;
  onTuningChange: (id: string) => void;
}

export const ChromaticTuner: React.FC<ChromaticTunerProps> = ({
  noiseFloorDb,
  tuningId,
  onTuningChange,
}) => {
  const tuning = getTuningById(tuningId);
  const [display, setDisplay] = useState({
    note: '--',
    noteEs: 'Toca una cuerda',
    freq: 0,
    cents: 0,
    clarity: 0,
    activeString: null as number | null,
    inTune: false,
    hint: 'Pulsa una clavija abajo para oír referencia',
  });

  const needleRef = useRef<HTMLDivElement | null>(null);
  const smoothedCentsRef = useRef(0);

  useEffect(() => {
    let rafId = 0;
    let lastUi = 0;

    const tick = (ts: number) => {
      const reading = ampEngine.readPitch(tuning, noiseFloorDb);
      if (reading && reading.hasSignal && reading.frequency > 0 && reading.clarity >= 0.62) {
        const targetCents = reading.closestString
          ? Math.max(-50, Math.min(50, reading.closestString.centsFromString))
          : Math.max(-50, Math.min(50, reading.cents));

        smoothedCentsRef.current = smoothedCentsRef.current * 0.72 + targetCents * 0.28;
        const pct = 50 + (smoothedCentsRef.current / 50) * 46;
        if (needleRef.current) {
          needleRef.current.style.left = `${Math.max(4, Math.min(96, pct))}%`;
          needleRef.current.style.width = Math.abs(smoothedCentsRef.current) <= 7 ? '7px' : '3px';
        }

        if (ts - lastUi > 65) {
          lastUi = ts;
          const rounded = Math.round(reading.closestString ? reading.closestString.centsFromString : reading.cents);
          const inTune = Math.abs(rounded) <= 7;
          const hint = inTune
            ? '✓ AFINADA'
            : rounded < 0
              ? `GRAVE (${rounded}¢) · APRIETA ↑`
              : `AGUDA (+${rounded}¢) · AFLOJA ↓`;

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
      } else if (ts - lastUi > 240) {
        lastUi = ts;
        if (needleRef.current) {
          needleRef.current.style.left = '50%';
          needleRef.current.style.width = '3px';
        }
        setDisplay((prev) =>
          prev.note === '--'
            ? prev
            : {
                note: '--',
                noteEs: 'En espera',
                freq: 0,
                cents: 0,
                clarity: 0,
                activeString: null,
                inTune: false,
                hint: 'Pulsa una clavija para referencia',
              },
        );
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [tuning, noiseFloorDb]);

  return (
    <section className="panel panel-flex" aria-label="Afinador cromático Pre-FX">
      <div className="panel-head">
        <h2 className="panel-title">Afinador Pre-FX</h2>
        <select
          id="tuner-tuning-select"
          className="io-select"
          style={{ maxWidth: 165 }}
          value={tuning.id}
          onChange={(e) => onTuningChange(e.target.value)}
          aria-label="Seleccionar afinación"
        >
          {GUITAR_TUNINGS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.shortName}
            </option>
          ))}
        </select>
      </div>

      <div className="tuner-box">
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8 }}>
          <span className="tuner-note">{display.note}</span>
          <span className="mono">{display.noteEs}</span>
        </div>

        <div className="tuner-gauge" aria-hidden="true">
          <div className="tuner-center" />
          <div ref={needleRef} className="tuner-needle" />
        </div>

        <div
          className={display.inTune ? 'verdict-pill correct' : 'mono-strong'}
          style={{ minHeight: 20 }}
        >
          {display.hint}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 6,
            paddingTop: 6,
            borderTop: '1px solid var(--border-hair)',
          }}
        >
          <span className="mono">{display.freq > 0 ? `${display.freq.toFixed(1)} Hz` : '--- Hz'}</span>
          <span className="mono">{display.cents > 0 ? `+${display.cents}¢` : `${display.cents}¢`}</span>
          <span className="mono">Claridad {display.clarity}%</span>
        </div>
      </div>

      <div style={{ marginTop: 8 }}>
        <div className="section-kicker" style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
          <Volume2 size={11} /> Cuerdas ({tuning.shortName}) · clic para oír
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
                title={`${s.stringNumber}ª cuerda · ${s.labelEs}`}
                onClick={() => void ampEngine.playReferenceNote(s.midi, 0.6, 1.8)}
              >
                <span style={{ fontSize: 9, opacity: 0.7 }}>{s.stringNumber}ª</span>
                <strong>{s.name}</strong>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
