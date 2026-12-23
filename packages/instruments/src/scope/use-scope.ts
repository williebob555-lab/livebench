import {
  defaultParams,
  limitsOf,
  oscilloscope,
  type ParamValue,
  type ScopeLimits,
} from '@livebench/catalog';
import { useBench, useSetting } from '@livebench/module';
import type { Frame, ScopeScreen } from '@livebench/protocol';
import { useObservable } from '@livebench/ui';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { averagesRequest } from '../shared/averages.ts';
import type { ActionItem, MenuItem, Menus } from '../shared/menu.tsx';
import { RUNNING, type RunState, runState } from '../shared/run-state.ts';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useReading } from '../shared/use-instrument.ts';
import { autoset } from './autoset.ts';
import { MENU_TITLES, type MenuId, menuItems } from './menus.ts';
import { CHANNELS, readScope, type ScopeParams, scopeRequest, scopeValues } from './params.ts';
import {
  type KeptTrace,
  keepSweep,
  keptSetting,
  SETUP_SLOTS,
  setupsSetting,
  toSetup,
} from './storage.ts';

/** Long enough to find the rhythm of anything from 5 Hz up. */
const AUTOSET_WINDOW = 0.5;

export interface Scope {
  params: ScopeParams;
  limits: ScopeLimits;
  /** Every parameter by its id, for the menus. */
  values: Record<string, ParamValue>;
  run: RunState;
  /** What is on the screen, a few times a second. */
  screen: ScopeScreen | null;
  /** The same from any frame, for drawing. */
  readScreen(frame: Frame | null): ScopeScreen | null;
  /** Tells the core how many columns of pixels the screen has. */
  setColumns(columns: number): void;
  /** One undo step. */
  change(label: string, changes: Record<string, ParamValue>): void;
  /** For knobs: `next` gets the settings as they are now. */
  turn(label: string, next: (params: ScopeParams) => Record<string, ParamValue>): void;
  menus: Menus<MenuId>;
  /** Whether the Arb waveform is being drawn, which covers the traces. */
  drawing: boolean;
  setDrawing(drawing: boolean): void;
  /** The trace to compare with, while it is shown. */
  kept: KeptTrace | null;
  runStop(): void;
  single(): void;
  /** Triggers once, now, whatever the signal does. */
  force(): void;
  findSignal(): Promise<void>;
  reset(): void;
}

