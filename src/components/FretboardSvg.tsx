import React, { useState } from 'react';
import {
  computeZoomWindow,
  describeFretLandmark,
  FINGER_LABELS_ES,
  fretToMidi,
  getTuningById,
  midiToNoteInfo,
  physicalFretRatio,
  shouldDefaultFullGuitar,
  TOTAL_GUITAR_FRETS,
} from '../audio/musicTheory';

export interface FretHitEffect {
  stringNumber: number;
  fret: number;
  key: number;
}

export type FretboardOrientation = 'player' | 'tab';
export type FretboardViewMode = 'close' | 'full';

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
  tuningId?: string;
  targetString?: number;
  targetFret?: number;
  targetFinger?: number;
  /** Right-hand pick / thumb stroke direction shown directly on the active note circle */
  targetPickDir?: 'down' | 'up';
  /** Optional right-hand technique modifier displayed alongside the active note circle */
  targetPalmMute?: boolean;
  targetDynamic?: 'soft' | 'accent';
  /** Subtly animates the on-circle stroke arrow while practicing or previewing */
  isStrokeAnimated?: boolean;
  /** Optional exercise fret range for smart auto-mode (Guitarra Cerca vs Completa) */
  focusMinFret?: number;
  focusMaxFret?: number;
  /** Whether open strings (fret 0) are used in this exercise */
  includesOpenString?: boolean;
  /** Initial view mode; if omitted, auto-chooses 'full' for wide-spanning exercises and 'close' for tight boxes */
  defaultViewMode?: FretboardViewMode;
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

const SINGLE_DOT_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const ALL_DOT_FRETS = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21]);
const FULL_VIEW_LABELED_FRETS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 17, 19, 21, 22]);

