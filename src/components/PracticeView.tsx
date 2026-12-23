import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Disc3,
  Eye,
  Flag,
  Flame,
  Gauge,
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
import {
  BEGINNER_CHORDS,
  FINGER_LABELS_ES,
  fretToMidi,
  getTuningById,
} from '../audio/musicTheory';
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
  ONE_MINUTE_PAIRS,
  STRUMMING_PATTERNS,
} from '../practice/chordTrainersData';
import {
  getDailyRoutine,
  type PracticeProgressState,
} from '../practice/progressStore';
import {
  OneMinuteChangesStage,
  StrummingPatternsStage,
} from './ChordTrainers';
import {
  FretboardSvg,
  LeftHandFingerGuide,
  type FretHitEffect,
} from './FretboardSvg';

interface PracticeViewProps {
  calibration: CalibrationProfile;
  tuningId: string;
  progress: PracticeProgressState;
  onRecordCleanPass: (exerciseId: string, bpm: number, stepsCount: number) => void;
  onRecordChordChangeBest: (pairKey: string, changes: number) => void;
  onApplyRecommendedRig: (presetId: string, tuningId: string) => void;
  onOpenGuidedTuner: (targetTuningId: string) => void;
  onOpenChordGuide: (chordId?: string) => void;
  onPracticeActiveChange?: (active: boolean) => void;
  onRecordAuditEvent: (event: AuditEvent) => void;
  onFlagFalseError: (eventId: string) => void;
  onOpenAuditTab: () => void;
}

type PracticeMode = 'wait' | 'play-along';
type PracticeArea = 'drills' | 'changes' | 'strum';
type FilterTrack = 'Todos' | ExerciseTrack;

const VERDICT_LABEL: Record<EvaluationVerdict, string> = {
  correct: '✓ CORRECTO',
  close: '~ CASI',
  uncertain: '? DUDOSO (0 PENALIZACIÓN)',
  wrong: '✕ DISTINTA',
};

