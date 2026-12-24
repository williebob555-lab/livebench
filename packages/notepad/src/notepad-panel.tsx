import { copyText, formatFraction, formatResult } from '@livebench/formula';
import { DraggedValueGhost, useBench, useShortcut, useValueDrag } from '@livebench/module';
import { formatQuantity, Tooltip, useObservable } from '@livebench/ui';
import { Activity, Check } from 'lucide-react';
import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { LineResult, ValueResult } from './calculate.ts';
import { notepadFor } from './notepad.ts';
import './notepad.css';

type ResultOf<Kind extends LineResult['kind']> = Extract<LineResult, { kind: Kind }>;

/** Types into the field as the user would, so that undo in it takes this back too. */
function type(field: HTMLTextAreaElement, from: number, to: number, text: string): void {
  field.focus();
  field.setSelectionRange(from, to);
  if (text) document.execCommand('insertText', false, text);
}

/** A page of lines. Each line that can be calculated has its result beside it. */
export function NotepadPanel() {
  const context = useBench();
  const notepad = notepadFor(context);
  const page = useObservable(notepad.page);
  useObservable(notepad.partsVersion);
  useObservable(context.valueInHand.copied);
  const incoming = notepad.incoming();
  const { results } = notepad;
  const field = useRef<HTMLTextAreaElement>(null);
  const rest = useRef<HTMLDivElement>(null);
  const lines = page.split('\n');
  const [isFocused, setFocused] = useState(false);
  const isOpenForPart = notepad.isPlace(useObservable(context.references.place));
  // Where the value will go, while the user looks for it on the bench.
  const caret = isOpenForPart && !isFocused ? (notepad.cursor ?? page.length) : null;

  useEffect(() => {
    const text = field.current;
    if (!text) return undefined;
    notepad.field = { type: (from, to, inserted) => type(text, from, to, inserted) };
    const { cursor } = notepad;
    if (cursor !== null) text.setSelectionRange(cursor, cursor);
    return () => {
      notepad.field = null;
      notepad.leavePlace();
    };
  }, [notepad]);

  const followCursor = ({ selectionStart, selectionEnd, value }: HTMLTextAreaElement) => {
    notepad.cursor = selectionStart;
    notepad.line.set(value.slice(0, selectionStart).split('\n').length - 1);
    notepad.offerPlace(selectionStart, selectionEnd);
  };
  /** Below the last line, a click begins a new one. */
  const startLine = (event: MouseEvent<HTMLElement>) => {
    const top = rest.current?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;
    if (event.button !== 0 || event.shiftKey || event.clientY < top || !field.current) return;
    event.preventDefault();
    // The browser sends no click after the text has changed below the pointer.
    notepad.stopWaiting();
    const text = `${lines.at(-1)?.trim() ? '\n' : ''}${incoming ?? ''}`;
    type(field.current, page.length, page.length, text);
  };
  /** The press before this click has already moved the text cursor there. */
  const putIncoming = () => {
    const target = field.current;
    // Text that was just selected is not meant to be replaced.
    if (incoming === null || !target || target.selectionStart !== target.selectionEnd) return;
    const at = target.selectionStart;
    const before = /[\p{L}\d=]$/u.test(page.slice(0, at)) ? ' ' : '';
    const after = /^[\p{L}\d]/u.test(page.slice(at)) ? ' ' : '';
    notepad.stopWaiting();
    type(target, at, at, `${before}${incoming}${after}`);
  };
  const isWaiting = incoming !== null;
  useEffect(() => {
    if (!isWaiting) return;
    const stop = (event: KeyboardEvent) => {
      if (event.key === 'Escape') notepad.stopWaiting();
    };
    window.addEventListener('keydown', stop);
    return () => window.removeEventListener('keydown', stop);
  }, [isWaiting, notepad]);
  /** Turns 'V = IR' into 'V = IR for I'. */
  const solveFor = (line: number, name: string) => {
    if (!field.current) return;
    const end = lines.slice(0, line + 1).join('\n').length;
    const spaces = /\s*$/.exec(lines[line] ?? '')?.[0].length ?? 0;
    type(field.current, end - spaces, end - spaces, ` for ${name}`);
  };

  return (
    <div className="notepad lb-paper" data-takes-references data-waiting={isWaiting || undefined}>
      <div className="notepad-lines" style={{ '--count': lines.length } as CSSProperties}>
        {lines.map((line, index) => [
          // Invisible, below the text field: as high as the line is there, also when it wraps.
          <div key={`line ${index}`} className="notepad-line" aria-hidden>
            <LineText lines={lines} index={index} caret={caret} />
          </div>,
          <div key={`result ${index}`} className="notepad-result">
            <Measured line={index} text={line} />
            <Result line={index} result={results[index]} solveFor={solveFor} />
          </div>,
        ])}
        {/* The text field covers its left part, so both listen. */}
        <div
          ref={rest}
          className="notepad-rest"
          aria-hidden
          onMouseDown={startLine}
          onClick={putIncoming}
        />
        <textarea
          ref={field}
          aria-label="Notes and calculations"
          data-first-focus
          spellCheck={false}
          value={page}
          onMouseDown={startLine}
          onClick={putIncoming}
          // Whoever types on has other plans than to put the copied value here.
          onKeyDown={(event) => {
            notepad.stopWaiting();
            if (event.key === 'Escape') notepad.leavePlace();
          }}
          onChange={({ target }) => {
            notepad.write(target.value);
            followCursor(target);
          }}
          onFocus={({ currentTarget }) => {
            setFocused(true);
            notepad.offerPlace(currentTarget.selectionStart, currentTarget.selectionEnd);
          }}
          onBlur={({ relatedTarget }) => {
            setFocused(false);
            // A value can still be picked on the bench. An empty line asks for one only if the user
            // goes there at once.
            const isOnBench = relatedTarget?.matches('canvas') === true;
            const isWriting = relatedTarget?.matches('input, textarea, select') === true;
            if (isWriting || (notepad.isOnEmptyLine && !isOnBench)) notepad.leavePlace();
          }}
          onSelect={({ currentTarget }) => followCursor(currentTarget)}
        />
      </div>
      {incoming !== null && (
        <p className="notepad-waiting" role="status">
          Click where {incoming} goes.
        </p>
      )}
      {incoming === null && isOpenForPart && (caret !== null || isPartNamed(page, notepad)) && (
        <p className="notepad-waiting" role="status">
          Click a part, then the value to use.
        </p>
      )}
    </div>
  );
}

