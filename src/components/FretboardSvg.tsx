import React, { useState } from 'react';
import {
  computeZoomWindow,
  describeFretLandmark,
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
  /** Optional exercise fret range for smart auto-zoom (6–9 huge symmetric frets) */
  focusMinFret?: number;
  focusMaxFret?: number;
  /** Whether open strings (fret 0) are used in this exercise */
  includesOpenString?: boolean;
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

const DOT_LANDMARK_SHORT: Record<number, string> = {
  3: '1er punto',
  5: '2º punto',
  7: '3er punto',
  9: '4º punto',
  12: 'Doble punto',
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
  fretsCount = 12,
  tuningId = 'standard',
  targetString,
  targetFret,
  targetFinger,
  focusMinFret,
  focusMaxFret,
  includesOpenString = true,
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
  const [zoomEnabled, setZoomEnabled] = useState(true);
  const tuning = getTuningById(tuningId);

  const handleToggleOrientation = (next: FretboardOrientation) => {
    setOrientation(next);
    try {
      localStorage.setItem(ORIENTATION_KEY, next);
    } catch {
      // ignore
    }
  };

  const hasAutoZoomRange = focusMinFret !== undefined && focusMaxFret !== undefined;
  const { startFret, endFret, showOpenLane } =
    hasAutoZoomRange && zoomEnabled
      ? computeZoomWindow(focusMinFret, focusMaxFret, includesOpenString, fretsCount)
      : { startFret: 1, endFret: fretsCount, showOpenLane: true };

  const visibleFrets: number[] = [];
  for (let f = startFret; f <= endFret; f++) visibleFrets.push(f);
  const visibleCount = visibleFrets.length;

  // Edge-to-edge wide & tall proportions (fills the entire Practice stage cleanly without blank margins!)
  const width = 960;
  const height = compact ? 204 : 268;
  const leftLabelsW = 68;
  const openLaneW = showOpenLane ? 54 : 18;
  const boardStartX = leftLabelsW + openLaneW;
  const rightPad = 10;
  const topPad = compact ? 34 : 42;
  const bottomPad = compact ? 24 : 30;
  const woodPadY = compact ? 15 : 20;

  const usableW = width - boardStartX - rightPad;
  // 100% SYMMETRIC equal-width fret boxes — zero lopsided narrowing!
  const fretW = usableW / visibleCount;
  const stringTopY = topPad + woodPadY;
  const stringBottomY = height - bottomPad - woodPadY;
  const stringGap = (stringBottomY - stringTopY) / 5;

  const isFretVisible = (fret: number) =>
    fret === 0 ? showOpenLane : fret >= startFret && fret <= endFret;

  const fretLeftX = (fret: number) =>
    fret === 0 ? leftLabelsW + 4 : boardStartX + (fret - startFret) * fretW;

  const fretCenterX = (fret: number) =>
    fret === 0 ? leftLabelsW + openLaneW * 0.5 : boardStartX + (fret - startFret + 0.5) * fretW;

  // Player view: 6th (thickest) string on TOP — identical to looking down at your own guitar neck!
  const orderedStrings =
    orientation === 'player'
      ? [...tuning.strings].sort((a, b) => b.stringNumber - a.stringNumber)
      : [...tuning.strings].sort((a, b) => a.stringNumber - b.stringNumber);

  const stringY = (stringNumber: number) => {
    const idx = orderedStrings.findIndex((s) => s.stringNumber === stringNumber);
    return stringTopY + Math.max(0, idx) * stringGap;
  };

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

  const boardY = topPad;
  const boardH = height - topPad - bottomPad;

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
      }}
    >
      {/* Top Fretboard Utility Strip: Visual Dot Landmark Cue + Zoom Toggle + Orientation Toggle */}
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
              <span className="mono-strong" style={{ fontSize: 12 }}>
                Cuerda {targetString}ª · {describeFretLandmark(targetFret)} · {activeFingerInfo.full} ·{' '}
                {activeTargetNoteInfo.nameEs} ({activeTargetNoteInfo.name}
                {activeTargetNoteInfo.octave})
              </span>
            ) : (
              <span className="mono" style={{ fontSize: 10.5 }}>
                Puntos blancos = trastes 3, 5, 7, 9 y doble 12 ·{' '}
                {orientation === 'player' ? '6ª gruesa arriba' : '1ª delgada arriba'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {hasAutoZoomRange && (
              <div className="segmented" role="group" aria-label="Zoom de trastes">
                <button
                  id="btn-fret-zoom-on"
                  type="button"
                  className={zoomEnabled ? 'active' : ''}
                  onClick={() => setZoomEnabled(true)}
                  title="Acercar automáticamente a los trastes que usa este ejercicio"
                >
                  Zoom (T{startFret}–T{endFret})
                </button>
                <button
                  id="btn-fret-zoom-full"
                  type="button"
                  className={!zoomEnabled ? 'active' : ''}
                  onClick={() => setZoomEnabled(false)}
                  title="Ver los 12 trastes completos"
                >
                  12 trastes
                </button>
              </div>
            )}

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

      {/* Edge-to-Edge Giant Dark-Wood Monochrome Fretboard SVG */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'stretch', justifyContent: 'center' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid meet"
          style={{ display: 'block', width: '100%', height: '100%' }}
          aria-label="Diapasón realista oscuro con trastes simétricos y puntos guía"
        >
          <defs>
            {/* Authentic dark monochrome rosewood/ebony neck surface (crisp in BOTH Dark & Light themes) */}
            <linearGradient id="bw-ebony-neck" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e1e1e" />
              <stop offset="50%" stopColor="#141414" />
              <stop offset="100%" stopColor="#0f0f0f" />
            </linearGradient>
            <linearGradient id="bw-fret-metal" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#6e6e6e" />
              <stop offset="50%" stopColor="#bcbcbc" />
              <stop offset="100%" stopColor="#5a5a5a" />
            </linearGradient>
          </defs>

          {/* Dark Wood Fingerboard Body with Generous Margin Above 6th & Below 1st String */}
          <rect
            x={boardStartX}
            y={boardY}
            width={usableW}
            height={boardH}
            rx="8"
            fill="url(#bw-ebony-neck)"
            stroke="#3a3a3a"
            strokeWidth="1.5"
          />

          {/* Subtle monochrome wood grain lines inside fingerboard */}
          {[0.18, 0.42, 0.65, 0.84].map((ratio, idx) => (
            <line
              key={idx}
              x1={boardStartX + 4}
              y1={boardY + boardH * ratio}
              x2={width - rightPad - 4}
              y2={boardY + boardH * ratio}
              stroke="#ffffff"
              strokeWidth="0.7"
              opacity="0.045"
              pointerEvents="none"
            />
          ))}

          {/* Active Fret Column Spotlight Band (bright monochrome wash on dark wood) */}
          {targetFret !== undefined && targetFret >= startFret && targetFret <= endFret && (
            <rect
              x={fretLeftX(targetFret) + 1.5}
              y={boardY + 1.5}
              width={Math.max(6, fretW - 3)}
              height={boardH - 3}
              fill="#ffffff"
              opacity="0.13"
              pointerEvents="none"
            />
          )}

          {/* Open-String Lane & Ivory Nut (when showing from fret 1) OR Neck Continuation indicator */}
          {showOpenLane ? (
            <>
              <rect
                x={leftLabelsW + 4}
                y={boardY}
                width={openLaneW - 10}
                height={boardH}
                rx="7"
                fill={targetFret === 0 ? 'var(--bg-pill)' : 'transparent'}
                stroke={targetFret === 0 ? 'var(--fg-primary)' : 'var(--border-subtle)'}
                strokeWidth={targetFret === 0 ? '1.5' : '1'}
                strokeDasharray="3 3"
              />

              {/* Top AL AIRE Badge */}
              <g>
                {targetFret === 0 && (
                  <rect
                    x={fretCenterX(0) - 22}
                    y={compact ? 6 : 9}
                    width={44}
                    height={21}
                    rx={10.5}
                    fill="var(--inv-bg)"
                  />
                )}
                <text
                  x={fretCenterX(0)}
                  y={compact ? 20.5 : 23.5}
                  textAnchor="middle"
                  fill={targetFret === 0 ? 'var(--inv-fg)' : 'var(--fg-muted)'}
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  AIRE
                </text>
              </g>

              {/* High-Contrast Ivory/White Guitar Nut (Cejuela) */}
              <rect
                x={boardStartX - 6}
                y={boardY - 2}
                width={8}
                height={boardH + 4}
                rx="2.5"
                fill="#f2f2f2"
                stroke="#333333"
                strokeWidth="1"
              />
            </>
          ) : (
            /* Continuation Edge when zoomed onto upper frets (e.g., T3–T10 or T5–T12) */
            <g>
              <line
                x1={boardStartX}
                y1={boardY}
                x2={boardStartX}
                y2={boardY + boardH}
                stroke="#7a7a7a"
                strokeWidth="2.5"
                strokeDasharray="6 4"
              />
              <text
                x={boardStartX - 9}
                y={boardY + boardH / 2 + 4}
                textAnchor="middle"
                fill="var(--fg-muted)"
                fontSize="13"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                ···
              </text>
            </g>
          )}

          {/* 100% Symmetric Equal-Width Frets + Bold Pearl-White Inlay Dots + Top Numbers + Bottom Dot Landmarks */}
          {visibleFrets.map((fret, idx) => {
            const xRightWire = boardStartX + (idx + 1) * fretW;
            const cx = fretCenterX(fret);
            const midY = stringTopY + 2.5 * stringGap;
            const isActiveFret = targetFret === fret;
            const isDotFret = INLAY_FRETS.has(fret);
            const dotLabel = DOT_LANDMARK_SHORT[fret];

            return (
              <g key={fret}>
                {/* Metallic Fret Wire */}
                {idx < visibleCount - 1 && (
                  <rect
                    x={xRightWire - 1.5}
                    y={boardY + 1}
                    width={3}
                    height={boardH - 2}
                    fill="url(#bw-fret-metal)"
                  />
                )}

                {/* Large, Unmistakable Bright White Guitar Pearl Inlay Dots (just like your black Ibanez!) */}
                {isDotFret && fret !== 12 && (
                  <circle
                    cx={cx}
                    cy={midY}
                    r={compact ? 7 : 9}
                    fill="#f0f0f0"
                    opacity={isActiveFret ? 0.98 : 0.84}
                    pointerEvents="none"
                  />
                )}
                {fret === 12 && (
                  <>
                    <circle
                      cx={cx}
                      cy={stringTopY + 1.5 * stringGap}
                      r={compact ? 6.5 : 8}
                      fill="#f0f0f0"
                      opacity={isActiveFret ? 0.98 : 0.84}
                      pointerEvents="none"
                    />
                    <circle
                      cx={cx}
                      cy={stringTopY + 3.5 * stringGap}
                      r={compact ? 6.5 : 8}
                      fill="#f0f0f0"
                      opacity={isActiveFret ? 0.98 : 0.84}
                      pointerEvents="none"
                    />
                  </>
                )}

                {/* Big Clear Top Fret Number Pill */}
                {isActiveFret && (
                  <rect
                    x={cx - 19}
                    y={compact ? 6 : 9}
                    width={38}
                    height={21}
                    rx={10.5}
                    fill="var(--inv-bg)"
                  />
                )}
                <text
                  x={cx}
                  y={compact ? 21 : 24.5}
                  textAnchor="middle"
                  fill={isActiveFret ? 'var(--inv-fg)' : isDotFret ? 'var(--fg-primary)' : 'var(--fg-muted)'}
                  fontSize={isActiveFret ? '14' : isDotFret ? '13.5' : '12.5'}
                  fontWeight={isActiveFret || isDotFret ? '800' : '600'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {fret}
                </text>

                {/* Bottom Physical Landmark Caption ("1er punto", "2º punto", "Doble punto") */}
                {dotLabel && (
                  <text
                    x={cx}
                    y={height - (compact ? 6 : 9)}
                    textAnchor="middle"
                    fill={isActiveFret ? 'var(--fg-primary)' : 'var(--fg-muted)'}
                    fontSize={compact ? '9.5' : '10.5'}
                    fontWeight={isActiveFret ? '700' : '600'}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    ● {dotLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* 6 Strings Inside the Dark Wood Neck (realistic wound bass → thin steel treble) */}
          {orderedStrings.map((str) => {
            const y = stringY(str.stringNumber);
            const thickness = 1.15 + (str.stringNumber - 1) * 0.48;
            const isTargetString = targetString === str.stringNumber;
            const isVibrating = hitEffect?.stringNumber === str.stringNumber;
            const shortNote = str.name.replace(/\d/, '');
            const displayNote = str.stringNumber === 1 ? shortNote.toLowerCase() : shortNote;

            return (
              <g key={str.stringNumber}>
                {/* Crisp String Label Pill on Left */}
                {isTargetString && (
                  <rect
                    x={2}
                    y={y - 12}
                    width={leftLabelsW - 4}
                    height={24}
                    rx={7}
                    fill="var(--inv-bg)"
                  />
                )}
                <text
                  x={leftLabelsW / 2}
                  y={y + 4.5}
                  textAnchor="middle"
                  fill={isTargetString ? 'var(--inv-fg)' : 'var(--fg-secondary)'}
                  fontSize="12.5"
                  fontWeight={isTargetString ? '800' : '600'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {str.stringNumber}ª {displayNote}
                </text>

                {/* Metallic String Line on Dark Wood */}
                <line
                  key={isVibrating ? `vib-${hitEffect?.key}` : 'static'}
                  className={isVibrating ? 'fret-string-vibrating' : undefined}
                  x1={boardStartX - (showOpenLane ? 2 : 0)}
                  y1={y}
                  x2={width - rightPad}
                  y2={y}
                  stroke={isTargetString ? '#ffffff' : '#9c9c9c'}
                  strokeWidth={isVibrating ? thickness + 1.3 : isTargetString ? thickness + 0.7 : thickness}
                  opacity={targetString !== undefined && !isTargetString ? 0.55 : 0.96}
                />

                {/* Clickable Cells + Scale Dots + Live Detected Note */}
                {(showOpenLane ? [0, ...visibleFrets] : visibleFrets).map((fret) => {
                  const cx = fretCenterX(fret);
                  const midi = fretToMidi(str.stringNumber, fret, tuning);
                  const pc = ((midi % 12) + 12) % 12;
                  const inScale = scalePitchClasses?.includes(pc) ?? false;
                  const isRoot = rootPitchClass !== undefined && pc === rootPitchClass;
                  const isTarget = targetString === str.stringNumber && targetFret === fret;
                  const isDetected = detectedMidi !== undefined && detectedMidi > 0 && detectedMidi === midi;

                  const cellX = fret === 0 ? leftLabelsW + 4 : fretLeftX(fret);
                  const cellW = fret === 0 ? openLaneW - 8 : fretW;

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
                          r={isRoot ? 11.5 : 8}
                          fill={isRoot ? '#ffffff' : '#1c1c1c'}
                          stroke="#ffffff"
                          strokeWidth={isRoot ? 2.2 : 1.7}
                        />
                      )}
                      {inScale && isRoot && !isTarget && (
                        <text
                          x={cx}
                          y={y + 4}
                          textAnchor="middle"
                          fill="#0a0a0a"
                          fontSize="11"
                          fontWeight="800"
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
                          r="14"
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth="2.2"
                          strokeDasharray="4 3"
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
          {showNextGuide && targetString !== undefined && targetFret !== undefined && isFretVisible(targetFret) && (
            <g pointerEvents="none" opacity="0.72">
              <line
                x1={fretCenterX(targetFret)}
                y1={stringY(targetString)}
                x2={fretCenterX(nextFret!)}
                y2={stringY(nextString!)}
                stroke="#d4d4d4"
                strokeWidth="1.8"
                strokeDasharray="5 4"
              />
              <circle
                cx={fretCenterX(nextFret!)}
                cy={stringY(nextString!)}
                r="13"
                fill={nextFret === 0 ? 'var(--bg-surface)' : '#1a1a1a'}
                stroke={nextFret === 0 ? 'var(--fg-primary)' : '#ffffff'}
                strokeWidth="1.8"
                strokeDasharray="3.5 2.5"
              />
              <text
                x={fretCenterX(nextFret!)}
                y={stringY(nextString!) + 3.5}
                textAnchor="middle"
                fill={nextFret === 0 ? 'var(--fg-primary)' : '#e5e5e5'}
                fontSize="9.5"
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
              cx={fretCenterX(hitEffect.fret)}
              cy={stringY(hitEffect.stringNumber)}
              r="20"
              fill="none"
              stroke={hitEffect.fret === 0 ? 'var(--fg-primary)' : '#ffffff'}
              strokeWidth="2.8"
              pointerEvents="none"
            />
          )}

          {/* Giant High-Contrast Active Target Marker */}
          {targetString !== undefined && targetFret !== undefined && isFretVisible(targetFret) && (() => {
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
                  r={compact ? 18 : 22}
                  fill="none"
                  stroke={isOpen ? 'var(--fg-primary)' : '#ffffff'}
                  strokeWidth="2"
                />
                {isOpen ? (
                  <>
                    <circle
                      cx={cx}
                      cy={y}
                      r={compact ? 14 : 17}
                      fill="var(--bg-surface)"
                      stroke="var(--fg-primary)"
                      strokeWidth="3.2"
                    />
                    <text
                      x={cx}
                      y={y + 5}
                      textAnchor="middle"
                      fill="var(--fg-primary)"
                      fontSize="15"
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
                      r={compact ? 15 : 18.5}
                      fill="#ffffff"
                      stroke="#0a0a0a"
                      strokeWidth="2.6"
                    />
                    <text
                      x={cx}
                      y={y + 6}
                      textAnchor="middle"
                      fill="#0a0a0a"
                      fontSize={compact ? '14' : '16.5'}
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
