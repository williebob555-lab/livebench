import {
  defaultParams,
  limitsOf,
  oscilloscope,
  type ParamValue,
  type ScopeLimits,
} from '@livebench/catalog';
import { type SaveFileRequest, useBench, useSetting } from '@livebench/module';
import type { Frame, ScopeMask, ScopeScreen } from '@livebench/protocol';
import { useObservable } from '@livebench/ui';
import { type RefObject, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { averagesRequest } from '../shared/averages.ts';
import type { ActionItem, MenuItem, Menus } from '../shared/menu.tsx';
import { RUNNING, type RunState, runState } from '../shared/run-state.ts';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useReading } from '../shared/use-instrument.ts';
import { autoset } from './autoset.ts';
import { goodTrace, goodTraceSetting, toMask } from './mask.ts';
import { MENU_TITLES, type MenuId, menuItems } from './menus.ts';
import {
  CHANNELS,
  channelIndex,
  readScope,
  type ScopeParams,
  scopeRequest,
  scopeValues,
} from './params.ts';
import { displayPicture } from './picture.ts';
import {
  type KeptTrace,
  keepSweep,
  keptSetting,
  SETUP_SLOTS,
  setupsSetting,
  toSetup,
} from './storage.ts';
import { tablePoints, timeStamp, writeTable } from './table.ts';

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
  /** The display, while it is on. */
  lcd: RefObject<HTMLDivElement | null>;
  /** Asks where to save a picture of the display. */
  savePicture(): Promise<void>;
  /** The limits to stay between, while Pass/Fail is on. */
  mask: ScopeMask | null;
  /** Whether the table with what the scope can do is open. */
  info: boolean;
  runStop(): void;
  single(): void;
  /** Triggers once, now, whatever the signal does. */
  force(): void;
  findSignal(): Promise<void>;
  reset(): void;
}

