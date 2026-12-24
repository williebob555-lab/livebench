import { type CommandContribution, useBench, useSetting, useShortcut } from '@livebench/module';
import { Kbd, useObservable } from '@livebench/ui';
import { BookOpenText, Lock } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { brokenParts, commands, displayedPart } from '../commands.ts';
import type { Popup } from '../editor.ts';
import { type Found, nameInList, searchParts } from '../search.ts';
import { ownedParts } from '../settings.ts';
import { useDocument, useEditor } from './hooks.ts';
import { ParamForm } from './param-form.tsx';
import { PartPicture } from './part-symbol.tsx';

type Open<K extends NonNullable<Popup>['kind']> = Extract<Popup, { kind: K }>;

/** Small editors that open at the pointer. */
export function Popups() {
  const editor = useEditor();
  const popup = useObservable(editor.popup);
  if (!popup) return null;
  const key = `${popup.kind}${popup.screen.x},${popup.screen.y}`;
  return (
    <Floating key={key} at={popup.screen}>
      {popup.kind === 'add' && <AddPopup popup={popup} />}
      {popup.kind === 'value' && <ValuePopup popup={popup} />}
      {popup.kind === 'note' && <NotePopup popup={popup} />}
      {popup.kind === 'menu' && <MenuPopup />}
    </Floating>
  );
}

/** Keeps its content inside the bench, and closes with Escape. */
function Floating({ at, children }: { at: { x: number; y: number }; children: ReactNode }) {
  const editor = useEditor();
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);
  useLayoutEffect(() => {
    const element = box.current;
    const room = element?.offsetParent;
    if (!element || !room) return;
    setPlace({
      x: Math.max(8, Math.min(at.x, room.clientWidth - element.offsetWidth - 8)),
      y: Math.max(8, Math.min(at.y, room.clientHeight - element.offsetHeight - 8)),
    });
  }, [at]);
  const close = () => {
    editor.popup.set(null);
    editor.view?.canvas.focus();
  };
  return (
    <div
      ref={box}
      className="ws-popup"
      role="dialog"
      style={{ left: place.x, top: place.y }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close();
      }}
    >
      {children}
    </div>
  );
}

function AddPopup({ popup }: { popup: Open<'add'> }) {
  const editor = useEditor();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [own] = useSetting(useBench().settings, ownedParts);
  const found = useMemo(
    () => searchParts(editor.catalog, query, new Set(own)),
    [editor, query, own],
  );
  const list = useRef<HTMLDivElement>(null);
  const access = useObservable(useBench().access);

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const add = ({ definition, preset }: Found) => {
    editor.popup.set(null);
    if (popup.loose) editor.addAtLooseEnd(definition, popup.loose, preset);
    else editor.addAt(definition, popup.at, preset);
    editor.view?.canvas.focus();
  };
  return (
    <div className="ws-add">
      <input
        // biome-ignore lint/a11y/noAutofocus: the popup opens to type in it
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="ws-add-list"
        aria-label="Find a part"
        placeholder={popup.loose ? 'Connect a part here' : 'Add a part here'}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
          const chosen = found[active];
          if (event.key === 'Enter' && chosen) add(chosen);
          if (step === 0) return;
          event.preventDefault();
          setActive(Math.min(found.length - 1, Math.max(0, active + step)));
        }}
      />
      <div ref={list} id="ws-add-list" role="listbox" className="ws-add-list">
        {found.map((item, index) => {
          const availability = access.part(item.definition.type);
          return (
            <button
              type="button"
              role="option"
              aria-selected={index === active}
              key={`${item.definition.type}/${item.preset ?? ''}`}
              data-locked={availability.available ? undefined : ''}
              onPointerMove={() => setActive(index)}
              onClick={() => add(item)}
            >
              <PartPicture definition={item.definition} preset={item.preset} />
              <span>
                <strong>{nameInList(item)}</strong>
                <small>{availability.available ? item.description : availability.reason}</small>
              </span>
              {!availability.available && <Lock className="ws-lock" aria-label="Locked" />}
            </button>
          );
        })}
        {found.length === 0 && <p className="ws-hint">No part matches “{query}”.</p>}
      </div>
    </div>
  );
}

