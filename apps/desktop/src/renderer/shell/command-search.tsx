import { Kbd } from '@livebench/ui';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { useApp } from './shell.tsx';

/** Finds any action by name, by related words or by what it does. */
export function CommandSearch({ onClose }: { onClose(): void }) {
  const { commands } = useApp();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const results = commands
    .search(query)
    .filter((command) => command.id !== 'app.commands' && commands.isEnabled(command));

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (index: number) => {
    const command = results[index];
    if (!command) return;
    onClose();
    commands.run(command.id);
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="lb-scrim" />
        <Dialog.Content
          className="command-search"
          aria-describedby={undefined}
          onKeyDown={(event) => {
            const last = results.length - 1;
            if (event.key === 'ArrowDown') setActive(active >= last ? 0 : active + 1);
            else if (event.key === 'ArrowUp') setActive(active <= 0 ? last : active - 1);
            else if (event.key === 'Enter') run(active);
            else return;
            event.preventDefault();
          }}
        >
          <Dialog.Title className="visually-hidden">Find a tool or action</Dialog.Title>
          <input
            className="command-input"
            placeholder="What do you want to do?"
            role="combobox"
            aria-label="Find a tool or action"
            aria-expanded="true"
            aria-controls="command-results"
            aria-activedescendant={results[active] && `command-${results[active].id}`}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
          />
          <div className="command-results" id="command-results" role="listbox" ref={list}>
            {results.map((command, index) => {
              const Icon = command.icon;
              const shortcut = commands.shortcut(command);
              return (
                // The input keeps the focus and handles the keyboard for the whole list.
                // biome-ignore lint/a11y/useKeyWithClickEvents: see above
                // biome-ignore lint/a11y/useFocusableInteractive: see above
                <div
                  key={command.id}
                  id={`command-${command.id}`}
                  className="command-result"
                  role="option"
                  aria-selected={index === active}
                  onPointerMove={() => setActive(index)}
                  onClick={() => run(index)}
                >
                  <span className="menu-icon">{Icon && <Icon />}</span>
                  <span className="command-text">
                    <span>{command.title}</span>
                    <span>{command.description}</span>
                  </span>
                  {shortcut && <Kbd>{shortcut}</Kbd>}
                </div>
              );
            })}
          </div>
          {results.length === 0 && (
            <p className="command-empty">
              Nothing matches "{query}". Try another word for it, or fewer words.
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