/** After 'LED.' only one of its values can come next. */
const isPartNamed = (page: string, { cursor }: { cursor: number | null }): boolean =>
  /[\p{L}_][\p{L}\d_]*\.$/u.test(page.slice(0, cursor ?? page.length));

/** A line, with a mark in it where the text cursor was. */
function LineText({
  lines,
  index,
  caret,
}: {
  lines: string[];
  index: number;
  caret: number | null;
}) {
  const line = lines[index] ?? '';
  if (caret === null) return line || '\u200b';
  const at = caret - lines.slice(0, index).reduce((length, one) => length + one.length + 1, 0);
  if (at < 0 || at > line.length) return line || '\u200b';
  return (
    <>
      {line.slice(0, at)}
      <i className="notepad-caret" />
      {line.slice(at) || '\u200b'}
    </>
  );
}

interface ResultProps {
  line: number;
  result: LineResult | undefined;
  solveFor(line: number, name: string): void;
}

function Result({ line, result, solveFor }: ResultProps) {
  switch (result?.kind) {
    case 'value':
      return <Value line={line} result={result} />;
    case 'formula':
      return <Formula line={line} result={result} />;
    case 'choice':
      return <Choice names={result.names} choose={(name) => solveFor(line, name)} />;
    case 'check':
      return <Remark text={result.text}>{result.isEqual ? 'equal' : 'not equal'}</Remark>;
    case 'problem':
      return <Remark text={result.text}>{result.mark}</Remark>;
    default:
      return null;
  }
}

/** Says that a line moves with the bench, and stops it on request. */
function Measured({ line, text }: { line: number; text: string }) {
  const notepad = notepadFor(useBench());
  const values = notepad.measuredIn(text);
  if (values.length === 0) return null;
  const list = values.map(
    ({ name, label, value, unit }) => `${name} is ${formatQuantity(value, unit)} (${label}).`,
  );
  return (
    <Tooltip
      title="Measured on the bench"
      description={`${list.join(' ')} It follows the moment that the bench shows. Click to keep the number.`}
      side="left"
    >
      <button
        type="button"
        className="notepad-measured"
        aria-label={`Keep the number of ${values.map(({ name }) => name).join(', ')}`}
        onMouseDown={keepFocus}
        onClick={() => notepad.holdMeasured(line)}
      >
        <Activity aria-hidden />
      </button>
    </Tooltip>
  );
}