/** Everything a scope does, without its looks. */
export function useScope({ part, set, turn }: Instrument): Scope {
  const { core, notify, settings } = useBench();
  const [setups, setSetups] = useSetting(settings, setupsSetting);
  const [kept, setKept] = useSetting(settings, keptSetting);
  const [slot, setSlot] = useState(1);
  const [drawing, setDrawing] = useState(false);
  const feed = ScopeFeed.of(core);
  const key = `scope:${part.id}:${useId()}`;
  const values = useMemo(() => scopeValues(part), [part]);
  const params = useMemo(() => readScope(part), [part]);
  const limits = limitsOf('hantek-dso2d15', part.model);
  const state = runState(part.id);
  const run = useObservable(state);
  const [columns, setColumns] = useState(0);

  useEffect(() => {
    const shown = params.power && columns > 0;
    feed.set(key, shown ? scopeRequest(part.id, params, limits, run, columns) : null);
  }, [feed, key, part.id, params, limits, run, columns]);
  useEffect(() => () => feed.set(key, null), [feed, key]);

  const readScreen = useCallback((frame: Frame | null) => feed.screen(key, frame), [feed, key]);
  const screen = useReading(readScreen);
  const setup = setups[slot];
  const sweep = screen?.sweeps.find(({ complete }) => complete);
  const storage: ActionItem[] = [
    {
      id: 'slot',
      label: 'Setup number',
      help: 'Which of the five places in the memory to use. It holds every setting of the scope, and works in all your circuits.',
      text: `${slot} ${setup ? 'used' : 'empty'}`,
      run: () => setSlot((slot % SETUP_SLOTS) + 1),
    },
    {
      id: 'saveSetup',
      label: 'Save setup',
      help: 'Stores the settings of the scope and its generator, replacing what was there.',
      text: setup ? 'Replace' : 'Save',
      run: () => {
        setSetups({ ...setups, [slot]: toSetup(values) });
        notify({ tone: 'info', title: `Scope setup ${slot} saved` });
      },
    },
    {
      id: 'recallSetup',
      label: 'Recall setup',
      help: 'Sets the scope as it was when this setup was saved.',
      text: setup ? 'Recall' : null,
      run: () => setup && set(`Recall setup ${slot}`, setup),
    },
    {
      id: 'keepTrace',
      label: 'Keep trace',
      help: 'Leaves a pale copy of the traces on the screen. Then change something in the circuit and see the difference.',
      text: sweep ? 'Keep' : null,
      run: () => {
        if (!sweep) return;
        const { triggerPosition } = scopeRequest(part.id, params, limits, run, 1).settings;
        setKept({ trace: keepSweep(sweep, 2, triggerPosition), shown: true });
      },
    },
    {
      id: 'showKept',
      label: 'Kept trace',
      help: 'Shows or hides the trace that was kept.',
      text: kept.trace ? (kept.shown ? 'On' : 'Off') : null,
      run: () => kept.trace && setKept({ ...kept, shown: !kept.shown }),
    },
  ];
  const draw: ActionItem = {
    id: 'draw',
    label: 'Draw',
    help: 'Opens one cycle of the Arb waveform, to draw it or to copy it from a trace.',
    text: drawing ? 'Done' : 'Edit',
    run: () => setDrawing(!drawing),
  };
  const now = () => core.frame.get()?.time ?? 0;

  return {
    params,
    limits,
    values,
    run,
    screen,
    readScreen,
    setColumns,
    menus: {
      title: (menu) => MENU_TITLES[menu],
      items: (menu) => {
        if (menu === 'storage') return storage;
        const items: MenuItem[] = menuItems(menu, params, limits);
        // Beside the choice of the waveform.
        if (menu === 'generator' && params.generatorShape === 'drawn') items.splice(1, 0, draw);
        return items;
      },
      values,
      change: set,
      turn: (label, next) => turn(label, (current) => next(scopeValues(current))),
      // A twentieth of a division of the channel that a level belongs to.
      step: ({ id }, now) => {
        const owner = CHANNELS.find((channel) => id.startsWith(channel)) ?? now.triggerSource;
        return /Level$/.test(id) ? Number(now[`${owner}VoltsPerDiv`]) / 20 : null;
      },
    },
    drawing: drawing && params.generatorShape === 'drawn',
    setDrawing,
    kept: kept.shown ? kept.trace : null,
    change: set,
    turn: (label, next) => turn(label, (current) => next(readScope(current))),
    runStop: () =>
      state.set(screen?.status === 'stopped' ? RUNNING : { ...RUNNING, stoppedAt: now() }),
    single: () => state.set({ ...RUNNING, armedAt: now() }),
    force: () => state.set({ ...run, forcedAt: now() }),
    findSignal: async () => {
      const { inputs, channels } = scopeRequest(part.id, params, limits, RUNNING, 1);
      const gains = channels.map(({ gain }) => gain);
      const request = averagesRequest(inputs, gains, AUTOSET_WINDOW);
      const answer = await feed.once(`${key}:autoset`, request);
      const changes = answer && autoset(params, answer.measurements);
      if (changes) {
        state.set(RUNNING);
        set('Auto set', changes);
      } else {
        notify({
          tone: 'info',
          title: 'Auto set found no signal',
          detail: 'Connect a probe tip to a point in the circuit, and let the simulation run.',
        });
      }
    },
    reset: () => {
      state.set(RUNNING);
      // Which probe switch is set is a fact about the probe, not the scope.
      const { ch1ProbeSwitch, ch2ProbeSwitch, ...rest } = defaultParams(oscilloscope);
      set('Reset settings', rest);
    },
  };
}
