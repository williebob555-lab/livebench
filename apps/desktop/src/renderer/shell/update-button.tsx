import { Tooltip, useObservable } from '@livebench/ui';
import { useApp } from './shell.tsx';

/** Appears only when an update needs or shows something. Details are in the settings. */
export function UpdateButton() {
  const app = useApp();
  const update = useObservable(app.update);
  if (update.kind !== 'available' && update.kind !== 'downloading' && update.kind !== 'ready') {
    return null;
  }
  const label = {
    available: `Version ${update.version} is available`,
    downloading: 'Downloading update…',
    ready: 'Restart to update',
  }[update.kind];
  return (
    <Tooltip
      title={`Version ${update.version}`}
      description={
        update.kind === 'ready'
          ? 'Downloaded and ready. You are asked to save first.'
          : 'Open the settings to see what is new.'
      }
    >
      <button
        type="button"
        className="update-button"
        data-ready={update.kind === 'ready' || undefined}
        onClick={() =>
          update.kind === 'ready' ? app.installUpdate() : app.overlay.set('settings')
        }
      >
        {label}
      </button>
    </Tooltip>
  );
}
