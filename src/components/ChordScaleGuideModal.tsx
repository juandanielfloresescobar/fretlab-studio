import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Music2, Play, Square, Volume2, X } from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import {
  BEGINNER_CHORDS,
  FINGER_LABELS_ES,
  fretToMidi,
  getTuningById,
  GUITAR_SCALES,
  type ChordDefinition,
} from '../audio/musicTheory';
import { FretboardSvg } from './FretboardSvg';
import { ChordDiagramBwSvg } from './PracticeView';

interface ChordScaleGuideModalProps {
  open: boolean;
  initialChordId?: string;
  onClose: () => void;
}

type GuideTab = 'chords' | 'scales';
type ChordCategory = 'Todos' | 'Blues' | 'Abiertos' | 'Drop D / C';

interface ChordCatalogEntry {
  id: string;
  category: Exclude<ChordCategory, 'Todos'>;
  tuningId: string;
}

const CHORD_CATALOG: ChordCatalogEntry[] = [
  { id: 'E7', category: 'Blues', tuningId: 'standard' },
  { id: 'A7', category: 'Blues', tuningId: 'standard' },
  { id: 'B7', category: 'Blues', tuningId: 'standard' },
  { id: 'Am', category: 'Blues', tuningId: 'standard' },
  { id: 'Dm', category: 'Blues', tuningId: 'standard' },
  { id: 'Em', category: 'Abiertos', tuningId: 'standard' },
  { id: 'C', category: 'Abiertos', tuningId: 'standard' },
  { id: 'G', category: 'Abiertos', tuningId: 'standard' },
  { id: 'D', category: 'Abiertos', tuningId: 'standard' },
  { id: 'D5Drop', category: 'Drop D / C', tuningId: 'drop-d' },
  { id: 'F5Drop', category: 'Drop D / C', tuningId: 'drop-d' },
  { id: 'G5Drop', category: 'Drop D / C', tuningId: 'drop-d' },
  { id: 'C5DropC', category: 'Drop D / C', tuningId: 'drop-c' },
  { id: 'Eb5DropC', category: 'Drop D / C', tuningId: 'drop-c' },
  { id: 'F5DropC', category: 'Drop D / C', tuningId: 'drop-c' },
];

function getChordMidis(chord: ChordDefinition, tuningId: string): number[] {
  const tuning = getTuningById(tuningId);
  const midis: number[] = [];
  chord.frets.forEach((fret, idx) => {
    if (fret !== null) {
      midis.push(fretToMidi(6 - idx, fret, tuning));
    }
  });
  return midis;
}

function describeFingerPlacements(chord: ChordDefinition): string {
  const parts: string[] = [];
  chord.frets.forEach((fret, idx) => {
    const strNum = 6 - idx;
    if (fret !== null && fret > 0) {
      const f = chord.fingers[idx];
      const fLabel = f ? FINGER_LABELS_ES[f]?.short ?? `D${f}` : 'Cejilla';
      parts.push(`${strNum}ª T${fret} (${fLabel})`);
    }
  });
  return parts.length > 0 ? parts.join(' · ') : 'Cuerdas graves al aire (sin pisar)';
}

/**
 * Quick Interactive Chord & Scale Guide Modal (accessible via [G] or top bar).
 * Plays every chord (clean strum & note-by-note arpeggio) and scale through the
 * real Stereo Speaker Cabinet bus so beginners hear exact clean reference tone.
 */
