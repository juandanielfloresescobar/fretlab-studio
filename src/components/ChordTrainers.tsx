import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Disc3,
  Gauge,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trophy,
  Volume2,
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
  getChordChangeLevelLabel,
  type ChordChangePair,
  type StrummingPattern,
} from '../practice/chordTrainersData';
import { ChordDiagramBwSvg } from './PracticeView';

function buildChordMidis(chordId: string, tuningId: string): number[] {
  const ch = BEGINNER_CHORDS[chordId];
  if (!ch) return [];
  const tuning = getTuningById(tuningId);
  const midis: number[] = [];
  ch.frets.forEach((fret, idx) => {
    if (fret !== null) midis.push(fretToMidi(6 - idx, fret, tuning));
  });
  return midis;
}

// ============================================================================
// 1. ONE-MINUTE CHORD CHANGES TRAINER (Cambios de Acordes en 1 Minuto)
// ============================================================================

interface OneMinuteChangesStageProps {
  pair: ChordChangePair;
  chordAId: string;
  chordBId: string;
  tuningId: string;
  noiseFloorDb: number;
  bestRecord: number;
  onChangeCustomChord: (side: 'A' | 'B', chordId: string) => void;
  onSaveRecord: (pairKey: string, changes: number) => void;
  onOpenGuidedTuner: (targetTuningId: string) => void;
  onActiveChange?: (active: boolean) => void;
}

