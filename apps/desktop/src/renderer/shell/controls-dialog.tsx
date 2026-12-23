import {
  type ControlAction,
  formatShortcut,
  gestureOf,
  isModifier,
  shortcutOf,
} from '@livebench/module';
import { Button, IconButton, Kbd, useObservable } from '@livebench/ui';
import { Plus, RotateCcw, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useState } from 'react';
import { focusDialog } from './focus-dialog.ts';
import { useApp } from './shell.tsx';

/** What every key and mouse action does, and the place to change it. */
export function ControlsDialog({ onClose }: { onClose(): void }) {
  const { controls } = useApp();
  const changed = Object.keys(useObservable(controls.bindings)).length > 0;
  const [query, setQuery] = useState('');
  const [recording, setRecording] = useState<string | null>(null);
  const actions = controls.all().filter((action) => fits(action, controls.of(action.id), query));
  const groups = Map.groupBy(actions, ({ group }) => group);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="lb-scrim" />
        <Dialog.Content
          className="lb-dialog settings controls-dialog"
          onOpenAutoFocus={focusDialog}
          // While a key is recorded, Escape only ends that.
          onEscapeKeyDown={(event) => recording && event.preventDefault()}
        >
          <header className="settings-header">
            <Dialog.Title>Keys and mouse</Dialog.Title>
            <Button disabled={!changed} onClick={() => controls.resetAll()}>
              Reset all
            </Button>
            <IconButton title="Close" onClick={onClose}>
              <X />
            </IconButton>
          </header>
          <Dialog.Description className="controls-hint">
            Click + and press the new key. A key can only do one thing, so you are warned if it is
            in use.
          </Dialog.Description>
          <input
            type="search"
            className="command-input"
            aria-label="Find an action or a key"
            placeholder="Find an action or a key"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="settings-body">
            {[...groups].map(([group, members]) => (
              <section key={group} className="settings-section">
                <h3 className="lb-section-title">{group}</h3>
                <ul className="controls-list">
                  {members.map((action) => (
                    <ActionRow
                      key={action.id}
                      action={action}
                      isRecording={recording === action.id}
                      onRecord={(on) => setRecording(on ? action.id : null)}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {actions.length === 0 && <p className="settings-section">Nothing is called that.</p>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function fits(action: ControlAction, bindings: readonly string[], query: string): boolean {
  const text = [action.title, action.description, ...bindings.map(formatShortcut)].join(' ');
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.toLowerCase().includes(word));
}

interface ActionRowProps {
  action: ControlAction;
  isRecording: boolean;
  onRecord(on: boolean): void;
}

function ActionRow({ action, isRecording, onRecord }: ActionRowProps) {
  const { controls } = useApp();
  /** A key that belongs to something else, until the user has decided. */
  const [taken, setTaken] = useState<{ binding: string; by: ControlAction } | null>(null);
  const record = (binding: string) => {
    onRecord(false);
    const by = controls.usedBy(binding, action.id);
    if (by) setTaken({ binding, by });
    else controls.add(action.id, binding);
  };
  return (
    <li aria-label={action.title}>
      <div className="controls-action">
        <span>{action.title}</span>
        <p>{action.description}</p>
      </div>
      <div className="controls-keys">
        {controls.of(action.id).map((binding) => (
          <span key={binding} className="controls-key">
            <Kbd>{formatShortcut(binding)}</Kbd>
            <button
              type="button"
              aria-label={`Remove ${formatShortcut(binding)}`}
              onClick={() => controls.remove(action.id, binding)}
            >
              <X aria-hidden />
            </button>
          </span>
        ))}
        {isRecording ? (
          <Recorder kind={action.kind} onDone={record} onCancel={() => onRecord(false)} />
        ) : (
          <IconButton
            title={action.kind === 'key' ? 'Add a key' : 'Add a mouse action'}
            onClick={() => {
              setTaken(null);
              onRecord(true);
            }}
          >
            <Plus />
          </IconButton>
        )}
        {controls.isChanged(action.id) && (
          <IconButton title="Reset" onClick={() => controls.reset(action.id)}>
            <RotateCcw />
          </IconButton>
        )}
      </div>
      {taken && (
        <div className="controls-taken" role="alert">
          <p>
            <Kbd>{formatShortcut(taken.binding)}</Kbd> is already used for "{taken.by.title}".
          </p>
          <Button onClick={() => setTaken(null)}>Leave it there</Button>
          <Button
            variant="primary"
            onClick={() => {
              controls.add(action.id, taken.binding);
              setTaken(null);
            }}
          >
            Use it here
          </Button>
        </div>
      )}
    </li>
  );
}

/** Without these, dialogs and lists could not be used with the keyboard. */
const RESERVED = new Set(['Tab', 'Shift+Tab', 'Enter']);
const DRAG_DISTANCE = 6;

interface RecorderProps {
  kind: ControlAction['kind'];
  onDone(binding: string): void;
  onCancel(): void;
}

/** Waits for the next key, or for the next use of the mouse on it. */
function Recorder({ kind, onDone, onCancel }: RecorderProps) {
  const [element, setElement] = useState<HTMLButtonElement | null>(null);
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    if (!element) return;
    element.focus();
    const stop = new AbortController();
    const options = { signal: stop.signal, capture: true };
    let spaceHeld = false;
    let pressed: PointerEvent | null = null;
    /** Modifiers held together, in case they are released without anything else. */
    let modifiers: string | null = null;

    const finish = (binding: string | null) => {
      if (!binding) return;
      // A plain click selects and operates parts, so it stays what it is.
      if (RESERVED.has(binding) || binding === 'LeftClick') setRefused(true);
      else onDone(binding);
    };
    const keydown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') return onCancel();
      if (kind === 'key') return finish(shortcutOf(event));
      if (event.key === ' ') spaceHeld = true;
      const held = shortcutOf({ ...pick(event), key: 'x' })?.replace(/\+?X$/, '') ?? '';
      modifiers = isModifier(held) ? held : null;
    };
    const keyup = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === ' ') spaceHeld = false;
      else if (kind === 'mouse' && modifiers && !pressed) finish(modifiers);
    };
    window.addEventListener('keydown', keydown, options);
    window.addEventListener('keyup', keyup, options);
    window.addEventListener(
      'pointerdown',
      (event) => {
        if (!element.contains(event.target as Node)) return onCancel();
        if (kind === 'key') return;
        event.preventDefault();
        element.setPointerCapture(event.pointerId);
        pressed = event;
      },
      options,
    );
    if (kind === 'mouse') {
      element.addEventListener('contextmenu', (event) => event.preventDefault(), options);
      element.addEventListener(
        'pointerup',
        (event) => {
          if (!pressed) return;
          const far = Math.hypot(event.x - pressed.x, event.y - pressed.y) > DRAG_DISTANCE;
          const press = pressed;
          pressed = null;
          modifiers = null;
          finish(gestureOf(press, far ? 'Drag' : 'Click', spaceHeld));
        },
        options,
      );
      element.addEventListener(
        'wheel',
        (event) => {
          event.preventDefault();
          finish(gestureOf(event, 'Wheel', spaceHeld));
        },
        { ...options, passive: false },
      );
    }
    return () => stop.abort();
  }, [element, kind, onDone, onCancel]);

  const text = kind === 'key' ? 'Press a key…' : 'Drag, click or scroll here…';
  return (
    <button type="button" ref={setElement} className="controls-recorder">
      {refused ? 'The app needs that one. Try another…' : text}
    </button>
  );
}

const pick = ({ ctrlKey, shiftKey, altKey, metaKey }: KeyboardEvent) => ({
  ctrlKey,
  shiftKey,
  altKey,
  metaKey,
});