export const ChordScaleGuideModal: React.FC<ChordScaleGuideModalProps> = ({
  open,
  initialChordId,
  onClose,
}) => {
  const [tab, setTab] = useState<GuideTab>('chords');
  const [category, setCategory] = useState<ChordCategory>('Todos');
  const [selectedChordId, setSelectedChordId] = useState<string>(
    initialChordId && BEGINNER_CHORDS[initialChordId] ? initialChordId : 'E7',
  );
  const [selectedScaleId, setSelectedScaleId] = useState<string>(GUITAR_SCALES[0].id);
  const [isPlayingSeq, setIsPlayingSeq] = useState(false);

  const seqTimersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of seqTimersRef.current) window.clearTimeout(id);
    seqTimersRef.current = [];
    setIsPlayingSeq(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearTimers();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimers();
    };
  }, [open, onClose]);

  if (!open) return null;

  const visibleChords =
    category === 'Todos'
      ? CHORD_CATALOG
      : CHORD_CATALOG.filter((c) => c.category === category);

  const activeEntry =
    CHORD_CATALOG.find((c) => c.id === selectedChordId) ?? CHORD_CATALOG[0];
  const activeChord = BEGINNER_CHORDS[activeEntry.id] ?? BEGINNER_CHORDS.E7;
  const activeTuning = getTuningById(activeEntry.tuningId);

  const activeScale =
    GUITAR_SCALES.find((s) => s.id === selectedScaleId) ?? GUITAR_SCALES[0];

  const playStrum = (entry = activeEntry) => {
    clearTimers();
    const chord = BEGINNER_CHORDS[entry.id];
    if (!chord) return;
    const midis = getChordMidis(chord, entry.tuningId);
    const pickup = entry.category === 'Drop D / C' ? 'hss-bridge' : 'hss-neck';
    void ampEngine.playReferenceChord(midis, 0.72, 2.1, { strumMs: 32, pickup });
  };

  const playArpeggio = () => {
    clearTimers();
    const midis = getChordMidis(activeChord, activeEntry.tuningId);
    const pickup = activeEntry.category === 'Drop D / C' ? 'hss-bridge' : 'hss-neck';
    setIsPlayingSeq(true);
    const timers: number[] = [];
    midis.forEach((midi, i) => {
      timers.push(
        window.setTimeout(() => {
          void ampEngine.playReferenceNote(midi, 0.7, 1.3, { pickup });
        }, i * 260),
      );
    });
    timers.push(
      window.setTimeout(() => {
        setIsPlayingSeq(false);
        seqTimersRef.current = [];
      }, midis.length * 260 + 250),
    );
    seqTimersRef.current = timers;
  };

  const playScalePreview = () => {
    if (isPlayingSeq) {
      clearTimers();
      return;
    }
    clearTimers();
    setIsPlayingSeq(true);
    const pickup = activeScale.style === 'Nu Metal' ? 'hss-bridge' : 'hss-neck';
    const timers: number[] = [];
    activeScale.sampleMidis.forEach((midi, i) => {
      timers.push(
        window.setTimeout(() => {
          void ampEngine.playReferenceNote(midi, 0.68, 0.85, { pickup });
        }, i * 240),
      );
    });
    timers.push(
      window.setTimeout(() => {
        setIsPlayingSeq(false);
        seqTimersRef.current = [];
      }, activeScale.sampleMidis.length * 240 + 260),
    );
    seqTimersRef.current = timers;
  };

  return (
    <div
      className="shortcuts-overlay"
      onClick={() => {
        clearTimers();
        onClose();
      }}
    >
      <div
        id="chord-scale-guide-modal"
        className="guide-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Guía rápida de Acordes y Escalas con sonido"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 className="panel-title" style={{ fontSize: 16 }}>
              <BookOpen size={15} /> Guía Rápida de Acordes y Escalas
            </h2>
            <div className="segmented" role="group" aria-label="Tipo de guía">
              <button
                id="btn-guide-tab-chords"
                type="button"
                className={tab === 'chords' ? 'active' : ''}
                onClick={() => {
                  clearTimers();
                  setTab('chords');
                }}
              >
                Acordes ({CHORD_CATALOG.length})
              </button>
              <button
                id="btn-guide-tab-scales"
                type="button"
                className={tab === 'scales' ? 'active' : ''}
                onClick={() => {
                  clearTimers();
                  setTab('scales');
                }}
              >
                Escalas ({GUITAR_SCALES.length})
              </button>
            </div>
          </div>

          <button
            id="btn-close-guide"
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={() => {
              clearTimers();
              onClose();
            }}
            aria-label="Cerrar guía"
          >
            <X size={14} />
          </button>
        </div>

        {tab === 'chords' ? (
          <>
            {/* Category Filter Pills */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div className="segmented" role="group" aria-label="Categoría de acordes">
                {(['Todos', 'Blues', 'Abiertos', 'Drop D / C'] as ChordCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={category === cat ? 'active' : ''}
                    onClick={() => setCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <span className="mono">Clic en cualquier acorde para verlo y escucharlo limpio por gabinete</span>
            </div>

            {/* Chord Picker Grid */}
            <div className="guide-chord-grid">
              {visibleChords.map((entry) => {
                const ch = BEGINNER_CHORDS[entry.id];
                if (!ch) return null;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={`guide-chord-btn ${activeEntry.id === entry.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedChordId(entry.id);
                      playStrum(entry);
                    }}
                  >
                    <strong style={{ fontFamily: 'var(--font-display)', fontSize: 14 }}>{ch.symbol}</strong>
                    <span className="mono" style={{ fontSize: 9.5 }}>
                      {entry.category}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Large Selected Chord Diagram + Finger Details + Strum/Arpeggio Controls */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '240px minmax(0, 1fr)',
                gap: 18,
                alignItems: 'center',
                padding: '12px 16px',
                borderRadius: 'var(--r-md)',
                background: 'var(--bg-inset)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <ChordDiagramBwSvg chordId={activeChord.id} large />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700 }}>
                    {activeChord.symbol}
                  </span>
                  <span className="verdict-pill close">{activeChord.nameEs}</span>
                  <span className="mono">{activeTuning.shortName}</span>
                </div>

                <p style={{ margin: 0, color: 'var(--fg-secondary)', fontSize: 12.5 }}>
                  {activeChord.tipEs}
                </p>

                <div className="mono-strong" style={{ fontSize: 11 }}>
                  Posición: {describeFingerPlacements(activeChord)}
                </div>

                <div className="finger-guide-strip">
                  {[1, 2, 3, 4].map((num) => (
                    <span
                      key={num}
                      className={`finger-pill ${activeChord.fingers.includes(num) ? 'active' : ''}`}
                    >
                      <strong>{num}</strong> {FINGER_LABELS_ES[num].short}
                    </span>
                  ))}
                  <span className="finger-pill">○ Al aire</span>
                  <span className="finger-pill">× No tocar</span>
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                  <button
                    id="btn-guide-strum"
                    type="button"
                    className="btn btn-inv"
                    onClick={() => playStrum(activeEntry)}
                  >
                    <Volume2 size={13} /> Escuchar Rasgueo
                  </button>
                  <button
                    id="btn-guide-arpeggio"
                    type="button"
                    className="btn"
                    onClick={playArpeggio}
                  >
                    <Music2 size={13} /> Nota por nota (Arpegio)
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Scale Selector Pills */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {GUITAR_SCALES.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    className={`btn btn-xs ${activeScale.id === sc.id ? 'btn-inv' : ''}`}
                    onClick={() => {
                      clearTimers();
                      setSelectedScaleId(sc.id);
                    }}
                  >
                    {sc.style} · {sc.name.split('(')[0].trim()}
                  </button>
                ))}
              </div>
              <button
                id="btn-guide-play-scale"
                type="button"
                className={`btn btn-xs ${isPlayingSeq ? 'btn-inv' : ''}`}
                onClick={playScalePreview}
              >
                {isPlayingSeq ? <Square size={10} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
                <span>{isPlayingSeq ? 'Detener' : 'Escuchar Escala'}</span>
              </button>
            </div>

            <div style={{ padding: '6px 10px', borderRadius: 'var(--r-sm)', background: 'var(--bg-inset)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ fontSize: 13 }}>{activeScale.name}</strong>
                <span className="mono">{getTuningById(activeScale.tuningId).shortName}</span>
              </div>
              <div className="list-sub" style={{ marginTop: 2 }}>
                {activeScale.tipEs} · Haz clic sobre cualquier traste del mástil para escucharlo.
              </div>
            </div>

            <FretboardSvg
              compact
              tuningId={activeScale.tuningId}
              scalePitchClasses={activeScale.pitchClasses}
              rootPitchClass={activeScale.rootPitchClass}
              interactive
              onPluckFret={(_s, _f, midi) =>
                void ampEngine.playReferenceNote(midi, 0.72, 1.35, {
                  pickup: activeScale.style === 'Nu Metal' ? 'hss-bridge' : 'hss-neck',
                })
              }
            />
          </>
        )}
      </div>
    </div>
  );
};
