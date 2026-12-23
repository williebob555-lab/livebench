import { useId } from 'react';
import { formatDecibels } from './decibels.ts';

interface FaderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  /** A double click returns here. */
  home: number;
  onChange(value: number): void;
  /** After the user has let go. */
  onRelease?(): void;
}

/** A level in dB. Its track lines up with the meter above it. */
export function Fader({ label, value, min, max, home, onChange, onRelease }: FaderProps) {
  const id = useId();
  return (
    <div className="audio-fader">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id} className="lb-reading">
        {formatDecibels(value)}
      </output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={0.5}
        value={value}
        aria-valuetext={formatDecibels(value)}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        onPointerUp={onRelease}
        onDoubleClick={() => onChange(home)}
      />
    </div>
  );
}
