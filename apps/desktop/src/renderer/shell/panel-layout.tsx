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
import { floatingSetting, layoutSetting } from '../settings.ts';
import { useApp } from './shell.tsx';

/** Between neighbouring panels, in pixels. */
const GAP = 10;

const theme: DockviewTheme = { name: 'livebench', className: 'dockview-livebench', gap: GAP };

const DEFAULT_SIDE_WIDTH = 280;
const DEFAULT_MINIMUM_WIDTH = 100;
const DEFAULT_BELOW_HEIGHT = 300;
const DEFAULT_FLOATING_HEIGHT = 310;

/** The dockable panels of all modules. The user's arrangement is kept across restarts. */
export function PanelLayout() {
  const app = useApp();
  const main = useRef<HTMLElement>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const components = useMemo(
    () => Object.fromEntries(app.panels.map((panel) => [panel.id, panel.component])),
    [app],
  );
  useEffect(() => () => cleanup.current?.(), []);

  const onReady = ({ api }: DockviewReadyEvent) => {
    if (!restore(app, api)) arrange(app, api);
    keepWide(app, api);
    const adding = api.onDidMovePanel(() => keepWide(app, api));
    const joining = api.onDidAddPanel(() => keepWide(app, api));
    const saving = api.onDidLayoutChange(() => {
      const layout = api.toJSON();
      app.settings.set(layoutSetting, withGaps(layout));
      rememberFloating(app, layout);
    });
    app.panelHost = {
      show: (id) => showPanel(app, api, id),
      toggle: (id) => togglePanel(app, api, id),
      reset: () => {
        api.clear();
        arrange(app, api);
      },
    };
    // Dockview gives the focus to a tab when it is clicked.
    const area = main.current;
    area?.addEventListener('click', releaseTab);
    cleanup.current = () => {
      area?.removeEventListener('click', releaseTab);
      saving.dispose();
      adding.dispose();
      joining.dispose();
      app.panelHost = null;
    };
  };

  return (
    <main ref={main} className="panels">
      <DockviewReact
        theme={theme}
        components={components}
        onReady={onReady}
        floatingGroupDragHandle="tabbar"
      />
    </main>
  );
}

/**
 * No panel can be made so narrow that its buttons and fields are cut off. A saved layout that is
 * narrower, from an earlier version, is widened.
 */
function keepWide(app: App, api: DockviewApi): void {
  for (const group of api.groups) {
    const widths = group.panels.map(
      ({ id }) => app.panels.find((panel) => panel.id === id)?.minimumWidth ?? 0,
    );
    const minimumWidth = Math.max(DEFAULT_MINIMUM_WIDTH, ...widths);
    if (group.minimumWidth !== minimumWidth) group.api.setConstraints({ minimumWidth });
    const isFloating = group.api.location.type === 'floating';
    if (!isFloating && group.width < minimumWidth) group.api.setSize({ width: minimumWidth });
  }
}

/** A tab that was clicked would keep the keyboard, and Space is for running the circuit. */
function releaseTab({ detail }: MouseEvent): void {
  const focused = document.activeElement;
  // A press of Enter is a click too, but without a count.
  if (detail > 0 && focused instanceof HTMLElement && focused.closest('.dv-tab')) focused.blur();
}

type GridNode = SerializedDockview['grid']['root'];

/**
 * Dockview saves how much of a panel is visible, but reads it as if it included the panel's share
 * of the gaps. Without the difference, the sides would lose a little each time a circuit is opened.
 */
function withGaps(layout: SerializedDockview): SerializedDockview {
  const widen = (node: GridNode): GridNode => {
    if (!Array.isArray(node.data)) return node;
    const visible = node.data.filter((child) => child.visible !== false).length;
    const share = visible > 0 ? (GAP * (visible - 1)) / visible : 0;
    const data = node.data.map(widen).map((child) => {
      if (child.visible === false || child.size === undefined) return child;
      return { ...child, size: child.size + share };
    });
    return { ...node, data };
  };
  return { ...layout, grid: { ...layout.grid, root: widen(layout.grid.root) } };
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

/** Closes a panel that is in view, or opens it to write in it at once. */
function togglePanel(app: App, api: DockviewApi, id: string): void {
  const panel = api.getPanel(id);
  if (panel?.api.isVisible) {
    api.removePanel(panel);
    return;
  }
  showPanel(app, api, id);
  // Its content is drawn by the next frame.
  requestAnimationFrame(() =>
    api
      .getPanel(id)
      ?.view.content.element.querySelector<HTMLElement>('[data-first-focus]')
      ?.focus(),
  );
}

function rememberFloating(app: App, layout: SerializedDockview): void {
  const boxes = { ...app.settings.get(floatingSetting) };
  for (const { data, position } of layout.floatingGroups ?? []) {
    for (const id of data?.views ?? []) boxes[id] = position;
  }
  app.settings.set(floatingSetting, boxes);
}

function addPanel(
  app: App,
  api: DockviewApi,
  panel: PanelContribution,
  options: { inactive?: boolean } = {},
): void {
  const base = { id: panel.id, component: panel.id, title: panel.title };
  if (panel.placement === 'floating') {
    const { width, height, ...position } = app.settings.get(floatingSetting)[panel.id] ?? {
      width: panel.size ?? DEFAULT_SIDE_WIDTH,
      height: DEFAULT_FLOATING_HEIGHT,
      ...besideCentre(app, api),
    };
    api.addPanel({ ...base, floating: { width, height, position } });
    return;
  }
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

/** At the right of the centre, below what lies in its corner. */
function besideCentre(app: App, api: DockviewApi): { top: number; right: number } {
  const centre = app.panels.find((panel) => panel.placement === 'centre');
  const box = centre && api.getPanel(centre.id)?.view.content.element.getBoundingClientRect();
  const all = document.querySelector('.panels')?.getBoundingClientRect();
  if (!box || !all) return { top: 48, right: 24 };
  return { top: box.top - all.top + 72, right: all.right - box.right + 16 };
}
