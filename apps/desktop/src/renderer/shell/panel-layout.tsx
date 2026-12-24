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
import { floatingSetting, layoutSetting, widenedSetting } from '../settings.ts';
import { useApp } from './shell.tsx';

/** Between neighbouring panels, in pixels. */
const GAP = 10;

const theme: DockviewTheme = { name: 'livebench', className: 'dockview-livebench', gap: GAP };

const DEFAULT_SIDE_WIDTH = 280;
const DEFAULT_MINIMUM_WIDTH = 100;
/** With less than this left, a panel does not open beside the centre but joins the tabs at the side. */
const ROOM_FOR_CENTRE = 640;
/** What a panel among those tabs leaves to the centre when it widens them. */
const LEAST_FOR_CENTRE = 480;
const DEFAULT_BELOW_HEIGHT = 300;
const DEFAULT_FLOATING_HEIGHT = 310;
const NARROWEST_FLOATING = 300;
const LOWEST_FLOATING = 200;
/** What stays free of the centre beside a floating panel. */
const BESIDE_FLOATING = 160;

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
    fitToCircuit(app, api);
    keepWide(app, api);
    const adding = api.onDidMovePanel(() => keepWide(app, api));
    const joining = api.onDidAddPanel(() => keepWide(app, api));
    let sides = sideWidths(app, api);
    const leaving = api.onDidRemovePanel(({ id }) => {
      // Dockview would share the room of a closed column equally. It goes to the centre instead.
      const kept = sides;
      queueMicrotask(() => {
        for (const [group, width] of kept) {
          if (api.groups.includes(group)) group.api.setSize({ width });
        }
        giveBackWidth(app, api, id);
      });
      // What is left in the group may be narrower.
      keepWide(app, api);
    });
    const saving = api.onDidLayoutChange(() => {
      sides = sideWidths(app, api);
      const layout = api.toJSON();
      app.settings.set(layoutSetting, withGaps(layout));
      rememberFloating(app, layout);
    });
    app.panelHost = {
      show: (id) => showPanel(app, api, id),
      peek: (id) => peekPanel(app, api, id),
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
      leaving.dispose();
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
        floatingGroupBounds="boundedWithinViewport"
      />
    </main>
  );
}

