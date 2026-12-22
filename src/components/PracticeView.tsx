import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Flag,
  Flame,
  HelpCircle,
  Play,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import { BEGINNER_CHORDS, fretToMidi, getTuningById } from '../audio/musicTheory';
import type { DrumPatternId } from '../audio/rhythmEngine';
import {
  evaluateReading,
  LiveNoteStabilizer,
  type AuditEvent,
  type CalibrationProfile,
  type EvaluationVerdict,
  type ExpectedTarget,
} from '../practice/evaluationEngine';
import {
  PRACTICE_EXERCISES,
  type ExerciseStep,
  type ExerciseTrack,
  type PracticeExercise,
} from '../practice/exercises';
import {
  getDailyRoutine,
  type PracticeProgressState,
} from '../practice/progressStore';
import { FretboardSvg } from './FretboardSvg';

interface PracticeViewProps {
  calibration: CalibrationProfile;
  tuningId: string;
  progress: PracticeProgressState;
  onRecordCleanPass: (exerciseId: string, bpm: number, stepsCount: number) => void;
  onApplyRecommendedRig: (presetId: string, tuningId: string) => void;
  onRecordAuditEvent: (event: AuditEvent) => void;
  onFlagFalseError: (eventId: string) => void;
  onOpenAuditTab: () => void;
}

type PracticeMode = 'wait' | 'play-along';
type FilterTrack = 'Todos' | ExerciseTrack;

const VERDICT_LABEL: Record<EvaluationVerdict, string> = {
  correct: '✓ CORRECTO',
  close: '~ CASI',
  uncertain: '? DUDOSO (0 PENALIZACIÓN)',
  wrong: '✕ DISTINTA',
};

