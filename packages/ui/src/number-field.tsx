import { useState } from 'react';
import { formatQuantity, parseQuantity } from './quantity.ts';

/** For a field that also takes formulas. What they mean is for its owner to know. */
export interface FormulaInput {
  /** The one that the value comes from now. */
  text?: string | undefined;
  isFormula(text: string): boolean;
  /** Called while typing. Returns true if another field takes over from here. */
  begin?(text: string, cursor: number): boolean;
  /** Whether it can be used here. */
  accepts(text: string): boolean;
  /** Also called for one that cannot be used, to say why. */
  onChange(text: string): void;
}

interface NumberFieldProps {
  label: string;
  /** In SI base units. */
  value: number;
  unit: string;
  min?: number;
  max?: number;
  scale?: 'linear' | 'log';
  onChange(value: number): void;
  formula?: FormulaInput;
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
  formula,
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const parsed = draft === null ? value : parseQuantity(draft, unit);
  const inRange = parsed !== null && parsed >= min && parsed <= max;
  const isFormula = draft !== null && parsed === null && formula?.isFormula(draft) === true;
  const valid = inRange || (isFormula && formula.accepts(draft));
  const written = formula?.text === undefined ? undefined : `= ${formula.text}`;

  const commit = () => {
    setDraft(null);
    if (draft === null || draft === written) return;
    if (isFormula) formula.onChange(draft);
    // A number in place of a formula counts also if it is the same number.
    else if (inRange && (parsed !== value || written !== undefined)) onChange(parsed);
  };
  const nudge = (direction: 1 | -1) => {
    const base = inRange ? parsed : value;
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
        onChange={({ target }) => {
          const { value: text, selectionStart } = target;
          setDraft(formula?.begin?.(text, selectionStart ?? text.length) ? null : text);
        }}
        onFocus={({ target }) => {
          if (written === undefined) target.select();
          else setDraft(written);
        }}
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
