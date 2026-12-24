import { nearestStandard, standardValues } from '@livebench/catalog';
import { Button, formatQuantity, NumberField, parseQuantity, useObservable } from '@livebench/ui';
import { Check, ChevronDown, Copy, RotateCcw } from 'lucide-react';
import { type FormEvent, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { theory } from '../content/theory/index.ts';
import { evaluate, judge, parseFormula, type Verdict } from '../model/formula.ts';
import { stepKey } from '../model/progress.ts';
import { formulaOf, goalOf, valuesOf } from '../model/theory.ts';
import type { Challenge, Prediction, Skill, Sum, TheoryStep } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { Typeset, Value, Working } from './formula.tsx';
import { formatMeasured, formatValue, keepUnits, Name, Prose } from './text.tsx';

/** The theory of a challenge, one part at a time. Nobody has to open it. */
export function Steps({ skill, challenge }: { skill: Skill; challenge: Challenge }) {
  const campaign = useCampaign();
  const { studied } = useObservable(campaign.progress);
  const [open, setOpen] = useState<string | null>(null);
  const steps = theory[skill.id] ?? [];
  if (steps.length === 0) return null;
  const isDone = (step: TheoryStep) => studied.has(stepKey(skill.id, step.id));
  const headings = useRef(new Map<string, HTMLButtonElement>());
  const show = (step: TheoryStep | null, block: ScrollLogicalPosition = 'nearest') => {
    // At once, because closing the step above moves this one.
    flushSync(() => setOpen(step?.id ?? null));
    if (step) headings.current.get(step.id)?.scrollIntoView({ block });
    // Without a calculation, reading is all there is to do.
    if (step && !step.sum) campaign.study(skill, step.id);
  };
  return (
    <section className="steps">
      <h3 className="lb-section-title">Work it out, step by step</h3>
      <p className="steps-about">
        Optional: what each part is for, and the formulas to choose it with.
      </p>
      <ol>
        {steps.map((step, index) => {
          const isOpen = step.id === open;
          const next = steps[index + 1];
          return (
            <li key={step.id} data-open={isOpen || undefined}>
              <button
                type="button"
                ref={(button) => {
                  if (button) headings.current.set(step.id, button);
                }}
                aria-expanded={isOpen}
                onClick={() => show(isOpen ? null : step)}
              >
                <span className="steps-number" data-done={isDone(step) || undefined}>
                  {isDone(step) ? <Check aria-label="Done" /> : index + 1}
                </span>
                <span>{step.title}</span>
                <ChevronDown aria-hidden />
              </button>
              {isOpen && (
                <div className="step">
                  <Step
                    step={step}
                    challenge={challenge}
                    done={isDone(step)}
                    onDone={() => campaign.study(skill, step.id)}
                  />
                  {next && (
                    <Button variant="quiet" onClick={() => show(next, 'start')}>
                      Next: {next.title}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** More about a step of the way through a challenge, for those who want to know. */
export function Background({ step }: { step: TheoryStep }) {
  return (
    <details className="challenge-lesson">
      <summary>More about this</summary>
      <div className="step">
        <Theory step={step} />
        <Prose text={step.use} />
      </div>
    </details>
  );
}

interface StepProps {
  step: TheoryStep;
  challenge: Challenge;
  done: boolean;
  onDone(): void;
}

function Step({ step, challenge, done, onDone }: StepProps) {
  const { sum, use } = step;
  return (
    <>
      <Theory step={step} />
      {sum && (
        <Calculation step={step} sum={sum} challenge={challenge} done={done} onDone={onDone} />
      )}
      {/* It names the result, so it waits until there is one. */}
      {(!sum || done) && (
        <>
          <h4>On your bench</h4>
          <Prose text={use} />
        </>
      )}
    </>
  );
}

/** What a part is for, and the law behind it. */
function Theory({ step: { purpose, law, table } }: { step: TheoryStep }) {
  return (
    <>
      <Prose text={purpose} />
      {law && (
        <figure className="step-law">
          <figcaption>{law.name}</figcaption>
          <Law source={law.formula} />
        </figure>
      )}
      {table && (
        <table>
          <thead>
            <tr>
              {table.head.map((text) => (
                <th key={text}>{text}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.join()}>
                {row.map((text, column) => (
                  <td key={table.head[column]}>{keepUnits(text)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Law({ source }: { source: string }) {
  const { result, expression } = parseFormula(source);
  return (
    <Working result={result} lines={[<Typeset key="law" of={expression} />]} spoken={source} />
  );
}

const advice: Record<Exclude<Verdict, 'right'>, string> = {
  'wrong-prefix':
    'The digits are right, but the size is off by a thousand or more. Check k, m, µ and n.',
  'wrong-sign': 'The size is right, but the sign is not.',
  wrong: 'Not yet. Put the values above into the formula once more, in volts, amperes and ohms.',
};

/** An answer as people type it. Percent are a share of one. */
function parseAnswer(text: string, unit: string): number | null {
  const value = parseQuantity(text, unit);
  return value !== null && unit === '%' ? value / 100 : value;
}

interface CalculationProps extends Omit<StepProps, 'step'> {
  step: TheoryStep;
  sum: Sum;
}

/** Asks for the result first. After that, every value can be changed to see what it does. */
function Calculation({ step, sum, challenge, done, onDone }: CalculationProps) {
  const start = valuesOf(sum);
  const [values, setValues] = useState(start);
  const [answer, setAnswer] = useState('');
  const [verdict, setVerdict] = useState<Verdict | 'unreadable' | null>(null);
  const [solved, setSolved] = useState(done);
  const id = useId();
  const { result, expression } = formulaOf(step, sum);
  const value = evaluate(expression, values);
  const [meaning, unit] = sum.gives;
  const units = Object.fromEntries(Object.entries(sum.known).map(([name, [, u]]) => [name, u]));
  const changed = Object.keys(start).some((name) => start[name] !== values[name]);
  const source = sum.formula ?? step.law?.formula ?? '';

  const solve = () => {
    setSolved(true);
    onDone();
  };
  const check = (event: FormEvent) => {
    event.preventDefault();
    const given = parseAnswer(answer, unit);
    const judged = given === null ? 'unreadable' : judge(given, value);
    setVerdict(judged);
    if (judged === 'right') solve();
  };

  const lines = [<Typeset key="formula" of={expression} />];
  if (solved) {
    const filled = (name: string) => (
      <Value value={values[name] ?? Number.NaN} unit={units[name] ?? ''} />
    );
    lines.push(<Typeset key="filled" of={expression} show={filled} />);
    lines.push(<strong key="result">{formatValue(value, unit)}</strong>);
  }
  return (
    <div className="step-sum">
      <h4>{keepUnits(sum.question)}</h4>
      <dl>
        {Object.entries(sum.known).map(([name, [, unitOfName, about]]) => (
          <div key={name}>
            <dt>
              <Name name={name} />
            </dt>
            <dd>
              <NumberField
                label={`${name}, ${about}`}
                value={values[name] ?? 0}
                unit={unitOfName}
                onChange={(next) => {
                  setValues({ ...values, [name]: next });
                  setVerdict(null);
                }}
              />
              <span>{keepUnits(about)}</span>
            </dd>
          </div>
        ))}
        <div>
          <dt>
            <Name name={result} />
          </dt>
          <dd>
            {solved ? (
              <strong className="lb-reading">{formatValue(value, unit)}</strong>
            ) : (
              <form className="step-answer" onSubmit={check}>
                <span className="lb-number">
                  <input
                    aria-label={`${result}, ${meaning}`}
                    aria-describedby={id}
                    placeholder={`?${unit && ` ${unit}`}`}
                    spellCheck={false}
                    value={answer}
                    onChange={(event) => {
                      setAnswer(event.target.value);
                      setVerdict(null);
                    }}
                  />
                </span>
              </form>
            )}
            <span>{keepUnits(meaning)}</span>
          </dd>
        </div>
      </dl>
      <Working
        result={result}
        lines={lines}
        spoken={solved ? `${source} = ${formatValue(value, unit)}` : source}
      />
      {!solved && (
        <div className="step-actions">
          <Button disabled={answer.trim() === ''} onClick={check}>
            Check my answer
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              setVerdict(null);
              solve();
            }}
          >
            Show me
          </Button>
        </div>
      )}
      <p id={id} role="status" data-tone={verdict === 'right' ? 'good' : undefined}>
        {verdict === 'right'
          ? 'That is right.'
          : verdict === 'unreadable'
            ? 'That is not a value. Write it like 4.7k or 10 mA.'
            : verdict && advice[verdict]}
      </p>
      {solved && (
        <>
          <Choice
            key={value}
            value={value}
            unit={unit}
            part={sum.choose !== undefined}
            {...(changed || sum.choose === undefined ? {} : { recommended: sum.choose })}
          />
          {sum.measuredBy && !changed && (
            <Measured prediction={sum.measuredBy} challenge={challenge} />
          )}
          {changed && (
            <Button variant="quiet" onClick={() => setValues(start)}>
              <RotateCcw aria-hidden /> Back to the values of this challenge
            </Button>
          )}
        </>
      )}
    </div>
  );
}

interface ChoiceProps {
  value: number;
  unit: string;
  /** It is the value of a part that comes in certain sizes only. */
  part: boolean;
  /** What the challenge was solved with. */
  recommended?: number;
}

/** The result, ready for a part or the calculator. */
function Choice({ value, unit, part, recommended }: ChoiceProps) {
  const [copied, setCopied] = useState(false);
  if (!Number.isFinite(value)) return null;
  const isStandard = part && value > 0;
  const steps = standardValues(unit === 'Ω' ? 'E24' : 'E12');
  const best = recommended ?? (isStandard ? nearestStandard(value, steps) : value);
  const text = unit === '%' ? formatValue(best, unit) : formatQuantity(best, unit);
  return (
    <div className="step-choice">
      <p>
        {isStandard ? 'Nearest standard value' : 'Result'}: <strong>{text}</strong>
      </p>
      <Button
        onClick={() =>
          // A plain space, which every program understands.
          navigator.clipboard.writeText(text.replace('\u202f', ' ')).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? 'Copied' : 'Copy'}
      </Button>
      {copied && isStandard && <p>Select the part on the bench and paste.</p>}
    </div>
  );
}

/** What the last test measured, beside what the formula predicts. */
function Measured({ prediction, challenge }: { prediction: Prediction; challenge: Challenge }) {
  const check = useObservable(useCampaign().check);
  if (check.kind !== 'done' || check.outdated) return null;
  const { result } = check;
  const results = prediction.bonus ? result.bonuses[prediction.bonus]?.goals : result.goals;
  const measured = results?.[prediction.goal]?.value;
  if (measured === null || measured === undefined) return null;
  return (
    <p>
      Your circuit, in the last test:{' '}
      <strong>{formatMeasured(measured, goalOf(challenge, prediction)?.unit ?? '')}</strong>
    </p>
  );
}
