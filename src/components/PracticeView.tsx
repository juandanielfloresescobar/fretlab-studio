import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Disc3,
  Flag,
  Flame,
  Hand,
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
import {
  computeTapTempoBpm,
  DRUM_PATTERN_OPTIONS,
  type DrumPatternId,
} from '../audio/rhythmEngine';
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
import { FretboardSvg, type FretHitEffect } from './FretboardSvg';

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
  const h = 148;
  const left = 22;
  const top = 28;
  const gridW = 122;
  const gridH = 100;
  const strStep = gridW / 5;
  const fretStep = gridH / 4;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="166" height="148" aria-label={`Acorde ${chord.symbol}`}>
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
      <rect x={left - 2} y={top} width={gridW + 4} height={4} fill="var(--fg-primary)" rx="1.5" />
      {[1, 2, 3, 4].map((f) => (
        <line
          key={f}
          x1={left}
          y1={top + f * fretStep}
          x2={left + gridW}
          y2={top + f * fretStep}
          stroke="var(--border-subtle)"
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

/**
 * Animated right-hand guitar pick & palm-mute visualizer.
 */
const PickActionBadge: React.FC<{ step?: ExerciseStep; isRunning: boolean }> = ({ step, isRunning }) => {
  if (!step) return null;
  const isPalmMute = step.kind === 'palm-mute' && step.palmMute;
  const dir = step.pickDir ?? 'down';
  const actionTitle = isPalmMute
    ? 'Palm Mute (PM)'
    : step.kind === 'pick-accent'
      ? step.dynamicTarget === 'accent'
        ? 'Acento Fuerte (>)'
        : 'Toque Suave (p)'
      : dir === 'down'
        ? 'Púa Abajo (↓)'
        : 'Púa Arriba (↑)';

  const iconClass = `pick-icon-wrap ${isPalmMute ? 'muted' : isRunning ? dir : ''}`;

  return (
    <div className="pick-stage-box" aria-label={`Técnica de mano derecha: ${actionTitle}`}>
      <div className={iconClass}>
        {isPalmMute ? (
          <Hand size={15} />
        ) : dir === 'down' ? (
          <ArrowDown size={15} strokeWidth={2.5} />
        ) : (
          <ArrowUp size={15} strokeWidth={2.5} />
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span className="section-kicker" style={{ fontSize: 9 }}>
          Mano derecha
        </span>
        <strong style={{ fontSize: 12, lineHeight: 1.1 }}>{actionTitle}</strong>
      </div>
    </div>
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
  const [drumsOn, setDrumsOn] = useState(false);
  const [drumVol, setDrumVol] = useState(65);
  const [speedTrainer, setSpeedTrainer] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);

  const [stepIdx, setStepIdx] = useState(0);
  const [stepVerdicts, setStepVerdicts] = useState<Record<number, EvaluationVerdict>>({});
  const [lastEvent, setLastEvent] = useState<AuditEvent | null>(null);
  const [hitEffect, setHitEffect] = useState<FretHitEffect | null>(null);
  const [cleanLoops, setCleanLoops] = useState(0);
  const [celebrationMsg, setCelebrationMsg] = useState<string | null>(null);
  const [liveMidi, setLiveMidi] = useState(0);
  const [beatPulse, setBeatPulse] = useState(-1);

  const stabilizerRef = useRef(new LiveNoteStabilizer());
  const stepIdxRef = useRef(0);
  const stepExpectedTimeRef = useRef<number>(0);
  const wrongInPassRef = useRef(0);
  const baselineDbRef = useRef(-24);
  const tapTimesRef = useRef<number[]>([]);
  const countInTimerRef = useRef<number | null>(null);
  const celebrateTimerRef = useRef<number | null>(null);
  const bpmRef = useRef(bpm);
  const drumVolRef = useRef(drumVol);
  const modeRef = useRef(mode);
  const speedTrainerRef = useRef(speedTrainer);
  const exerciseRef = useRef(exercise);
  const calibrationRef = useRef(calibration);

  useEffect(() => {
    bpmRef.current = bpm;
    drumVolRef.current = drumVol;
    modeRef.current = mode;
    speedTrainerRef.current = speedTrainer;
    exerciseRef.current = exercise;
    calibrationRef.current = calibration;
    stepIdxRef.current = stepIdx;
  }, [bpm, drumVol, mode, speedTrainer, exercise, calibration, stepIdx]);

  const tuning = getTuningById(tuningId);
  const dailyRoutine = getDailyRoutine(progress);
  const visibleExercises =
    filterTrack === 'Todos'
      ? PRACTICE_EXERCISES
      : PRACTICE_EXERCISES.filter((e) => e.track === filterTrack);
  const activePatternOption =
    DRUM_PATTERN_OPTIONS.find((opt) => opt.id === pattern) ?? DRUM_PATTERN_OPTIONS[0];

  const triggerCelebration = (nextBpm?: number) => {
    if (celebrateTimerRef.current !== null) window.clearTimeout(celebrateTimerRef.current);
    setCelebrationMsg(
      nextBpm ? `✓ Vuelta limpia · Speed Trainer → ${nextBpm} BPM` : '✓ ¡Vuelta limpia completada!',
    );
    celebrateTimerRef.current = window.setTimeout(() => setCelebrationMsg(null), 2800);
  };

  const stopPractice = () => {
    if (countInTimerRef.current !== null) {
      window.clearTimeout(countInTimerRef.current);
      countInTimerRef.current = null;
    }
    setCountInBeat(null);
    setIsRunning(false);
    setDrumsOn(false);
    setBeatPulse(-1);
    setLiveMidi(0);
    ampEngine.rhythm.stop();
    stabilizerRef.current.reset();
  };

  const resetRun = () => {
    setStepIdx(0);
    stepIdxRef.current = 0;
    setStepVerdicts({});
    setLastEvent(null);
    setHitEffect(null);
    setLiveMidi(0);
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
    setHitEffect(null);
    setLiveMidi(0);
    setCleanLoops(0);
    wrongInPassRef.current = 0;
  };

  const toggleDrums = async () => {
    if (mode === 'play-along' && isRunning) {
      setDrumsOn((prev) => !prev);
      return;
    }
    if (drumsOn) {
      ampEngine.rhythm.stop();
      setDrumsOn(false);
      setBeatPulse(-1);
      return;
    }
    await ampEngine.ensureInitialized();
    ampEngine.rhythm.setBpm(bpmRef.current);
    ampEngine.rhythm.setPattern(pattern);
    ampEngine.rhythm.setVolume(drumVolRef.current / 100);
    setDrumsOn(true);
    ampEngine.rhythm.start((tick) => setBeatPulse(tick.beat));
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const prev = tapTimesRef.current;
    if (prev.length > 0 && now - prev[prev.length - 1] > 2000) {
      tapTimesRef.current = [now];
      return;
    }
    tapTimesRef.current = [...prev.slice(-5), now];
    const tapped = computeTapTempoBpm(tapTimesRef.current);
    if (tapped !== null) {
      setBpm(Math.max(45, Math.min(165, tapped)));
    }
  };

  const beginPlayAlongLoop = () => {
    setCountInBeat(null);
    setIsRunning(true);
    setDrumsOn(true);
    stepExpectedTimeRef.current = performance.now();
    ampEngine.rhythm.setBpm(bpmRef.current);
    ampEngine.rhythm.setPattern(pattern);
    ampEngine.rhythm.setVolume(drumVolRef.current / 100);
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
                  const bumped = Math.min(165, bpmRef.current + 5);
                  setBpm(bumped);
                  ampEngine.rhythm.setBpm(bumped);
                  triggerCelebration(bumped);
                } else {
                  triggerCelebration();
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
  };

  const startPractice = async () => {
    await ampEngine.ensureInitialized();
    resetRun();

    if (mode === 'wait') {
      setIsRunning(true);
      stepExpectedTimeRef.current = performance.now();
      return;
    }

    // Play-Along Mode: stop any standalone Wait-Mode drums before the 4-beat count-in
    if (ampEngine.rhythm.isRunning()) {
      ampEngine.rhythm.stop();
      setDrumsOn(false);
    }

    // Smooth 4-beat visual + audible count-in before groove starts
    const beatMs = Math.round((60 / bpm) * 1000);
    let beat = 1;
    setCountInBeat(1);
    void ampEngine.playReferenceNote(76, 0.24, 0.08);

    const stepCountIn = () => {
      beat++;
      if (beat <= 4) {
        setCountInBeat(beat);
        void ampEngine.playReferenceNote(beat === 4 ? 81 : 76, 0.24, 0.08);
        countInTimerRef.current = window.setTimeout(stepCountIn, beatMs);
      } else {
        countInTimerRef.current = null;
        beginPlayAlongLoop();
      }
    };
    countInTimerRef.current = window.setTimeout(stepCountIn, beatMs);
  };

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
    ampEngine.rhythm.setVolume(drumsOn ? drumVol / 100 : 0);
  }, [drumVol, drumsOn]);

  useEffect(() => {
    return () => {
      if (countInTimerRef.current !== null) window.clearTimeout(countInTimerRef.current);
      if (celebrateTimerRef.current !== null) window.clearTimeout(celebrateTimerRef.current);
      ampEngine.rhythm.stop();
    };
  }, []);

  useEffect(() => {
    if (!isRunning) return;
    let rafId = 0;

    const loop = () => {
      const cal = calibrationRef.current;
      const reading = ampEngine.readPitch(tuning, cal.noiseFloorDb);

      if (reading) {
        if (reading.hasSignal && reading.nearestMidi > 0 && reading.clarity >= 0.62) {
          setLiveMidi(reading.nearestMidi);
        } else if (!reading.hasSignal) {
          setLiveMidi((cur) => (cur === 0 ? 0 : 0));
        }

        const shouldEval = stabilizerRef.current.shouldEvaluate(reading, cal, modeRef.current === 'wait' ? 230 : 190);
        if (shouldEval) {
          const ex = exerciseRef.current;
          const curIdx = stepIdxRef.current;
          const step = ex.steps[curIdx];
          if (step) {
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
            } else if (
              (event.verdict === 'correct' || event.verdict === 'close') &&
              step.stringNumber !== undefined &&
              step.fret !== undefined
            ) {
              setHitEffect({ stringNumber: step.stringNumber, fret: step.fret, key: Date.now() });
            }

            if (modeRef.current === 'wait' && (event.verdict === 'correct' || event.verdict === 'close')) {
              stabilizerRef.current.acknowledgeStepAdvance(reading.nearestMidi || step.midi, reading.timestampMs);
              const nextIdx = curIdx + 1;
              if (nextIdx >= ex.steps.length) {
                if (wrongInPassRef.current === 0) {
                  setCleanLoops((c) => c + 1);
                  onRecordCleanPass(ex.id, bpmRef.current, ex.steps.length);
                  if (speedTrainerRef.current) {
                    const bumped = Math.min(165, bpmRef.current + 5);
                    setBpm(bumped);
                    triggerCelebration(bumped);
                  } else {
                    triggerCelebration();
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
  const nextStep: ExerciseStep | undefined = exercise.steps[(stepIdx + 1) % exercise.steps.length];
  const exStats = progress.byExercise[exercise.id];
  const progressPct = Math.round((Object.keys(stepVerdicts).length / Math.max(1, exercise.steps.length)) * 100);

  const playDemoSequence = async () => {
    await ampEngine.ensureInitialized();
    const stepMs = Math.round((60 / bpm) * 1000 * (exercise.steps[0]?.kind === 'chord' ? 1.3 : 0.68));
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
          const dur = st.palmMute ? 0.24 : 0.72;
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

  const activeBusy = isRunning || countInBeat !== null;

  return (
    <div className="view-grid-split">
      {/* Left Sidebar: Daily Routine + 4 Filter Pills + 24-Exercise Library */}
      <aside className="panel panel-flex" aria-label="Rutina diaria y 24 ejercicios">
        <div className="panel-head">
          <h2 className="panel-title">Rutina Diaria</h2>
          <span className="mono-strong" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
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

        <div className="segmented" style={{ width: '100%', marginBottom: 8 }} role="group" aria-label="Filtrar ejercicios">
          {(['Todos', 'Púa', 'Blues', 'Nu Metal'] as FilterTrack[]).map((tr) => {
            const count =
              tr === 'Todos'
                ? PRACTICE_EXERCISES.length
                : PRACTICE_EXERCISES.filter((e) => e.track === tr).length;
            return (
              <button
                key={tr}
                type="button"
                style={{ flex: 1, padding: '2px 4px' }}
                className={filterTrack === tr ? 'active' : ''}
                onClick={() => setFilterTrack(tr)}
              >
                {tr === 'Todos' ? `Todos ${count}` : `${tr} ${count}`}
              </button>
            );
          })}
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono">
                    {ex.track.toUpperCase()} · {ex.focusTag}
                  </span>
                  <span className="mono">{st ? `★ ${st.bestBpm}` : `${ex.durationMin}m`}</span>
                </div>
                <div className="list-title">{ex.title}</div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Main Animated Practice Stage */}
      <section className="panel panel-flex" style={{ gap: 9, position: 'relative' }} aria-label="Zona activa de práctica">
        {/* Clean Header + Celebration Toast + Primary Action */}
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 className="panel-title">{exercise.title}</h2>
              <span className="mono">{getTuningById(exercise.recommendedTuning).shortName}</span>
              {celebrationMsg && <span className="celebrate-toast">{celebrationMsg}</span>}
            </div>
            <div className="list-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {exercise.coachingTipEs}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={() => onApplyRecommendedRig(exercise.recommendedPresetId, exercise.recommendedTuning)}
              title="Aplica el preset de ampli y afinación ideales para este ejercicio"
            >
              <Sliders size={11} /> Tono ideal
            </button>
            <button id="btn-exercise-demo" type="button" className="btn btn-xs btn-ghost" onClick={() => void playDemoSequence()}>
              <Volume2 size={12} /> Demo
            </button>
            <button id="btn-exercise-reset" type="button" className="btn btn-xs btn-ghost" onClick={resetRun} title="Reiniciar pasos">
              <RotateCcw size={11} />
            </button>
            <button
              id="btn-exercise-start"
              type="button"
              className={`btn btn-xs ${activeBusy ? 'btn-inv' : 'btn-inv'}`}
              onClick={() => (activeBusy ? stopPractice() : void startPractice())}
            >
              {activeBusy ? <Square size={10} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
              <span>{activeBusy ? 'Detener' : 'Practicar'}</span>
            </button>
          </div>
        </div>

        {/* Sleek Transport, Independent 7-Groove Drum Machine & Tap Tempo Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '5px 10px',
            background: 'var(--bg-inset)',
            borderRadius: 'var(--r-md)',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div className="segmented" role="group" aria-label="Modo de práctica">
              <button
                type="button"
                className={mode === 'wait' ? 'active' : ''}
                onClick={() => {
                  stopPractice();
                  setMode('wait');
                }}
              >
                Espera
              </button>
              <button
                type="button"
                className={mode === 'play-along' ? 'active' : ''}
                onClick={() => {
                  stopPractice();
                  setMode('play-along');
                }}
              >
                Ritmo (1-2-3-4)
              </button>
            </div>

            <button
              id="btn-practice-drums"
              type="button"
              className={`btn btn-xs ${drumsOn ? 'btn-inv' : ''}`}
              onClick={() => void toggleDrums()}
              title="Enciende o apaga la batería de acompañamiento (funciona incluso en Modo Espera)"
            >
              <Disc3 size={11} />
              <span>{drumsOn ? 'Batería ON' : 'Batería'}</span>
            </button>

            <select
              id="select-drum-pattern"
              className="io-select"
              style={{ maxWidth: 158 }}
              value={pattern}
              onChange={(e) => setPattern(e.target.value as DrumPatternId)}
              aria-label="Patrón de batería"
            >
              {DRUM_PATTERN_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <label
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              title={`Volumen de batería: ${drumVol}%`}
            >
              <Volume2 size={11} />
              <input
                type="range"
                className="bw-slider"
                min={0}
                max={100}
                value={drumVol}
                onChange={(e) => setDrumVol(Number(e.target.value))}
                aria-label="Volumen de batería"
                style={{ width: 52 }}
              />
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="mono-strong">{bpm} BPM</span>
              <input
                type="range"
                className="bw-slider"
                min={45}
                max={165}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                style={{ width: 68 }}
              />
            </label>

            <button
              id="btn-tap-tempo"
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={handleTapTempo}
              title="Pulsa al ritmo para marcar los BPM manualmente"
            >
              Tap
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={speedTrainer}
                onChange={(e) => setSpeedTrainer(e.target.checked)}
                style={{ accentColor: 'var(--fg-primary)' }}
              />
              <span>+5</span>
            </label>

            <span className="mono-strong">
              Vueltas: {cleanLoops} {exStats ? `· ★${exStats.bestBpm}` : ''}
            </span>

            {(drumsOn || (mode === 'play-along' && isRunning)) && (
              <div style={{ display: 'inline-flex', gap: 3 }} aria-label="Pulso de batería">
                {Array.from({ length: activePatternOption.beatsPerBar }).map((_, b) => (
                  <span key={b} className={`led ${beatPulse === b ? 'on' : ''}`} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Practice Hero: Current Target Cue + Animated Right-Hand Pick Visualizer */}
        <div className="practice-hero-strip">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="verdict-pill correct">
                PASO {stepIdx + 1}/{exercise.steps.length} · {currentStep?.label}
              </span>
              <span className="mono">{currentStep?.hintEs}</span>
            </div>
            <div className="practice-progress-track" aria-label={`Progreso de vuelta: ${progressPct}%`}>
              <div className="practice-progress-fill" style={{ width: `${Math.max(4, progressPct)}%` }} />
            </div>
          </div>

          <PickActionBadge step={currentStep} isRunning={isRunning} />
        </div>

        {/* Visual Target Stage (with Animated Count-In Overlay when starting Play-Along) */}
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          {countInBeat !== null && (
            <div className="countin-overlay" role="status" aria-live="polite">
              <div key={countInBeat} className="countin-number">
                {countInBeat}
              </div>
              <span className="mono-strong">PREPÁRATE PARA TOCAR...</span>
            </div>
          )}

          {currentStep?.kind === 'chord' && currentStep.chordId ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '176px minmax(0, 1fr)',
                gap: 16,
                alignItems: 'center',
                padding: '10px 14px',
                background: 'var(--bg-inset)',
                borderRadius: 'var(--r-md)',
                flex: 1,
              }}
            >
              <ChordDiagramBwSvg chordId={currentStep.chordId} />
              <div>
                <div className="section-kicker">ACORDE OBJETIVO</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, margin: '2px 0 4px' }}>
                  {currentStep.label}
                </div>
                <p style={{ margin: '0 0 8px', color: 'var(--fg-secondary)' }}>{currentStep.hintEs}</p>
                {nextStep?.chordId && nextStep.chordId !== currentStep.chordId && (
                  <span className="mono-strong">Siguiente cambio → {nextStep.label}</span>
                )}
              </div>
            </div>
          ) : (
            <FretboardSvg
              compact
              tuningId={exercise.recommendedTuning}
              targetString={currentStep?.stringNumber}
              targetFret={currentStep?.fret}
              targetFinger={currentStep?.finger}
              nextString={nextStep?.stringNumber}
              nextFret={nextStep?.fret}
              hitEffect={hitEffect}
              detectedMidi={liveMidi}
              interactive
              onPluckFret={(_s, _f, midi) => void ampEngine.playDemoNote(midi, 0.78, 1.3)}
            />
          )}
        </div>

        {/* Animated Steps Runway */}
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

        {/* Honest Feedback Bar + False-Error Audit Hook */}
        <div className={`feedback-bar ${lastEvent ? lastEvent.verdict : ''}`}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {lastEvent ? (
                <>
                  <span className={`verdict-pill ${lastEvent.verdict}`}>{VERDICT_LABEL[lastEvent.verdict]}</span>
                  <strong style={{ fontSize: 12 }}>{lastEvent.reasonEs}</strong>
                </>
              ) : (
                <span className="mono">
                  Pulsa <strong>Practicar</strong> o <strong>Espacio</strong>. El diapasón muestra la nota actual y un
                  anticipo punteado (<strong>SIG</strong>) de la siguiente.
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