export const OneMinuteChangesStage: React.FC<OneMinuteChangesStageProps> = ({
  pair,
  chordAId,
  chordBId,
  tuningId,
  noiseFloorDb,
  bestRecord,
  onChangeCustomChord,
  onSaveRecord,
  onOpenGuidedTuner,
  onActiveChange,
}) => {
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [timeLeftSec, setTimeLeftSec] = useState(60);
  const [changes, setChanges] = useState(0);
  const [targetSide, setTargetSide] = useState<'A' | 'B'>('A');
  const [autoDetect, setAutoDetect] = useState(true);
  const [dismissedTuning, setDismissedTuning] = useState(false);

  const changesRef = useRef(0);
  const targetSideRef = useRef<'A' | 'B'>('A');
  const lastAutoCountMsRef = useRef(0);
  const pairKey = `${chordAId}__${chordBId}`;

  useEffect(() => {
    changesRef.current = changes;
    targetSideRef.current = targetSide;
  }, [changes, targetSide]);

  useEffect(() => {
    onActiveChange?.(running);
    return () => onActiveChange?.(false);
  }, [running, onActiveChange]);

  const chordA = BEGINNER_CHORDS[chordAId] ?? BEGINNER_CHORDS.Em;
  const chordB = BEGINNER_CHORDS[chordBId] ?? BEGINNER_CHORDS.Am;
  const activeTuning = getTuningById(tuningId);
  const recommendedTuning = getTuningById(pair.tuningId);
  const showTuningAlert = pair.tuningId !== tuningId && !dismissedTuning;

  const auditionChord = (chordId: string) => {
    const midis = buildChordMidis(chordId, pair.tuningId);
    const pickup = pair.style === 'Nu Metal' ? 'hss-bridge' : 'hss-neck';
    void ampEngine.playReferenceChord(midis, 0.7, 1.7, { strumMs: 30, pickup });
  };

  const countChange = () => {
    setChanges((c) => c + 1);
    setTargetSide((s) => (s === 'A' ? 'B' : 'A'));
  };

  const startTimer = async () => {
    await ampEngine.ensureInitialized();
    setFinished(false);
    setTimeLeftSec(60);
    setChanges(0);
    setTargetSide('A');
    lastAutoCountMsRef.current = 0;
    setRunning(true);
  };

  const stopTimer = () => {
    setRunning(false);
    if (changesRef.current > 0) {
      onSaveRecord(pairKey, changesRef.current);
    }
  };

  const resetTimer = () => {
    setRunning(false);
    setFinished(false);
    setTimeLeftSec(60);
    setChanges(0);
    setTargetSide('A');
  };

  // 1-second 60->0 countdown timer
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinished(true);
          onSaveRecord(pairKey, changesRef.current);
          void ampEngine.playReferenceNote(76, 0.45, 0.45);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, pairKey, onSaveRecord]);

  // Optional live Behringer pitch-class chord change auto-counter
  useEffect(() => {
    if (!running || !autoDetect) return;
    let rafId = 0;
    const tuning = getTuningById(tuningId);

    const loop = () => {
      const now = performance.now();
      if (now - lastAutoCountMsRef.current >= 480) {
        const reading = ampEngine.readPitch(tuning, noiseFloorDb);
        if (reading && reading.hasSignal && reading.clarity >= 0.62 && reading.nearestMidi > 0) {
          const pc = ((reading.nearestMidi % 12) + 12) % 12;
          const activeChord = targetSideRef.current === 'A' ? chordA : chordB;
          if (activeChord.pitchClasses.includes(pc)) {
            lastAutoCountMsRef.current = now;
            setChanges((c) => c + 1);
            setTargetSide((s) => (s === 'A' ? 'B' : 'A'));
          }
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [running, autoDetect, tuningId, noiseFloorDb, chordA, chordB]);

  // Spacebar counts +1 change while running, or starts timer when stopped
  useEffect(() => {
    const handler = () => {
      if (running) {
        setChanges((c) => c + 1);
        setTargetSide((s) => (s === 'A' ? 'B' : 'A'));
      } else {
        const btn = document.getElementById('btn-1min-start');
        btn?.click();
      }
    };
    window.addEventListener('fretlab:toggle-play', handler);
    return () => window.removeEventListener('fretlab:toggle-play', handler);
  }, [running]);

  const progressPct = Math.round(((60 - timeLeftSec) / 60) * 100);
  const allChordIds = Object.keys(BEGINNER_CHORDS);

  return (
    <section className="panel panel-flex" style={{ gap: 8 }} aria-label="Entrenador de Cambios de Acordes en 1 Minuto">
      {/* Header */}
      <div className="panel-head" style={{ marginBottom: 0 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 className="panel-title">
              Cambios en 1 Minuto · {chordA.symbol} ↔ {chordB.symbol}
            </h2>
            <span className="verdict-pill close">
              <Trophy size={10} /> Récord: {Math.max(bestRecord, changes)}
            </span>
            <span className="mono">Meta: {pair.goalChanges}+ cambios</span>
          </div>
          <div className="list-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {pair.tipEs}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <select
            className="io-select"
            style={{ maxWidth: 96 }}
            value={chordAId}
            disabled={running}
            onChange={(e) => onChangeCustomChord('A', e.target.value)}
            aria-label="Acorde A"
          >
            {allChordIds.map((id) => (
              <option key={id} value={id}>
                A: {BEGINNER_CHORDS[id].symbol}
              </option>
            ))}
          </select>
          <select
            className="io-select"
            style={{ maxWidth: 96 }}
            value={chordBId}
            disabled={running}
            onChange={(e) => onChangeCustomChord('B', e.target.value)}
            aria-label="Acorde B"
          >
            {allChordIds.map((id) => (
              <option key={id} value={id}>
                B: {BEGINNER_CHORDS[id].symbol}
              </option>
            ))}
          </select>

          <button type="button" className="btn btn-xs btn-ghost" onClick={resetTimer} title="Reiniciar reloj a 60s">
            <RotateCcw size={11} />
          </button>

          <button
            id="btn-1min-start"
            type="button"
            className="btn btn-xs btn-inv"
            onClick={() => (running ? stopTimer() : void startTimer())}
          >
            {running ? <Square size={10} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
            <span>{running ? 'Detener' : 'Iniciar 60s'}</span>
          </button>
        </div>
      </div>

      {/* Optional Smart Tuning Alert */}
      {showTuningAlert && (
        <div className="tuning-alert-bar" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Gauge size={13} />
            <span style={{ fontSize: 11.5 }}>
              Este par usa <strong>{recommendedTuning.shortName}</strong> (actual: <strong>{activeTuning.shortName}</strong>).
            </span>
          </div>
          <div style={{ display: 'flex', gap: 5 }}>
            <button
              type="button"
              className="btn btn-xs btn-inv"
              onClick={() => onOpenGuidedTuner(pair.tuningId)}
            >
              Afinar a {recommendedTuning.shortName}
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => setDismissedTuning(true)}>
              Seguir igual
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Column Stage: Chord A | 60s Clock & Counter | Chord B */}
      <div className="changes-stage-grid">
        <div
          className={`chord-target-card ${targetSide === 'A' ? 'active' : ''}`}
          onClick={() => auditionChord(chordA.id)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && auditionChord(chordA.id)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className={`verdict-pill ${targetSide === 'A' ? 'correct' : 'close'}`}>
              {targetSide === 'A' ? '● TOCA AHORA (A)' : 'ACORDE A'}
            </span>
          </div>
          <ChordDiagramBwSvg chordId={chordA.id} large />
          <div className="mono" style={{ fontSize: 10.5, textAlign: 'center' }}>
            {chordA.nameEs} · Clic para oír
          </div>
        </div>

        <div className="changes-center-box">
          <div>
            <span className="section-kicker">TIEMPO RESTANTE</span>
            <div id="one-minute-clock" className="changes-big-clock">
              {timeLeftSec}s
            </div>
          </div>

          <div className="practice-progress-track" style={{ width: '100%' }}>
            <div className="practice-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          <div>
            <span className="section-kicker">CAMBIOS LIMPIOS</span>
            <div id="one-minute-count" className="changes-big-count">
              {changes}
            </div>
          </div>

          <button
            id="btn-1min-tap"
            type="button"
            className="btn btn-inv"
            style={{ width: '100%', height: 36, fontSize: 12.5 }}
            disabled={!running}
            onClick={countChange}
          >
            <Plus size={14} /> +1 Cambio [Espacio]
          </button>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoDetect}
              onChange={(e) => setAutoDetect(e.target.checked)}
              style={{ accentColor: 'var(--fg-primary)' }}
            />
            <span>Auto-contar con guitarra</span>
          </label>
        </div>

        <div
          className={`chord-target-card ${targetSide === 'B' ? 'active' : ''}`}
          onClick={() => auditionChord(chordB.id)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && auditionChord(chordB.id)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className={`verdict-pill ${targetSide === 'B' ? 'correct' : 'close'}`}>
              {targetSide === 'B' ? '● TOCA AHORA (B)' : 'ACORDE B'}
            </span>
          </div>
          <ChordDiagramBwSvg chordId={chordB.id} large />
          <div className="mono" style={{ fontSize: 10.5, textAlign: 'center' }}>
            {chordB.nameEs} · Clic para oír
          </div>
        </div>
      </div>

      {/* Bottom Legend & Benchmark Strip */}
      <div className={`feedback-bar ${finished ? 'correct' : ''}`} style={{ padding: '7px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {finished ? (
            <>
              <span className="verdict-pill correct">¡60s COMPLETADOS · {changes} CAMBIOS!</span>
              <strong style={{ fontSize: 12 }}>{getChordChangeLevelLabel(changes)}</strong>
            </>
          ) : (
            <div className="finger-guide-strip">
              {[1, 2, 3, 4].map((n) => (
                <span key={n} className="finger-pill">
                  <strong>{n}</strong> {FINGER_LABELS_ES[n].short}
                </span>
              ))}
              <span className="mono" style={{ marginLeft: 4 }}>
                Objetivo principiante: 30 cambios limpios / min
              </span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => auditionChord(chordA.id)}>
            <Volume2 size={11} /> Oír {chordA.symbol}
          </button>
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => auditionChord(chordB.id)}>
            <Volume2 size={11} /> Oír {chordB.symbol}
          </button>
        </div>
      </div>
    </section>
  );
};

// ============================================================================
// 2. VISUAL STRUMMING PATTERNS TRAINER (Patrones de Rasgueo con Batería)
// ============================================================================

interface StrummingPatternsStageProps {
  pattern: StrummingPattern;
  tuningId: string;
  onOpenGuidedTuner: (targetTuningId: string) => void;
  onActiveChange?: (active: boolean) => void;
}

export const StrummingPatternsStage: React.FC<StrummingPatternsStageProps> = ({
  pattern,
  tuningId,
  onOpenGuidedTuner,
  onActiveChange,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [bpm, setBpm] = useState(pattern.defaultBpm);
  const [drumPattern, setDrumPattern] = useState<DrumPatternId>(pattern.defaultDrumPattern);
  const [drumsOn, setDrumsOn] = useState(true);
  const [drumVol, setDrumVol] = useState(65);
  const [guideGuitarOn, setGuideGuitarOn] = useState(true);
  const [activeSlot, setActiveSlot] = useState(-1);
  const [activeBar, setActiveBar] = useState(0);
  const [dismissedTuning, setDismissedTuning] = useState(false);

  const timerRef = useRef<number | null>(null);
  const stepCounterRef = useRef(0);
  const tapTimesRef = useRef<number[]>([]);
  const bpmRef = useRef(bpm);
  const guideRef = useRef(guideGuitarOn);
  const patternRef = useRef(pattern);

  useEffect(() => {
    bpmRef.current = bpm;
    guideRef.current = guideGuitarOn;
    patternRef.current = pattern;
  }, [bpm, guideGuitarOn, pattern]);

  useEffect(() => {
    onActiveChange?.(isPlaying);
    return () => onActiveChange?.(false);
  }, [isPlaying, onActiveChange]);

  useEffect(() => {
    ampEngine.rhythm.setBpm(bpm);
  }, [bpm]);

  useEffect(() => {
    ampEngine.rhythm.setPattern(drumPattern);
  }, [drumPattern]);

  useEffect(() => {
    ampEngine.rhythm.setVolume(drumsOn ? drumVol / 100 : 0);
  }, [drumVol, drumsOn]);

  const stopStrum = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    ampEngine.rhythm.stop();
    setIsPlaying(false);
    setActiveSlot(-1);
    setActiveBar(0);
    stepCounterRef.current = 0;
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      ampEngine.rhythm.stop();
    };
  }, []);

  const triggerSlotAudio = (slotIdx: number, barIdx: number) => {
    if (!guideRef.current) return;
    const pat = patternRef.current;
    const slot = pat.slots[slotIdx];
    if (!slot || slot.action === 'ghost') return;

    const chordId = pat.chordProgression[barIdx % pat.chordProgression.length];
    const baseMidis = buildChordMidis(chordId, pat.tuningId);
    if (baseMidis.length === 0) return;

    const pickup = pat.style === 'Nu Metal' ? 'hss-bridge' : 'hss-neck';

    if (slot.action === 'mute') {
      // Short percussive dead-string chop
      void ampEngine.playReferenceChord(baseMidis.slice(0, 3), 0.34, 0.14, {
        palmMute: true,
        strumMs: 8,
        pickup,
      });
      return;
    }

    if (slot.action === 'palm-mute') {
      void ampEngine.playReferenceChord(baseMidis.slice(0, 3), 0.72, 0.32, {
        palmMute: true,
        strumMs: 12,
        pickup,
      });
      return;
    }

    const midis = slot.action === 'up' ? [...baseMidis].reverse().slice(0, 4) : baseMidis;
    const vel = slot.action === 'down-accent' ? 0.8 : slot.action === 'up' ? 0.54 : 0.65;
    void ampEngine.playReferenceChord(midis, vel, 0.85, {
      strumMs: slot.action === 'up' ? 18 : 24,
      pickup,
    });
  };

  const startStrum = async () => {
    await ampEngine.ensureInitialized();
    stopStrum();
    setIsPlaying(true);
    stepCounterRef.current = 0;

    ampEngine.rhythm.setBpm(bpmRef.current);
    ampEngine.rhythm.setPattern(drumPattern);
    ampEngine.rhythm.setVolume(drumsOn ? drumVol / 100 : 0);
    ampEngine.rhythm.start();

    const runStep = () => {
      const n = stepCounterRef.current;
      const slotIdx = n % 8;
      const barIdx = Math.floor(n / 8) % patternRef.current.chordProgression.length;
      setActiveSlot(slotIdx);
      setActiveBar(barIdx);
      triggerSlotAudio(slotIdx, barIdx);

      stepCounterRef.current = n + 1;
      const eighthMs = Math.round((30 / bpmRef.current) * 1000);
      timerRef.current = window.setTimeout(runStep, eighthMs);
    };

    runStep();
  };

  useEffect(() => {
    const handler = () => {
      const btn = document.getElementById('btn-strum-play');
      btn?.click();
    };
    window.addEventListener('fretlab:toggle-play', handler);
    return () => window.removeEventListener('fretlab:toggle-play', handler);
  }, []);

  const handleTapTempo = () => {
    const now = performance.now();
    const prev = tapTimesRef.current;
    if (prev.length > 0 && now - prev[prev.length - 1] > 2000) {
      tapTimesRef.current = [now];
      return;
    }
    tapTimesRef.current = [...prev.slice(-5), now];
    const tapped = computeTapTempoBpm(tapTimesRef.current);
    if (tapped !== null) setBpm(Math.max(45, Math.min(150, tapped)));
  };

  const activeChordId = pattern.chordProgression[activeBar % pattern.chordProgression.length];
  const activeChord = BEGINNER_CHORDS[activeChordId] ?? BEGINNER_CHORDS.Em;
  const activeTuning = getTuningById(tuningId);
  const recommendedTuning = getTuningById(pattern.tuningId);
  const showTuningAlert = pattern.tuningId !== tuningId && !dismissedTuning;
  const handIsDown = activeSlot >= 0 ? activeSlot % 2 === 0 : true;

  return (
    <section className="panel panel-flex" style={{ gap: 8 }} aria-label="Entrenador de Patrones de Rasgueo">
      {/* Header */}
      <div className="panel-head" style={{ marginBottom: 0 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 className="panel-title">{pattern.title}</h2>
            <span className="mono">{recommendedTuning.shortName}</span>
          </div>
          <div className="list-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {pattern.coachingTipEs}
          </div>
        </div>

        <button
          id="btn-strum-play"
          type="button"
          className="btn btn-xs btn-inv"
          onClick={() => (isPlaying ? stopStrum() : void startStrum())}
        >
          {isPlaying ? <Square size={10} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
          <span>{isPlaying ? 'Detener [Espacio]' : 'Iniciar Rasgueo [Espacio]'}</span>
        </button>
      </div>

      {/* Optional Smart Tuning Alert */}
      {showTuningAlert && (
        <div className="tuning-alert-bar" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Gauge size={13} />
            <span style={{ fontSize: 11.5 }}>
              Este rasgueo usa <strong>{recommendedTuning.shortName}</strong> (actual: <strong>{activeTuning.shortName}</strong>).
            </span>
          </div>
          <div style={{ display: 'flex', gap: 5 }}>
            <button type="button" className="btn btn-xs btn-inv" onClick={() => onOpenGuidedTuner(pattern.tuningId)}>
              Afinar a {recommendedTuning.shortName}
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => setDismissedTuning(true)}>
              Seguir igual
            </button>
          </div>
        </div>
      )}

      {/* Transport & Drum Sync Bar */}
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
          <button
            type="button"
            className={`btn btn-xs ${drumsOn ? 'btn-inv' : ''}`}
            onClick={() => setDrumsOn((v) => !v)}
          >
            <Disc3 size={11} /> {drumsOn ? 'Batería ON' : 'Batería OFF'}
          </button>

          <select
            className="io-select"
            style={{ maxWidth: 158 }}
            value={drumPattern}
            onChange={(e) => setDrumPattern(e.target.value as DrumPatternId)}
            aria-label="Patrón de batería para rasgueo"
          >
            {DRUM_PATTERN_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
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
              max={150}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              style={{ width: 72 }}
            />
          </label>

          <button id="btn-strum-tap" type="button" className="btn btn-xs btn-ghost" onClick={handleTapTempo}>
            Tap
          </button>
        </div>

        <button
          id="btn-strum-guide-audio"
          type="button"
          className={`btn btn-xs ${guideGuitarOn ? 'btn-inv' : ''}`}
          onClick={() => setGuideGuitarOn((v) => !v)}
          title="Escucha el rasgueo de referencia por gabinete estéreo junto a la batería"
        >
          <Volume2 size={11} /> {guideGuitarOn ? 'Guía Guitarra ON' : 'Solo Batería'}
        </button>
      </div>

      {/* 4-Bar Chord Progression Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 7 }}>
        {pattern.chordProgression.map((chId, idx) => {
          const ch = BEGINNER_CHORDS[chId];
          const isCur = activeBar === idx;
          return (
            <button
              key={`${chId}-${idx}`}
              type="button"
              className={`jam-bar-cell ${isCur ? 'active' : ''}`}
              onClick={() => {
                setActiveBar(idx);
                const midis = buildChordMidis(chId, pattern.tuningId);
                void ampEngine.playReferenceChord(midis, 0.68, 1.4, {
                  pickup: pattern.style === 'Nu Metal' ? 'hss-bridge' : 'hss-neck',
                });
              }}
            >
              <span className="mono">Compás #{idx + 1}</span>
              <span className="jam-chord-name">{ch?.symbol ?? chId}</span>
            </button>
          );
        })}
      </div>

      {/* 8-Slot Visual Strumming Runway (1 & 2 & 3 & 4 &) */}
      <div className="strum-runway-grid" aria-label="Patrón rítmico de 8 corcheas">
        {pattern.slots.map((slot, idx) => {
          const isAct = activeSlot === idx;
          const isGhost = slot.action === 'ghost';
          const isAccent = slot.action === 'down-accent';
          return (
            <div
              key={idx}
              className={`strum-slot-card ${isAct ? 'active' : ''} ${isGhost ? 'ghost' : ''} ${isAccent ? 'accent' : ''}`}
            >
              <span className="mono" style={{ fontSize: 11, fontWeight: 700 }}>
                {slot.beatLabel}
              </span>
              <div className="strum-arrow-big">{slot.shortSymbol}</div>
              <span className="mono" style={{ fontSize: 9.5 }}>
                {slot.hintEs}
              </span>
            </div>
          );
        })}
      </div>

      {/* Bottom Split: Current Chord Diagram + Live Right-Hand Pendulum Guide */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '204px minmax(0, 1fr)',
          gap: 14,
          alignItems: 'center',
          padding: '8px 14px',
          background: 'var(--bg-inset)',
          borderRadius: 'var(--r-md)',
          flex: 1,
          minHeight: 0,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <ChordDiagramBwSvg chordId={activeChord.id} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {/* Constant Right-Hand Pendulum Visualizer */}
          <div className="pendulum-track" aria-hidden="true">
            <div
              className="pendulum-dot"
              style={{ top: isPlaying ? (handIsDown ? 46 : 4) : 25 }}
            >
              {handIsDown ? <ArrowDown size={13} strokeWidth={2.6} /> : <ArrowUp size={13} strokeWidth={2.6} />}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
            <div className="section-kicker">
              PÉNDULO DE MANO DERECHA · ACORDE ACTUAL: {activeChord.symbol} ({activeChord.nameEs})
            </div>
            <strong style={{ fontSize: 14 }}>
              {isPlaying
                ? handIsDown
                  ? '↓ Movimiento ABAJO (tiempos 1, 2, 3, 4)'
                  : '↑ Movimiento ARRIBA (contratiempos "&")'
                : 'Pulsa Iniciar Rasgueo [Espacio] para practicar junto a la batería'}
            </strong>
            <div className="finger-guide-strip">
              <span className="finger-pill"><strong>↓&gt;</strong> Acento</span>
              <span className="finger-pill"><strong>↓ / ↑</strong> Rasgueo</span>
              <span className="finger-pill"><strong>(↓)/(↑)</strong> Mano fantasma (en el aire)</span>
              <span className="finger-pill"><strong>PM↓</strong> Palm Mute</span>
              <span className="finger-pill"><strong>×</strong> Corte seco</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