/** The widths of all docked groups that do not hold the centre. */
function sideWidths(app: App, api: DockviewApi): [DockviewGroup, number][] {
  const isCentre = (id: string) =>
    app.panels.some((panel) => panel.id === id && panel.placement === 'centre');
  return api.groups
    .filter((group) => group.api.location.type === 'grid')
    .filter((group) => !group.panels.some(({ id }) => isCentre(id)))
    .map((group) => [group, group.api.width]);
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
    // The gap to the next panel is taken out of a panel's width.
    const minimumWidth = Math.max(DEFAULT_MINIMUM_WIDTH, ...widths) + GAP;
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

type DockviewGroup = DockviewApi['groups'][number];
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

const suiting = (app: App): PanelContribution[] => {
  const circuit = app.circuit.get()?.get();
  return app.panels.filter(({ suits }) => !circuit || !suits || suits(circuit));
};

/** The saved layout can come from another kind of circuit, which has other panels. */
function fitToCircuit(app: App, api: DockviewApi): void {
  const wanted = new Set(suiting(app).map(({ id }) => id));
  for (const panel of app.panels) {
    const open = api.getPanel(panel.id);
    if (!open && panel.suits && wanted.has(panel.id)) addPanel(app, api, panel);
    if (open && !wanted.has(panel.id) && open.group.panels.length > 1) api.removePanel(open);
  }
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
    for (const panel of suiting(app).filter((panel) => panel.placement === placement)) {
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

/** Shows a panel until the function is called, unless the user has gone elsewhere by then. */
function peekPanel(app: App, api: DockviewApi, id: string): () => void {
  if (api.getPanel(id)?.api.isVisible) return () => {};
  const wasOpen = api.getPanel(id) !== undefined;
  const inFront = api.groups.flatMap((group) => group.activePanel ?? []);
  showPanel(app, api, id);
  return () => {
    const panel = api.getPanel(id);
    if (!panel?.api.isVisible) return;
    const covered = inFront.find(
      (other) => other.group === panel.group && api.getPanel(other.id) === other,
    );
    covered?.api.setActive();
    if (!wasOpen) api.removePanel(panel);
  };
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
    const { width, height, ...position } =
      app.settings.get(floatingSetting)[panel.id] ??
      besideCentre(app, api, panel.size ?? DEFAULT_SIDE_WIDTH);
    api.addPanel({ ...base, floating: { width, height, position } });
    return;
  }
  const placement = panel.placement === 'closed' ? (panel.opens ?? 'below') : panel.placement;

  // Panels with the same place share a group as tabs.
  const neighbour = app.panels.find(
    (other) =>
      other.id !== panel.id &&
      other.placement === placement &&
      api.getPanel(other.id)?.api.location.type === 'grid',
  );
  const centre = app.panels.find((other) => other.placement === 'centre' && api.getPanel(other.id));
  const room = (centre && api.getPanel(centre.id)?.group.api.width) ?? 0;
  const size = panel.size ?? DEFAULT_SIDE_WIDTH;
  // One that opens beside the centre has a column of its own, if the centre stays wide enough.
  const joins = !panel.opens || (placement !== 'below' && room - size - GAP < ROOM_FOR_CENTRE);
  if (neighbour && joins) {
    const before = api.getPanel(neighbour.id)?.group.api.width ?? 0;
    api.addPanel({
      ...base,
      inactive: options.inactive ?? false,
      position: { referencePanel: neighbour.id, direction: 'within' },
    });
    if (panel.opens)
      widenFor(app, api, panel.id, before, Math.min(size, before + room - LEAST_FOR_CENTRE));
    return;
  }
  if (placement === 'centre') {
    api.addPanel(base);
    return;
  }
  const direction = placement;
  // The room comes from the centre, not from the panels at the side.
  const widths = api.groups.map((group) => ({ group, width: group.api.width }));
  api.addPanel({
    ...base,
    ...(placement === 'below'
      ? { initialHeight: panel.size ?? DEFAULT_BELOW_HEIGHT }
      : { initialWidth: size }),
    position: centre ? { referencePanel: centre.id, direction } : { direction },
  });
  if (placement === 'below' || options.inactive) return;
  const added = api.getPanel(panel.id)?.group;
  for (const { group, width } of widths) {
    const isCentre = centre && group.panels.some((other) => other.id === centre.id);
    group.api.setSize({ width: isCentre ? width - size : width });
    if (isCentre) added?.api.setSize({ width: size });
  }
}

/** Makes the group of a panel wider than it was before the panel joined, until the panel closes. */
function widenFor(app: App, api: DockviewApi, id: string, before: number, width: number): void {
  const group = api.getPanel(id)?.group;
  if (!group) return;
  // Joining may have widened it already, to the least that the panel needs.
  if (width > group.api.width) group.api.setSize({ width });
  if (group.api.width <= before) return;
  app.settings.set(widenedSetting, {
    ...app.settings.get(widenedSetting),
    [id]: { before, since: group.api.width },
  });
}

/** Undoes `widenFor` once the panel is closed, unless the user has chosen another width since. */
function giveBackWidth(app: App, api: DockviewApi, id: string): void {
  const { [id]: widened, ...others } = app.settings.get(widenedSetting);
  if (!widened) return;
  app.settings.set(widenedSetting, others);
  const beside = app.panels.filter(
    ({ placement }) => placement === 'left' || placement === 'right',
  );
  const group = api.groups.find(
    (one) =>
      Math.abs(one.api.width - widened.since) < 2 &&
      one.panels.some((panel) => beside.some((other) => other.id === panel.id)),
  );
  group?.api.setSize({ width: widened.before });
}

/**
 * At the right of the centre, below what lies in its corner. In a small window it is narrower
 * and lower, so that the circuit in the middle of the bench stays in view.
 */
function besideCentre(
  app: App,
  api: DockviewApi,
  width: number,
): { top: number; right: number; width: number; height: number } {
  const centre = app.panels.find((panel) => panel.placement === 'centre');
  const box = centre && api.getPanel(centre.id)?.view.content.element.getBoundingClientRect();
  const all = document.querySelector('.panels')?.getBoundingClientRect();
  if (!box || !all) return { top: 48, right: 24, width, height: DEFAULT_FLOATING_HEIGHT };
  return {
    top: box.top - all.top + 72,
    right: all.right - box.right + 16,
    width: Math.min(width, Math.max(NARROWEST_FLOATING, box.width - BESIDE_FLOATING)),
    height: Math.min(DEFAULT_FLOATING_HEIGHT, Math.max(LOWEST_FLOATING, box.height / 3)),
  };
}