export const ChordDiagramBwSvg: React.FC<{ chordId: string; large?: boolean }> = ({
  chordId,
  large = false,
}) => {
  const chord = BEGINNER_CHORDS[chordId];
  if (!chord) return null;
  const w = large ? 228 : 188;
  const h = large ? 204 : 172;
  const left = 28;
  const top = 34;
  const gridW = w - 56;
  const gridH = h - 66;
  const strStep = gridW / 5;
  const fretStep = gridH / 5;
  const stringLabels = ['6ª', '5ª', '4ª', '3ª', '2ª', '1ª'];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-label={`Acorde ${chord.symbol}`}>
      <text
        x={w / 2}
        y={16}
        textAnchor="middle"
        fill="var(--fg-primary)"
        fontSize={large ? '15.5' : '14'}
        fontWeight="700"
        fontFamily="Space Grotesk, sans-serif"
      >
        {chord.symbol}
      </text>
      <rect x={left - 2} y={top} width={gridW + 4} height={4.5} fill="var(--fg-primary)" rx="1.5" />
      {[1, 2, 3, 4, 5].map((f) => (
        <g key={f}>
          <line
            x1={left}
            y1={top + f * fretStep}
            x2={left + gridW}
            y2={top + f * fretStep}
            stroke="var(--border-subtle)"
            strokeWidth="1.2"
          />
          <text
            x={left - 11}
            y={top + (f - 0.5) * fretStep + 3.5}
            textAnchor="middle"
            fill="var(--fg-muted)"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
          >
            {f}
          </text>
        </g>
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
              strokeWidth={2.2 - i * 0.24}
            />
            {fret === null && (
              <text
                x={x}
                y={top - 6}
                textAnchor="middle"
                fill="var(--fg-muted)"
                fontSize="12"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                ×
              </text>
            )}
            {fret === 0 && (
              <circle cx={x} cy={top - 9} r="4.5" fill="none" stroke="var(--fg-primary)" strokeWidth="1.8" />
            )}
            {fret !== null && fret > 0 && (
              <g>
                <circle cx={x} cy={top + (fret - 0.5) * fretStep} r={large ? 10 : 8.8} fill="var(--inv-bg)" />
                <text
                  x={x}
                  y={top + (fret - 0.5) * fretStep + 3.5}
                  textAnchor="middle"
                  fill="var(--inv-fg)"
                  fontSize={large ? '10.5' : '9.5'}
                  fontWeight="800"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {finger ?? '●'}
                </text>
              </g>
            )}
            <text
              x={x}
              y={top + gridH + 15}
              textAnchor="middle"
              fill="var(--fg-muted)"
              fontSize="9.5"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
            >
              {stringLabels[i]}
            </text>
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
  onRecordChordChangeBest,
  onApplyRecommendedRig,
  onOpenGuidedTuner,
  onOpenChordGuide,
  onPracticeActiveChange,
  onRecordAuditEvent,
  onFlagFalseError,
  onOpenAuditTab,
}) => {
  const [practiceArea, setPracticeArea] = useState<PracticeArea>('drills');
  const [selectedPairId, setSelectedPairId] = useState(ONE_MINUTE_PAIRS[0].id);
  const [customChordA, setCustomChordA] = useState(ONE_MINUTE_PAIRS[0].chordA);
  const [customChordB, setCustomChordB] = useState(ONE_MINUTE_PAIRS[0].chordB);
  const [selectedStrumId, setSelectedStrumId] = useState(STRUMMING_PATTERNS[1].id);
  const [subTrainerActive, setSubTrainerActive] = useState(false);

  const selectedPair = ONE_MINUTE_PAIRS.find((p) => p.id === selectedPairId) ?? ONE_MINUTE_PAIRS[0];
  const selectedStrum = STRUMMING_PATTERNS.find((s) => s.id === selectedStrumId) ?? STRUMMING_PATTERNS[0];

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
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [dismissedTuningKey, setDismissedTuningKey] = useState<string | null>(null);

  const [stepIdx, setStepIdx] = useState(0);
  const [stepVerdicts, setStepVerdicts] = useState<Record<number, EvaluationVerdict>>({});
  const [lastEvent, setLastEvent] = useState<AuditEvent | null>(null);
  const [hitEffect, setHitEffect] = useState<FretHitEffect | null>(null);
  const [cleanLoops, setCleanLoops] = useState(0);
  const [celebrationMsg, setCelebrationMsg] = useState<string | null>(null);
  const [liveMidi, setLiveMidi] = useState(0);
  const [liveNoteText, setLiveNoteText] = useState<string | null>(null);
  const [beatPulse, setBeatPulse] = useState(-1);

  const stabilizerRef = useRef(new LiveNoteStabilizer());
  const stepIdxRef = useRef(0);
  const stepExpectedTimeRef = useRef<number>(0);
  const wrongInPassRef = useRef(0);
  const baselineDbRef = useRef(-24);
  const tapTimesRef = useRef<number[]>([]);
  const countInTimerRef = useRef<number | null>(null);
  const celebrateTimerRef = useRef<number | null>(null);
  const previewTimersRef = useRef<number[]>([]);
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

  useEffect(() => {
    onPracticeActiveChange?.(isRunning || drumsOn || isPreviewing || subTrainerActive);
    return () => {
      onPracticeActiveChange?.(false);
    };
  }, [isRunning, drumsOn, isPreviewing, subTrainerActive, onPracticeActiveChange]);

  const tuning = getTuningById(tuningId);
  const recommendedTuning = getTuningById(exercise.recommendedTuning);
  const tuningMismatchKey = `${exercise.id}:${tuningId}`;
  const showTuningMismatch =
    exercise.recommendedTuning !== tuningId && dismissedTuningKey !== tuningMismatchKey;

  const dailyRoutine = getDailyRoutine(progress);
  const visibleExercises =
    filterTrack === 'Todos'
      ? PRACTICE_EXERCISES
      : PRACTICE_EXERCISES.filter((e) => e.track === filterTrack);
  const activePatternOption =
    DRUM_PATTERN_OPTIONS.find((opt) => opt.id === pattern) ?? DRUM_PATTERN_OPTIONS[0];

  const clearPreviewTimers = () => {
    for (const id of previewTimersRef.current) {
      window.clearTimeout(id);
    }
    previewTimersRef.current = [];
  };

  const stopPreview = () => {
    clearPreviewTimers();
    setIsPreviewing(false);
  };

  const triggerCelebration = (nextBpm?: number) => {
    if (celebrateTimerRef.current !== null) window.clearTimeout(celebrateTimerRef.current);
    setCelebrationMsg(
      nextBpm ? `✓ Vuelta limpia · Speed Trainer → ${nextBpm} BPM` : '✓ ¡Vuelta limpia completada!',
    );
    celebrateTimerRef.current = window.setTimeout(() => setCelebrationMsg(null), 2800);
  };

  const stopPractice = () => {
    stopPreview();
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
    stopPreview();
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
    stopPreview();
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
    if (practiceArea !== 'drills') return;
    const handler = () => {
      const btn = document.getElementById('btn-exercise-start');
      btn?.click();
    };
    window.addEventListener('fretlab:toggle-play', handler);
    return () => window.removeEventListener('fretlab:toggle-play', handler);
  }, [practiceArea]);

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
      clearPreviewTimers();
      if (countInTimerRef.current !== null) window.clearTimeout(countInTimerRef.current);
      if (celebrateTimerRef.current !== null) window.clearTimeout(celebrateTimerRef.current);
      ampEngine.rhythm.stop();
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastLiveMidi = 0;
    let lastLiveSignalTs = 0;

    const loop = (ts: number) => {
      const cal = calibrationRef.current;
      const ex = exerciseRef.current;
      const curIdx = stepIdxRef.current;
      const step = ex.steps[curIdx];
      const expectedMidi = step && step.kind !== 'chord' ? step.midi : undefined;
      const reading = ampEngine.readPitch(
        tuning,
        cal.noiseFloorDb,
        440,
        isRunning ? expectedMidi : undefined,
        isRunning ? stabilizerRef.current.getSuppressedMidi() : null,
      );

      if (reading) {
        if (reading.hasSignal && reading.nearestMidi > 0 && reading.clarity >= 0.58) {
          lastLiveSignalTs = ts;
          if (reading.nearestMidi !== lastLiveMidi) {
            lastLiveMidi = reading.nearestMidi;
            setLiveMidi(reading.nearestMidi);
            setLiveNoteText(
              `${reading.noteNameEs} (${reading.noteName}${reading.octave}) · ${Math.round(reading.frequency)} Hz`,
            );
          }
        } else if (lastLiveMidi !== 0 && ts - lastLiveSignalTs > 260) {
          lastLiveMidi = 0;
          setLiveMidi(0);
          setLiveNoteText(null);
        }

        if (isRunning) {
          const beatMs = (60 / Math.max(45, bpmRef.current)) * 1000;
          const minIntervalMs =
            modeRef.current === 'wait'
              ? Math.max(115, Math.min(165, Math.round(beatMs * 0.22)))
              : Math.max(105, Math.min(155, Math.round(beatMs * 0.2)));

          const shouldEval = stabilizerRef.current.shouldEvaluate(reading, cal, minIntervalMs, expectedMidi);
          if (shouldEval && step) {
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
              stabilizerRef.current.acknowledgeStepAdvance(step.midi, reading.timestampMs);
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
                stepIdxRef.current = 0;
                setStepIdx(0);
                setStepVerdicts({});
              } else {
                stepIdxRef.current = nextIdx;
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
  const progressPct = isPreviewing
    ? Math.round(((stepIdx + 1) / Math.max(1, exercise.steps.length)) * 100)
    : Math.round((Object.keys(stepVerdicts).length / Math.max(1, exercise.steps.length)) * 100);

  /**
   * Animated Guided Preview: walks visually AND audibly through every fret, finger,
   * string vibration, and right-hand pick stroke through the real stereo speaker cabinet
   * so beginners see exactly how to play before starting!
   */
  const toggleAnimatedPreview = async () => {
    if (isPreviewing) {
      stopPreview();
      return;
    }

    stopPractice();
    await ampEngine.ensureInitialized();
    setStepVerdicts({});
    setLastEvent(null);
    setStepIdx(0);
    setIsPreviewing(true);

    const isChordEx = exercise.steps[0]?.kind === 'chord';
    const stepMs = Math.max(360, Math.round((60 / bpm) * 1000 * (isChordEx ? 1.45 : 0.85)));
    const exTuning = getTuningById(exercise.recommendedTuning);
    const pickup = exercise.track === 'Nu Metal' ? 'hss-bridge' : 'hss-neck';

    const timers: number[] = [];

    exercise.steps.forEach((st, i) => {
      const tid = window.setTimeout(() => {
        setStepIdx(i);
        stepIdxRef.current = i;
        if (st.stringNumber !== undefined && st.fret !== undefined) {
          setHitEffect({ stringNumber: st.stringNumber, fret: st.fret, key: Date.now() + i });
        }

        if (st.kind === 'chord' && st.chordId) {
          const ch = BEGINNER_CHORDS[st.chordId];
          const midis: number[] = [];
          ch.frets.forEach((f, idx) => {
            if (f !== null) midis.push(fretToMidi(6 - idx, f, exTuning));
          });
          void ampEngine.playReferenceChord(midis, 0.68, 1.45, { pickup, strumMs: 28 });
        } else {
          const dur = st.palmMute ? 0.34 : 0.92;
          const vel = st.dynamicTarget === 'soft' ? 0.42 : 0.78;
          void ampEngine.playReferenceNote(st.midi, vel, dur, {
            palmMute: st.palmMute,
            pickup,
          });
        }
      }, i * stepMs);
      timers.push(tid);
    });

    const endTid = window.setTimeout(() => {
      setIsPreviewing(false);
      setStepIdx(0);
      previewTimersRef.current = [];
    }, exercise.steps.length * stepMs + 420);
    timers.push(endTid);

    previewTimersRef.current = timers;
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

  const switchPracticeArea = (nextArea: PracticeArea) => {
    stopPractice();
    setSubTrainerActive(false);
    setPracticeArea(nextArea);
  };

  return (
    <div className="view-grid-split">
      {/* Left Sidebar: 3-Mode Practice Switcher + Daily Routine + Active Library */}
      <aside className="panel panel-flex" aria-label="Rutina diaria, ejercicios, cambios 1 min y rasgueos">
        <div className="segmented" style={{ width: '100%', marginBottom: 8 }} role="group" aria-label="Modo de entrenamiento">
          <button
            id="btn-practice-mode-drills"
            type="button"
            style={{ flex: 1, padding: '3px 4px' }}
            className={practiceArea === 'drills' ? 'active' : ''}
            onClick={() => switchPracticeArea('drills')}
          >
            Ejercicios
          </button>
          <button
            id="btn-practice-mode-changes"
            type="button"
            style={{ flex: 1, padding: '3px 4px' }}
            className={practiceArea === 'changes' ? 'active' : ''}
            onClick={() => switchPracticeArea('changes')}
          >
            Cambios 1m
          </button>
          <button
            id="btn-practice-mode-strum"
            type="button"
            style={{ flex: 1, padding: '3px 4px' }}
            className={practiceArea === 'strum' ? 'active' : ''}
            onClick={() => switchPracticeArea('strum')}
          >
            Rasgueos
          </button>
        </div>

        <div className="panel-head" style={{ marginBottom: 6 }}>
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
                setPracticeArea('drills');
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

        {practiceArea === 'drills' && (
          <>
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
          </>
        )}

        {practiceArea === 'changes' && (
          <div className="scroll-list">
            {ONE_MINUTE_PAIRS.map((p) => {
              const chA = BEGINNER_CHORDS[p.chordA];
              const chB = BEGINNER_CHORDS[p.chordB];
              const best = progress.bestChangesByPair[`${p.chordA}__${p.chordB}`] ?? 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`list-card ${p.id === selectedPair.id ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedPairId(p.id);
                    setCustomChordA(p.chordA);
                    setCustomChordB(p.chordB);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="mono">{p.style.toUpperCase()}</span>
                    <span className="mono">{best > 0 ? `★ ${best}/m` : `Meta ${p.goalChanges}`}</span>
                  </div>
                  <div className="list-title">
                    {chA?.symbol ?? p.chordA} ↔ {chB?.symbol ?? p.chordB}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {practiceArea === 'strum' && (
          <div className="scroll-list">
            {STRUMMING_PATTERNS.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`list-card ${sp.id === selectedStrum.id ? 'active' : ''}`}
                onClick={() => setSelectedStrumId(sp.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono">{sp.style.toUpperCase()}</span>
                  <span className="mono">{sp.defaultBpm} BPM</span>
                </div>
                <div className="list-title">{sp.title}</div>
              </button>
            ))}
          </div>
        )}
      </aside>

      {/* Right Main Active Stage */}
      {practiceArea === 'changes' ? (
        <OneMinuteChangesStage
          key={`${selectedPair.id}-${customChordA}-${customChordB}`}
          pair={selectedPair}
          chordAId={customChordA}
          chordBId={customChordB}
          tuningId={tuningId}
          noiseFloorDb={calibration.noiseFloorDb}
          bestRecord={progress.bestChangesByPair[`${customChordA}__${customChordB}`] ?? 0}
          onChangeCustomChord={(side, id) => {
            if (side === 'A') setCustomChordA(id);
            else setCustomChordB(id);
          }}
          onSaveRecord={onRecordChordChangeBest}
          onOpenGuidedTuner={onOpenGuidedTuner}
          onActiveChange={setSubTrainerActive}
        />
      ) : practiceArea === 'strum' ? (
        <StrummingPatternsStage
          key={selectedStrum.id}
          pattern={selectedStrum}
          tuningId={tuningId}
          onOpenGuidedTuner={onOpenGuidedTuner}
          onActiveChange={setSubTrainerActive}
        />
      ) : (
      <section className="panel panel-flex" style={{ gap: 7, position: 'relative' }} aria-label="Zona activa de práctica">
        {/* Clean Header + Celebration Toast + Preview & Practice Actions */}
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 className="panel-title">{exercise.title}</h2>
              <span className="mono">{recommendedTuning.shortName}</span>
              {celebrationMsg && <span className="celebrate-toast">{celebrationMsg}</span>}
            </div>
            <div className="list-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {exercise.coachingTipEs}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={() => onOpenChordGuide(currentStep?.chordId)}
              title="Abrir guía rápida de Acordes y Escalas con sonido (Tecla G)"
            >
              <BookOpen size={11} /> Guía
            </button>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={() => onApplyRecommendedRig(exercise.recommendedPresetId, exercise.recommendedTuning)}
              title="Aplica el preset de ampli y afinación ideales para este ejercicio"
            >
              <Sliders size={11} /> Tono
            </button>
            <button
              id="btn-exercise-preview"
              type="button"
              className={`btn btn-xs ${isPreviewing ? 'btn-inv' : ''}`}
              onClick={() => void toggleAnimatedPreview()}
              title="Muestra paso a paso cómo colocar los dedos, trastes y púa antes de practicar"
            >
              {isPreviewing ? <Square size={10} fill="currentColor" /> : <Eye size={12} />}
              <span>{isPreviewing ? 'Detener Preview' : 'Ver Preview'}</span>
            </button>
            <button id="btn-exercise-reset" type="button" className="btn btn-xs btn-ghost" onClick={resetRun} title="Reiniciar pasos">
              <RotateCcw size={11} />
            </button>
            <button
              id="btn-exercise-start"
              type="button"
              className="btn btn-xs btn-inv"
              onClick={() => (activeBusy ? stopPractice() : void startPractice())}
            >
              {activeBusy ? <Square size={10} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
              <span>{activeBusy ? 'Detener' : 'Practicar'}</span>
            </button>
          </div>
        </div>

        {/* Smart Tuning Mismatch Alert Banner (1-click opens Guided Tuner in target tuning) */}
        {showTuningMismatch && (
          <div id="smart-tuning-alert" className="tuning-alert-bar" role="status">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <Gauge size={13} />
              <span style={{ fontSize: 11.5 }}>
                Este ejercicio usa <strong>{recommendedTuning.shortName}</strong> y tu guitarra está en{' '}
                <strong>{tuning.shortName}</strong>.
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
              <button
                id="btn-smart-tune-now"
                type="button"
                className="btn btn-xs btn-inv"
                onClick={() => onOpenGuidedTuner(exercise.recommendedTuning)}
              >
                <Gauge size={11} /> Afinar a {recommendedTuning.shortName}
              </button>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => setDismissedTuningKey(tuningMismatchKey)}
              >
                Continuar igual
              </button>
            </div>
          </div>
        )}

        {/* Sleek Transport, Independent 7-Groove Drum Machine & Tap Tempo Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '4px 10px',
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

        {/* Practice Hero: Step Cue + Left-Hand Finger Map + Right-Hand Pick Visualizer */}
        <div className="practice-hero-strip" style={{ padding: '6px 10px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <span className={`verdict-pill ${isPreviewing ? 'close' : 'correct'}`}>
                {isPreviewing ? '▶ PREVIEW · ' : ''}
                PASO {stepIdx + 1}/{exercise.steps.length} · {currentStep?.label}
              </span>
              <span className="mono">{currentStep?.hintEs}</span>
              {liveNoteText && (
                <span className="verdict-pill close" style={{ fontSize: 10 }}>
                  ♪ {liveNoteText}
                </span>
              )}
              {isPreviewing && (
                <button
                  id="btn-preview-to-practice"
                  type="button"
                  className="btn btn-xs btn-inv"
                  onClick={() => void startPractice()}
                >
                  <Play size={10} fill="currentColor" /> ¡Practicar ahora!
                </button>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <LeftHandFingerGuide
                finger={currentStep?.finger}
                fret={currentStep?.fret}
                isChord={currentStep?.kind === 'chord'}
              />
              <div className="practice-progress-track" style={{ flex: 1, minWidth: 80 }} aria-label={`Progreso: ${progressPct}%`}>
                <div className="practice-progress-fill" style={{ width: `${Math.max(4, progressPct)}%` }} />
              </div>
            </div>
          </div>

          <PickActionBadge step={currentStep} isRunning={isRunning || isPreviewing} />
        </div>

        {/* Enlarged Realistic Fretboard / Chord Stage (with Count-In Overlay) */}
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
                gridTemplateColumns: '204px minmax(0, 1fr)',
                gap: 16,
                alignItems: 'center',
                padding: '10px 16px',
                background: 'var(--bg-inset)',
                borderRadius: 'var(--r-md)',
                flex: 1,
              }}
            >
              <ChordDiagramBwSvg chordId={currentStep.chordId} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="section-kicker">ACORDE OBJETIVO</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>
                  {currentStep.label}
                </div>
                <p style={{ margin: 0, color: 'var(--fg-secondary)', fontSize: 12.5 }}>{currentStep.hintEs}</p>
                <div className="finger-guide-strip" style={{ marginTop: 2 }}>
                  {[1, 2, 3, 4].map((n) => (
                    <span key={n} className="finger-pill">
                      <strong>{n}</strong> {FINGER_LABELS_ES[n].short}
                    </span>
                  ))}
                  <span className="finger-pill">○ Al aire</span>
                  <span className="finger-pill">× No tocar</span>
                </div>
                {nextStep?.chordId && nextStep.chordId !== currentStep.chordId && (
                  <span className="mono-strong" style={{ marginTop: 2 }}>
                    Siguiente cambio → {nextStep.label}
                  </span>
                )}
              </div>
            </div>
          ) : (
            (() => {
              const frettedVals = exercise.steps
                .map((s) => s.fret)
                .filter((f): f is number => f !== undefined && f > 0);
              const includesOpen = exercise.steps.some((s) => s.fret === 0);
              const minFret = frettedVals.length > 0 ? Math.min(...frettedVals) : 1;
              const maxFret = frettedVals.length > 0 ? Math.max(...frettedVals) : 5;
              return (
                <FretboardSvg
                  key={exercise.id}
                  tuningId={exercise.recommendedTuning}
                  targetString={currentStep?.stringNumber}
                  targetFret={currentStep?.fret}
                  targetFinger={currentStep?.finger}
                  targetPickDir={currentStep?.pickDir}
                  targetPalmMute={currentStep?.kind === 'palm-mute' && Boolean(currentStep?.palmMute)}
                  targetDynamic={currentStep?.kind === 'pick-accent' ? currentStep?.dynamicTarget : undefined}
                  isStrokeAnimated={isRunning || isPreviewing}
                  focusMinFret={minFret}
                  focusMaxFret={maxFret}
                  includesOpenString={includesOpen}
                  nextString={nextStep?.stringNumber}
                  nextFret={nextStep?.fret}
                  hitEffect={hitEffect}
                  detectedMidi={liveMidi}
                  interactive
                  onPluckFret={(_s, _f, midi) => void ampEngine.playDemoNote(midi, 0.78, 1.3)}
                />
              );
            })()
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
                  {st.kind === 'chord' ? st.chordId?.replace('Drop', '') : `${st.stringNumber}ª · T${st.fret}`}
                </span>
                <span className="step-sub">
                  {v === 'correct' && <Check size={11} />}
                  {v === 'close' && '~'}
                  {v === 'uncertain' && <HelpCircle size={11} />}
                  {v === 'wrong' && <X size={11} />}
                  {!v &&
                    (st.kind === 'chord'
                      ? 'Acorde'
                      : st.fret === 0 || !st.finger
                        ? 'Al aire'
                        : `Dedo ${st.finger}`)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Honest Feedback Bar + False-Error Audit Hook */}
        <div className={`feedback-bar ${lastEvent ? lastEvent.verdict : ''}`} style={{ padding: '6px 10px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {lastEvent ? (
                <>
                  <span className={`verdict-pill ${lastEvent.verdict}`}>{VERDICT_LABEL[lastEvent.verdict]}</span>
                  <strong style={{ fontSize: 12 }}>{lastEvent.reasonEs}</strong>
                </>
              ) : (
                <span className="mono">
                  Pulsa <strong>Ver Preview</strong> para ver dedos y trastes en acción, o{' '}
                  <strong>Practicar [Espacio]</strong> para tocarlo tú.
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
      )}
    </div>
  );
};
