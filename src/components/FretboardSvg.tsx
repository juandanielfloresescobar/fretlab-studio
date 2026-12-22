import React, { useState } from 'react';
import {
  FINGER_LABELS_ES,
  fretToMidi,
  getTuningById,
  midiToNoteInfo,
} from '../audio/musicTheory';

export interface FretHitEffect {
  stringNumber: number;
  fret: number;
  key: number;
}

export type FretboardOrientation = 'player' | 'tab';

const ORIENTATION_KEY = 'fretlab_fret_orientation_v1';

function loadInitialOrientation(): FretboardOrientation {
  try {
    const saved = localStorage.getItem(ORIENTATION_KEY);
    return saved === 'tab' ? 'tab' : 'player';
  } catch {
    return 'player';
  }
}

interface FretboardSvgProps {
  fretsCount?: number;
  tuningId?: string;
  targetString?: number;
  targetFret?: number;
  targetFinger?: number;
  /** Preview of the upcoming step so beginners can prepare fingers 1 note ahead */
  nextString?: number;
  nextFret?: number;
  /** Triggers confirmation ripple + string vibration when a note is played cleanly */
  hitEffect?: FretHitEffect | null;
  scalePitchClasses?: number[];
  rootPitchClass?: number;
  detectedMidi?: number;
  compact?: boolean;
  interactive?: boolean;
  showOrientationToggle?: boolean;
  onPluckFret?: (stringNumber: number, fret: number, midi: number) => void;
}

const INLAY_FRETS = new Set([3, 5, 7, 9, 12]);

/**
 * Computes realistic guitar fret wire X positions (wider lower frets 1–5 like a real neck,
 * blended smoothly so frets 10–12 remain comfortable and legible).
 */
function computeFretWires(nutX: number, usableW: number, fretsCount: number): number[] {
  const wires: number[] = [nutX];
  const logDenom = 1 - Math.pow(2, -fretsCount / 12);
  for (let f = 1; f <= fretsCount; f++) {
    const logRatio = (1 - Math.pow(2, -f / 12)) / logDenom;
    const linRatio = f / fretsCount;
    const blended = logRatio * 0.62 + linRatio * 0.38;
    wires.push(nutX + blended * usableW);
  }
  return wires;
}

/**
 * Compact Left-Hand 4-Finger Pill Visualizer (1 Índice · 2 Medio · 3 Anular · 4 Meñique)
 * so beginners immediately know WHICH left-hand finger presses the active fret.
 */
export const LeftHandFingerGuide: React.FC<{
  finger?: number;
  fret?: number;
  isChord?: boolean;
}> = ({ finger, fret, isChord }) => {
  if (isChord) {
    return (
      <div className="finger-guide-strip" aria-label="Guía de mano izquierda para acorde">
        <span className="section-kicker" style={{ fontSize: 9 }}>
          Mano izq.
        </span>
        <span className="finger-pill active">Ver diagrama de dedos</span>
      </div>
    );
  }

  const isOpen = fret === 0 || !finger || finger <= 0;

  return (
    <div className="finger-guide-strip" aria-label="Mapa de dedos mano izquierda">
      <span className="section-kicker" style={{ fontSize: 9 }}>
        Mano izq.
      </span>
      <span className={`finger-pill ${isOpen ? 'active' : ''}`}>○ Al aire</span>
      {[1, 2, 3, 4].map((num) => (
        <span
          key={num}
          className={`finger-pill ${!isOpen && finger === num ? 'active' : ''}`}
          title={FINGER_LABELS_ES[num].full}
        >
          <strong>{num}</strong> {FINGER_LABELS_ES[num].short}
        </span>
      ))}
    </div>
  );
};

