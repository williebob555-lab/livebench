import type { DocumentStore } from '@livebench/document';
import { useShortcut } from '@livebench/module';
import { PRODUCT_NAME } from '@livebench/protocol';
import { Kbd, Tooltip, useObservable } from '@livebench/ui';
import { House, Search } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { MenuBar } from './menu-bar.tsx';
import { useApp } from './shell.tsx';
import { UpdateButton } from './update-button.tsx';

/** Doubles as the window's title bar: empty areas drag the window. */
export function TitleBar() {
  const app = useApp();
  const circuit = useObservable(app.circuit);
  const tools = app.modules.flatMap((module) => module.tools ?? []);
  return (
    <header className="title-bar">
      <div className="title-bar-left">
        <HomeButton />
        <MenuBar />
      </div>
      <div className="title-bar-centre">{circuit && <CircuitTitle store={circuit} />}</div>
      <div className="title-bar-right">
        <UpdateButton />
        {tools.map(({ id, component: Tool }) => (
          <Tool key={id} />
        ))}
        <button
          type="button"
          className="search-button"
          onClick={() => app.runCommand('app.commands')}
        >
          <Search aria-hidden />
          Find a tool or action
          <Kbd>Ctrl K</Kbd>
        </button>
      </div>
    </header>
  );
}

/** The name of the app leads back to its main menu. */
function HomeButton() {
  const app = useApp();
  const circuit = useObservable(app.circuit);
  const screen = useObservable(app.screen);
  const shortcut = useShortcut('file.close');
  if (!circuit && !screen) return <span className="app-name">{PRODUCT_NAME}</span>;
  return (
    <Tooltip
      title="Main menu"
      description="Closes the circuit and leads to the campaign, ready-made circuits and your files."
      shortcut={circuit ? shortcut : undefined}
    >
      <button
        type="button"
        className="app-name"
        aria-label="Main menu"
        onClick={() => app.goHome()}
      >
        <House aria-hidden /> {PRODUCT_NAME}
      </button>
    </Tooltip>
  );
}

function CircuitTitle({ store }: { store: DocumentStore }) {
  const { session } = useApp();
  const title = useSyncExternalStore(store.subscribe, () => store.get().title);
  const modified = useSyncExternalStore(store.subscribe, store.isModified);
  const path = useObservable(session.path);
  // Challenges save themselves.
  const isUnsaved = modified && !(path && store.get().campaign);
  return (
    <h1 className="circuit-title">
      {title}
      {isUnsaved && <span className="circuit-unsaved">not saved</span>}
    </h1>
  );
}