/** Everything a scope does, without its looks. */
export function useScope({ part, set, turn }: Instrument): Scope {
  const { core, notify, settings, saveFile } = useBench();
  const lcd = useRef<HTMLDivElement>(null);
  const [setups, setSetups] = useSetting(settings, setupsSetting);
  const [kept, setKept] = useSetting(settings, keptSetting);
  const [slot, setSlot] = useState(1);
  const [good, setGood] = useSetting(settings, goodTraceSetting);
  const [info, setInfo] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const feed = ScopeFeed.of(core);
  const key = `scope:${part.id}:${useId()}`;
  const values = useMemo(() => scopeValues(part), [part]);
  const params = useMemo(() => readScope(part), [part]);
  const limits = limitsOf('hantek-dso2d15', part.model);
  const state = runState(part.id);
  const run = useObservable(state);
  const [columns, setColumns] = useState(0);

  const mask = useMemo(
    () => (params.maskOn && good ? toMask(good, params, run.testedFrom) : null),
    [params, good, run.testedFrom],
  );

  useEffect(() => {
    const shown = params.power && columns > 0;
    feed.set(key, shown ? { ...scopeRequest(part.id, params, limits, run, columns), mask } : null);
  }, [feed, key, part.id, params, limits, run, columns, mask]);
  useEffect(() => () => feed.set(key, null), [feed, key]);

  const readScreen = useCallback((frame: Frame | null) => feed.screen(key, frame), [feed, key]);
  const screen = useReading(readScreen);
  const setup = setups[slot];
  const sweep = screen?.sweeps.find(({ complete }) => complete);
  const now = () => core.frame.get()?.time ?? 0;
  /** Free of what was pressed before, except that the test goes on. */
  const running = { ...RUNNING, testedFrom: run.testedFrom };
  const triggerPosition = () =>
    scopeRequest(part.id, params, limits, run, 1).settings.triggerPosition;

  /** Shows a dialog, and says so when saving goes wrong or takes no effect. */
  const save = async (file: SaveFileRequest) => {
    try {
      const path = await saveFile(file);
      if (path) notify({ tone: 'info', title: `${file.fileType} saved`, detail: path });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      notify({
        tone: 'problem',
        title: `The ${file.fileType.toLowerCase()} was not saved`,
        detail,
      });
    }
  };
  const savePicture = async () => {
    if (!lcd.current) return;
    // Now, not when the user has found a folder for it.
    const content = await displayPicture(lcd.current, {
      params,
      screen: readScreen(core.frame.get()),
      kept: kept.shown ? kept.trace : null,
      mask,
    });
    await save({
      title: 'Save picture of the scope',
      suggestedName: `Scope ${timeStamp()}`,
      fileType: 'Picture',
      extension: 'png',
      content,
    });
  };
  const saveTable = async () => {
    const points = tablePoints(params, limits);
    // A running scope would be somewhere else by the time it answers.
    const still = { ...run, stoppedAt: run.stoppedAt ?? now() };
    const request = scopeRequest(part.id, params, limits, still, points);
    const answer = await feed.once(`${key}:table`, { ...request, spectrum: null });
    const table = answer && writeTable(answer, params);
    if (!table) {
      notify({ tone: 'info', title: 'There is no complete trace to save yet' });
      return;
    }
    await save({
      title: 'Save the trace as a table',
      suggestedName: `Scope ${timeStamp()}`,
      fileType: 'Table',
      extension: 'csv',
      content: table,
    });
  };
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
        setKept({ trace: keepSweep(sweep, 2, triggerPosition()), shown: true });
      },
    },
    {
      id: 'showKept',
      label: 'Kept trace',
      help: 'Shows or hides the trace that was kept.',
      text: kept.trace ? (kept.shown ? 'On' : 'Off') : null,
      run: () => kept.trace && setKept({ ...kept, shown: !kept.shown }),
    },
    {
      id: 'savePicture',
      label: 'Picture',
      help: 'Saves what is on the screen as a PNG picture on your computer. The Save to USB key does the same.',
      text: 'Save',
      run: savePicture,
    },
    {
      id: 'saveTable',
      label: 'Table',
      help: 'Saves the trace as a CSV file with the time and voltage of every sample, for a spreadsheet. The Arb waveform can load it too.',
      text: sweep ? 'Save' : null,
      run: saveTable,
    },
  ];
  const measured = sweep?.channels[channelIndex(params.maskSource)]?.some((v) => !Number.isNaN(v));
  const makeMask: ActionItem = {
    id: 'makeMask',
    label: 'Limits',
    help: 'Makes the limits from the trace as it is now, so show a good signal first. The room around it can be changed later.',
    text: sweep && measured ? (good ? 'Make again' : 'Make') : null,
    run: () => {
      if (!sweep || !measured) return;
      setGood(goodTrace(keepSweep(sweep, 2, triggerPosition()), params));
      state.set({ ...RUNNING, testedFrom: now() });
      set('Make limits', { maskOn: true });
    },
  };
  const utility: ActionItem[] = [
    {
      id: 'restartTest',
      label: 'Count',
      help: 'Starts counting passed and failed sweeps from zero.',
      text: mask ? 'Restart' : null,
      run: () => state.set({ ...RUNNING, testedFrom: now() }),
    },
    {
      id: 'info',
      label: 'System info',
      help: 'What this scope can do.',
      text: info ? 'Hide' : 'Show',
      run: () => setInfo(!info),
    },
  ];
  const draw: ActionItem = {
    id: 'draw',
    label: 'Draw',
    help: 'Opens one cycle of the Arb waveform, to draw it or to copy it from a trace.',
    text: drawing ? 'Done' : 'Edit',
    run: () => setDrawing(!drawing),
  };

  return {
    lcd,
    savePicture,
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
        if (menu === 'utility') {
          items.splice(2, 0, makeMask);
          items.push(...utility);
        }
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
    mask,
    info,
    runStop: () => {
      if (screen?.status !== 'stopped') return state.set({ ...running, stoppedAt: now() });
      // It would stop again at once if the sweep that failed still counted.
      const failed = params.maskStop && screen.mask.failed > 0;
      state.set(failed ? { ...running, testedFrom: now() } : running);
    },
    single: () => state.set({ ...running, armedAt: now() }),
    force: () => state.set({ ...run, forcedAt: now() }),
    findSignal: async () => {
      const { inputs, channels } = scopeRequest(part.id, params, limits, running, 1);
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
