import { hasRoomForValue } from '@livebench/formula';
import { useBench } from '@livebench/module';
import { Button, IconButton, useObservable } from '@livebench/ui';
import { Check, X } from 'lucide-react';
import { type FocusEvent, useLayoutEffect, useRef } from 'react';
import { inSentence } from '../labels.ts';
import { useDocument, useEditor } from './hooks.ts';

/** Edits the formula that is being written. Values of parts that are clicked land at its cursor. */
export function FormulaField({ label }: { label: string }) {
  const editor = useEditor();
  // A formula can become valid or not with a change elsewhere.
  useDocument();
  const draft = useObservable(editor.formula);
  const field = useRef<HTMLInputElement>(null);
  const { text = '', cursor = 0 } = draft ?? {};
  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    if (input.selectionStart !== input.selectionEnd && document.activeElement === input) return;
    input.setSelectionRange(cursor, cursor);
  }, [cursor]);
  if (!draft) return null;
  const waits = isWaiting(draft.text, draft.cursor);
  const isValid = waits || editor.accepts(draft);

  const leave = ({ relatedTarget }: FocusEvent) => {
    // The window itself has lost the focus.
    if (!document.hasFocus() || !editor.formula.get()) return;
    const isWriting = relatedTarget?.matches('input, textarea, select') === true;
    if (!waits) editor.finishFormula();
    else if (isWriting) editor.formula.set(null);
  };
  return (
    <span className="lb-number ws-formula" data-invalid={isValid ? undefined : ''}>
      <input
        ref={field}
        aria-label={label}
        aria-invalid={!isValid}
        spellCheck={false}
        value={text}
        onChange={({ target }) =>
          editor.formula.set({
            ...draft,
            text: target.value,
            cursor: target.selectionStart ?? target.value.length,
          })
        }
        onSelect={({ currentTarget: { selectionStart, selectionEnd } }) => {
          const now = editor.formula.get();
          if (!now || selectionStart === null || selectionStart !== selectionEnd) return;
          if (now.cursor !== selectionStart) editor.formula.set({ ...now, cursor: selectionStart });
        }}
        onBlur={leave}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            if (!waits) finish(editor, draft.inPlace);
          } else if (event.key === 'Escape') cancel(editor, draft.inPlace);
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
      />
    </span>
  );
}

type Editor = ReturnType<typeof useEditor>;

const isWaiting = (text: string, cursor: number): boolean =>
  hasRoomForValue(text.slice(0, cursor), text.slice(cursor)) || /^\s*=?\s*$/.test(text);

/** Leads back to the part whose setting it was. */
function finish(editor: Editor, inPlace: boolean): void {
  const part = editor.formula.get()?.part;
  editor.finishFormula();
  goBack(editor, inPlace, part);
}

function cancel(editor: Editor, inPlace: boolean): void {
  const part = editor.formula.get()?.part;
  editor.formula.set(null);
  goBack(editor, inPlace, part);
}

function goBack(editor: Editor, inPlace: boolean, part: string | undefined): void {
  editor.popup.set(null);
  if (!inPlace && part !== undefined) editor.select([part]);
  editor.view?.canvas.focus({ preventScroll: true });
}

/** Above the values of a part, while one of them can be picked: what it is for. */
export function PickingBar() {
  const editor = useEditor();
  const { references, selection } = useBench();
  const place = useObservable(references.place);
  const draft = useObservable(editor.formula);
  const selected = useObservable(selection);
  const document = useDocument();
  if (!place || draft?.inPlace) return null;
  const hasPart = [...selected].some((id) => document?.parts[id]);
  const part = draft && document?.parts[draft.part];
  if (!draft || !part) {
    return (
      <div className="ws-picking">
        <p>
          {hasPart
            ? `Click a value to use it in ${place.label}.`
            : 'Click a part to see its values.'}
        </p>
        <IconButton title="Stop picking" onClick={() => references.place.set(null)}>
          <X />
        </IconButton>
      </div>
    );
  }
  const name = `${part.name} ${inSentence(draft.param.label)}`;
  const waits = isWaiting(draft.text, draft.cursor);
  return (
    <fieldset className="ws-picking" aria-label={`Formula for ${name}`}>
      <strong>{name}</strong>
      <IconButton
        title="Cancel"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => cancel(editor, false)}
      >
        <X />
      </IconButton>
      <FormulaField label={name} />
      <Button
        disabled={waits || !editor.accepts(draft)}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => finish(editor, false)}
      >
        <Check aria-hidden="true" /> Use
      </Button>
      <p>{hasPart ? 'Click a value below to put it in.' : 'Click a part to see its values.'}</p>
    </fieldset>
  );
}
