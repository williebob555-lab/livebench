import type { PanelContribution } from '@livebench/module';
import {
  type DockviewApi,
  DockviewReact,
  type DockviewReadyEvent,
  type DockviewTheme,
  type SerializedDockview,
} from 'dockview-react';
import { useEffect, useMemo, useRef } from 'react';
import type { App } from '../app.ts';
import { layoutSetting } from '../settings.ts';
import { useApp } from './shell.tsx';

const theme: DockviewTheme = { name: 'livebench', className: 'dockview-livebench', gap: 10 };

const DEFAULT_SIDE_WIDTH = 280;
const DEFAULT_BELOW_HEIGHT = 300;

/** The dockable panels of all modules. The user's arrangement is kept across restarts. */
export function PanelLayout() {
  const app = useApp();
  const cleanup = useRef<(() => void) | null>(null);
  const components = useMemo(
    () => Object.fromEntries(app.panels.map((panel) => [panel.id, panel.component])),
    [app],
  );
  useEffect(() => () => cleanup.current?.(), []);

  const onReady = ({ api }: DockviewReadyEvent) => {
    if (!restore(app, api)) arrange(app, api);
    const saving = api.onDidLayoutChange(() => app.settings.set(layoutSetting, api.toJSON()));
    app.panelHost = {
      show: (id) => showPanel(app, api, id),
      reset: () => {
        api.clear();
        arrange(app, api);
      },
    };
    cleanup.current = () => {
      saving.dispose();
      app.panelHost = null;
    };
  };

  return (
    <main className="panels">
      <DockviewReact theme={theme} components={components} onReady={onReady} />
    </main>
  );
}

function restore(app: App, api: DockviewApi): boolean {
  const saved = app.settings.get(layoutSetting) as SerializedDockview | null;
  if (!saved) return false;
  try {
    api.fromJSON(saved);
    // A layout from another version can lack the main panel, or have nothing left in it.
    const centre = app.panels.filter((panel) => panel.placement === 'centre');
    if (api.panels.length > 0 && centre.every((panel) => api.getPanel(panel.id))) return true;
  } catch (error) {
    console.warn('The saved layout does not fit this version', error);
  }
  api.clear();
  return false;
}

/** The first layout: centre, then the sides, then below. */
function arrange(app: App, api: DockviewApi): void {
  for (const placement of ['centre', 'left', 'right', 'below'] as const) {
    for (const panel of app.panels.filter((panel) => panel.placement === placement)) {
      addPanel(app, api, panel, { inactive: true });
    }
  }
  const centre = app.panels.find((panel) => panel.placement === 'centre');
  if (centre) api.getPanel(centre.id)?.api.setActive();
}

function showPanel(app: App, api: DockviewApi, id: string): void {
  const existing = api.getPanel(id);
  if (existing) {
    existing.api.setActive();
    return;
  }
  const panel = app.panels.find((candidate) => candidate.id === id);
  if (panel) addPanel(app, api, panel);
}

function addPanel(
  app: App,
  api: DockviewApi,
  panel: PanelContribution,
  options: { inactive?: boolean } = {},
): void {
  const base = { id: panel.id, component: panel.id, title: panel.title };
  const placement = panel.placement === 'closed' ? (panel.opens ?? 'below') : panel.placement;

  // Panels with the same place share a group as tabs.
  // One that opens beside the centre keeps its own width.
  const neighbour = panel.opens
    ? undefined
    : app.panels.find(
        (other) => other.id !== panel.id && other.placement === placement && api.getPanel(other.id),
      );
  if (neighbour) {
    api.addPanel({
      ...base,
      inactive: options.inactive ?? false,
      position: { referencePanel: neighbour.id, direction: 'within' },
    });
    return;
  }
  if (placement === 'centre') {
    api.addPanel(base);
    return;
  }
  const direction = placement;
  const centre = app.panels.find((other) => other.placement === 'centre' && api.getPanel(other.id));
  // The room comes from the centre, not from the panels at the side.
  const widths = api.groups.map((group) => ({ group, width: group.api.width }));
  api.addPanel({
    ...base,
    ...(placement === 'below'
      ? { initialHeight: panel.size ?? DEFAULT_BELOW_HEIGHT }
      : { initialWidth: panel.size ?? DEFAULT_SIDE_WIDTH }),
    position: centre ? { referencePanel: centre.id, direction } : { direction },
  });
  if (placement === 'below' || options.inactive) return;
  const added = api.getPanel(panel.id)?.group;
  for (const { group, width } of widths) {
    const isCentre = centre && group.panels.some((other) => other.id === centre.id);
    group.api.setSize({ width: isCentre ? width - (panel.size ?? DEFAULT_SIDE_WIDTH) : width });
    if (isCentre) added?.api.setSize({ width: panel.size ?? DEFAULT_SIDE_WIDTH });
  }
}
