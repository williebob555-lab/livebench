import type { DocumentStore } from '@livebench/document';
import { PRODUCT_NAME } from '@livebench/protocol';
import { Kbd, useObservable } from '@livebench/ui';
import { Search } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { MenuBar } from './menu-bar.tsx';
import { useApp } from './shell.tsx';
import { UpdateButton } from './update-button.tsx';

/** Doubles as the window's title bar: empty areas drag the window. */
export function TitleBar() {
  const app = useApp();
  const circuit = useObservable(app.circuit);
  return (
    <header className="title-bar">
      <div className="title-bar-left">
        <span className="app-name">{PRODUCT_NAME}</span>
        <MenuBar />
      </div>
      <div className="title-bar-centre">{circuit && <CircuitTitle store={circuit} />}</div>
      <div className="title-bar-right">
        <UpdateButton />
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

function CircuitTitle({ store }: { store: DocumentStore }) {
  const title = useSyncExternalStore(store.subscribe, () => store.get().title);
  const modified = useSyncExternalStore(store.subscribe, store.isModified);
  return (
    <h1 className="circuit-title">
      {title}
      {modified && <span className="circuit-unsaved">not saved</span>}
    </h1>
  );
}
