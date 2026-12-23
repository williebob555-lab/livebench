import { useSetting } from '@livebench/module';
import type { CoreInfo } from '@livebench/protocol';
import { PRODUCT_NAME } from '@livebench/protocol';
import { Button, IconButton, Segmented, Switch, useObservable } from '@livebench/ui';
import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { type ReactNode, useEffect, useState } from 'react';
import type { UpdateState } from '../../shared/api.ts';
import { automaticUpdatesSetting, realPartsSetting, themeSetting } from '../settings.ts';
import { useApp } from './shell.tsx';

export function SettingsDialog({ onClose }: { onClose(): void }) {
  const app = useApp();
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="lb-scrim" />
        <Dialog.Content className="lb-dialog settings" aria-describedby={undefined}>
          <header className="settings-header">
            <Dialog.Title>Settings</Dialog.Title>
            <IconButton title="Close" onClick={onClose}>
              <X />
            </IconButton>
          </header>
          <div className="settings-body">
            <Appearance />
            <Folder />
            <SettingsSection title="Controls">
              <div className="settings-row">
                <div>
                  <span>Keys and mouse</span>
                  <p>See what every key and mouse action does, and change any of them.</p>
                </div>
                <Button onClick={() => app.overlay.set('controls')}>Change…</Button>
              </div>
            </SettingsSection>
            <Simulation />
            {app.modules
              .flatMap((module) => module.settings ?? [])
              .map(({ id, title, component: Section }) => (
                <SettingsSection key={id} title={title}>
                  <Section />
                </SettingsSection>
              ))}
            <UpdateSettings />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3 className="lb-section-title">{title}</h3>
      {children}
    </section>
  );
}

function Appearance() {
  const { settings } = useApp();
  const [theme, setTheme] = useSetting(settings, themeSetting);
  return (
    <SettingsSection title="Appearance">
      <div className="settings-row">
        <div>
          <span>Theme</span>
          <p>Light is easier to read in a bright room, dark in a dim one.</p>
        </div>
        <Segmented
          label="Theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </div>
    </SettingsSection>
  );
}

function Folder() {
  const { desktop, session } = useApp();
  const folder = useObservable(session.folder);
  const path = folder?.path;
  return (
    <SettingsSection title="LiveBench folder">
      <div className="settings-row">
        <div>
          <span>{path ?? 'Not chosen yet'}</span>
          <p>Holds your circuits and campaign progress. It can be one that you sync.</p>
        </div>
        {path && <Button onClick={desktop.folder.reveal}>Show</Button>}
        <Button onClick={() => session.chooseFolder()}>{path ? 'Change…' : 'Choose…'}</Button>
      </div>
    </SettingsSection>
  );
}

function Simulation() {
  const { settings, drawParts } = useApp();
  const [real, setReal] = useSetting(settings, realPartsSetting);
  return (
    <SettingsSection title="Simulation">
      <div className="settings-row">
        <div>
          <span>Parts as they come from the drawer</span>
          <p>
            Each part strays from its printed value, within its tolerance. A 1 kΩ resistor may have
            987 Ω. Campaign challenges are always tested with exact parts.
          </p>
        </div>
        {real && <Button onClick={drawParts}>Take others</Button>}
        <Switch label="Parts as they come from the drawer" checked={real} onChange={setReal} />
      </div>
    </SettingsSection>
  );
}

function UpdateSettings() {
  const app = useApp();
  const update = useObservable(app.update);
  const [automatic, setAutomatic] = useSetting(app.settings, automaticUpdatesSetting);
  const notes = 'notes' in update ? update.notes : '';
  return (
    <SettingsSection title="Updates">
      <div className="settings-row">
        <div>
          <span>
            {PRODUCT_NAME} {app.desktop.appVersion}
          </span>
          <p>{describeUpdate(update)}</p>
        </div>
        <UpdateAction update={update} />
      </div>
      {update.kind === 'downloading' && (
        <progress className="update-progress" max={100} value={update.percent} />
      )}
      {notes && (
        <div className="update-notes">
          <h4>What's new</h4>
          <p>{notes}</p>
        </div>
      )}
      {update.kind !== 'unavailable' && (
        <div className="settings-row">
          <div>
            <span>Update automatically</span>
            <p>Finds and downloads new versions in the background. You choose when to restart.</p>
          </div>
          <Switch label="Update automatically" checked={automatic} onChange={setAutomatic} />
        </div>
      )}
      <CoreVersion />
    </SettingsSection>
  );
}

function UpdateAction({ update }: { update: UpdateState }) {
  const app = useApp();
  switch (update.kind) {
    case 'idle':
    case 'failed':
      return <Button onClick={app.desktop.updates.check}>Check now</Button>;
    case 'available':
      return (
        <Button variant="primary" onClick={app.desktop.updates.download}>
          Download
        </Button>
      );
    case 'ready':
      return (
        <Button variant="primary" onClick={() => app.installUpdate()}>
          Restart to update
        </Button>
      );
    default:
      return null;
  }
}

function describeUpdate(update: UpdateState): string {
  switch (update.kind) {
    case 'unavailable':
      return update.reason;
    case 'idle':
      return update.checkedAt
        ? `This is the newest version. Checked at ${new Date(update.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
        : 'Not checked yet.';
    case 'checking':
      return 'Looking for a newer version…';
    case 'available':
      return `Version ${update.version} is available.`;
    case 'downloading':
      return `Downloading version ${update.version}: ${Math.round(update.percent)}%`;
    case 'ready':
      return `Version ${update.version} is downloaded.`;
    case 'installing':
      return `Installing version ${update.version}. On Fedora, the system asks for your password.`;
    case 'failed':
      return update.message;
  }
}

function CoreVersion() {
  const { core } = useApp();
  const status = useObservable(core.status);
  const [info, setInfo] = useState<CoreInfo | null>(null);
  useEffect(() => {
    if (status !== 'ready') return;
    core.request('core.info', {}).then(setInfo, () => setInfo(null));
  }, [core, status]);
  const text = {
    connecting: 'Starting…',
    restarting: 'Restarting…',
    failed: 'Stopped. Restart the app to use it again.',
    ready: info ? `Version ${info.version}, running (${info.target})` : 'Running',
  }[status];
  return (
    <div className="settings-row">
      <div>
        <span>Simulation core</span>
        <p>{text}</p>
      </div>
    </div>
  );
}
