import type { DocumentStore } from '@livebench/document';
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
        <Logo />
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

/** The app icon's motif: a sine wave whose top is clipped. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 12C3.6 7.6 4.6 6 6 6H9C10.400 6 11 8.500 12 12S14.500 18.500 17 18.500 20.400 16 22 12" />
    </svg>
  );
}
