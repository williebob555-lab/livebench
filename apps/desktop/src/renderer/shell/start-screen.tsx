import { Button, IconButton, useObservable } from '@livebench/ui';
import { FilePlus2, FolderOpen, X } from 'lucide-react';
import type { RecentFile, RecoverableWork } from '../../shared/api.ts';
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
  return (
    <main className="start">
      <div className="start-column">
        <h1>Your bench is clear.</h1>
        <p className="start-lead">
          Build a circuit, power it up, and stop time whenever you want a closer look. Nothing here
          can be damaged for good.
        </p>
        <div className="start-actions">
          <Button variant="primary" onClick={() => app.runCommand('file.new')}>
            <FilePlus2 aria-hidden /> New circuit
          </Button>
          <Button onClick={() => app.runCommand('file.open')}>
            <FolderOpen aria-hidden /> Open…
          </Button>
        </div>

        {sections
          .filter(({ isBelowFiles }) => !isBelowFiles)
          .map(({ id, component: Section }) => (
            <Section key={id} />
          ))}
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
        <FolderSection />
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
        {sections
          .filter(({ isBelowFiles }) => isBelowFiles)
          .map(({ id, component: Section }) => (
            <Section key={id} />
          ))}
      </div>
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

function RecoveryRow({ copy }: { copy: RecoverableWork }) {
  const { session } = useApp();
  return (
    <li className="recovery-row">
      <button type="button" className="file-row" onClick={() => session.recover(copy)}>
        <span className="file-name">{copy.title}</span>
        <span className="file-folder">{copy.path ?? 'Never saved to a file'}</span>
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
