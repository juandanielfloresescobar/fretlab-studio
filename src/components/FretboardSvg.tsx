import React from 'react';
import { fretToMidi, midiToNoteInfo } from '../audio/musicTheory';

interface FretboardSvgProps {
  fretsCount?: number;
  targetString?: number; // 6..1
  targetFret?: number; // 0..12
  targetFinger?: number; // 0..4
  detectedMidi?: number;
  interactive?: boolean;
  onPluckFret?: (stringNumber: number, fret: number, midi: number) => void;
}

const STRING_LABELS = ['e (1ª)', 'B (2ª)', 'G (3ª)', 'D (4ª)', 'A (5ª)', 'E (6ª)'];
const INLAY_FRETS = new Set([3, 5, 7, 9, 12]);
const FINGER_COLORS: Record<number, string> = {
  0: '#2fd08a',
  1: '#e69536',
  2: '#5cb3e8',
  3: '#df7b5c',
  4: '#b894e6',
};

/**
 * Interactive rosewood guitar fretboard SVG.
 * Renders strings 1 (top, thin) through 6 (bottom, thick), frets 0..12,
 * target note/finger markers, and supports clicking any fret to audition through the amp.
 */
export const FretboardSvg: React.FC<FretboardSvgProps> = ({
  fretsCount = 12,
  targetString,
  targetFret,
  targetFinger,
  detectedMidi,
  interactive = false,
  onPluckFret,
}) => {
  const width = 760;
  const height = 188;
  const leftPad = 68;
  const nutX = leftPad + 28;
  const rightPad = 18;
  const topPad = 24;
  const bottomPad = 28;

  const usableW = width - nutX - rightPad;
  const fretW = usableW / fretsCount;
  const stringGap = (height - topPad - bottomPad) / 5;

  const fretCenterX = (fret: number) => {
    if (fret === 0) return leftPad + 12;
    return nutX + (fret - 0.5) * fretW;
  };

  return (
    <div className="fretboard-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ minWidth: 560, display: 'block' }}
        aria-label="Diapasón interactivo de guitarra"
      >
        <defs>
          <linearGradient id="rosewood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2e231c" />
            <stop offset="50%" stopColor="#241b15" />
            <stop offset="100%" stopColor="#1b1410" />
          </linearGradient>
        </defs>

        {/* Fretboard wood */}
        <rect
          x={nutX}
          y={topPad - 8}
          width={usableW}
          height={height - topPad - bottomPad + 16}
          rx="4"
          fill="url(#rosewood)"
          stroke="rgba(255,255,255,0.08)"
        />

        {/* Bone nut */}
        <rect
          x={nutX - 5}
          y={topPad - 9}
          width={6}
          height={height - topPad - bottomPad + 18}
          rx="1.5"
          fill="#e7dec8"
        />

        {/* Fret wires & inlay dots */}
        {Array.from({ length: fretsCount }, (_, i) => i + 1).map((fret) => {
          const x = nutX + fret * fretW;
          const cx = fretCenterX(fret);
          const midY = topPad + 2.5 * stringGap;
          return (
            <g key={fret}>
              <line
                x1={x}
                y1={topPad - 8}
                x2={x}
                y2={height - bottomPad + 8}
                stroke="rgba(218, 212, 200, 0.34)"
                strokeWidth="2"
              />
              {INLAY_FRETS.has(fret) && fret !== 12 && (
                <circle cx={cx} cy={midY} r="4.5" fill="rgba(235, 224, 200, 0.25)" />
              )}
              {fret === 12 && (
                <>
                  <circle cx={cx} cy={topPad + 1.5 * stringGap} r="4.2" fill="rgba(235, 224, 200, 0.28)" />
                  <circle cx={cx} cy={topPad + 3.5 * stringGap} r="4.2" fill="rgba(235, 224, 200, 0.28)" />
                </>
              )}
              <text
                x={cx}
                y={height - 7}
                textAnchor="middle"
                fill="rgba(255,255,255,0.45)"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {fret}
              </text>
            </g>
          );
        })}

        {/* Open label */}
        <text
          x={fretCenterX(0)}
          y={height - 7}
          textAnchor="middle"
          fill="rgba(255,255,255,0.45)"
          fontSize="10.5"
          fontFamily="JetBrains Mono, monospace"
        >
          0
        </text>

        {/* Guitar strings 1..6 (index 0 = string 1 high e, index 5 = string 6 low E) */}
        {[1, 2, 3, 4, 5, 6].map((stringNum, idx) => {
          const y = topPad + idx * stringGap;
          const thickness = 1.1 + idx * 0.42;
          return (
            <g key={stringNum}>
              <text
                x={10}
                y={y + 4}
                fill="rgba(255,255,255,0.62)"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {STRING_LABELS[idx]}
              </text>
              <line
                x1={nutX - 4}
                y1={y}
                x2={width - rightPad}
                y2={y}
                stroke={idx >= 3 ? '#d4b48c' : '#cfd5de'}
                strokeWidth={thickness}
                opacity="0.88"
              />

              {/* Interactive clickable fret hotspots */}
              {interactive &&
                Array.from({ length: fretsCount + 1 }, (_, fret) => {
                  const cx = fretCenterX(fret);
                  const midi = fretToMidi(stringNum, fret);
                  const isTarget = targetString === stringNum && targetFret === fret;
                  const isDetected = detectedMidi !== undefined && detectedMidi > 0 && detectedMidi === midi;
                  return (
                    <g
                      key={fret}
                      style={{ cursor: 'pointer' }}
                      onClick={() => onPluckFret?.(stringNum, fret, midi)}
                    >
                      <rect
                        x={fret === 0 ? leftPad : nutX + (fret - 1) * fretW}
                        y={y - stringGap / 2}
                        width={fret === 0 ? 26 : fretW}
                        height={stringGap}
                        fill="transparent"
                      />
                      {isDetected && !isTarget && (
                        <circle
                          cx={cx}
                          cy={y}
                          r="9"
                          fill="rgba(47, 208, 138, 0.28)"
                          stroke="#2fd08a"
                          strokeWidth="1.5"
                        />
                      )}
                    </g>
                  );
                })}
            </g>
          );
        })}

        {/* Highlight target fret & finger */}
        {targetString !== undefined && targetFret !== undefined && (
          (() => {
            const idx = targetString - 1;
            const y = topPad + idx * stringGap;
            const cx = fretCenterX(targetFret);
            const midi = fretToMidi(targetString, targetFret);
            const info = midiToNoteInfo(midi);
            const badgeColor = FINGER_COLORS[targetFinger ?? 1] ?? '#e69536';
            return (
              <g pointerEvents="none">
                <circle cx={cx} cy={y} r="13" fill={badgeColor} stroke="#141210" strokeWidth="2" />
                <text
                  x={cx}
                  y={y + 4}
                  textAnchor="middle"
                  fill="#141210"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {targetFinger && targetFinger > 0 ? `D${targetFinger}` : '0'}
                </text>
                <text
                  x={cx}
                  y={topPad - 12}
                  textAnchor="middle"
                  fill="#f4b25c"
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {info.nameEs} ({info.name}
                  {info.octave})
                </text>
              </g>
            );
          })()
        )}
      </svg>
    </div>
  );
};
