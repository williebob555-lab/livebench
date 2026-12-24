import { type PartValue, useBench } from '@livebench/module';
import { formatQuantity } from '@livebench/ui';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';

/** The word before the text cursor that could be a value of a part. */
interface Word {
  from: number;
  to: number;
  part: string;
  /** What is written behind the dot, or null without one. */
  value: string | null;
}

export function wordAt(page: string, cursor: number): Word | null {
  if (/^[\p{L}\d_]/u.test(page.slice(cursor))) return null;
  const found = /(?<![\p{L}\d_.])([\p{L}_][\p{L}\d_]*)(?:\.([\p{L}\d_.]*))?$/u.exec(
    page.slice(0, cursor),
  );
  const [all = '', part = '', value = null] = found ?? [];
  return found && { from: cursor - all.length, to: cursor, part, value };
}

/** Whether a line gives this name a value of its own, so that it does not mean the part. */
const isDefined = (page: string, name: string): boolean =>
  page.split('\n').some((line) => line.split('=')[0]?.trim() === name && line.includes('='));

/** Offers what can be used of a part while its name is written. */
export function useSuggestions(
  page: string,
  replace: (from: number, to: number, text: string) => void,
) {
  const { references } = useBench();
  const [cursor, setCursor] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  /** Where they were sent away with Escape. */
  const [dismissed, setDismissed] = useState<number | null>(null);
  const word = cursor === null ? null : wordAt(page, cursor);
  const isWanted =
    word !== null &&
    word.from !== dismissed &&
    (word.value !== null || !isDefined(page, word.part));
  const all = isWanted ? references.valuesOf(word.part) : [];
  const start = `${word?.part}.${word?.value ?? ''}`.toLowerCase();
  const matching = all.filter(({ name }) => name.toLowerCase().startsWith(start));
  // Nothing is left to complete.
  const values = matching.some(({ name }) => name === `${word?.part}.${word?.value}`)
    ? []
    : matching;
  const line = page.slice(0, cursor ?? 0).split('\n').length - 1;

  const choose = ({ name }: PartValue) => {
    if (word) replace(word.from, word.to, name);
    setActive(null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (values.length === 0) return;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    // After a bare 'R1', Enter still starts a new line.
    const chosen = values[active ?? (word?.value === null && event.key === 'Enter' ? -1 : 0)];
    if (step !== 0) {
      setActive(((active ?? (step > 0 ? -1 : 0)) + step + values.length) % values.length);
    } else if ((event.key === 'Enter' || event.key === 'Tab') && !hasModifier(event) && chosen) {
      choose(chosen);
    } else if (event.key === 'Escape') {
      setDismissed(word?.from ?? null);
      event.stopPropagation();
    } else return;
    event.preventDefault();
  };
  return {
    values,
    line,
    active: active ?? (word?.value === null ? null : 0),
    choose,
    onKeyDown,
    setCursor: (next: number | null) => {
      if (next === cursor) return;
      setCursor(next);
      setActive(null);
      if (next === null) setDismissed(null);
    },
  };
}

const hasModifier = (event: KeyboardEvent): boolean =>
  event.shiftKey || event.ctrlKey || event.altKey || event.metaKey;

export function Suggestions({
  values,
  line,
  active,
  choose,
}: Pick<ReturnType<typeof useSuggestions>, 'values' | 'line' | 'active' | 'choose'>) {
  const list = useRef<HTMLDivElement>(null);
  const isOpen = values.length > 0;
  useEffect(() => {
    if (isOpen) list.current?.scrollIntoView({ block: 'nearest' });
  }, [isOpen]);
  useEffect(() => {
    if (active !== null) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  if (!isOpen) return null;
  return (
    <div
      style={{ gridArea: `${line + 1} / 1 / ${line + 2} / -1` }}
      className="notepad-suggestions-place"
    >
      <div
        ref={list}
        className="notepad-suggestions"
        role="listbox"
        aria-label="Values of the part"
      >
        {values.map((value, index) => (
          <button
            key={value.name}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={index === active}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(value)}
          >
            {value.name}
            <span>
              {value.label}
              {value.kind === 'setting' && ' (setting)'}
            </span>
            <span>{formatQuantity(value.value, value.unit)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