function Remark({ text, children }: { text: string; children: ReactNode }) {
  return (
    <Tooltip title={text} side="left">
      <span className="notepad-remark">{children}</span>
    </Tooltip>
  );
}

/** The text cursor stays where it is when a button beside the text is pressed. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

function Value({ line, result }: { line: number; result: ValueResult }) {
  const { valueInHand, circuit, screen } = useBench();
  const hasBench = useObservable(circuit) !== null;
  const isOnPage = useObservable(screen) !== null;
  const text = formatResult(result.quantity);
  const { dragged, onPointerDown, wasDragged } = useValueDrag(
    valueInHand,
    copyText(result.quantity),
  );
  const fraction = result.isFraction ? formatFraction(result.quantity) : null;
  const aside = [result.name, fraction].flatMap((part) => (part ? [`${part} =`] : [])).join(' ');
  const also = result.others?.map((other) => formatResult(other)).join(' or ');
  const description = [
    result.reading && `${result.reading}.`,
    also && `${also} solves it too.`,
    hasBench && !isOnPage
      ? 'Drag it onto a part, or click here and then on the label of a part.'
      : 'In a lesson, drag it to your answer, or click here and then on the answer field.',
  ];
  return (
    <>
      <CopyButton
        line={line}
        text={text}
        description={description.filter(Boolean).join(' ')}
        onPointerDown={onPointerDown}
        isClick={() => !wasDragged.current}
        isDragged={dragged !== null}
      >
        {aside && <span className="notepad-aside">{aside}</span>}
        <Amount text={text} />
      </CopyButton>
      {dragged && <DraggedValueGhost text={text} {...dragged} />}
    </>
  );
}

function Formula({ line, result }: { line: number; result: ResultOf<'formula'> }) {
  return (
    <CopyButton
      line={line}
      text={result.text}
      description={[result.text, ...(result.others ?? [])].join(' or ')}
    >
      <span className="notepad-value">{result.text}</span>
    </CopyButton>
  );
}

interface CopyButtonProps {
  line: number;
  text: string;
  description: string;
  onPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  isClick?: () => boolean;
  isDragged?: boolean;
  children: ReactNode;
}

function CopyButton({
  line,
  text,
  description,
  isClick,
  isDragged,
  children,
  ...events
}: CopyButtonProps) {
  const [isExplained, setExplained] = useState(false);
  const notepad = notepadFor(useBench());
  const copied = useObservable(notepad.copied) === line;
  const current = useObservable(notepad.line) === line;
  const shortcut = useShortcut('notepad.copy');
  return (
    <Tooltip
      title={copied ? 'Copied' : 'Copy'}
      description={description}
      shortcut={current ? shortcut : undefined}
      side="left"
      open={isExplained && !isDragged}
      onOpenChange={setExplained}
    >
      <button
        type="button"
        className="lb-reading"
        aria-label={`Copy ${text}`}
        data-copied={copied || undefined}
        onMouseDown={keepFocus}
        onClick={() => {
          if (isClick?.() ?? true) notepad.copy(line);
        }}
        {...events}
      >
        {copied && <Check aria-hidden />}
        {children}
      </button>
    </Tooltip>
  );
}

/** Where there is too little room, digits are cut off, but never the unit. */
function Amount({ text }: { text: string }) {
  const [digits = '', ...unit] = text.split(/(?=\u202f)/);
  return (
    <span className="notepad-amount">
      <span className="notepad-value">{digits}</span>
      {unit.length > 0 && <span>{unit.join('')}</span>}
    </span>
  );
}

/** What a formula without values can be turned around for. */
function Choice({ names, choose }: { names: string[]; choose(name: string): void }) {
  return (
    <span className="notepad-choice">
      solve for
      {names.map((name) => (
        <button
          key={name}
          type="button"
          aria-label={`Solve for ${name}`}
          onMouseDown={keepFocus}
          onClick={() => choose(name)}
        >
          {name}
        </button>
      ))}
    </span>
  );
}