const DOT_LANDMARK_SHORT: Record<number, string> = {
  3: '1er punto',
  5: '2º punto',
  7: '3er punto',
  9: '4º punto',
  12: 'Doble',
  15: 'T15',
  17: 'T17',
  19: 'T19',
  21: 'T21',
};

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
  tuningId = 'standard',
  targetString,
  targetFret,
  targetFinger,
  targetPickDir,
  targetPalmMute = false,
  targetDynamic,
  isStrokeAnimated = false,
  focusMinFret,
  focusMaxFret,
  includesOpenString = true,
  defaultViewMode,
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
  const computedDefaultMode: FretboardViewMode =
    defaultViewMode ??
    (shouldDefaultFullGuitar(focusMinFret, focusMaxFret, includesOpenString) ? 'full' : 'close');
  const [viewMode, setViewMode] = useState<FretboardViewMode>(computedDefaultMode);
  const tuning = getTuningById(tuningId);

  const handleToggleOrientation = (next: FretboardOrientation) => {
    setOrientation(next);
    try {
      localStorage.setItem(ORIENTATION_KEY, next);
    } catch {
      // ignore
    }
  };

  // Determine active visible fret range from viewMode
  const zoomWin = computeZoomWindow(focusMinFret, focusMaxFret, includesOpenString, TOTAL_GUITAR_FRETS);
  const isFull = viewMode === 'full';
  const startFret = isFull ? 1 : zoomWin.startFret;
  const endFret = isFull ? TOTAL_GUITAR_FRETS : zoomWin.endFret;
  const showOpenLane = isFull ? true : zoomWin.showOpenLane;
  const showPickupRight = endFret === TOTAL_GUITAR_FRETS;

  const visibleFrets: number[] = [];
  for (let f = startFret; f <= endFret; f++) visibleFrets.push(f);

  // Full edge-to-edge realistic 22-fret guitar geometry
  const width = 980;
  const height = compact ? 206 : 272;
  const leftLabelsW = 62;
  const openLaneW = showOpenLane ? 50 : 20;
  const boardStartX = leftLabelsW + openLaneW;
  const rightPickupW = showPickupRight ? 42 : 12;
  const boardEndX = width - rightPickupW;
  const usableW = boardEndX - boardStartX;

  const topPad = compact ? 32 : 38;
  const bottomPad = compact ? 24 : 34;
  const centerY = topPad + (height - topPad - bottomPad) / 2;
  const maxHalfBoardH = (height - topPad - bottomPad) / 2;

  // Exact 12-TET physical scale window [rStart .. rEnd] along the real 22-fret neck
  const rStart = physicalFretRatio(startFret - 1);
  const rEnd = physicalFretRatio(endFret);
  const rSpan = Math.max(0.01, rEnd - rStart);

  const globalRatioToX = (globalR: number) => boardStartX + ((globalR - rStart) / rSpan) * usableW;
  const fretWireX = (fret: number) => globalRatioToX(physicalFretRatio(fret));

  const fretCenterGlobalRatio = (fret: number) =>
    fret <= 0 ? 0 : (physicalFretRatio(fret - 1) + physicalFretRatio(fret)) / 2;

  const fretCenterX = (fret: number) => {
    if (fret <= 0) return leftLabelsW + openLaneW * 0.48;
    return globalRatioToX(fretCenterGlobalRatio(fret));
  };

  // Real guitar technique sweet-spot: press JUST behind the right metal fret wire (~66% in Close view)
  // so beginners avoid fret buzz and excess pressure from pressing in the middle/back of the fret!
  const fretFingerGlobalRatio = (fret: number) => {
    if (fret <= 0) return 0;
    const rL = physicalFretRatio(fret - 1);
    const rR = physicalFretRatio(fret);
    const bias = isFull ? 0.55 : 0.66;
    return rL + (rR - rL) * bias;
  };

  const fretFingerX = (fret: number) => {
    if (fret <= 0) return fretCenterX(0);
    return globalRatioToX(fretFingerGlobalRatio(fret));
  };

  const fretWidthAt = (fret: number) =>
    fret <= 0 ? openLaneW - 8 : Math.max(10, fretWireX(fret) - fretWireX(fret - 1));

  // Real electric guitar neck taper (narrower at nut 0.85 -> full 1.00 at fret 22, matching real 42mm->56mm neck!)
  const halfBoardHAtRatio = (globalR: number) => maxHalfBoardH * (0.85 + 0.15 * globalR);
  const halfStringSpanAtRatio = (globalR: number) => halfBoardHAtRatio(globalR) * 0.81;

  // Player view: 6th (thickest) string on TOP — identical to looking down at your real guitar neck!
  const orderedStrings =
    orientation === 'player'
      ? [...tuning.strings].sort((a, b) => b.stringNumber - a.stringNumber)
      : [...tuning.strings].sort((a, b) => a.stringNumber - b.stringNumber);

  // Returns exact Y of a given string at any normalized neck position globalR (0..1)
  const stringYAtRatio = (stringNumber: number, globalR: number) => {
    const idx = orderedStrings.findIndex((s) => s.stringNumber === stringNumber);
    const halfSpan = halfStringSpanAtRatio(globalR);
    const normPos = -1 + (2 * Math.max(0, idx)) / 5; // -1 (top string) .. +1 (bottom string)
    return centerY + normPos * halfSpan;
  };

  const stringYAtFret = (stringNumber: number, fret: number) =>
    stringYAtRatio(stringNumber, fretCenterGlobalRatio(fret));

  // Tapered fingerboard polygon corners
  const topLeftY = centerY - halfBoardHAtRatio(rStart);
  const botLeftY = centerY + halfBoardHAtRatio(rStart);
  const topRightY = centerY - halfBoardHAtRatio(rEnd);
  const botRightY = centerY + halfBoardHAtRatio(rEnd);

  const isFretVisible = (fret: number) =>
    fret === 0 ? showOpenLane : fret >= startFret && fret <= endFret;

  const showNextGuide =
    nextString !== undefined &&
    nextFret !== undefined &&
    isFretVisible(nextFret) &&
    (nextString !== targetString || nextFret !== targetFret);

  const activeTargetNoteInfo =
    targetString !== undefined && targetFret !== undefined
      ? midiToNoteInfo(fretToMidi(targetString, targetFret, tuning))
      : null;

  const activeFingerInfo =
    targetFret === 0
      ? FINGER_LABELS_ES[0]
      : FINGER_LABELS_ES[targetFinger && targetFinger > 0 ? targetFinger : 0];

  // Dynamic marker radius so markers stay crisp even on frets 15-22 in Full 22-fret view
  const markerRadiusForFret = (fret: number) => {
    const fw = fretWidthAt(fret);
    const base = compact ? 13 : 16.5;
    return Math.max(9.5, Math.min(base, fw * 0.42));
  };

  return (
    <div
      className="fretboard-wrap"
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        gap: 4,
        padding: compact ? '6px 8px 4px' : '7px 10px 6px',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {/* Top Fretboard Utility Bar: Landmark Cue + 2-Mode Toggle (Cerca / Completa) + Orientation Toggle */}
      {showOrientationToggle && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '0 2px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {targetString !== undefined && targetFret !== undefined && activeTargetNoteInfo ? (
              <span className="mono-strong" style={{ fontSize: 11.5 }}>
                Cuerda {targetString}ª · {describeFretLandmark(targetFret)} · {activeFingerInfo.full} ·{' '}
                {activeTargetNoteInfo.nameEs} ({activeTargetNoteInfo.name}
                {activeTargetNoteInfo.octave})
                {targetPickDir ? ` · ${targetPickDir === 'down' ? '↓ Abajo' : '↑ Arriba'}` : ''}
                {targetPalmMute ? ' · PM' : ''}
              </span>
            ) : detectedMidi && detectedMidi > 0 ? (() => {
              const liveInfo = midiToNoteInfo(detectedMidi);
              return (
                <span className="mono-strong" style={{ fontSize: 11.5 }}>
                  ♪ Sonando en vivo: {liveInfo.nameEs} ({liveInfo.name}
                  {liveInfo.octave})
                </span>
              );
            })() : (
              <span className="mono" style={{ fontSize: 10.5 }}>
                Escala real de 22 trastes · Puntos: 3, 5, 7, 9, doble 12, 15, 17, 19, 21
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <div className="segmented" role="group" aria-label="Modo de visualización de guitarra">
              <button
                id="btn-fret-mode-close"
                type="button"
                className={viewMode === 'close' ? 'active' : ''}
                onClick={() => setViewMode('close')}
                title="Acercar la cámara a los trastes activos del ejercicio (manteniendo proporción real)"
              >
                Guitarra Cerca
              </button>
              <button
                id="btn-fret-mode-full"
                type="button"
                className={viewMode === 'full' ? 'active' : ''}
                onClick={() => setViewMode('full')}
                title="Ver el diapasón completo de 22 trastes igual a tu guitarra eléctrica"
              >
                Guitarra Completa (22)
              </button>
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
        </div>
      )}

      {/* Real 22-Fret Tapered Dark-Wood Guitar Neck SVG */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'stretch', justifyContent: 'center' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid meet"
          style={{ display: 'block', width: '100%', height: '100%', userSelect: 'none' }}
          aria-label="Diapasón realista de 22 trastes con proporción física exacta"
        >
          <defs>
            <linearGradient id="bw-ebony-neck" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1d1d1d" />
              <stop offset="50%" stopColor="#121212" />
              <stop offset="100%" stopColor="#0d0d0d" />
            </linearGradient>
            <linearGradient id="bw-fret-metal" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#6f6f6f" />
              <stop offset="50%" stopColor="#d0d0d0" />
              <stop offset="100%" stopColor="#5c5c5c" />
            </linearGradient>
            <linearGradient id="bw-pickup-body" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1b1b1b" />
              <stop offset="100%" stopColor="#090909" />
            </linearGradient>
          </defs>

          {/* Subtle Headstock Collar Silhouette (left of Nut) when fret 1 is visible */}
          {showOpenLane && (
            <path
              d={`M ${boardStartX - 3} ${topLeftY} L ${leftLabelsW + 4} ${topLeftY - 7} L ${leftLabelsW + 4} ${botLeftY + 7} L ${boardStartX - 3} ${botLeftY} Z`}
              fill={targetFret === 0 ? 'var(--bg-pill)' : '#171717'}
              opacity={targetFret === 0 ? 0.9 : 0.16}
              stroke={targetFret === 0 ? 'var(--fg-primary)' : 'var(--border-subtle)'}
              strokeWidth={targetFret === 0 ? '1.5' : '1'}
              strokeDasharray={targetFret === 0 ? '3 2' : undefined}
            />
          )}

          {/* Subtle Neck Pickup & Body Edge Silhouette right after Fret 22 */}
          {showPickupRight && (
            <g pointerEvents="none">
              <path
                d={`M ${boardEndX + 2} ${topRightY - 12} Q ${boardEndX + 22} ${topRightY - 14} ${width - 3} ${topRightY - 4} L ${width - 3} ${botRightY + 4} Q ${boardEndX + 22} ${botRightY + 14} ${boardEndX + 2} ${botRightY + 12} Z`}
                fill="url(#bw-pickup-body)"
                opacity="0.92"
              />
              {/* Neck Single-Coil Pickup (matching HSS Ibanez neck pickup right at fret 22!) */}
              <rect
                x={boardEndX + 10}
                y={topRightY + 6}
                width={20}
                height={botRightY - topRightY - 12}
                rx="9"
                fill="#1f1f1f"
                stroke="#4a4a4a"
                strokeWidth="1.2"
              />
              {orderedStrings.map((s) => (
                <circle
                  key={`pole-${s.stringNumber}`}
                  cx={boardEndX + 20}
                  cy={stringYAtRatio(s.stringNumber, 1)}
                  r="2.4"
                  fill="#a8a8a8"
                />
              ))}
            </g>
          )}

          {/* Real Tapered Dark-Wood Fingerboard Polygon with Crisp White Ivory Binding */}
          <polygon
            points={`${boardStartX},${topLeftY} ${boardEndX},${topRightY} ${boardEndX},${botRightY} ${boardStartX},${botLeftY}`}
            fill="url(#bw-ebony-neck)"
          />
          {/* Top & Bottom White Ivory Neck Binding (just like image_2.png!) */}
          <line
            x1={boardStartX}
            y1={topLeftY}
            x2={boardEndX}
            y2={topRightY}
            stroke="#dcdcdc"
            strokeWidth="2.4"
          />
          <line
            x1={boardStartX}
            y1={botLeftY}
            x2={boardEndX}
            y2={botRightY}
            stroke="#dcdcdc"
            strokeWidth="2.4"
          />
          {/* Right heel edge of fretboard */}
          <line
            x1={boardEndX}
            y1={topRightY}
            x2={boardEndX}
            y2={botRightY}
            stroke="#b8b8b8"
            strokeWidth="2"
          />

          {/* Active Fret Column Spotlight Trapezoid */}
          {targetFret !== undefined && targetFret >= startFret && targetFret <= endFret && (() => {
            const rL = physicalFretRatio(targetFret - 1);
            const rR = physicalFretRatio(targetFret);
            const xL = globalRatioToX(rL) + 1;
            const xR = globalRatioToX(rR) - 1;
            const hL = halfBoardHAtRatio(rL) - 2;
            const hR = halfBoardHAtRatio(rR) - 2;
            return (
              <polygon
                points={`${xL},${centerY - hL} ${xR},${centerY - hR} ${xR},${centerY + hR} ${xL},${centerY + hL}`}
                fill="#ffffff"
                opacity="0.16"
                pointerEvents="none"
              />
            );
          })()}

          {/* Open String Top Label & Ivory Nut (Cejuela) OR Zoom Continuation Edge */}
          {showOpenLane ? (
            <>
              <g>
                {targetFret === 0 && (
                  <rect
                    x={fretCenterX(0) - 21}
                    y={compact ? 5 : 8}
                    width={42}
                    height={20}
                    rx={10}
                    fill="var(--inv-bg)"
                  />
                )}
                <text
                  x={fretCenterX(0)}
                  y={compact ? 19 : 22}
                  textAnchor="middle"
                  fill={targetFret === 0 ? 'var(--inv-fg)' : 'var(--fg-muted)'}
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  AIRE
                </text>
              </g>
              <rect
                x={boardStartX - 5}
                y={topLeftY - 1.5}
                width={6.5}
                height={botLeftY - topLeftY + 3}
                rx="2"
                fill="#f4f4f4"
                stroke="#333333"
                strokeWidth="0.9"
              />
            </>
          ) : (
            <g>
              <line
                x1={boardStartX}
                y1={topLeftY}
                x2={boardStartX}
                y2={botLeftY}
                stroke="#999999"
                strokeWidth="2.2"
                strokeDasharray="5 4"
              />
              <text
                x={boardStartX - 10}
                y={centerY + 4}
                textAnchor="middle"
                fill="var(--fg-muted)"
                fontSize="12"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                ···
              </text>
            </g>
          )}

          {/* Real-Spaced Metal Fret Wires, Exact 22-Fret Pearl Inlay Dots & Top Numbers */}
          {visibleFrets.map((fret) => {
            const rRight = physicalFretRatio(fret);
            const xRight = globalRatioToX(rRight);
            const hRight = halfBoardHAtRatio(rRight) - 1;
            const rMid = fretCenterGlobalRatio(fret);
            const cx = globalRatioToX(rMid);
            const isActiveFret = targetFret === fret;
            const isSingleDot = SINGLE_DOT_FRETS.has(fret);
            const isDoubleDot = fret === 12;
            const isDotFret = ALL_DOT_FRETS.has(fret);
            const fw = fretWidthAt(fret);
            const dotR = Math.max(3.6, Math.min(compact ? 6.2 : 7.8, fw * 0.22));
            const showTopNumber = !isFull || FULL_VIEW_LABELED_FRETS.has(fret) || isActiveFret;
            const dotLabel = DOT_LANDMARK_SHORT[fret];

            // Outer 12th-fret double dots sit accurately between 6ª–5ª and between 2ª–1ª (matching image_2.png!)
            const outerDotTopY = (stringYAtRatio(6, rMid) + stringYAtRatio(5, rMid)) / 2;
            const outerDotBotY = (stringYAtRatio(2, rMid) + stringYAtRatio(1, rMid)) / 2;

            return (
              <g key={fret}>
                {/* Metallic Fret Wire matching real neck height at that exact fret */}
                {fret < endFret && (
                  <rect
                    x={xRight - 1.3}
                    y={centerY - hRight}
                    width={isFull && fret > 14 ? 2.1 : 2.8}
                    height={hRight * 2}
                    fill="url(#bw-fret-metal)"
                  />
                )}

                {/* Pearl-White Inlay Dots */}
                {isSingleDot && (
                  <circle
                    cx={cx}
                    cy={centerY}
                    r={dotR}
                    fill="#f2f2f2"
                    opacity={isActiveFret ? 1 : 0.88}
                    pointerEvents="none"
                  />
                )}
                {isDoubleDot && (
                  <>
                    <circle
                      cx={cx}
                      cy={outerDotTopY}
                      r={dotR * 0.94}
                      fill="#f2f2f2"
                      opacity={isActiveFret ? 1 : 0.88}
                      pointerEvents="none"
                    />
                    <circle
                      cx={cx}
                      cy={outerDotBotY}
                      r={dotR * 0.94}
                      fill="#f2f2f2"
                      opacity={isActiveFret ? 1 : 0.88}
                      pointerEvents="none"
                    />
                  </>
                )}

                {/* Top Fret Number */}
                {showTopNumber && (
                  <g>
                    {isActiveFret && (
                      <rect
                        x={cx - (isFull && fret >= 10 ? 14 : 17)}
                        y={compact ? 5 : 8}
                        width={isFull && fret >= 10 ? 28 : 34}
                        height={20}
                        rx={10}
                        fill="var(--inv-bg)"
                      />
                    )}
                    <text
                      x={cx}
                      y={compact ? 19 : 22}
                      textAnchor="middle"
                      fill={isActiveFret ? 'var(--inv-fg)' : isDotFret ? 'var(--fg-primary)' : 'var(--fg-muted)'}
                      fontSize={isFull ? (isActiveFret || isDotFret ? '11.5' : '10') : isActiveFret ? '13.5' : '12.5'}
                      fontWeight={isActiveFret || isDotFret ? '800' : '600'}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {fret}
                    </text>
                  </g>
                )}

                {/* Bottom Physical Landmark Caption (only shown cleanly where space allows) */}
                {dotLabel && (!isFull || fret <= 12 || fret === 15 || fret === 19 || fret === 21) && (
                  <text
                    x={cx}
                    y={height - (isFull ? (compact ? 6 : 10) : compact ? 11 : 17)}
                    textAnchor="middle"
                    fill={isActiveFret ? 'var(--fg-primary)' : 'var(--fg-muted)'}
                    fontSize={isFull ? '9' : '10.5'}
                    fontWeight={isActiveFret ? '700' : '600'}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isFull ? (fret === 12 ? '●● 12' : fret <= 9 ? dotLabel.replace(' punto', 'º●') : `●${fret}`) : `● ${dotLabel}`}
                  </text>
                )}
              </g>
            );
          })}

          {/* 6 Real-Taper Metallic Strings Running Smoothly from Nut to Bridge */}
          {orderedStrings.map((str) => {
            const yLeft = stringYAtRatio(str.stringNumber, rStart);
            const yRight = stringYAtRatio(str.stringNumber, rEnd);
            const thickness = 1.05 + (str.stringNumber - 1) * 0.44;
            const isTargetString = targetString === str.stringNumber;
            const isVibrating = hitEffect?.stringNumber === str.stringNumber;
            const shortNote = str.name.replace(/\d/, '');
            const displayNote = str.stringNumber === 1 ? shortNote.toLowerCase() : shortNote;

            return (
              <g key={str.stringNumber}>
                {/* String Label Pill on Left */}
                {isTargetString && (
                  <rect
                    x={2}
                    y={yLeft - 11}
                    width={leftLabelsW - 4}
                    height={22}
                    rx={6.5}
                    fill="var(--inv-bg)"
                  />
                )}
                <text
                  x={leftLabelsW / 2}
                  y={yLeft + 4}
                  textAnchor="middle"
                  fill={isTargetString ? 'var(--inv-fg)' : 'var(--fg-secondary)'}
                  fontSize="11.5"
                  fontWeight={isTargetString ? '800' : '600'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {str.stringNumber}ª {displayNote}
                </text>

                {/* Tapered String Line */}
                <line
                  key={isVibrating ? `vib-${hitEffect?.key}` : 'static'}
                  className={isVibrating ? 'fret-string-vibrating' : undefined}
                  x1={showOpenLane ? boardStartX - 3 : boardStartX}
                  y1={yLeft}
                  x2={showPickupRight ? width - 4 : boardEndX}
                  y2={yRight}
                  stroke={isTargetString ? '#ffffff' : '#a4a4a4'}
                  strokeWidth={isVibrating ? thickness + 1.2 : isTargetString ? thickness + 0.65 : thickness}
                  opacity={targetString !== undefined && !isTargetString ? 0.56 : 0.96}
                />

                {/* Clickable Cells + Scale Dots + Live Detected Note */}
                {(showOpenLane ? [0, ...visibleFrets] : visibleFrets).map((fret) => {
                  const cx = fretCenterX(fret);
                  const cy = stringYAtFret(str.stringNumber, fret);
                  const midi = fretToMidi(str.stringNumber, fret, tuning);
                  const pc = ((midi % 12) + 12) % 12;
                  const inScale = scalePitchClasses?.includes(pc) ?? false;
                  const isRoot = rootPitchClass !== undefined && pc === rootPitchClass;
                  const isTarget = targetString === str.stringNumber && targetFret === fret;
                  const isDetected = detectedMidi !== undefined && detectedMidi > 0 && detectedMidi === midi;

                  const cellX = fret === 0 ? leftLabelsW + 4 : fretWireX(fret - 1);
                  const cellW = fretWidthAt(fret);
                  const rowHalfH = (halfStringSpanAtRatio(fretCenterGlobalRatio(fret)) * 2) / 10;
                  const scaleDotR = Math.max(4.5, Math.min(isRoot ? 9.5 : 6.8, cellW * 0.34));

                  return (
                    <g
                      key={fret}
                      style={{ cursor: interactive ? 'pointer' : 'default' }}
                      onClick={() => interactive && onPluckFret?.(str.stringNumber, fret, midi)}
                    >
                      {interactive && (
                        <rect
                          x={cellX}
                          y={cy - rowHalfH}
                          width={cellW}
                          height={rowHalfH * 2}
                          fill="transparent"
                        />
                      )}
                      {inScale && !isTarget && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={scaleDotR}
                          fill={isRoot ? '#ffffff' : '#1b1b1b'}
                          stroke="#ffffff"
                          strokeWidth={isRoot ? 2 : 1.5}
                        />
                      )}
                      {inScale && isRoot && !isTarget && scaleDotR >= 6 && (
                        <text
                          x={cx}
                          y={cy + 3.2}
                          textAnchor="middle"
                          fill="#0a0a0a"
                          fontSize={scaleDotR >= 8 ? '9.5' : '7.5'}
                          fontWeight="800"
                          fontFamily="JetBrains Mono, monospace"
                          pointerEvents="none"
                        >
                          R
                        </text>
                      )}
                      {isDetected && !isTarget && (() => {
                        const detR = Math.max(8.5, Math.min(13, cellW * 0.42));
                        const detInfo = midiToNoteInfo(midi);
                        return (
                          <g pointerEvents="none">
                            <circle
                              cx={cx}
                              cy={cy}
                              r={detR}
                              fill="#0a0a0a"
                              stroke="#ffffff"
                              strokeWidth="2.2"
                              strokeDasharray="4 2"
                            />
                            {detR >= 9.5 && (
                              <text
                                x={cx}
                                y={cy + 3.1}
                                textAnchor="middle"
                                fill="#ffffff"
                                fontSize={detR >= 11 ? '8.5' : '7.5'}
                                fontWeight="800"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {detInfo.name}
                              </text>
                            )}
                          </g>
                        );
                      })()}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Upcoming Next-Note Ghost Preview + Trajectory Guide */}
          {showNextGuide && targetString !== undefined && targetFret !== undefined && isFretVisible(targetFret) && (
            <g pointerEvents="none" opacity="0.74">
              <line
                x1={fretFingerX(targetFret)}
                y1={stringYAtRatio(targetString, fretFingerGlobalRatio(targetFret))}
                x2={fretFingerX(nextFret!)}
                y2={stringYAtRatio(nextString!, fretFingerGlobalRatio(nextFret!))}
                stroke="#d4d4d4"
                strokeWidth="1.6"
                strokeDasharray="5 4"
              />
              <circle
                cx={fretFingerX(nextFret!)}
                cy={stringYAtRatio(nextString!, fretFingerGlobalRatio(nextFret!))}
                r={Math.max(8.5, Math.min(12.5, fretWidthAt(nextFret!) * 0.38))}
                fill={nextFret === 0 ? 'var(--bg-surface)' : '#1a1a1a'}
                stroke={nextFret === 0 ? 'var(--fg-primary)' : '#ffffff'}
                strokeWidth="1.7"
                strokeDasharray="3.5 2.5"
              />
              <text
                x={fretFingerX(nextFret!)}
                y={stringYAtRatio(nextString!, fretFingerGlobalRatio(nextFret!)) + 3.2}
                textAnchor="middle"
                fill={nextFret === 0 ? 'var(--fg-primary)' : '#e5e5e5'}
                fontSize="8.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                SIG
              </text>
            </g>
          )}

          {/* Confirmed Hit Expanding Ripple */}
          {hitEffect && isFretVisible(hitEffect.fret) && (
            <circle
              key={`ripple-${hitEffect.key}`}
              className="fret-confirm-ripple"
              cx={fretFingerX(hitEffect.fret)}
              cy={stringYAtRatio(hitEffect.stringNumber, fretFingerGlobalRatio(hitEffect.fret))}
              r={markerRadiusForFret(hitEffect.fret) + 4}
              fill="none"
              stroke={hitEffect.fret === 0 ? 'var(--fg-primary)' : '#ffffff'}
              strokeWidth="2.6"
              pointerEvents="none"
            />
          )}

          {/* High-Contrast Active Target Marker (placed in the real guitar sweet-spot behind right fret wire) */}
          {targetString !== undefined && targetFret !== undefined && isFretVisible(targetFret) && (() => {
            const gRatio = fretFingerGlobalRatio(targetFret);
            const cy = stringYAtRatio(targetString, gRatio);
            const cx = fretFingerX(targetFret);
            const isOpen = targetFret === 0;
            const fingerNum = targetFinger && targetFinger > 0 ? targetFinger : 0;
            const hasPickDir = targetPickDir === 'down' || targetPickDir === 'up';
            const isDown = targetPickDir === 'down';
            const baseR = isOpen ? (compact ? 14 : 17.5) : markerRadiusForFret(targetFret);
            const r = hasPickDir && !isFull && !isOpen ? Math.max(baseR, compact ? 14 : 17.5) : baseR;
            const showInnerSplit = hasPickDir && !isOpen && fingerNum > 0 && r >= 13.5;

            const dirSign = isDown ? 1 : -1;
            const ptrBaseY = cy + dirSign * (r + 1.5);
            const ptrTipY = cy + dirSign * (r + (r >= 14 ? 10.5 : 8.5));
            const ptrHalfW = r >= 14 ? 6.8 : 5.4;

            const arrowX = showInnerSplit ? cx + r * 0.34 : cx;
            const arrowHalfH = isOpen ? r * 0.44 : showInnerSplit ? r * 0.36 : r * 0.42;
            const arrowWingW = isOpen ? r * 0.31 : showInnerSplit ? r * 0.24 : r * 0.29;
            const arrowTipY = cy + dirSign * arrowHalfH;
            const arrowTailY = cy - dirSign * arrowHalfH;
            const arrowWingY = arrowTipY - dirSign * (arrowHalfH * 0.72);
            const arrowColor = isOpen ? 'var(--fg-primary)' : '#0a0a0a';
            const arrowStrokeW = isOpen ? 2.8 : showInnerSplit ? 2.3 : 2.6;
            const arrowAnimClass =
              hasPickDir && isStrokeAnimated
                ? isDown
                  ? 'fret-pick-arrow-down'
                  : 'fret-pick-arrow-up'
                : undefined;

            const modifierTag = targetPalmMute
              ? 'PM'
              : targetDynamic === 'accent'
                ? '>'
                : targetDynamic === 'soft'
                  ? 'p'
                  : null;
            const modY = cy - dirSign * (r + 8);
            const modW = modifierTag === 'PM' ? 22 : 16;

            return (
              <g pointerEvents="none" data-pick-dir={targetPickDir ?? 'none'}>
                <circle
                  className="fret-target-ring"
                  cx={cx}
                  cy={cy}
                  r={r + 3.5}
                  fill="none"
                  stroke={isOpen ? 'var(--fg-primary)' : '#ffffff'}
                  strokeWidth="2"
                  strokeDasharray={targetPalmMute ? '4 3' : undefined}
                />

                {/* Fused Directional Rim Pointer (bottom for ↓ down, top for ↑ up) */}
                {hasPickDir && (
                  <g key={`ptr-${targetPickDir}`} className={arrowAnimClass}>
                    <polygon
                      points={`${cx - ptrHalfW},${ptrBaseY} ${cx + ptrHalfW},${ptrBaseY} ${cx},${ptrTipY}`}
                      fill={isOpen ? 'var(--fg-primary)' : '#ffffff'}
                      stroke={isOpen ? 'var(--bg-surface)' : '#0a0a0a'}
                      strokeWidth={isOpen ? '1.6' : '2'}
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {/* Optional Palm Mute / Dynamic Modifier Pill on Opposite Rim */}
                {hasPickDir && modifierTag && (
                  <g>
                    <rect
                      x={cx - modW / 2}
                      y={modY - 6}
                      width={modW}
                      height={12}
                      rx={6}
                      fill={isOpen ? 'var(--fg-primary)' : '#0a0a0a'}
                      stroke={isOpen ? 'var(--bg-surface)' : '#ffffff'}
                      strokeWidth="1.2"
                    />
                    <text
                      x={cx}
                      y={modY + 3.2}
                      textAnchor="middle"
                      fill={isOpen ? 'var(--bg-surface)' : '#ffffff'}
                      fontSize="8.5"
                      fontWeight="800"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {modifierTag}
                    </text>
                  </g>
                )}

                {isOpen ? (
                  <>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill="var(--bg-surface)"
                      stroke="var(--fg-primary)"
                      strokeWidth="3"
                    />
                    {hasPickDir ? (
                      <g key={`arr-${targetPickDir}`} className={arrowAnimClass}>
                        <path
                          d={`M ${arrowX} ${arrowTailY} L ${arrowX} ${arrowTipY} M ${arrowX - arrowWingW} ${arrowWingY} L ${arrowX} ${arrowTipY} L ${arrowX + arrowWingW} ${arrowWingY}`}
                          fill="none"
                          stroke={arrowColor}
                          strokeWidth={arrowStrokeW}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </g>
                    ) : (
                      <text
                        x={cx}
                        y={cy + 4.5}
                        textAnchor="middle"
                        fill="var(--fg-primary)"
                        fontSize="14"
                        fontWeight="800"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        ○
                      </text>
                    )}
                  </>
                ) : (
                  <>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill="#ffffff"
                      stroke="#0a0a0a"
                      strokeWidth="2.4"
                    />
                    {showInnerSplit ? (
                      <>
                        <text
                          x={cx - r * 0.33}
                          y={cy + r * 0.28}
                          textAnchor="middle"
                          fill="#0a0a0a"
                          fontSize={Math.max(10.5, Math.min(14.5, r * 0.78))}
                          fontWeight="800"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {fingerNum}
                        </text>
                        <g key={`arr-${targetPickDir}`} className={arrowAnimClass}>
                          <path
                            d={`M ${arrowX} ${arrowTailY} L ${arrowX} ${arrowTipY} M ${arrowX - arrowWingW} ${arrowWingY} L ${arrowX} ${arrowTipY} L ${arrowX + arrowWingW} ${arrowWingY}`}
                            fill="none"
                            stroke={arrowColor}
                            strokeWidth={arrowStrokeW}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </g>
                      </>
                    ) : hasPickDir && fingerNum === 0 ? (
                      <g key={`arr-${targetPickDir}`} className={arrowAnimClass}>
                        <path
                          d={`M ${arrowX} ${arrowTailY} L ${arrowX} ${arrowTipY} M ${arrowX - arrowWingW} ${arrowWingY} L ${arrowX} ${arrowTipY} L ${arrowX + arrowWingW} ${arrowWingY}`}
                          fill="none"
                          stroke={arrowColor}
                          strokeWidth={arrowStrokeW}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </g>
                    ) : (
                      <text
                        x={cx}
                        y={cy + r * 0.34}
                        textAnchor="middle"
                        fill="#0a0a0a"
                        fontSize={Math.max(10.5, Math.min(16, r * 0.92))}
                        fontWeight="800"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {fingerNum > 0 ? fingerNum : '●'}
                      </text>
                    )}
                  </>
                )}
              </g>
            );
          })()}

          {/* Sleek 22-Fret Mini-Map Bar at Very Bottom in Guitarra Cerca mode so you never lose spatial context */}
          {!isFull && !compact && (() => {
            const mapX = boardStartX;
            const mapW = usableW;
            const mapY = height - 7;
            const mapH = 5;
            const hiX = mapX + rStart * mapW;
            const hiW = Math.max(12, (rEnd - rStart) * mapW);
            return (
              <g pointerEvents="none" opacity="0.82">
                <rect x={mapX} y={mapY} width={mapW} height={mapH} rx="2.5" fill="var(--bg-pill)" />
                <rect x={hiX} y={mapY} width={hiW} height={mapH} rx="2.5" fill="var(--fg-primary)" />
                {[3, 5, 7, 9, 12, 15, 17, 19, 21].map((df) => {
                  const mx = mapX + fretCenterGlobalRatio(df) * mapW;
                  const inside = df >= startFret && df <= endFret;
                  return (
                    <circle
                      key={`mm-${df}`}
                      cx={mx}
                      cy={mapY + mapH / 2}
                      r={df === 12 ? 1.8 : 1.3}
                      fill={inside ? 'var(--inv-fg)' : 'var(--fg-muted)'}
                    />
                  );
                })}
              </g>
            );
          })()}
        </svg>
      </div>
    </div>
  );
};
