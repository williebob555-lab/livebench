import { DraggedValueGhost, useValueDrag, ValueInHand } from '@livebench/module';
import { Button, parseQuantity } from '@livebench/ui';
import { type ReactNode, useMemo, useState } from 'react';
import { evaluate, type Formula, namesIn } from '../model/formula.ts';
import {
  belongs,
  isOtherKind,
  isReading,
  openPlaces,
  quantityOf,
  type Token,
  tokensOf,
} from '../model/guide.ts';
import type { Sum } from '../model/types.ts';
import { Typeset, Value, Working } from './formula.tsx';
import { formatValue, keepUnits, Name } from './text.tsx';

type Places = Readonly<Record<string, Token | undefined>>;

interface FillInProps {
  sum: Sum;
  formula: Formula;
  /** Numbers that do not belong in it. With them, the numbers do not say what they are. */
  decoys?: [value: number, unit: string][];
  solved: boolean;
  onSolved(): void;
  /** More to choose from, beside being shown the answer. */
  children?: ReactNode;
}

/**
 * A formula with empty places, and the numbers to put there. What is asked for is which number
 * belongs where. The arithmetic is done for the learner.
 */
export function FillIn({ sum, formula, decoys, solved, onSolved, children }: FillInProps) {
  const { result, expression } = formula;
  const names = useMemo(() => namesIn(expression), [expression]);
  const tokens = useMemo(() => {
    const asked = new Set(openPlaces(sum, decoys !== undefined));
    return tokensOf(sum, decoys).filter(
      ({ key }) => (asked.has(key) && key !== sum.read) || !(key in sum.known),
    );
  }, [sum, decoys]);
  const [places, setPlaces] = useState<Places>(() => {
    const asked = new Set(openPlaces(sum, decoys !== undefined));
    const ready = tokensOf(sum, decoys).filter(({ key }) => key in sum.known && !asked.has(key));
    return Object.fromEntries(ready.map((token) => [token.key, token]));
  });
  const [ready] = useState(() => new Set(Object.keys(places)));
  const [chosen, setChosen] = useState<string | null>(null);
  const [advice, setAdvice] = useState<ReactNode>(null);
  // Before a first try, being shown the answer would be the quickest way through.
  const [hasTried, setTried] = useState(false);
  const active = chosen ?? names.find((name) => !places[name] && name !== sum.read) ?? null;
  const [, unit] = sum.gives;
  const values = Object.fromEntries(
    names.map((name) => [name, (solved ? sum.known[name]?.[0] : places[name]?.value) ?? 0]),
  );

  const put = (token: Token, name: string | null) => {
    if (name === null) return;
    if (isOtherKind(sum, name, token)) {
      setTried(true);
      setAdvice(
        <>
          <Name name={name} /> is {quantityOf(sum.known[name]?.[1] ?? '')}, and{' '}
          {formatValue(token.value, token.unit)} is {quantityOf(token.unit)}.
        </>,
      );
      return;
    }
    // A number is in one place at a time.
    const moved = Object.entries(places).filter(([, other]) => other?.key !== token.key);
    const next: Record<string, Token | undefined> = { ...Object.fromEntries(moved), [name]: token };
    const open = names.filter((other) => !next[other]);
    const left = tokens.filter(({ key }) => !Object.values(next).some((t) => t?.key === key));
    // One number for one place is no question any more.
    if (!decoys && open.length === 1 && left.length === 1 && open[0] !== sum.read)
      next[open[0] as string] = left[0];
    setPlaces(next);
    setChosen(null);
    if (names.some((other) => !next[other])) return setAdvice(null);
    const wrong = names.find((other) => next[other] && !belongs(sum, other, next[other]));
    if (wrong === undefined) {
      setAdvice(null);
      onSolved();
      return;
    }
    setTried(true);
    const got = evaluate(
      expression,
      Object.fromEntries(names.map((other) => [other, next[other]?.value ?? 0])),
    );
    const outcome = Number.isFinite(got) && `That would give ${formatValue(got, unit)}. `;
    if (decoys) {
      // To say which one is wrong would let anyone find the answer by trying.
      setAdvice(<>{outcome}Not every number is where it belongs. Read the story once more.</>);
      return;
    }
    setAdvice(
      <>
        {outcome}
        Look at <Name name={wrong} /> again. It stands for this:{' '}
        {keepUnits(sum.known[wrong]?.[2] ?? '')}.
      </>,
    );
    setChosen(wrong);
  };

  const read = (text: string) => {
    const name = sum.read;
    if (name === undefined || text.trim() === '') return;
    const [exact = 0, quantity = '', about = ''] = sum.known[name] ?? [];
    const value = parseQuantity(text, quantity);
    if (value !== null && isReading(sum, name, value)) {
      return put({ key: name, value: exact, unit: quantity, about }, name);
    }
    setAdvice(<>Look at the screen of the tester again. It shows another number.</>);
  };

  const place = (name: string) => {
    const token = places[name];
    if (solved || ready.has(name))
      return <Value value={values[name] ?? 0} unit={sum.known[name]?.[1] ?? ''} />;
    if (name === sum.read && !token) {
      return (
        <input
          type="text"
          className="fill-place"
          placeholder="Your reading"
          aria-label={`${name}, ${sum.known[name]?.[2]}`}
          onBlur={(event) => read(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') read(event.currentTarget.value);
          }}
        />
      );
    }
    return (
      <button
        type="button"
        className="fill-place"
        data-place={name}
        data-active={name === active || undefined}
        data-filled={token ? true : undefined}
        aria-label={`${name}, ${token ? formatValue(token.value, token.unit) : 'empty'}`}
        onClick={() => {
          setChosen(name);
          setPlaces({ ...places, [name]: undefined });
          setAdvice(null);
        }}
      >
        {token ? formatValue(token.value, token.unit) : <Name name={name} />}
      </button>
    );
  };
  const lines = [<Typeset key="formula" of={expression} show={place} />];
  if (solved) {
    lines.push(<strong key="result">{formatValue(evaluate(expression, values), unit)}</strong>);
  }
  return (
    <div className="fill-in">
      <Working
        result={result}
        lines={lines}
        spoken={solved ? `${result} = ${formatValue(evaluate(expression, values), unit)}` : result}
      />
      {!solved && (
        <ul className="fill-tokens" aria-label="Values to put into the formula">
          {tokens.map((token) => (
            <li key={token.key}>
              <TokenButton
                token={token}
                used={Object.values(places).some((other) => other?.key === token.key)}
                onPut={(name) => put(token, name ?? active)}
              />
              {token.about && <span>{keepUnits(token.about)}</span>}
            </li>
          ))}
        </ul>
      )}
      <p role="status">{solved ? null : advice}</p>
      {!solved && !decoys && (
        <div className="fill-help">
          {hasTried && !sum.read && (
            <Button variant="quiet" onClick={onSolved}>
              Fill it in for me
            </Button>
          )}
          {children}
        </div>
      )}
    </div>
  );
}

interface TokenButtonProps {
  token: Token;
  used: boolean;
  /** Without a name, it goes to the place that is next. */
  onPut(name?: string): void;
}

function TokenButton({ token, used, onPut }: TokenButtonProps) {
  const text = formatValue(token.value, token.unit);
  // Not onto the bench, but into the formula.
  const hand = new ValueInHand();
  hand.taker = {
    over: () => null,
    drop: (_, at) => {
      const target = document.elementFromPoint(at.clientX, at.clientY);
      const name = target?.closest<HTMLElement>('[data-place]')?.dataset.place;
      if (name) onPut(name);
    },
    hold: () => {},
    build: () => {},
    leave: () => {},
  };
  const { dragged, onPointerDown, wasDragged } = useValueDrag(hand, text);
  return (
    <>
      <button
        type="button"
        className="fill-token"
        data-used={used || undefined}
        onPointerDown={onPointerDown}
        onClick={() => {
          if (!wasDragged.current) onPut();
        }}
      >
        {text}
      </button>
      {dragged && <DraggedValueGhost text={text} {...dragged} />}
    </>
  );
}
