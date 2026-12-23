import { Fragment, type ReactNode, useLayoutEffect, useRef } from 'react';
import type { Expression } from '../model/formula.ts';
import { formatValue, Name } from './text.tsx';

const signs = { '+': '+', '-': '\u2212', '*': '×' } as const;

const rank = (e: Expression): number => {
  if (e.kind === 'negative') return 1;
  if (e.kind !== 'binary') return 4;
  return { '+': 1, '-': 1, '*': 2, '/': 3, '^': 3 }[e.operator];
};

type Division = Extract<Expression, { kind: 'binary' }>;
const isDivision = (e: Expression): e is Division => e.kind === 'binary' && e.operator === '/';

/** A fraction on one line. In an exponent, a stacked one looks like a factor. */
function Slashed({
  of: { left, right },
  set,
}: {
  of: Division;
  set: (e: Expression, atLeast: number) => ReactNode;
}) {
  return (
    <>
      {set(left, 2)}/{set(right, 3)}
    </>
  );
}

/** Sets an expression in type, with real fractions and roots. */
export function Typeset({
  of,
  show = (name) => <Name name={name} />,
}: {
  of: Expression;
  /** What to print for a name. Default: the name itself. */
  show?: (name: string) => ReactNode;
}): ReactNode {
  const set = (e: Expression): ReactNode => <Typeset of={e} show={show} />;
  const inside = (e: Expression, atLeast: number): ReactNode =>
    rank(e) >= atLeast ? set(e) : <Bracketed>{set(e)}</Bracketed>;
  switch (of.kind) {
    case 'number':
      return <span>{of.value}</span>;
    case 'name':
      return of.name === 'π' ? <span>π</span> : show(of.name);
    case 'negative':
      return (
        <>
          {signs['-']}
          {inside(of.of, 2)}
        </>
      );
    case 'call':
      if (of.name === 'sqrt') return <Root>{set(of.of)}</Root>;
      if (of.name === 'exp') {
        return (
          <span>
            <var>e</var>
            <sup>{set(of.of)}</sup>
          </span>
        );
      }
      return (
        <>
          <span className="formula-function">{of.name}</span>
          <Bracketed>{set(of.of)}</Bracketed>
        </>
      );
    case 'binary': {
      const { operator, left, right } = of;
      if (operator === '/') {
        return (
          <span className="formula-fraction">
            <span>{set(left)}</span>
            <span>{set(right)}</span>
          </span>
        );
      }
      if (operator === '^') {
        return (
          <span>
            {inside(left, 4)}
            <sup>{isDivision(right) ? <Slashed of={right} set={inside} /> : set(right)}</sup>
          </span>
        );
      }
      // 2π is written without a sign.
      const joined =
        operator === '*' && left.kind === 'number' && right.kind === 'name' && right.name === 'π';
      const least = operator === '*' ? 2 : 1;
      return (
        <>
          {inside(left, least)}
          {joined ? null : <span className="formula-sign">{signs[operator]}</span>}
          {inside(right, operator === '+' ? 1 : 2)}
        </>
      );
    }
  }
}

function Bracketed({ children }: { children: ReactNode }) {
  return (
    <span className="formula-bracketed">
      <Bracket d="M6 0.5 Q-3 10 6 19.5" />
      <span>{children}</span>
      <Bracket d="M0 0.5 Q9 10 0 19.5" />
    </span>
  );
}

/** Drawn, so that it is as tall as what it holds. */
function Bracket({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 6 20" preserveAspectRatio="none" aria-hidden>
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Root({ children }: { children: ReactNode }) {
  return (
    <span className="formula-root">
      <svg viewBox="0 0 10 20" preserveAspectRatio="none" aria-hidden>
        <path d="M0 12 L2.5 10.5 L5.5 19 L10 0.6" vectorEffect="non-scaling-stroke" />
      </svg>
      <span>{children}</span>
    </span>
  );
}

/** How far a formula may shrink before it has to be scrolled. */
const SMALLEST = 0.55;

/** Lines of a calculation, one below the other, with their equals signs in a column. */
export function Working({
  result,
  lines,
  spoken,
}: {
  result: string;
  lines: ReactNode[];
  /** The same for a screen reader. */
  spoken: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  // A long formula is set smaller, so that all of it can be seen at once.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const fit = () => {
      element.style.fontSize = '';
      const share = element.clientWidth / element.scrollWidth;
      if (share < 1) element.style.fontSize = `${Math.max(SMALLEST, share * 0.98)}em`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  });
  return (
    <div className="formula" ref={box} role="math" aria-label={spoken}>
      {lines.map((line, index) => (
        // The lines of one calculation never change places.
        <Fragment key={index}>
          <span>{index === 0 && <Name name={result} />}</span>
          <span className="formula-sign">=</span>
          <span className="formula-line">{line}</span>
        </Fragment>
      ))}
    </div>
  );
}

/** A value in a formula. A negative one gets brackets. */
export function Value({ value, unit }: { value: number; unit: string }) {
  const text = formatValue(value, unit);
  return <span className="formula-value">{value < 0 ? `(${text})` : text}</span>;
}
