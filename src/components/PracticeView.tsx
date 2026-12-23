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
  Mic,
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
  analyzePracticeTake,
  TakeCaptureTracker,
  type SessionCoachReport,
} from '../practice/sessionCoach';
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
  const [isCoachListening, setIsCoachListening] = useState(false);
  const [coachNotesCount, setCoachNotesCount] = useState(0);
  const [coachReport, setCoachReport] = useState<SessionCoachReport | null>(null);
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
  const coachTrackerRef = useRef(new TakeCaptureTracker());
  const coachStartedAtRef = useRef<number>(0);
  const lapResetTimerRef = useRef<number | null>(null);
  const lapResetPendingRef = useRef(false);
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
  const drumsOnRef = useRef(drumsOn);
  const modeRef = useRef(mode);
  const speedTrainerRef = useRef(speedTrainer);
  const exerciseRef = useRef(exercise);
  const calibrationRef = useRef(calibration);
  const isCoachListeningRef = useRef(isCoachListening);

  useEffect(() => {
    bpmRef.current = bpm;
    drumVolRef.current = drumVol;
    drumsOnRef.current = drumsOn;
    modeRef.current = mode;
    speedTrainerRef.current = speedTrainer;
    exerciseRef.current = exercise;
    calibrationRef.current = calibration;
    stepIdxRef.current = stepIdx;
    isCoachListeningRef.current = isCoachListening;
  }, [bpm, drumVol, drumsOn, mode, speedTrainer, exercise, calibration, stepIdx, isCoachListening]);

  useEffect(() => {
    onPracticeActiveChange?.(isRunning || drumsOn || isPreviewing || isCoachListening || subTrainerActive);
    return () => {
      onPracticeActiveChange?.(false);
    };
  }, [isRunning, drumsOn, isPreviewing, isCoachListening, subTrainerActive, onPracticeActiveChange]);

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

  const clearLapResetTimer = () => {
    if (lapResetTimerRef.current !== null) {
      window.clearTimeout(lapResetTimerRef.current);
      lapResetTimerRef.current = null;
    }
    lapResetPendingRef.current = false;
  };

  const stopPreview = () => {
    clearPreviewTimers();
    setIsPreviewing(false);
  };

  const triggerCelebration = (customMsg?: string) => {
    if (celebrateTimerRef.current !== null) window.clearTimeout(celebrateTimerRef.current);
    setCelebrationMsg(customMsg ?? '✓ ¡Vuelta limpia completada!');
    celebrateTimerRef.current = window.setTimeout(() => setCelebrationMsg(null), 2800);
  };

  const stopPractice = (keepDrums = false) => {
    stopPreview();
    clearLapResetTimer();
    if (countInTimerRef.current !== null) {
      window.clearTimeout(countInTimerRef.current);
      countInTimerRef.current = null;
    }
    setCountInBeat(null);
    setIsRunning(false);
    setIsCoachListening(false);
    if (!keepDrums) {
      setDrumsOn(false);
      setBeatPulse(-1);
      ampEngine.rhythm.stop();
    }
    stabilizerRef.current.reset();
  };

  const resetRun = () => {
    stopPreview();
    clearLapResetTimer();
    setStepIdx(0);
    stepIdxRef.current = 0;
    setStepVerdicts({});
    setLastEvent(null);
    setHitEffect(null);
    wrongInPassRef.current = 0;
    stabilizerRef.current.reset();
  };

  const jumpToStep = (idx: number) => {
    clearLapResetTimer();
    stepIdxRef.current = idx;
    setStepIdx(idx);
    stabilizerRef.current.reset();
  };

  const selectExercise = (nextEx: PracticeExercise) => {
    // Keep standalone drums playing seamlessly while browsing exercises!
    stopPractice(drumsOnRef.current);
    setSelectedId(nextEx.id);
    setBpm(nextEx.defaultBpm);
    setPattern(nextEx.defaultPattern);
    setStepIdx(0);
    stepIdxRef.current = 0;
    setStepVerdicts({});
    setLastEvent(null);
    setHitEffect(null);
    setCleanLoops(0);
    setCoachReport(null);
    wrongInPassRef.current = 0;
  };

  const toggleDrums = async () => {
    if (mode === 'play-along' && isRunning) {
      const next = !drumsOn;
      setDrumsOn(next);
      ampEngine.rhythm.setVolume(next ? drumVolRef.current / 100 : 0);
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

  const toggleCoachListening = async () => {
    if (isCoachListening) {
      const durationSec = Math.max(0.5, (performance.now() - coachStartedAtRef.current) / 1000);
      const report = analyzePracticeTake(
        coachTrackerRef.current.getNotes(),
        exerciseRef.current,
        durationSec,
        bpmRef.current,
      );
      setIsCoachListening(false);
      setCoachReport(report);
      if (report.verdictLevel === 'great') {
        setCleanLoops((c) => c + 1);
        onRecordCleanPass(exerciseRef.current.id, bpmRef.current, exerciseRef.current.steps.length);
      }
      return;
    }

    // Start non-blocking full-take Coach listening (keeps drums playing if already on!)
    stopPractice(true);
    await ampEngine.ensureInitialized();
    coachTrackerRef.current.reset();
    coachStartedAtRef.current = performance.now();
    setCoachNotesCount(0);
    setCoachReport(null);
    setLastEvent(null);
    setIsCoachListening(true);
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
                  triggerCelebration(`✓ Vuelta limpia · Speed Trainer → ${bumped} BPM`);
                } else {
                  triggerCelebration('✓ ¡Vuelta limpia completada!');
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
    setIsCoachListening(false);
    setCoachReport(null);
    await ampEngine.ensureInitialized();
    resetRun();

    if (mode === 'wait') {
      // Keep standalone drums running in Wait Mode!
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
    // Only adjust volume when PracticeView's drums are active (never mute global metronome on mount!)
    if (drumsOn) {
      ampEngine.rhythm.setVolume(drumVol / 100);
    }
  }, [drumVol, drumsOn]);

  useEffect(() => {
    if (!coachReport) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCoachReport(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [coachReport]);

  useEffect(() => {
    return () => {
      clearPreviewTimers();
      clearLapResetTimer();
      if (countInTimerRef.current !== null) window.clearTimeout(countInTimerRef.current);
      if (celebrateTimerRef.current !== null) window.clearTimeout(celebrateTimerRef.current);
      if (drumsOnRef.current) {
        ampEngine.rhythm.stop();
      }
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
      const stepByStepActive = isRunning && !lapResetPendingRef.current;
      const reading = ampEngine.readPitch(
        tuning,
        cal.noiseFloorDb,
        440,
        stepByStepActive ? expectedMidi : undefined,
        stepByStepActive ? stabilizerRef.current.getSuppressedMidi() : null,
      );

      if (reading) {
        if (reading.hasSignal && reading.nearestMidi > 0 && reading.clarity >= 0.58) {
          lastLiveSignalTs = ts;
          if (reading.nearestMidi !== lastLiveMidi) {
            lastLiveMidi = reading.nearestMidi;
            setLiveMidi(reading.nearestMidi);
            const cSign = reading.cents >= 0 ? '+' : '';
            setLiveNoteText(
              `${reading.noteNameEs} (${reading.noteName}${reading.octave}) · ${Math.round(reading.frequency)} Hz · ${cSign}${Math.round(reading.cents)}¢`,
            );
          }
        } else if (lastLiveMidi !== 0 && ts - lastLiveSignalTs > 260) {
          lastLiveMidi = 0;
          setLiveMidi(0);
          setLiveNoteText(null);
        }

        // Full-take Free-Flow Coach Capture (unbiased, never blocks or overrides what you play!)
        if (isCoachListeningRef.current) {
          const captured = coachTrackerRef.current.ingest(reading, cal.noiseFloorDb);
          if (captured) {
            setCoachNotesCount(coachTrackerRef.current.getNotes().length);
          }
        }

        if (stepByStepActive) {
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
                const hadWrong = wrongInPassRef.current > 0;
                if (!hadWrong) {
                  setCleanLoops((c) => c + 1);
                  onRecordCleanPass(ex.id, bpmRef.current, ex.steps.length);
                  if (speedTrainerRef.current) {
                    const bumped = Math.min(165, bpmRef.current + 5);
                    setBpm(bumped);
                    triggerCelebration(`✓ Vuelta limpia · Speed Trainer → ${bumped} BPM`);
                  } else {
                    triggerCelebration('✓ ¡Vuelta limpia completada!');
                  }
                } else {
                  triggerCelebration(`Vuelta terminada (${ex.steps.length}/${ex.steps.length}) · Siguiente ronda...`);
                }
                // Brief 650ms visible completion pause so it NEVER looks like a jarring jump backwards!
                lapResetPendingRef.current = true;
                lapResetTimerRef.current = window.setTimeout(() => {
                  lapResetTimerRef.current = null;
                  lapResetPendingRef.current = false;
                  wrongInPassRef.current = 0;
                  stepIdxRef.current = 0;
                  setStepIdx(0);
                  setStepVerdicts({});
                  stabilizerRef.current.reset();
                }, 650);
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
              <span>{isPreviewing ? 'Detener' : 'Preview'}</span>
            </button>
            <button
              id="btn-coach-listen"
              type="button"
              className={`btn btn-xs ${isCoachListening ? 'btn-inv' : ''}`}
              onClick={() => void toggleCoachListening()}
              title="Te escucha tocar toda la toma sin bloquear nada y al terminar te dice qué salió bien y qué mejorar"
            >
              {isCoachListening ? <Square size={10} fill="currentColor" /> : <Mic size={11} />}
              <span>{isCoachListening ? `Evaluar (${coachNotesCount})` : 'Escucharme'}</span>
            </button>
            <button id="btn-exercise-reset" type="button" className="btn btn-xs btn-ghost" onClick={resetRun} title="Reiniciar pasos">
              <RotateCcw size={11} />
            </button>
            <button
              id="btn-exercise-start"
              type="button"
              className="btn btn-xs btn-inv"
              onClick={() => (activeBusy ? stopPractice(mode === 'wait' && drumsOn) : void startPractice())}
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

        {/* Animated Steps Runway (clickable to jump to or repeat any step freely) */}
        <div className="steps-ribbon" aria-label="Pasos del ejercicio">
          {exercise.steps.map((st, idx) => {
            const v = stepVerdicts[idx];
            return (
              <button
                key={idx}
                type="button"
                className={`step-card ${idx === stepIdx ? 'current' : ''} ${v ? `verdict-${v}` : ''}`}
                style={{ cursor: 'pointer', textAlign: 'left' }}
                title={`Ir al paso #${idx + 1}: ${st.label}`}
                onClick={() => jumpToStep(idx)}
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
              </button>
            );
          })}
        </div>

        {/* Honest Feedback Bar + Live Coach Status + False-Error Audit Hook */}
        <div className={`feedback-bar ${lastEvent ? lastEvent.verdict : ''}`} style={{ padding: '6px 10px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {isCoachListening ? (
                <>
                  <span className="verdict-pill correct">● ESCUCHANDO TOMA</span>
                  <strong style={{ fontSize: 12 }}>
                    Toca a tu ritmo sin bloqueo ({coachNotesCount} nota{coachNotesCount === 1 ? '' : 's'} capturada
                    {coachNotesCount === 1 ? '' : 's'})
                  </strong>
                  {liveNoteText && <span className="mono-strong">· Ahora: ♪ {liveNoteText}</span>}
                </>
              ) : lastEvent ? (
                <>
                  <span className={`verdict-pill ${lastEvent.verdict}`}>{VERDICT_LABEL[lastEvent.verdict]}</span>
                  <strong style={{ fontSize: 12 }}>{lastEvent.reasonEs}</strong>
                </>
              ) : liveNoteText ? (
                <>
                  <span className="verdict-pill close">♪ EN VIVO</span>
                  <strong style={{ fontSize: 12 }}>Tu guitarra está sonando: {liveNoteText}</strong>
                </>
              ) : (
                <span className="mono">
                  Pulsa <strong>Escucharme</strong> para tocar libre y recibir un diagnóstico completo, o{' '}
                  <strong>Practicar [Espacio]</strong> paso a paso.
                </span>
              )}
            </div>
            {lastEvent && !isCoachListening && (
              <div className="mono" style={{ marginTop: 2 }}>
                Escuchado: <strong>{lastEvent.detectedLabel}</strong> ({lastEvent.detectedFreqHz} Hz) · Claridad{' '}
                {Math.round(lastEvent.clarity * 100)}% · {lastEvent.centsOff > 0 ? '+' : ''}
                {lastEvent.centsOff}¢ · {lastEvent.db} dB
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 5, flexShrink: 0, flexWrap: 'wrap' }}>
            {isCoachListening && (
              <button
                type="button"
                className="btn btn-xs btn-inv"
                onClick={() => void toggleCoachListening()}
              >
                <Square size={10} fill="currentColor" /> Detener y Evaluar
              </button>
            )}
            {lastEvent && !isCoachListening && (lastEvent.verdict === 'wrong' || lastEvent.verdict === 'close') && (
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

      {/* Full-Take Session Coach Report Modal (Pure Monochrome, Zero Page Scroll) */}
      {coachReport && (
        <div className="shortcuts-overlay" onClick={() => setCoachReport(null)}>
          <div
            id="session-coach-modal"
            className="tuner-modal-card"
            style={{ maxWidth: 660 }}
            role="dialog"
            aria-modal="true"
            aria-label="Evaluación completa de tu toma"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head" style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className={`verdict-pill ${
                    coachReport.verdictLevel === 'great'
                      ? 'correct'
                      : coachReport.verdictLevel === 'needs-work' || coachReport.verdictLevel === 'empty'
                        ? 'wrong'
                        : 'close'
                  }`}
                >
                  {coachReport.verdictLevel === 'free-practice'
                    ? 'PRÁCTICA LIBRE'
                    : coachReport.verdictLevel === 'great'
                      ? '✓ EXCELENTE'
                      : coachReport.verdictLevel === 'good'
                        ? '~ EN CAMINO'
                        : coachReport.verdictLevel === 'empty'
                          ? 'SIN SEÑAL'
                          : 'A PULIR'}
                </span>
                <h2 className="panel-title" style={{ fontSize: 15 }}>
                  {coachReport.headlineEs}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => setCoachReport(null)}
                aria-label="Cerrar evaluación"
              >
                <X size={14} />
              </button>
            </div>

            <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--fg-secondary)', lineHeight: 1.4 }}>
              {coachReport.summaryEs}
            </p>

            {/* 4 Honest Measured KPIs */}
            <div className="kpi-strip" style={{ marginBottom: 10 }}>
              <div className="kpi-tile">
                <div className="section-kicker">Notas tocadas</div>
                <div className="kpi-val" style={{ fontSize: 17 }}>
                  {coachReport.notesPlayedCount} <span className="mono">({coachReport.durationSec}s)</span>
                </div>
              </div>
              <div className="kpi-tile">
                <div className="section-kicker">Claridad limpia</div>
                <div className="kpi-val" style={{ fontSize: 17 }}>
                  {coachReport.avgClarityPct}%
                </div>
              </div>
              <div className="kpi-tile">
                <div className="section-kicker">Afinación media</div>
                <div className="kpi-val" style={{ fontSize: 17 }}>
                  {coachReport.avgCents >= 0 ? `+${coachReport.avgCents}¢` : `${coachReport.avgCents}¢`}
                </div>
              </div>
              <div className="kpi-tile">
                <div className="section-kicker">Pulso real</div>
                <div className="kpi-val" style={{ fontSize: 17 }}>
                  {coachReport.estimatedBpm !== null ? `${coachReport.estimatedBpm} BPM` : '—'}
                </div>
              </div>
            </div>

            {/* Strengths vs Concrete Improvements */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div className="kpi-tile" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div className="section-kicker">✓ Qué te salió bien</div>
                {coachReport.strengthsEs.length === 0 ? (
                  <span className="mono">Haz una toma con al menos 4 notas para medir puntos fuertes.</span>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, lineHeight: 1.4 }}>
                    {coachReport.strengthsEs.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="kpi-tile" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div className="section-kicker">→ Qué te falta / cómo corregir</div>
                {coachReport.improvementsEs.length === 0 ? (
                  <span className="mono">Todo limpio en esta toma. ¡Sube +5 BPM cuando quieras!</span>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, lineHeight: 1.4 }}>
                    {coachReport.improvementsEs.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Honest Step Map OR Played Notes Sequence */}
            {coachReport.verdictLevel !== 'free-practice' && coachReport.notesPlayedCount > 0 ? (
              <div style={{ marginBottom: 10 }}>
                <div className="section-kicker" style={{ marginBottom: 4 }}>
                  Detalle real paso a paso ({coachReport.matchedSteps}/{coachReport.totalSteps})
                </div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {coachReport.stepComparisons.map((sc) => (
                    <span
                      key={sc.stepIndex}
                      className={`verdict-pill ${
                        sc.status === 'matched' ? 'correct' : sc.status === 'wrong' ? 'wrong' : 'uncertain'
                      }`}
                      style={{ fontSize: 10 }}
                      title={
                        sc.status === 'matched'
                          ? `Acertado: ${sc.playedLabel}`
                          : sc.status === 'wrong'
                            ? `Pedía ${sc.expectedLabel}, tocaste ${sc.playedLabel}`
                            : `No detectado (${sc.expectedLabel})`
                      }
                    >
                      #{sc.stepIndex + 1} {sc.status === 'matched' ? '✓' : sc.status === 'wrong' ? `✕ ${sc.playedLabel?.split(' ')[0]}` : '—'}
                    </span>
                  ))}
                </div>
              </div>
            ) : coachReport.playedSequencePreview.length > 0 ? (
              <div style={{ marginBottom: 10 }}>
                <div className="section-kicker" style={{ marginBottom: 4 }}>
                  Notas reales que tocaste
                </div>
                <div className="mono" style={{ lineHeight: 1.45 }}>
                  {coachReport.playedSequencePreview.join(' → ')}
                  {coachReport.notesPlayedCount > coachReport.playedSequencePreview.length ? ' …' : ''}
                </div>
              </div>
            ) : null}

            {/* Action Buttons */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
              {coachReport.avgCents <= -18 && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => {
                    setCoachReport(null);
                    onOpenGuidedTuner(exercise.recommendedTuning);
                  }}
                >
                  <Gauge size={11} /> Abrir Afinador [T]
                </button>
              )}
              {coachReport.estimatedBpm !== null && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => {
                    setBpm(Math.max(45, Math.min(165, coachReport.estimatedBpm!)));
                    setCoachReport(null);
                  }}
                >
                  Ajustar a {coachReport.estimatedBpm} BPM
                </button>
              )}
              <button
                type="button"
                className="btn btn-xs btn-inv"
                onClick={() => void toggleCoachListening()}
              >
                <Mic size={11} /> Nueva toma
              </button>
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => setCoachReport(null)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
