import { Button, useObservable } from '@livebench/ui';
import { FolderSync } from 'lucide-react';
import type { FolderCircuit } from '../../shared/api.ts';
import { useApp } from './shell.tsx';
import { timeAgo } from './time-ago.ts';

/** The circuits in the LiveBench folder, or an invitation to choose one. */
export function FolderSection() {
  const { session } = useApp();
  const folder = useObservable(session.folder);
  if (!folder) return null;
  return (
    <section>
      <h2 className="lb-section-title">Your LiveBench folder</h2>
      {folder.path === null && (
        <div className="folder-invitation">
          <p>
            Keep your circuits and campaign progress in one folder. Choose one that you sync, and
            every device has the same bench.
          </p>
          <Button onClick={() => session.chooseFolder()}>
            <FolderSync aria-hidden /> Choose a folder…
          </Button>
        </div>
      )}
      {folder.missing && (
        <div className="folder-invitation">
          <p>
            {folder.path} is not there. If you have moved it, show LiveBench where it is now.
            Otherwise connect its drive or start your sync app.
          </p>
          <Button onClick={() => session.chooseFolder()}>Find it…</Button>
        </div>
      )}
      {folder.found && (
        <div className="folder-invitation">
          <p>
            {folder.missing
              ? `It may be ${folder.found} now.`
              : `There is another folder with your campaign progress: ${folder.found}. If you have moved yours there, go on with it.`}
          </p>
          <Button onClick={() => session.useFoundFolder()}>Use this one</Button>
        </div>
      )}
      {folder.path !== null && !folder.missing && folder.circuits.length === 0 && (
        <p className="folder-invitation">Circuits that you save there appear here.</p>
      )}
      {folder.circuits.length > 0 && (
        <ul className="file-list">
          {folder.circuits.map((circuit) => (
            <CircuitRow key={circuit.path} circuit={circuit} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CircuitRow({ circuit }: { circuit: FolderCircuit }) {
  const { session } = useApp();
  const { path, name, otherVersions } = circuit;
  return (
    <li>
      <button type="button" className="file-row" onClick={() => session.openPath(path)}>
        <span className="file-name">{name}</span>
        <span className="file-folder">{circuit.folder}</span>
        <span className="file-time">{timeAgo(circuit.changedAt)}</span>
      </button>
      {otherVersions.length > 0 && <Versions circuit={circuit} />}
    </li>
  );
}

function Versions({ circuit }: { circuit: FolderCircuit }) {
  const { session } = useApp();
  const versions = [circuit, ...circuit.otherVersions];
  const paths = versions.map((version) => version.path);
  return (
    <div className="file-versions">
      <p>
        Two devices changed this circuit at the same time. Open both, then keep the one you want.
        The other moves to "Older versions".
      </p>
      <ul>
        {versions.map((version, index) => {
          const label = `Version ${index + 1}, changed ${timeAgo(version.changedAt)}`;
          return (
            <li key={version.path}>
              <span>{label}</span>
              <Button variant="quiet" onClick={() => session.openPath(version.path)}>
                Open
              </Button>
              <Button onClick={() => session.keepVersion(version.path, paths)}>
                Keep this one
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
