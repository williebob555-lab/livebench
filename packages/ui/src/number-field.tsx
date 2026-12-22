import { useState } from 'react';
import { formatQuantity, parseQuantity } from './quantity.ts';

interface NumberFieldProps {
  label: string;
  /** In SI base units. */
  value: number;
  unit: string;
  min?: number;
  max?: number;
  scale?: 'linear' | 'log';
  onChange(value: number): void;
}

/**
 * Edits a physical quantity. Accepts '4k7', '4.7 kΩ' and '4700' alike. The arrow keys change it by
 * one unit of its second digit, so the step always fits the size of the value.
 */
export function NumberField({
  label,
  value,
  unit,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  scale = 'linear',
  onChange,
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const parsed = draft === null ? value : parseQuantity(draft, unit);
  const valid = parsed !== null && parsed >= min && parsed <= max;

  const commit = () => {
    if (draft !== null && valid && parsed !== value) onChange(parsed);
    setDraft(null);
  };
  const nudge = (direction: 1 | -1) => {
    const base = valid ? parsed : value;
    const size = Math.abs(base) || (scale === 'log' && min > 0 ? min : 1);
    const step = 10 ** (Math.floor(Math.log10(size) + 1e-9) - 1);
    const next = Number((base + direction * step).toPrecision(12));
    setDraft(null);
    onChange(Math.min(max, Math.max(min, next)));
  };

  return (
    <span className="lb-number" data-invalid={valid ? undefined : ''}>
      <input
        aria-label={label}
        aria-invalid={!valid}
        spellCheck={false}
        value={draft ?? formatQuantity(value, unit, 4)}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          else if (event.key === 'Escape') setDraft(null);
          else if (event.key === 'ArrowUp') nudge(1);
          else if (event.key === 'ArrowDown') nudge(-1);
          else return;
          event.preventDefault();
        }}
      />
    </span>
  );
}
