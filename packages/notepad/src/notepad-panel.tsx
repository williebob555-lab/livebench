import { useBench, useShortcut } from '@livebench/module';
import { Tooltip, useObservable } from '@livebench/ui';
import { Check } from 'lucide-react';
import { Fragment } from 'react';
import type { LineResult } from './calculate.ts';
import { formatResult } from './format.ts';
import { notepadFor } from './notepad.ts';
import './notepad.css';

/** A page of lines. Each line that can be calculated has its result beside it. */
export function NotepadPanel() {
  const notepad = notepadFor(useBench());
  const page = useObservable(notepad.page);
  const { results } = notepad;
  return (
    <div className="notepad lb-paper">
      <div className="notepad-lines">
        {page.split('\n').map((line, index) => (
          <Fragment key={index}>
            {/* Invisible, below the text field: as high as the line is there, also when it wraps. */}
            <div className="notepad-line" aria-hidden>
              {line || '\u200b'}
            </div>
            <Result line={index} result={results[index]} />
          </Fragment>
        ))}
        <textarea
          aria-label="Notes and calculations"
          data-first-focus
          spellCheck={false}
          value={page}
          onChange={(event) => notepad.write(event.target.value)}
          onSelect={({ currentTarget: field }) =>
            notepad.line.set(field.value.slice(0, field.selectionStart).split('\n').length - 1)
          }
        />
      </div>
    </div>
  );
}

function Result({ line, result }: { line: number; result: LineResult | undefined }) {
  const notepad = notepadFor(useBench());
  const copied = useObservable(notepad.copied) === line;
  const current = useObservable(notepad.line) === line;
  const shortcut = useShortcut('notepad.copy');
  if (result?.kind === 'problem') {
    return (
      <div className="notepad-result">
        <Tooltip title={result.text} side="left">
          <span className="notepad-problem">{result.mark}</span>
        </Tooltip>
      </div>
    );
  }
  if (result?.kind !== 'value') return <div className="notepad-result" />;
  const text = formatResult(result.quantity);
  return (
    <div className="notepad-result">
      <Tooltip
        title={copied ? 'Copied' : 'Copy'}
        description="Paste it into a value in the inspector, or on the bench with a part selected."
        shortcut={current ? shortcut : undefined}
        side="left"
      >
        <button
          type="button"
          className="lb-reading"
          aria-label={`Copy ${text}`}
          data-copied={copied || undefined}
          // The text cursor stays where it is.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => notepad.copy(line)}
        >
          {copied && <Check aria-hidden />}
          <span>{text}</span>
        </button>
      </Tooltip>
    </div>
  );
}
