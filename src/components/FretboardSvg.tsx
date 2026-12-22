import React from 'react';
import { fretToMidi, getTuningById, midiToNoteInfo } from '../audio/musicTheory';

export interface FretHitEffect {
  stringNumber: number;
  fret: number;
  key: number;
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
  onPluckFret?: (stringNumber: number, fret: number, midi: number) => void;
}

const INLAY_FRETS = new Set([3, 5, 7, 9, 12]);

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
  onPluckFret,
}) => {
  const tuning = getTuningById(tuningId);
  const width = 760;
  const height = compact ? 136 : 156;
  const leftPad = 56;
  const nutX = leftPad + 24;
  const rightPad = 12;
  const topPad = compact ? 18 : 22;
  const bottomPad = 20;

  const usableW = width - nutX - rightPad;
  const fretW = usableW / fretsCount;
  const stringGap = (height - topPad - bottomPad) / 5;

  const fretCenterX = (fret: number) => (fret === 0 ? leftPad + 10 : nutX + (fret - 0.5) * fretW);
  const stringY = (stringNumber: number) => topPad + (stringNumber - 1) * stringGap;

  const orderedStrings = [...tuning.strings].sort((a, b) => a.stringNumber - b.stringNumber);

  const showNextGuide =
    nextString !== undefined &&
    nextFret !== undefined &&
    (nextString !== targetString || nextFret !== targetFret);

  return (
    <div
      className="fretboard-wrap"
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 0 }}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        preserveAspectRatio="xMidYMid meet"
        style={{ display: 'block', width: '100%', height: '100%', maxHeight: compact ? 204 : 220 }}
        aria-label="Diapasón monocromático interactivo"
      >
        <defs>
          <linearGradient id="bw-board" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--fret-wood-a)" />
            <stop offset="100%" stopColor="var(--fret-wood-b)" />
          </linearGradient>
        </defs>

        <rect
          x={nutX}
          y={topPad - 7}
          width={usableW}
          height={height - topPad - bottomPad + 14}
          rx="5"
          fill="url(#bw-board)"
          stroke="var(--border-hair)"
        />

        {/* Nut */}
        <rect
          x={nutX - 4}
          y={topPad - 8}
          width={5}
          height={height - topPad - bottomPad + 16}
          rx="1.5"
          fill="var(--fg-primary)"
        />

        {/* Frets & Inlays */}
        {Array.from({ length: fretsCount }, (_, i) => i + 1).map((fret) => {
          const x = nutX + fret * fretW;
          const cx = fretCenterX(fret);
          const midY = topPad + 2.5 * stringGap;
          return (
            <g key={fret}>
              <line
                x1={x}
                y1={topPad - 7}
                x2={x}
                y2={height - bottomPad + 7}
                stroke="var(--fret-wire)"
                strokeWidth="1.4"
              />
              {INLAY_FRETS.has(fret) && fret !== 12 && (
                <circle cx={cx} cy={midY} r="3.4" fill="var(--fret-inlay)" />
              )}
              {fret === 12 && (
                <>
                  <circle cx={cx} cy={topPad + 1.5 * stringGap} r="3.2" fill="var(--fret-inlay)" />
                  <circle cx={cx} cy={topPad + 3.5 * stringGap} r="3.2" fill="var(--fret-inlay)" />
                </>
              )}
              <text
                x={cx}
                y={height - 4}
                textAnchor="middle"
                fill="var(--fg-muted)"
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {fret}
              </text>
            </g>
          );
        })}

        <text
          x={fretCenterX(0)}
          y={height - 4}
          textAnchor="middle"
          fill="var(--fg-muted)"
          fontSize="9.5"
          fontFamily="JetBrains Mono, monospace"
        >
          0
        </text>

        {/* Strings 1..6 with micro-vibration on confirmed hit */}
        {orderedStrings.map((str, idx) => {
          const y = topPad + idx * stringGap;
          const thickness = 0.95 + idx * 0.34;
          const isVibrating = hitEffect?.stringNumber === str.stringNumber;
          return (
            <g key={str.stringNumber}>
              <text
                x={8}
                y={y + 3.5}
                fill="var(--fg-secondary)"
                fontSize="10"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                {str.stringNumber}ª {str.name.replace(/\d/, '')}
              </text>
              <line
                key={isVibrating ? `vib-${hitEffect?.key}` : 'static'}
                className={isVibrating ? 'fret-string-vibrating' : undefined}
                x1={nutX - 3}
                y1={y}
                x2={width - rightPad}
                y2={y}
                stroke="var(--fret-string)"
                strokeWidth={isVibrating ? thickness + 0.6 : thickness}
              />

              {Array.from({ length: fretsCount + 1 }, (_, fret) => {
                const cx = fretCenterX(fret);
                const midi = fretToMidi(str.stringNumber, fret, tuning);
                const pc = ((midi % 12) + 12) % 12;
                const inScale = scalePitchClasses?.includes(pc) ?? false;
                const isRoot = rootPitchClass !== undefined && pc === rootPitchClass;
                const isTarget = targetString === str.stringNumber && targetFret === fret;
                const isDetected = detectedMidi !== undefined && detectedMidi > 0 && detectedMidi === midi;

                return (
                  <g
                    key={fret}
                    style={{ cursor: interactive ? 'pointer' : 'default' }}
                    onClick={() => interactive && onPluckFret?.(str.stringNumber, fret, midi)}
                  >
                    {interactive && (
                      <rect
                        x={fret === 0 ? leftPad : nutX + (fret - 1) * fretW}
                        y={y - stringGap / 2}
                        width={fret === 0 ? 22 : fretW}
                        height={stringGap}
                        fill="transparent"
                      />
                    )}
                    {inScale && !isTarget && (
                      <circle
                        cx={cx}
                        cy={y}
                        r={isRoot ? 8 : 5.8}
                        fill={isRoot ? 'var(--inv-bg)' : 'var(--bg-surface)'}
                        stroke="var(--fg-primary)"
                        strokeWidth={isRoot ? 1.8 : 1.2}
                      />
                    )}
                    {inScale && isRoot && !isTarget && (
                      <text
                        x={cx}
                        y={y + 3}
                        textAnchor="middle"
                        fill="var(--inv-fg)"
                        fontSize="8.5"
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
                        r="9.5"
                        fill="none"
                        stroke="var(--fg-primary)"
                        strokeWidth="1.6"
                        strokeDasharray="3 2"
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
          <g pointerEvents="none" opacity="0.55">
            <line
              x1={fretCenterX(targetFret)}
              y1={stringY(targetString)}
              x2={fretCenterX(nextFret!)}
              y2={stringY(nextString!)}
              stroke="var(--fg-secondary)"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <circle
              cx={fretCenterX(nextFret!)}
              cy={stringY(nextString!)}
              r="8.5"
              fill="var(--bg-surface)"
              stroke="var(--fg-primary)"
              strokeWidth="1.3"
              strokeDasharray="3 2"
            />
            <text
              x={fretCenterX(nextFret!)}
              y={stringY(nextString!) + 3}
              textAnchor="middle"
              fill="var(--fg-secondary)"
              fontSize="8"
              fontWeight="600"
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
            r="12"
            fill="none"
            stroke="var(--fg-primary)"
            strokeWidth="2"
            pointerEvents="none"
          />
        )}

        {/* Active Target Note with Breathing Focus Ring */}
        {targetString !== undefined && targetFret !== undefined && (() => {
          const y = stringY(targetString);
          const cx = fretCenterX(targetFret);
          const midi = fretToMidi(targetString, targetFret, tuning);
          const info = midiToNoteInfo(midi);
          return (
            <g pointerEvents="none">
              <circle
                className="fret-target-ring"
                cx={cx}
                cy={y}
                r="12"
                fill="none"
                stroke="var(--fg-primary)"
                strokeWidth="1.5"
              />
              <circle cx={cx} cy={y} r="11" fill="var(--inv-bg)" stroke="var(--bg-canvas)" strokeWidth="2" />
              <text
                x={cx}
                y={y + 3.5}
                textAnchor="middle"
                fill="var(--inv-fg)"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {targetFinger && targetFinger > 0 ? `D${targetFinger}` : '0'}
              </text>
              <text
                x={cx}
                y={topPad - 9}
                textAnchor="middle"
                fill="var(--fg-primary)"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {info.nameEs}({info.name}
                {info.octave})
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
};
