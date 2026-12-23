import { Button, IconButton, useObservable } from '@livebench/ui';
import { Showpiece } from '@livebench/workspace';
import { FilePlus2, FolderOpen, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RecentFile, RecoverableWork } from '../../shared/api.ts';
import { Banner } from './banner.tsx';
import { FolderSection } from './folder-section.tsx';
import { useApp } from './shell.tsx';
import { timeAgo } from './time-ago.ts';

export function StartScreen() {
  const app = useApp();
  const folder = useObservable(app.session.folder);
  const listed = new Set(folder?.circuits.map((circuit) => circuit.path));
  // Those in the LiveBench folder are listed there.
  const recent = useObservable(app.session.recent).filter(({ path }) => !listed.has(path));
  const recoverable = useObservable(app.session.recoverable);
  const sections = app.modules.flatMap((module) => module.home ?? []);
  const { piece, store, shown } = app.menuCircuit;
  const [fits, setFits] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    shown.set(true);
    return () => shown.set(false);
  }, [shown]);
  return (
    <main className="start">
      <Showpiece store={store} live={app.menuLive} area={area} onFits={setFits} />
      <Banner />
      <div className="start-column">
        <div className="start-actions">
          <Button variant="primary" onClick={() => app.runCommand('file.new')}>
            <FilePlus2 aria-hidden /> New circuit
          </Button>
          <Button onClick={() => app.runCommand('file.open')}>
            <FolderOpen aria-hidden /> Open…
          </Button>
        </div>

        {recoverable.length > 0 && (
          <section>
            <h2 className="lb-section-title">Unsaved work from last time</h2>
            <ul className="file-list">
              {recoverable.map((copy) => (
                <RecoveryRow key={copy.key} copy={copy} />
              ))}
            </ul>
          </section>
        )}
        {sections.map(({ id, component: Section }) => (
          <Section key={id} />
        ))}
        {recent.length > 0 && (
          <section>
            <h2 className="lb-section-title">Recent circuits</h2>
            <ul className="file-list">
              {recent.map((file) => (
                <RecentRow key={file.path} file={file} />
              ))}
            </ul>
          </section>
        )}
        <FolderSection />
      </div>
      <aside className="start-showpiece" aria-label="A running circuit">
        <div ref={area} className="start-showpiece-area" />
        <p hidden={!fits}>
          <strong>{piece.title}</strong> {piece.hint}
        </p>
      </aside>
    </main>
  );
}

function RecentRow({ file }: { file: RecentFile }) {
  const { session } = useApp();
  return (
    <li>
      <button type="button" className="file-row" onClick={() => session.openPath(file.path)}>
        <span className="file-name">{file.name}</span>
        <span className="file-folder">{file.folder}</span>
        <span className="file-time">{timeAgo(file.openedAt)}</span>
      </button>
    </li>
  );
}

/** The name of the folder is enough to tell files apart. */
function describePlace({ path }: RecoverableWork): string {
  if (!path) return 'Never saved to a file';
  return `In ${path.split(/[\\/]/).at(-2) || path}`;
}

function RecoveryRow({ copy }: { copy: RecoverableWork }) {
  const { session } = useApp();
  return (
    <li className="recovery-row">
      <button type="button" className="file-row" onClick={() => session.recover(copy)}>
        <span className="file-name">{copy.title}</span>
        <span className="file-folder">{describePlace(copy)}</span>
        <span className="file-time">{timeAgo(copy.savedAt)}</span>
      </button>
      <IconButton
        title="Discard"
        description="Deletes this copy for good."
        onClick={() => session.discardRecovery(copy)}
      >
        <X />
      </IconButton>
    </li>
  );
}
