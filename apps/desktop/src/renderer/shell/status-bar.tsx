import type { DocumentStore } from '@livebench/document';
import { useObservable } from '@livebench/ui';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useApp } from './shell.tsx';

export function StatusBar() {
  const app = useApp();
  const circuit = useObservable(app.circuit);
  const items = app.modules.flatMap((module) => module.status ?? []);
  const side = (name: 'left' | 'right') =>
    items.filter((item) => item.side === name).map(({ id, component: Item }) => <Item key={id} />);
  return (
    <footer className="status-bar">
      {circuit && <CircuitState store={circuit} />}
      {side('left')}
      <span className="status-gap" />
      {side('right')}
    </footer>
  );
}

/** One line on whether the circuit can run, and if not, what it needs. */
function CircuitState({ store }: { store: DocumentStore }) {
  const app = useApp();
  const error = useObservable(app.circuitError);
  const live = useObservable(app.live);
  const core = useObservable(app.core.status);
  const isEmpty = useSyncExternalStore(
    store.subscribe,
    () => Object.keys(store.get().parts).length === 0,
  );
  if (core === 'failed') return <Problem text="The simulation has stopped. Restart the app." />;
  if (core !== 'ready') return <span>Starting the simulation…</span>;
  if (error) return <Problem text={error.message} />;
  if (isEmpty) return <span>Empty bench</span>;
  const [first, ...others] = live?.compiled.problems ?? [];
  if (first) {
    return (
      <Problem text={first.message + (others.length > 0 ? ` (and ${others.length} more)` : '')} />
    );
  }
  return (
    <span className="status-item">
      <CircleCheck aria-hidden /> Circuit complete
    </span>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <span className="status-item" data-tone="problem" title={text}>
      <CircleAlert aria-hidden /> {text}
    </span>
  );
}
