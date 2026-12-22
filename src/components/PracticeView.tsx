import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Flag,
  HelpCircle,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import { BEGINNER_CHORDS, fretToMidi, GUITAR_TUNINGS } from '../audio/musicTheory';
import type { DrumPatternId } from '../audio/rhythmEngine';
import {
  evaluateReading,
  LiveNoteStabilizer,
  type AuditEvent,
  type CalibrationProfile,
  type EvaluationVerdict,
  type ExpectedTarget,
} from '../practice/evaluationEngine';
import { PRACTICE_EXERCISES, type ExerciseStep, type PracticeExercise } from '../practice/exercises';
import { FretboardSvg } from './FretboardSvg';

interface PracticeViewProps {
  calibration: CalibrationProfile;
  tuningId: string;
  onRecordAuditEvent: (event: AuditEvent) => void;
  onFlagFalseError: (eventId: string) => void;
  onOpenAuditTab: () => void;
}

type PracticeMode = 'wait' | 'play-along';

const VERDICT_LABEL: Record<EvaluationVerdict, string> = {
  correct: '✓ Correcto',
  close: '~ Casi (aceptado)',
  uncertain: '? Dudoso (no penaliza)',
  wrong: '✕ Nota distinta',
};

const ChordDiagramSvg: React.FC<{ chordId: string }> = ({ chordId }) => {
  const chord = BEGINNER_CHORDS[chordId];
  if (!chord) return null;

  const w = 186;
  const h = 194;
  const left = 26;
  const top = 36;
  const gridW = 132;
  const gridH = 126;
  const strStep = gridW / 5;
  const fretStep = gridH / 4;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="186" height="194" aria-label={`Diagrama del acorde ${chord.symbol}`}>
      <text
        x={w / 2}
        y={18}
        textAnchor="middle"
        fill="#f4b25c"
        fontSize="16"
        fontWeight="700"
        fontFamily="Space Grotesk, sans-serif"
      >
        {chord.symbol} — {chord.nameEs}
      </text>
      {/* Nut */}
      <rect x={left - 2} y={top} width={gridW + 4} height={5} fill="#e7dec8" rx="1" />

      {/* Frets */}
      {[1, 2, 3, 4].map((f) => (
        <line
          key={f}
          x1={left}
          y1={top + f * fretStep}
          x2={left + gridW}
          y2={top + f * fretStep}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.5"
        />
      ))}

      {/* Strings 6..1 */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const x = left + i * strStep;
        const fret = chord.frets[i];
        const finger = chord.fingers[i];
        return (
          <g key={i}>
            <line
              x1={x}
              y1={top + 4}
              x2={x}
              y2={top + gridH}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth={2.2 - i * 0.22}
            />
            {fret === null && (
              <text
                x={x}
                y={top - 6}
                textAnchor="middle"
                fill="#ec5d5d"
                fontSize="12"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                ×
              </text>
            )}
            {fret === 0 && (
              <circle cx={x} cy={top - 10} r="4.5" fill="none" stroke="#2fd08a" strokeWidth="1.8" />
            )}
            {fret !== null && fret > 0 && (
              <g>
                <circle
                  cx={x}
                  cy={top + (fret - 0.5) * fretStep}
                  r="9.5"
                  fill="#e69536"
                  stroke="#141210"
                  strokeWidth="1.5"
                />
                <text
                  x={x}
                  y={top + (fret - 0.5) * fretStep + 3.5}
                  textAnchor="middle"
                  fill="#141210"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {finger ?? ''}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
};

export const PracticeView: React.FC<PracticeViewProps> = ({
  calibration,
  tuningId,
  onRecordAuditEvent,
  onFlagFalseError,
  onOpenAuditTab,
}) => {
  const [selectedId, setSelectedId] = useState(PRACTICE_EXERCISES[0].id);
  const exercise: PracticeExercise =
    PRACTICE_EXERCISES.find((e) => e.id === selectedId) ?? PRACTICE_EXERCISES[0];

  const [mode, setMode] = useState<PracticeMode>('wait');
  const [bpm, setBpm] = useState(exercise.defaultBpm);
  const [pattern, setPattern] = useState<DrumPatternId>(exercise.defaultPattern);
  const [speedTrainer, setSpeedTrainer] = useState(true);
  const [isRunning, setIsRunning] = useState(false);

  const [stepIdx, setStepIdx] = useState(0);
  const [stepVerdicts, setStepVerdicts] = useState<Record<number, EvaluationVerdict>>({});
  const [lastEvent, setLastEvent] = useState<AuditEvent | null>(null);
  const [cleanLoops, setCleanLoops] = useState(0);
  const [liveMidi, setLiveMidi] = useState(0);
  const [beatPulse, setBeatPulse] = useState(-1);

  const stabilizerRef = useRef(new LiveNoteStabilizer());
  const stepIdxRef = useRef(0);
  const stepExpectedTimeRef = useRef<number>(0);
  const wrongInPassRef = useRef(0);
  const bpmRef = useRef(bpm);
  const modeRef = useRef(mode);
  const speedTrainerRef = useRef(speedTrainer);
  const exerciseRef = useRef(exercise);
  const calibrationRef = useRef(calibration);

  useEffect(() => {
    bpmRef.current = bpm;
    modeRef.current = mode;
    speedTrainerRef.current = speedTrainer;
    exerciseRef.current = exercise;
    calibrationRef.current = calibration;
    stepIdxRef.current = stepIdx;
  }, [bpm, mode, speedTrainer, exercise, calibration, stepIdx]);

  const tuning = GUITAR_TUNINGS.find((t) => t.id === tuningId) ?? GUITAR_TUNINGS[0];

  const selectExercise = (nextEx: PracticeExercise) => {
    stopPractice();
    setSelectedId(nextEx.id);
    setBpm(nextEx.defaultBpm);
    setPattern(nextEx.defaultPattern);
    setStepIdx(0);
    setStepVerdicts({});
    setLastEvent(null);
    setCleanLoops(0);
    wrongInPassRef.current = 0;
  };

  const stopPractice = () => {
    setIsRunning(false);
    setBeatPulse(-1);
    ampEngine.rhythm.stop();
    stabilizerRef.current.reset();
  };

  const resetRun = () => {
    setStepIdx(0);
    stepIdxRef.current = 0;
    setStepVerdicts({});
    setLastEvent(null);
    wrongInPassRef.current = 0;
    stabilizerRef.current.reset();
  };

  const startPractice = async () => {
    await ampEngine.ensureInitialized();
    resetRun();
    setIsRunning(true);
    stepExpectedTimeRef.current = performance.now();

    if (mode === 'play-along') {
      ampEngine.rhythm.setBpm(bpm);
      ampEngine.rhythm.setPattern(pattern);
      ampEngine.rhythm.start((tick) => {
        setBeatPulse(tick.beat);
        // Advance target step on every beat (or every 2 beats for chord drills)
        const ex = exerciseRef.current;
        const beatsPerStep = ex.steps[0]?.kind === 'chord' ? 2 : 1;
        if (tick.beat % beatsPerStep === 0) {
          stepExpectedTimeRef.current = performance.now();
          if (tick.bar > 0 || tick.beat > 0) {
            setStepIdx((prev) => {
              const next = prev + 1;
              if (next >= ex.steps.length) {
                // Completed pass
                if (wrongInPassRef.current === 0 && speedTrainerRef.current) {
                  setCleanLoops((c) => c + 1);
                  setBpm((cur) => {
                    const bumped = Math.min(165, cur + 5);
                    ampEngine.rhythm.setBpm(bumped);
                    return bumped;
                  });
                }
                wrongInPassRef.current = 0;
                setStepVerdicts({});
                return 0;
              }
              return next;
            });
          }
        }
      });
    }
  };

  // Keep rhythm params live while running
  useEffect(() => {
    ampEngine.rhythm.setBpm(bpm);
  }, [bpm]);

  useEffect(() => {
    ampEngine.rhythm.setPattern(pattern);
  }, [pattern]);

  useEffect(() => {
    return () => {
      ampEngine.rhythm.stop();
    };
  }, []);

  // Main real-time Pre-FX guitar evaluation loop
  useEffect(() => {
    if (!isRunning) return;
    let rafId = 0;

    const loop = () => {
      const cal = calibrationRef.current;
      const reading = ampEngine.readPitch(tuning, cal.noiseFloorDb);

      if (reading) {
        if (reading.hasSignal && reading.nearestMidi > 0 && reading.clarity >= 0.65) {
          setLiveMidi(reading.nearestMidi);
        }

        const shouldEval = stabilizerRef.current.shouldEvaluate(reading, cal, modeRef.current === 'wait' ? 260 : 210);
        if (shouldEval) {
          const ex = exerciseRef.current;
          const curIdx = stepIdxRef.current;
          const step = ex.steps[curIdx];
          if (step) {
            const target: ExpectedTarget = {
              kind: step.kind,
              stepIndex: curIdx,
              label: step.label,
              midi: step.midi,
              chordPitchClasses: step.chordId ? BEGINNER_CHORDS[step.chordId]?.pitchClasses : undefined,
              expectedTimeMs: modeRef.current === 'play-along' ? stepExpectedTimeRef.current : undefined,
            };

            const res = evaluateReading(reading, target, cal);
            const event: AuditEvent = {
              ...res,
              id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              flaggedFalseError: false,
            };

            setLastEvent(event);
            onRecordAuditEvent(event);
            setStepVerdicts((prev) => ({ ...prev, [curIdx]: event.verdict }));

            if (event.verdict === 'wrong') {
              wrongInPassRef.current++;
            }

            // In Wait Mode, advance automatically when note is accepted ('correct' or 'close')
            if (modeRef.current === 'wait' && (event.verdict === 'correct' || event.verdict === 'close')) {
              stabilizerRef.current.acknowledgeStepAdvance(reading.nearestMidi || step.midi, reading.timestampMs);
              const nextIdx = curIdx + 1;
              if (nextIdx >= ex.steps.length) {
                if (wrongInPassRef.current === 0) {
                  setCleanLoops((c) => c + 1);
                  if (speedTrainerRef.current) {
                    setBpm((cur) => Math.min(165, cur + 5));
                  }
                }
                wrongInPassRef.current = 0;
                setStepIdx(0);
                setStepVerdicts({});
              } else {
                setStepIdx(nextIdx);
              }
            }
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, tuning, onRecordAuditEvent]);

  const currentStep: ExerciseStep | undefined = exercise.steps[stepIdx];

  const playDemoSequence = async () => {
    await ampEngine.ensureInitialized();
    const stepMs = Math.round((60 / bpm) * 1000 * (exercise.steps[0]?.kind === 'chord' ? 1.4 : 0.75));
    exercise.steps.forEach((st, i) => {
      window.setTimeout(() => {
        if (st.kind === 'chord' && st.chordId) {
          const ch = BEGINNER_CHORDS[st.chordId];
          const midis: number[] = [];
          ch.frets.forEach((f, idx) => {
            if (f !== null) midis.push(fretToMidi(6 - idx, f));
          });
          void ampEngine.playReferenceChord(midis, 0.52, 1.1);
        } else {
          void ampEngine.playReferenceNote(st.midi, 0.58, 0.85);
        }
      }, i * stepMs);
    });
  };

  // Sends a synthesized guitar note through the REAL amp + pitch evaluator (handy for testing without guitar)
  const simulateCurrentTarget = (semitoneOffset = 0) => {
    if (!currentStep) return;
    if (currentStep.kind === 'chord' && currentStep.chordId) {
      const ch = BEGINNER_CHORDS[currentStep.chordId];
      const midis: number[] = [];
      ch.frets.forEach((f, idx) => {
        if (f !== null) midis.push(fretToMidi(6 - idx, f) + semitoneOffset);
      });
      void ampEngine.playDemoChord(midis, 0.78, 1.5);
    } else {
      void ampEngine.playDemoNote(currentStep.midi + semitoneOffset, 0.82, 1.4);
    }
  };

  return (
    <div className="practice-layout">
      {/* Exercise Selector Sidebar */}
      <aside className="chassis-panel" aria-label="Lista de ejercicios">
        <div className="panel-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="panel-title">Rutinas de Principiante</h2>
            <p className="panel-subtitle">5 ejercicios progresivos con escucha real</p>
          </div>
        </div>

        <div className="drill-list">
          {PRACTICE_EXERCISES.map((ex) => (
            <button
              key={ex.id}
              type="button"
              className={`drill-item ${ex.id === exercise.id ? 'active' : ''}`}
              onClick={() => selectExercise(ex)}
            >
              <div className="drill-meta">
                <span>{ex.category}</span>
                <span>{ex.level}</span>
              </div>
              <div className="drill-name">{ex.title}</div>
              <div className="drill-desc">{ex.summaryEs}</div>
            </button>
          ))}
        </div>
      </aside>

      {/* Active Drill Stage */}
      <section className="chassis-panel" aria-label="Zona de práctica guiada">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{exercise.title}</h2>
            <p className="panel-subtitle">{exercise.coachingTipEs}</p>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              id="btn-exercise-demo"
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => void playDemoSequence()}
            >
              <Volume2 size={14} /> Escuchar demo
            </button>
            <button
              id="btn-exercise-reset"
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={resetRun}
            >
              <RotateCcw size={13} /> Reiniciar
            </button>
            <button
              id="btn-exercise-start"
              type="button"
              className={`btn btn-sm ${isRunning ? 'btn-danger' : 'btn-primary'}`}
              onClick={() => (isRunning ? stopPractice() : void startPractice())}
            >
              {isRunning ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
              <span>{isRunning ? 'Detener práctica' : 'Iniciar práctica'}</span>
            </button>
          </div>
        </div>

        {/* Mode, BPM & Rhythm Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            padding: '10px 12px',
            background: 'var(--bg-inset)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className="segmented" role="group" aria-label="Modo de práctica">
              <button
                type="button"
                className={mode === 'wait' ? 'active' : ''}
                onClick={() => {
                  stopPractice();
                  setMode('wait');
                }}
                title="Espera pacientemente a que toques la nota correcta antes de avanzar"
              >
                Modo Espera (Wait)
              </button>
              <button
                type="button"
                className={mode === 'play-along' ? 'active' : ''}
                onClick={() => {
                  stopPractice();
                  setMode('play-along');
                }}
                title="Sigue el metrónomo o groove de batería a tiempo real"
              >
                Modo Ritmo (Play-Along)
              </button>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              <span className="mono-stat">BPM {bpm}</span>
              <input
                type="range"
                className="studio-slider"
                min={45}
                max={160}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                style={{ width: 96 }}
              />
            </label>

            <select
              className="io-select"
              value={pattern}
              onChange={(e) => setPattern(e.target.value as DrumPatternId)}
              aria-label="Patrón rítmico de acompañamiento"
            >
              <option value="metronome">Solo Metrónomo</option>
              <option value="rock">Batería Rock 4/4</option>
              <option value="blues-shuffle">Blues Shuffle</option>
              <option value="pop-acoustic">Pop Acústico</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={speedTrainer}
                onChange={(e) => setSpeedTrainer(e.target.checked)}
                style={{ accentColor: 'var(--amber)' }}
              />
              <span>Speed Trainer (+5 BPM por vuelta limpia)</span>
            </label>

            <span className="mono-stat" style={{ color: 'var(--emerald)' }}>
              Vueltas limpias: {cleanLoops}
            </span>

            {mode === 'play-along' && isRunning && (
              <div style={{ display: 'inline-flex', gap: 4 }} aria-label="Pulso del compás">
                {[0, 1, 2, 3].map((b) => (
                  <span
                    key={b}
                    className={`led-dot ${beatPulse === b ? (b === 0 ? 'on' : 'green') : ''}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Visual Stage: Fretboard OR Chord Diagram */}
        {currentStep?.kind === 'chord' && currentStep.chordId ? (
          <div className="chord-stage">
            <ChordDiagramSvg chordId={currentStep.chordId} />
            <div>
              <div className="section-label">Acorde actual · Paso {stepIdx + 1} de {exercise.steps.length}</div>
              <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: 22 }}>
                {currentStep.label}
              </h3>
              <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)' }}>{currentStep.hintEs}</p>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                Validación honesta activada: si un rasgueo suena complejo o alguna cuerda se apaga levemente, el sistema
                lo marca como <strong>? Dudoso</strong> en lugar de restarte puntos con falsos errores.
              </p>
            </div>
          </div>
        ) : (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <span className="mono-stat">
                Objetivo actual:{' '}
                <strong style={{ color: 'var(--amber-bright)' }}>
                  {currentStep?.label} {currentStep?.hintEs ? `— ${currentStep.hintEs}` : ''}
                </strong>
              </span>
              <span className="mono-stat">
                Tolerancia: {calibration.profileMode} (±{calibration.pitchToleranceCents}¢ · claridad ≥
                {Math.round(calibration.minClarity * 100)}%)
              </span>
            </div>

            <FretboardSvg
              targetString={currentStep?.stringNumber}
              targetFret={currentStep?.fret}
              targetFinger={currentStep?.finger}
              detectedMidi={liveMidi}
              interactive
              onPluckFret={(_s, _f, midi) => void ampEngine.playDemoNote(midi, 0.78, 1.4)}
            />
          </div>
        )}

        {/* Step Sequence Ribbon */}
        <div className="steps-ribbon" aria-label="Secuencia de pasos del ejercicio">
          {exercise.steps.map((st, idx) => {
            const v = stepVerdicts[idx];
            const isCurrent = idx === stepIdx;
            return (
              <div
                key={idx}
                className={`step-card ${isCurrent ? 'current' : ''} ${v ? `verdict-${v}` : ''}`}
              >
                <span className="step-sub">#{idx + 1}</span>
                <span className="step-main">
                  {st.kind === 'chord' ? st.chordId : `C${st.stringNumber}·T${st.fret}`}
                </span>
                <span className="step-sub">
                  {v === 'correct' && <Check size={12} color="var(--emerald)" />}
                  {v === 'close' && '~'}
                  {v === 'uncertain' && <HelpCircle size={12} color="var(--slate-uncertain)" />}
                  {v === 'wrong' && <X size={12} color="var(--crimson)" />}
                  {!v && (st.kind === 'chord' ? 'Acorde' : st.finger ? `Dedo ${st.finger}` : 'Al aire')}
                </span>
              </div>
            );
          })}
        </div>

        {/* Live Honest Verdict + Instant False-Error Flag Bar */}
        <div className={`feedback-banner ${lastEvent ? lastEvent.verdict : ''}`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {lastEvent ? (
                <>
                  <span className={`verdict-pill ${lastEvent.verdict}`}>
                    {VERDICT_LABEL[lastEvent.verdict]}
                  </span>
                  <span style={{ fontWeight: 600 }}>{lastEvent.reasonEs}</span>
                </>
              ) : (
                <span style={{ color: 'var(--text-secondary)' }}>
                  Pulsa <strong>Iniciar práctica</strong> y toca tu guitarra. Las lecturas con trasteo o baja claridad
                  se marcarán como <strong>?</strong> sin penalizar.
                </span>
              )}
            </div>
            {lastEvent && (
              <div className="mono-stat">
                Detectado: {lastEvent.detectedLabel} ({lastEvent.detectedFreqHz} Hz) · Claridad{' '}
                {Math.round(lastEvent.clarity * 100)}% · Desvío {lastEvent.centsOff > 0 ? '+' : ''}
                {lastEvent.centsOff}¢
                {lastEvent.timingOffsetMs !== null
                  ? ` · Tiempo ${lastEvent.timingOffsetMs > 0 ? '+' : ''}${lastEvent.timingOffsetMs} ms`
                  : ''}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {lastEvent && (lastEvent.verdict === 'wrong' || lastEvent.verdict === 'close') && (
              <button
                id="btn-flag-last-false-error"
                type="button"
                className="btn btn-sm btn-danger"
                disabled={lastEvent.flaggedFalseError}
                onClick={() => {
                  onFlagFalseError(lastEvent.id);
                  setLastEvent((prev) => (prev ? { ...prev, flaggedFalseError: true } : prev));
                }}
              >
                <Flag size={12} />
                <span>{lastEvent.flaggedFalseError ? 'Marcado en auditoría' : 'Fue un falso error'}</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={onOpenAuditTab}
              title="Revisar historial de detecciones y ajustar tolerancias automáticamente"
            >
              <ShieldAlert size={13} /> Revisión continua
            </button>
          </div>
        </div>

        {/* Convenient Simulator Controls for Testing Without Plugged Guitar */}
        <div
          style={{
            marginTop: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'var(--text-muted)',
          }}
        >
          <span>¿Probando antes de conectar la Behringer? Envía una cuerda real sintetizada al detector:</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => simulateCurrentTarget(0)}
            >
              <Sparkles size={12} /> Simular nota correcta
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => simulateCurrentTarget(2)}
            >
              Simular traste distinto (+2)
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
