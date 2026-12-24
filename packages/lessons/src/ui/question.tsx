import { useBench } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { Check, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { inUnit, judge, readAnswer } from '../answer.ts';
import type { Choice, View, Work } from '../types.ts';
import { Inline, MathText, Prose } from './math.tsx';
import { useDroppedValue } from './use-dropped-value.ts';

interface QuestionProps<T> {
  ask: T;
  isAnswered: boolean;
  /** The right answer was given. */
  onAnswered(): void;
  /** Shows what an answer would mean in the circuit. Undefined goes back to the question. */
  onSuppose(view: View | undefined): void;
}

export function Question({ ask, ...props }: QuestionProps<Choice | Work>) {
  return (
    <section className="lesson-question" aria-label="Question">
      <h3>
        <Inline text={ask.question} />
      </h3>
      {ask.kind === 'choice' ? <Options ask={ask} {...props} /> : <Answer ask={ask} {...props} />}
    </section>
  );
}

function Options({ ask, isAnswered, onAnswered, onSuppose }: QuestionProps<Choice>) {
  const [tried, setTried] = useState<number | null>(null);
  const right = ask.options.findIndex((option) => option.right);
  const chosen = isAnswered ? right : tried;
  const answer = chosen === null ? undefined : ask.options[chosen];
  return (
    <>
      <ul className="lesson-options">
        {ask.options.map((option, index) => {
          const state = index !== chosen ? undefined : option.right ? 'right' : 'wrong';
          return (
            <li key={option.text ?? option.math}>
              <button
                type="button"
                data-state={state}
                aria-pressed={index === chosen}
                disabled={isAnswered}
                onClick={() => {
                  setTried(index);
                  if (option.right) onAnswered();
                  else onSuppose(option.view);
                }}
              >
                <span>
                  {option.math ? (
                    <MathText source={option.math} isPlain />
                  ) : (
                    <Inline text={option.text ?? ''} isPlain />
                  )}
                </span>
                {state === 'right' && <Check aria-label="right" />}
                {state === 'wrong' && <X aria-label="not right" />}
              </button>
            </li>
          );
        })}
      </ul>
      {answer && <Reason isRight={answer.right === true} text={answer.because} />}
      {!isAnswered && tried !== null && <GiveUp onAnswered={onAnswered} />}
    </>
  );
}

function Answer({ ask, isAnswered, onAnswered }: QuestionProps<Work>) {
  const [text, setText] = useState('');
  const [reply, setReply] = useState<{ isRight: boolean; because: string } | null>(null);
  const { copied } = useBench().valueInHand;
  const waiting = useObservable(copied);
  const { field, isOver } = useDroppedValue(
    !isAnswered,
    (value) => inUnit(value, ask) !== null,
    (value) => {
      const taken = inUnit(value, ask);
      if (taken !== null) setText(taken);
    },
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = readAnswer(text, ask);
    if (value === null) {
      setReply({
        isRight: false,
        because: `Type a number, for example 1.5. It is read as ${ask.unit.name}.`,
      });
      return;
    }
    const verdict = judge(value, ask);
    setReply(verdict);
    if (verdict.isRight) onAnswered();
  };
  const shown = isAnswered ? { isRight: true, because: ask.because } : reply;
  const solution = `${Number((ask.answer / ask.unit.size).toPrecision(2))}`;
  return (
    <>
      <form className="lesson-answer" onSubmit={submit}>
        <span ref={field} className="lb-number" data-taking={isOver ?? undefined}>
          <input
            aria-label={`Your answer in ${ask.unit.name}`}
            autoComplete="off"
            spellCheck={false}
            readOnly={isAnswered}
            value={isAnswered ? text || solution : text}
            placeholder={waiting !== null && !isAnswered ? (inUnit(waiting, ask) ?? '') : ''}
            onChange={(event) => {
              copied.set(null);
              setText(event.target.value);
            }}
          />
          <span>{ask.unit.name}</span>
        </span>
        <Button type="submit" disabled={isAnswered || !text.trim()}>
          Check
        </Button>
      </form>
      {shown && <Reason isRight={shown.isRight} text={shown.because} />}
      {!isAnswered && reply && <GiveUp onAnswered={onAnswered} />}
    </>
  );
}

function Reason({ isRight, text }: { isRight: boolean; text: string }) {
  return (
    <div className="lesson-reason" data-right={isRight} role="status">
      <strong>{isRight ? 'Right' : 'Not quite'}</strong>
      <Prose text={text} isPlain={!isRight} />
    </div>
  );
}

/** Only offered after a try, because the try is what makes the reason stick. */
function GiveUp({ onAnswered }: { onAnswered(): void }) {
  return (
    <Button variant="quiet" onClick={onAnswered}>
      Show me the answer
    </Button>
  );
}