export const FretboardSvg: React.FC<FretboardSvgProps> = ({
  fretsCount = 12,
  tuningId = 'standard',
  targetString,
  targetFret,
  targetFinger,
  nextString,
  nextFret,
  hitEffect,
  scalePitchClasses,
  rootPitchClass,
  detectedMidi,
  compact = false,
  interactive = false,
  showOrientationToggle = true,
  onPluckFret,
}) => {
  const [orientation, setOrientation] = useState<FretboardOrientation>(() => loadInitialOrientation());
  const tuning = getTuningById(tuningId);

  const handleToggleOrientation = (next: FretboardOrientation) => {
    setOrientation(next);
    try {
      localStorage.setItem(ORIENTATION_KEY, next);
    } catch {
      // ignore
    }
  };

  // Large, crystal-clear viewBox proportions modeled after a real 6-string electric neck
  const width = 880;
  const height = compact ? 186 : 216;
  const leftLabelsW = 76;
  const openLaneW = 42;
  const nutX = leftLabelsW + openLaneW;
  const rightPad = 12;
  const topPad = compact ? 34 : 38;
  const bottomPad = 16;

  const usableW = width - nutX - rightPad;
  const fretWires = computeFretWires(nutX, usableW, fretsCount);
  const stringGap = (height - topPad - bottomPad) / 5;

  const fretCenterX = (fret: number) => {
    if (fret <= 0) return leftLabelsW + openLaneW * 0.48;
    const f = Math.min(fretsCount, fret);
    return (fretWires[f - 1] + fretWires[f]) / 2;
  };

  // Player view: 6th (thickest) string on TOP — identical to looking down at your guitar neck!
  // Tab view: 1st (thinnest) string on TOP — standard guitar tablature layout.
  const orderedStrings =
    orientation === 'player'
      ? [...tuning.strings].sort((a, b) => b.stringNumber - a.stringNumber)
      : [...tuning.strings].sort((a, b) => a.stringNumber - b.stringNumber);

  const stringY = (stringNumber: number) => {
    const idx = orderedStrings.findIndex((s) => s.stringNumber === stringNumber);
    return topPad + Math.max(0, idx) * stringGap;
  };

  const showNextGuide =
    nextString !== undefined &&
    nextFret !== undefined &&
    (nextString !== targetString || nextFret !== targetFret);

  const activeTargetNoteInfo =
    targetString !== undefined && targetFret !== undefined
      ? midiToNoteInfo(fretToMidi(targetString, targetFret, tuning))
      : null;

  const activeFingerInfo =
    targetFret === 0
      ? FINGER_LABELS_ES[0]
      : FINGER_LABELS_ES[targetFinger && targetFinger > 0 ? targetFinger : 0];

  return (
    <div
      className="fretboard-wrap"
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        gap: 4,
      }}
    >
      {/* Top Fretboard Utility Strip: Orientation Toggle + Clear Active Position Cue */}
      {showOrientationToggle && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '0 4px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {targetString !== undefined && targetFret !== undefined && activeTargetNoteInfo ? (
              <span className="mono-strong" style={{ fontSize: 11.5 }}>
                Cuerda {targetString}ª ·{' '}
                {targetFret === 0 ? 'AL AIRE (sin pisar)' : `Traste ${targetFret}`} ·{' '}
                {activeFingerInfo.full} · {activeTargetNoteInfo.nameEs} ({activeTargetNoteInfo.name}
                {activeTargetNoteInfo.octave})
              </span>
            ) : (
              <span className="mono" style={{ fontSize: 10.5 }}>
                {orientation === 'player'
                  ? 'Vista espejo de tu mástil: 6ª cuerda (gruesa) arriba · 1ª (delgada) abajo'
                  : 'Vista Tablatura clásica: 1ª cuerda (delgada) arriba · 6ª (gruesa) abajo'}
              </span>
            )}
          </div>

          <div className="segmented" role="group" aria-label="Orientación del diapasón">
            <button
              id="btn-fret-view-player"
              type="button"
              className={orientation === 'player' ? 'active' : ''}
              onClick={() => handleToggleOrientation('player')}
              title="Igual a cuando miras tu propia guitarra hacia abajo (6ª cuerda arriba)"
            >
              Tu mástil (6ª↑)
            </button>
            <button
              id="btn-fret-view-tab"
              type="button"
              className={orientation === 'tab' ? 'active' : ''}
              onClick={() => handleToggleOrientation('tab')}
              title="Orden clásico de tablatura (1ª cuerda arriba)"
            >
              Tablatura (1ª↑)
            </button>
          </div>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          preserveAspectRatio="xMidYMid meet"
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            maxHeight: compact ? 206 : 268,
          }}
          aria-label="Diapasón interactivo realista"
        >
          <defs>
            <linearGradient id="bw-board" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--fret-wood-a)" />
              <stop offset="100%" stopColor="var(--fret-wood-b)" />
            </linearGradient>
          </defs>

          {/* Rosewood / Ebony Monochrome Neck Surface */}
          <rect
            x={nutX}
            y={topPad - 9}
            width={usableW}
            height={height - topPad - bottomPad + 18}
            rx="6"
            fill="url(#bw-board)"
            stroke="var(--border-subtle)"
            strokeWidth="1"
          />

          {/* Subtle Open-String Zone (left of nut) so open notes never collide with the nut */}
          <rect
            x={leftLabelsW + 4}
            y={topPad - 9}
            width={openLaneW - 8}
            height={height - topPad - bottomPad + 18}
            rx="5"
            fill={targetFret === 0 ? 'var(--bg-pill)' : 'transparent'}
            stroke={targetFret === 0 ? 'var(--border-subtle)' : 'none'}
            strokeDasharray="3 2"
          />

          {/* Spotlight Highlight Band on Active Fret Column */}
          {targetFret !== undefined && targetFret > 0 && targetFret <= fretsCount && (
            <rect
              x={fretWires[targetFret - 1] + 1}
              y={topPad - 8}
              width={Math.max(4, fretWires[targetFret] - fretWires[targetFret - 1] - 2)}
              height={height - topPad - bottomPad + 16}
              fill="var(--fg-primary)"
              opacity="0.09"
              pointerEvents="none"
            />
          )}

          {/* Top Open-String Header Pill */}
          <g>
            {targetFret === 0 && (
              <rect
                x={fretCenterX(0) - 18}
                y={6}
                width={36}
                height={17}
                rx={8.5}
                fill="var(--inv-bg)"
              />
            )}
            <text
              x={fretCenterX(0)}
              y={18}
              textAnchor="middle"
              fill={targetFret === 0 ? 'var(--inv-fg)' : 'var(--fg-muted)'}
              fontSize="9.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              AIRE
            </text>
          </g>

          {/* Heavy Realistic Nut (Cejuela) */}
          <rect
            x={nutX - 4}
            y={topPad - 10}
            width={6}
            height={height - topPad - bottomPad + 20}
            rx="2"
            fill="var(--fg-primary)"
          />

          {/* Frets, Realistic Dot Inlays (3, 5, 7, 9, double 12) & Big TOP Fret Numbers */}
          {Array.from({ length: fretsCount }, (_, i) => i + 1).map((fret) => {
            const xWire = fretWires[fret];
            const cx = fretCenterX(fret);
            const midY = topPad + 2.5 * stringGap;
            const isActiveFret = targetFret === fret;
            return (
              <g key={fret}>
                <line
                  x1={xWire}
                  y1={topPad - 9}
                  x2={xWire}
                  y2={height - bottomPad + 9}
                  stroke="var(--fret-wire)"
                  strokeWidth="1.8"
                />
                {INLAY_FRETS.has(fret) && fret !== 12 && (
                  <circle cx={cx} cy={midY} r="4.8" fill="var(--fret-inlay)" />
                )}
                {fret === 12 && (
                  <>
                    <circle cx={cx} cy={topPad + 1.5 * stringGap} r="4.4" fill="var(--fret-inlay)" />
                    <circle cx={cx} cy={topPad + 3.5 * stringGap} r="4.4" fill="var(--fret-inlay)" />
                  </>
                )}

                {/* Big Top Fret Number Pill (just like looking down at your guitar side markers!) */}
                {isActiveFret && (
                  <rect
                    x={cx - 14}
                    y={6}
                    width={28}
                    height={17}
                    rx={8.5}
                    fill="var(--inv-bg)"
                  />
                )}
                <text
                  x={cx}
                  y={18.5}
                  textAnchor="middle"
                  fill={isActiveFret ? 'var(--inv-fg)' : INLAY_FRETS.has(fret) ? 'var(--fg-primary)' : 'var(--fg-muted)'}
                  fontSize={isActiveFret || INLAY_FRETS.has(fret) ? '11.5' : '10.5'}
                  fontWeight={isActiveFret || INLAY_FRETS.has(fret) ? '700' : '500'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {fret}
                </text>
              </g>
            );
          })}

          {/* 6 Strings with Authentic Gauge Thickness (6ª thick wound → 1ª thin steel) */}
          {orderedStrings.map((str) => {
            const y = stringY(str.stringNumber);
            // Real gauge thickness tied to actual string number (6 thickest, 1 thinnest)
            const thickness = 0.95 + (str.stringNumber - 1) * 0.44;
            const isTargetString = targetString === str.stringNumber;
            const isVibrating = hitEffect?.stringNumber === str.stringNumber;
            const shortNote = str.name.replace(/\d/, '');
            const displayNote = str.stringNumber === 1 ? shortNote.toLowerCase() : shortNote;

            return (
              <g key={str.stringNumber}>
                {/* String Label Badge on Left */}
                {isTargetString && (
                  <rect
                    x={6}
                    y={y - 10}
                    width={leftLabelsW - 10}
                    height={20}
                    rx={6}
                    fill="var(--inv-bg)"
                  />
                )}
                <text
                  x={16}
                  y={y + 4}
                  fill={isTargetString ? 'var(--inv-fg)' : 'var(--fg-secondary)'}
                  fontSize="11.5"
                  fontWeight={isTargetString ? '700' : '600'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {str.stringNumber}ª {displayNote}
                </text>

                {/* String Line */}
                <line
                  key={isVibrating ? `vib-${hitEffect?.key}` : 'static'}
                  className={isVibrating ? 'fret-string-vibrating' : undefined}
                  x1={nutX - 3}
                  y1={y}
                  x2={width - rightPad}
                  y2={y}
                  stroke={isTargetString ? 'var(--fg-primary)' : 'var(--fret-string)'}
                  strokeWidth={isVibrating ? thickness + 1.1 : isTargetString ? thickness + 0.55 : thickness}
                  opacity={targetString !== undefined && !isTargetString ? 0.55 : 1}
                />

                {/* Clickable Fret Cells + Scale Dots + Live Detected Note */}
                {Array.from({ length: fretsCount + 1 }, (_, fret) => {
                  const cx = fretCenterX(fret);
                  const midi = fretToMidi(str.stringNumber, fret, tuning);
                  const pc = ((midi % 12) + 12) % 12;
                  const inScale = scalePitchClasses?.includes(pc) ?? false;
                  const isRoot = rootPitchClass !== undefined && pc === rootPitchClass;
                  const isTarget = targetString === str.stringNumber && targetFret === fret;
                  const isDetected = detectedMidi !== undefined && detectedMidi > 0 && detectedMidi === midi;

                  const cellX = fret === 0 ? leftLabelsW + 2 : fretWires[fret - 1];
                  const cellW = fret === 0 ? openLaneW - 4 : fretWires[fret] - fretWires[fret - 1];

                  return (
                    <g
                      key={fret}
                      style={{ cursor: interactive ? 'pointer' : 'default' }}
                      onClick={() => interactive && onPluckFret?.(str.stringNumber, fret, midi)}
                    >
                      {interactive && (
                        <rect
                          x={cellX}
                          y={y - stringGap / 2}
                          width={cellW}
                          height={stringGap}
                          fill="transparent"
                        />
                      )}
                      {inScale && !isTarget && (
                        <circle
                          cx={cx}
                          cy={y}
                          r={isRoot ? 9.5 : 6.8}
                          fill={isRoot ? 'var(--inv-bg)' : 'var(--bg-surface)'}
                          stroke="var(--fg-primary)"
                          strokeWidth={isRoot ? 2 : 1.4}
                        />
                      )}
                      {inScale && isRoot && !isTarget && (
                        <text
                          x={cx}
                          y={y + 3.5}
                          textAnchor="middle"
                          fill="var(--inv-fg)"
                          fontSize="9.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                          pointerEvents="none"
                        >
                          R
                        </text>
                      )}
                      {isDetected && !isTarget && (
                        <circle
                          cx={cx}
                          cy={y}
                          r="11.5"
                          fill="none"
                          stroke="var(--fg-primary)"
                          strokeWidth="1.9"
                          strokeDasharray="3.5 2.5"
                          pointerEvents="none"
                        />
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Upcoming Next-Note Ghost Preview + Trajectory Guide */}
          {showNextGuide && targetString !== undefined && targetFret !== undefined && (
            <g pointerEvents="none" opacity="0.62">
              <line
                x1={fretCenterX(targetFret)}
                y1={stringY(targetString)}
                x2={fretCenterX(nextFret!)}
                y2={stringY(nextString!)}
                stroke="var(--fg-secondary)"
                strokeWidth="1.4"
                strokeDasharray="4 3"
              />
              <circle
                cx={fretCenterX(nextFret!)}
                cy={stringY(nextString!)}
                r="10.5"
                fill="var(--bg-surface)"
                stroke="var(--fg-primary)"
                strokeWidth="1.5"
                strokeDasharray="3 2"
              />
              <text
                x={fretCenterX(nextFret!)}
                y={stringY(nextString!) + 3.2}
                textAnchor="middle"
                fill="var(--fg-secondary)"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                SIG
              </text>
            </g>
          )}

          {/* Confirmed Hit Expanding Ripple */}
          {hitEffect && (
            <circle
              key={`ripple-${hitEffect.key}`}
              className="fret-confirm-ripple"
              cx={fretCenterX(hitEffect.fret)}
              cy={stringY(hitEffect.stringNumber)}
              r="15"
              fill="none"
              stroke="var(--fg-primary)"
              strokeWidth="2.4"
              pointerEvents="none"
            />
          )}

          {/* Active Target Marker: Clear Hollow Ring for OPEN STRING vs Solid Finger Disc for FRETTED NOTE */}
          {targetString !== undefined && targetFret !== undefined && (() => {
            const y = stringY(targetString);
            const cx = fretCenterX(targetFret);
            const isOpen = targetFret === 0;
            const fingerNum = targetFinger && targetFinger > 0 ? targetFinger : 0;

            return (
              <g pointerEvents="none">
                <circle
                  className="fret-target-ring"
                  cx={cx}
                  cy={y}
                  r="16.5"
                  fill="none"
                  stroke="var(--fg-primary)"
                  strokeWidth="1.8"
                />
                {isOpen ? (
                  <>
                    <circle
                      cx={cx}
                      cy={y}
                      r="13.5"
                      fill="var(--bg-surface)"
                      stroke="var(--fg-primary)"
                      strokeWidth="3"
                    />
                    <text
                      x={cx}
                      y={y + 4}
                      textAnchor="middle"
                      fill="var(--fg-primary)"
                      fontSize="12"
                      fontWeight="800"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ○
                    </text>
                  </>
                ) : (
                  <>
                    <circle
                      cx={cx}
                      cy={y}
                      r="14"
                      fill="var(--inv-bg)"
                      stroke="var(--bg-canvas)"
                      strokeWidth="2.2"
                    />
                    <text
                      x={cx}
                      y={y + 4.5}
                      textAnchor="middle"
                      fill="var(--inv-fg)"
                      fontSize="12.5"
                      fontWeight="800"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {fingerNum > 0 ? fingerNum : '●'}
                    </text>
                  </>
                )}
              </g>
            );
          })()}
        </svg>
      </div>
    </div>
  );
};