function ValuePopup({ popup }: { popup: Open<'value'> }) {
  const editor = useEditor();
  const part = useDocument()?.parts[popup.part];
  const definition = part && editor.catalog.get(part.type);
  const form = useRef<HTMLFieldSetElement>(null);
  /** Enter can also be the key that opened this, and then its release comes here. */
  const entered = useRef(false);
  useEffect(() => {
    form.current
      ?.querySelector<HTMLElement>('.lb-number input, select, button:not(.ws-reference)')
      ?.focus();
  }, []);
  if (!part || !definition) return null;
  const main = definition.params.filter((param) => definition.label?.includes(param.id));
  const shown = main.length > 0 ? main : definition.params.filter((param) => !param.advanced);
  return (
    <fieldset
      ref={form}
      className="ws-value"
      aria-label={part.name}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.repeat) entered.current = true;
      }}
      onKeyUp={(event) => {
        if (event.key !== 'Enter' || !entered.current) return;
        editor.popup.set(null);
        editor.view?.canvas.focus();
      }}
    >
      <strong>{part.name}</strong>
      <ParamForm part={part} definition={definition} params={shown} />
    </fieldset>
  );
}

function NotePopup({ popup }: { popup: Open<'note'> }) {
  const editor = useEditor();
  const [text, setText] = useState(
    () => (popup.note && editor.document?.notes[popup.note]?.text) || '',
  );
  const save = () => {
    editor.popup.set(null);
    editor.writeNote(popup.note, popup.at, text);
  };
  return (
    <div className="ws-note">
      <textarea
        // biome-ignore lint/a11y/noAutofocus: the popup opens to type in it
        autoFocus
        aria-label="Note"
        placeholder="Write a note"
        rows={3}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            save();
          }
        }}
      />
      <small>Enter saves. Shift Enter starts a new line.</small>
    </div>
  );
}

const GENERAL = ['add', 'wire', 'note', 'paste', 'selectAll', 'fit'];
const SELECTED = ['rotate', 'mirror', 'tidy', 'cut', 'copy', 'duplicate', 'delete', 'fitSelection'];

function MenuPopup() {
  const context = useBench();
  const editor = useEditor();
  const names = context.selection.get().size > 0 ? [...SELECTED] : [...GENERAL];
  if (displayedPart(context)) names.push('pinDisplay');
  if (brokenParts(context).length > 0) names.unshift('repair');
  const items = names.flatMap((name) => {
    const command = commands.find((candidate) => candidate.id === `workspace.${name}`);
    return command ? [command] : [];
  });
  const sheetKey = useShortcut('datasheets.open');
  const [part, ...others] = [...context.selection.get()].flatMap(
    (id) => editor.document?.parts[id] ?? [],
  );
  const hasSheet =
    part !== undefined &&
    others.length === 0 &&
    context.dataSheets.has(part.type, part.preset ?? editor.catalog.get(part.type)?.defaultPreset);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => list.current?.querySelector('button')?.focus(), []);
  return (
    <div
      ref={list}
      role="menu"
      className="ws-menu"
      onKeyDown={(event) => {
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
        if (step === 0) return;
        event.preventDefault();
        const buttons = [
          ...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)'),
        ];
        const at = buttons.indexOf(document.activeElement as HTMLElement);
        buttons[(at + step + buttons.length) % buttons.length]?.focus();
      }}
    >
      {items.map((command) => (
        <button
          type="button"
          role="menuitem"
          key={command.id}
          disabled={command.enabled?.(context) === false}
          onClick={() => {
            editor.popup.set(null);
            context.runCommand(command.id);
          }}
        >
          <CommandIcon command={command} />
          {command.title}
          <Shortcut command={command} />
        </button>
      ))}
      {hasSheet && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            editor.popup.set(null);
            context.runCommand('datasheets.open');
          }}
        >
          <span className="ws-menu-icon">
            <BookOpenText />
          </span>
          Data sheet
          {sheetKey && <Kbd>{sheetKey}</Kbd>}
        </button>
      )}
    </div>
  );
}

function CommandIcon({ command }: { command: CommandContribution }) {
  const Icon = command.icon;
  return <span className="ws-menu-icon">{Icon && <Icon />}</span>;
}

function Shortcut({ command }: { command: CommandContribution }) {
  const shortcut = useShortcut(command.id);
  return shortcut ? <Kbd>{shortcut}</Kbd> : null;
}