const ChordDiagramBwSvg: React.FC<{ chordId: string }> = ({ chordId }) => {
  const chord = BEGINNER_CHORDS[chordId];
  if (!chord) return null;
  const w = 166;
  const h = 152;
  const left = 22;
  const top = 28;
  const gridW = 122;
  const gridH = 104;
  const strStep = gridW / 5;
  const fretStep = gridH / 4;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="166" height="152" aria-label={`Acorde ${chord.symbol}`}>
      <text
        x={w / 2}
        y={15}
        textAnchor="middle"
        fill="var(--fg-primary)"
        fontSize="13.5"
        fontWeight="700"
        fontFamily="Space Grotesk, sans-serif"
      >
        {chord.symbol}
      </text>
      <rect x={left - 2} y={top} width={gridW + 4} height={4} fill="var(--fg-primary)" rx="1" />
      {[1, 2, 3, 4].map((f) => (
        <line
          key={f}
          x1={left}
          y1={top + f * fretStep}
          x2={left + gridW}
          y2={top + f * fretStep}
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
      ))}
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
              stroke="var(--fret-string)"
              strokeWidth={2 - i * 0.2}
            />
            {fret === null && (
              <text
                x={x}
                y={top - 5}
                textAnchor="middle"
                fill="var(--fg-muted)"
                fontSize="11"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                ×
              </text>
            )}
            {fret === 0 && (
              <circle cx={x} cy={top - 8} r="4" fill="none" stroke="var(--fg-primary)" strokeWidth="1.6" />
            )}
            {fret !== null && fret > 0 && (
              <g>
                <circle cx={x} cy={top + (fret - 0.5) * fretStep} r="8.5" fill="var(--inv-bg)" />
                <text
                  x={x}
                  y={top + (fret - 0.5) * fretStep + 3}
                  textAnchor="middle"
                  fill="var(--inv-fg)"
                  fontSize="9.5"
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
  progress,
  onRecordCleanPass,
  onApplyRecommendedRig,
  onRecordAuditEvent,
  onFlagFalseError,
  onOpenAuditTab,
}) => {
  const [filterTrack, setFilterTrack] = useState<FilterTrack>('Todos');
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
  const baselineDbRef = useRef(-24);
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

  const tuning = getTuningById(tuningId);
  const dailyRoutine = getDailyRoutine(progress);
  const visibleExercises =
    filterTrack === 'Todos'
      ? PRACTICE_EXERCISES
      : PRACTICE_EXERCISES.filter((e) => e.track === filterTrack);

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
        const ex = exerciseRef.current;
        const beatsPerStep = ex.steps[0]?.kind === 'chord' ? 2 : 1;
        if (tick.beat % beatsPerStep === 0) {
          stepExpectedTimeRef.current = performance.now();
          if (tick.bar > 0 || tick.beat > 0) {
            setStepIdx((prev) => {
              const next = prev + 1;
              if (next >= ex.steps.length) {
                if (wrongInPassRef.current === 0) {
                  setCleanLoops((c) => c + 1);
                  onRecordCleanPass(ex.id, bpmRef.current, ex.steps.length);
                  if (speedTrainerRef.current) {
                    setBpm((cur) => {
                      const bumped = Math.min(165, cur + 5);
                      ampEngine.rhythm.setBpm(bumped);
                      return bumped;
                    });
                  }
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

  // Respond to global Spacebar shortcut via DOM event
  useEffect(() => {
    const handler = () => {
      const btn = document.getElementById('btn-exercise-start');
      btn?.click();
    };
    window.addEventListener('fretlab:toggle-play', handler);
    return () => window.removeEventListener('fretlab:toggle-play', handler);
  }, []);

  useEffect(() => {
    ampEngine.rhythm.setBpm(bpm);
  }, [bpm]);

  useEffect(() => {
    ampEngine.rhythm.setPattern(pattern);
  }, [pattern]);

  useEffect(() => {
    return () => ampEngine.rhythm.stop();
  }, []);

  // Main real-time Pre-FX evaluation loop
  useEffect(() => {
    if (!isRunning) return;
    let rafId = 0;

    const loop = () => {
      const cal = calibrationRef.current;
      const reading = ampEngine.readPitch(tuning, cal.noiseFloorDb);

      if (reading) {
        if (reading.hasSignal && reading.nearestMidi > 0 && reading.clarity >= 0.62) {
          setLiveMidi(reading.nearestMidi);
        }

        const shouldEval = stabilizerRef.current.shouldEvaluate(reading, cal, modeRef.current === 'wait' ? 230 : 190);
        if (shouldEval) {
          const ex = exerciseRef.current;
          const curIdx = stepIdxRef.current;
          const step = ex.steps[curIdx];
          if (step) {
            // Track gentle running baseline dB for dynamic Pick Accent drills
            if (step.dynamicTarget === 'soft' || step.kind !== 'pick-accent') {
              baselineDbRef.current = baselineDbRef.current * 0.7 + reading.db * 0.3;
            }

            const target: ExpectedTarget = {
              kind: step.kind,
              stepIndex: curIdx,
              label: step.label,
              midi: step.midi,
              chordPitchClasses: step.chordId ? BEGINNER_CHORDS[step.chordId]?.pitchClasses : undefined,
              expectedTimeMs: modeRef.current === 'play-along' ? stepExpectedTimeRef.current : undefined,
              dynamicTarget: step.dynamicTarget,
              baselineDb: baselineDbRef.current,
              palmMuteExpected: step.palmMute,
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

            if (modeRef.current === 'wait' && (event.verdict === 'correct' || event.verdict === 'close')) {
              stabilizerRef.current.acknowledgeStepAdvance(reading.nearestMidi || step.midi, reading.timestampMs);
              const nextIdx = curIdx + 1;
              if (nextIdx >= ex.steps.length) {
                if (wrongInPassRef.current === 0) {
                  setCleanLoops((c) => c + 1);
                  onRecordCleanPass(ex.id, bpmRef.current, ex.steps.length);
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
  }, [isRunning, tuning, onRecordAuditEvent, onRecordCleanPass]);

  const currentStep: ExerciseStep | undefined = exercise.steps[stepIdx];
  const exStats = progress.byExercise[exercise.id];

  const playDemoSequence = async () => {
    await ampEngine.ensureInitialized();
    const stepMs = Math.round((60 / bpm) * 1000 * (exercise.steps[0]?.kind === 'chord' ? 1.3 : 0.7));
    const exTuning = getTuningById(exercise.recommendedTuning);
    exercise.steps.forEach((st, i) => {
      window.setTimeout(() => {
        if (st.kind === 'chord' && st.chordId) {
          const ch = BEGINNER_CHORDS[st.chordId];
          const midis: number[] = [];
          ch.frets.forEach((f, idx) => {
            if (f !== null) midis.push(fretToMidi(6 - idx, f, exTuning));
          });
          void ampEngine.playReferenceChord(midis, 0.52, 1.0);
        } else {
          const dur = st.palmMute ? 0.25 : 0.75;
          const vel = st.dynamicTarget === 'soft' ? 0.35 : 0.65;
          void ampEngine.playReferenceNote(st.midi, vel, dur);
        }
      }, i * stepMs);
    });
  };

  const simulateCurrentTarget = (semitoneOffset = 0) => {
    if (!currentStep) return;
    if (currentStep.kind === 'chord' && currentStep.chordId) {
      const ch = BEGINNER_CHORDS[currentStep.chordId];
      const exTuning = getTuningById(exercise.recommendedTuning);
      const midis: number[] = [];
      ch.frets.forEach((f, idx) => {
        if (f !== null) midis.push(fretToMidi(6 - idx, f, exTuning) + semitoneOffset);
      });
      void ampEngine.playDemoChord(midis, 0.78, 1.4);
    } else {
      const vel = currentStep.dynamicTarget === 'soft' ? 0.42 : 0.88;
      void ampEngine.playDemoNote(currentStep.midi + semitoneOffset, vel, 1.2);
    }
  };

  return (
    <div className="view-grid-split">
      {/* Left Sidebar: Daily Routine + Track Filter + Scrollable 15-Exercise List */}
      <aside className="panel panel-flex" aria-label="Rutina diaria y 15 ejercicios">
        <div className="panel-head">
          <h2 className="panel-title">Rutina Diaria</h2>
          <span className="mono-strong" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <Flame size={12} /> {progress.streakDays}d
          </span>
        </div>

        <div className="routine-strip">
          {dailyRoutine.map((slot) => (
            <button
              key={slot.exerciseId}
              type="button"
              className={`routine-pill ${slot.done ? 'done' : ''}`}
              title={slot.title}
              onClick={() => {
                const ex = PRACTICE_EXERCISES.find((e) => e.id === slot.exerciseId);
                if (ex) selectExercise(ex);
              }}
            >
              <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 9.5 }}>
                {slot.done ? '✓ ' : ''}
                {slot.slotLabel}
              </strong>
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
                {slot.title.split('(')[0].trim()}
              </span>
            </button>
          ))}
        </div>

        <div className="segmented" style={{ width: '100%', marginBottom: 7 }} role="group" aria-label="Filtrar ruta">
          {(['Todos', 'Púa', 'Blues', 'Nu Metal'] as FilterTrack[]).map((tr) => (
            <button
              key={tr}
              type="button"
              style={{ flex: 1 }}
              className={filterTrack === tr ? 'active' : ''}
              onClick={() => setFilterTrack(tr)}
            >
              {tr}
            </button>
          ))}
        </div>

        <div className="scroll-list">
          {visibleExercises.map((ex) => {
            const st = progress.byExercise[ex.id];
            return (
              <button
                key={ex.id}
                type="button"
                className={`list-card ${ex.id === exercise.id ? 'active' : ''}`}
                onClick={() => selectExercise(ex)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="mono">
                    {ex.track.toUpperCase()} · {ex.level}
                  </span>
                  <span className="mono">{st ? `★ ${st.bestBpm} BPM` : `${ex.defaultBpm} BPM`}</span>
                </div>
                <div className="list-title">{ex.title}</div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Main Practice Stage (Zero Page Scroll) */}
      <section className="panel panel-flex" style={{ gap: 8 }} aria-label="Zona activa de práctica">
        {/* Header & Transport */}
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div style={{ minWidth: 0 }}>
            <h2 className="panel-title">
              {exercise.title}
              <span className="mono">({getTuningById(exercise.recommendedTuning).shortName})</span>
            </h2>
            <div className="list-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {exercise.coachingTipEs}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={() => onApplyRecommendedRig(exercise.recommendedPresetId, exercise.recommendedTuning)}
              title="Carga automáticamente el preset de ampli y la afinación recomendada para este ejercicio"
            >
              <Sliders size={11} /> Tono ideal
            </button>
            <button id="btn-exercise-demo" type="button" className="btn btn-xs btn-ghost" onClick={() => void playDemoSequence()}>
              <Volume2 size={12} /> Demo
            </button>
            <button id="btn-exercise-reset" type="button" className="btn btn-xs btn-ghost" onClick={resetRun}>
              <RotateCcw size={11} />
            </button>
            <button
              id="btn-exercise-start"
              type="button"
              className={`btn btn-xs ${isRunning ? 'btn-inv' : ''}`}
              onClick={() => (isRunning ? stopPractice() : void startPractice())}
            >
              {isRunning ? <Square size={10} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
              <span>{isRunning ? 'Detener [Espacio]' : 'Iniciar [Espacio]'}</span>
            </button>
          </div>
        </div>

        {/* Mode, BPM, Groove, Speed Trainer & Progress */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '5px 8px',
            background: 'var(--bg-inset)',
            border: '1px solid var(--border-hair)',
            borderRadius: 'var(--r-md)',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="segmented" role="group" aria-label="Modo de práctica">
              <button
                type="button"
                className={mode === 'wait' ? 'active' : ''}
                onClick={() => {
                  stopPractice();
                  setMode('wait');
                }}
              >
                Espera (Wait)
              </button>
              <button
                type="button"
                className={mode === 'play-along' ? 'active' : ''}
                onClick={() => {
                  stopPractice();
                  setMode('play-along');
                }}
              >
                Ritmo (Play-Along)
              </button>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="mono-strong">{bpm} BPM</span>
              <input
                type="range"
                className="bw-slider"
                min={45}
                max={165}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                style={{ width: 78 }}
              />
            </label>

            <select
              className="io-select"
              style={{ maxWidth: 138 }}
              value={pattern}
              onChange={(e) => setPattern(e.target.value as DrumPatternId)}
              aria-label="Patrón rítmico"
            >
              <option value="metronome">Metrónomo</option>
              <option value="rock">Batería Rock</option>
              <option value="blues-shuffle">Blues Shuffle</option>
              <option value="pop-acoustic">Pop Groove</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={speedTrainer}
                onChange={(e) => setSpeedTrainer(e.target.checked)}
                style={{ accentColor: 'var(--fg-primary)' }}
              />
              <span>+5 BPM</span>
            </label>

            <span className="mono-strong">
              Vueltas: {cleanLoops} {exStats ? `· Récord: ${exStats.bestBpm}` : ''}
            </span>

            {mode === 'play-along' && isRunning && (
              <div style={{ display: 'inline-flex', gap: 3 }}>
                {[0, 1, 2, 3].map((b) => (
                  <span key={b} className={`led ${beatPulse === b ? 'on' : ''}`} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Visual Target Stage: Fretboard OR Chord Diagram + Right-Hand Pick Cue */}
        {currentStep?.kind === 'chord' && currentStep.chordId ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '176px minmax(0, 1fr)',
              gap: 14,
              alignItems: 'center',
              padding: '8px 12px',
              background: 'var(--bg-inset)',
              border: '1px solid var(--border-hair)',
              borderRadius: 'var(--r-md)',
            }}
          >
            <ChordDiagramBwSvg chordId={currentStep.chordId} />
            <div>
              <div className="section-kicker">
                PASO {stepIdx + 1}/{exercise.steps.length} · ACORDE
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700, margin: '2px 0 4px' }}>
                {currentStep.label}
              </div>
              <p style={{ margin: '0 0 6px', color: 'var(--fg-secondary)' }}>{currentStep.hintEs}</p>
              <span className="mono">
                Evaluación espectral honesta: si una cuerda suena apagada se marca "?" sin castigarte.
              </span>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="verdict-pill correct">
                  {currentStep?.shortTag ? `${currentStep.shortTag} · ` : ''}
                  {currentStep?.label}
                </span>
                <span className="mono">{currentStep?.hintEs}</span>
              </div>
              <span className="mono">
                {calibration.profileMode} (±{calibration.pitchToleranceCents}¢ · ≥{Math.round(calibration.minClarity * 100)}%)
              </span>
            </div>

            <FretboardSvg
              compact
              tuningId={exercise.recommendedTuning}
              targetString={currentStep?.stringNumber}
              targetFret={currentStep?.fret}
              targetFinger={currentStep?.finger}
              detectedMidi={liveMidi}
              interactive
              onPluckFret={(_s, _f, midi) => void ampEngine.playDemoNote(midi, 0.78, 1.3)}
            />
          </div>
        )}

        {/* Compact Steps Ribbon */}
        <div className="steps-ribbon" aria-label="Pasos del ejercicio">
          {exercise.steps.map((st, idx) => {
            const v = stepVerdicts[idx];
            return (
              <div
                key={idx}
                className={`step-card ${idx === stepIdx ? 'current' : ''} ${v ? `verdict-${v}` : ''}`}
              >
                <span className="step-sub">
                  #{idx + 1} {st.shortTag ? `· ${st.shortTag}` : ''}
                </span>
                <span className="step-main">
                  {st.kind === 'chord' ? st.chordId?.replace('Drop', '') : `C${st.stringNumber}·T${st.fret}`}
                </span>
                <span className="step-sub">
                  {v === 'correct' && <Check size={11} />}
                  {v === 'close' && '~'}
                  {v === 'uncertain' && <HelpCircle size={11} />}
                  {v === 'wrong' && <X size={11} />}
                  {!v && (st.kind === 'chord' ? 'Acorde' : st.finger ? `D${st.finger}` : 'Al aire')}
                </span>
              </div>
            );
          })}
        </div>

        {/* Honest Feedback Bar + Instant False-Error Flag */}
        <div className={`feedback-bar ${lastEvent ? lastEvent.verdict : ''}`} style={{ marginTop: 'auto' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {lastEvent ? (
                <>
                  <span className={`verdict-pill ${lastEvent.verdict}`}>{VERDICT_LABEL[lastEvent.verdict]}</span>
                  <strong style={{ fontSize: 12 }}>{lastEvent.reasonEs}</strong>
                </>
              ) : (
                <span className="mono">
                  Pulsa <strong>Iniciar</strong> o <strong>Espacio</strong> y toca tu guitarra. Lecturas dudosas se
                  marcan <strong>?</strong> sin penalizar.
                </span>
              )}
            </div>
            {lastEvent && (
              <div className="mono" style={{ marginTop: 2 }}>
                {lastEvent.detectedLabel} ({lastEvent.detectedFreqHz} Hz) · Claridad {Math.round(lastEvent.clarity * 100)}%
                · {lastEvent.centsOff > 0 ? '+' : ''}
                {lastEvent.centsOff}¢ · {lastEvent.db} dB
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 5, flexShrink: 0, flexWrap: 'wrap' }}>
            {lastEvent && (lastEvent.verdict === 'wrong' || lastEvent.verdict === 'close') && (
              <button
                id="btn-flag-last-false-error"
                type="button"
                className="btn btn-xs btn-inv"
                disabled={lastEvent.flaggedFalseError}
                onClick={() => {
                  onFlagFalseError(lastEvent.id);
                  setLastEvent((prev) => (prev ? { ...prev, flaggedFalseError: true } : prev));
                }}
              >
                <Flag size={11} />
                <span>{lastEvent.flaggedFalseError ? 'En auditoría' : 'Fue un falso error'}</span>
              </button>
            )}
            <button type="button" className="btn btn-xs btn-ghost" onClick={onOpenAuditTab}>
              <ShieldAlert size={11} /> Auditoría
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => simulateCurrentTarget(0)}>
              <Sparkles size={11} /> Simular ✓
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => simulateCurrentTarget(2)}>
              Simular +2
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
