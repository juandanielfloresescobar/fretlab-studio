import React, { useRef } from 'react';

interface RotaryKnobProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  unit?: string;
  size?: 'md' | 'sm';
  disabled?: boolean;
  onChange: (value: number) => void;
}

const MIN_ANGLE = -135;
const MAX_ANGLE = 135;

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  unit = '',
  size = 'md',
  disabled = false,
  onChange,
}) => {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const clamped = Math.max(min, Math.min(max, value));
  const ratio = (clamped - min) / Math.max(1e-6, max - min);
  const angle = MIN_ANGLE + ratio * (MAX_ANGLE - MIN_ANGLE);

  const commit = (raw: number) => {
    const snapped = Math.round(raw / step) * step;
    const bounded = Math.max(min, Math.min(max, Number(snapped.toFixed(3))));
    onChange(bounded);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: clamped };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || disabled) return;
    const dy = dragRef.current.startY - e.clientY;
    const sensitivity = e.shiftKey ? 320 : 140;
    commit(dragRef.current.startVal + (dy / sensitivity) * (max - min));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    commit(clamped + (e.deltaY < 0 ? 1 : -1) * step);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      commit(clamped + step);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      commit(clamped - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      commit(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      commit(max);
    }
  };

  const r = 21;
  const cx = 26;
  const cy = 26;
  const startRad = ((MIN_ANGLE - 90) * Math.PI) / 180;
  const endRad = ((MAX_ANGLE - 90) * Math.PI) / 180;
  const valRad = ((angle - 90) * Math.PI) / 180;

  const arcPath = (a1: number, a2: number) => {
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2);
    const y2 = cy + r * Math.sin(a2);
    const largeArc = a2 - a1 > Math.PI ? 1 : 0;
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };

  const formattedVal =
    Math.abs(step) < 1 ? clamped.toFixed(1) : `${clamped > 0 && min < 0 ? '+' : ''}${Math.round(clamped)}`;

  const px = size === 'sm' ? 40 : 48;

  return (
    <div className="knob-unit" style={{ opacity: disabled ? 0.42 : 1 }}>
      <div
        id={id}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        className={`knob-dial ${size === 'sm' ? 'sm' : ''}`}
        title="Arrastra arriba/abajo · Rueda del ratón · Doble clic para restablecer"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => {
          if (!disabled && defaultValue !== undefined) commit(defaultValue);
        }}
      >
        <svg viewBox="0 0 52 52" width={px} height={px} aria-hidden="true">
          <defs>
            <radialGradient id={`${id}-cap`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="var(--knob-grad-a)" />
              <stop offset="100%" stopColor="var(--knob-grad-b)" />
            </radialGradient>
          </defs>
          <path
            d={arcPath(startRad, endRad)}
            fill="none"
            stroke="var(--knob-track)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {ratio > 0.005 && (
            <path
              d={arcPath(startRad, valRad)}
              fill="none"
              stroke="var(--knob-arc)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          )}
          <circle
            cx={cx}
            cy={cy}
            r="15"
            fill={`url(#${id}-cap)`}
            stroke="var(--border-strong)"
            strokeWidth="1"
          />
          <g transform={`rotate(${angle} ${cx} ${cy})`}>
            <line
              x1={cx}
              y1={cy - 4}
              x2={cx}
              y2={cy - 13}
              stroke="var(--fg-primary)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>
      <span className="knob-label">{label}</span>
      <span className="knob-value">
        {formattedVal}
        {unit}
      </span>
    </div>
  );
};
