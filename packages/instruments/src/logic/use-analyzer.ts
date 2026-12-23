import { defaultParams, logicAnalyzer, type ParamValue } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import type { Frame, ScopeScreen } from '@livebench/protocol';
import { useObservable } from '@livebench/ui';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { averagesRequest } from '../shared/averages.ts';
import type { Menus } from '../shared/menu.tsx';
import { RUNNING, type RunState, runState } from '../shared/run-state.ts';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useReading } from '../shared/use-instrument.ts';
import { autoset } from './autoset.ts';
import { type LogicMenu, MENU_TITLES, menuItems } from './menus.ts';
import { type LogicParams, logicRequest, logicValues, readLogic } from './params.ts';

/** Long enough to find the rhythm of anything from 5 Hz up. */
const AUTOSET_WINDOW = 0.5;

export interface Analyzer {
  params: LogicParams;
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
  turn(label: string, next: (params: LogicParams) => Record<string, ParamValue>): void;
  menus: Menus<LogicMenu>;
  runStop(): void;
  single(): void;
  /** Triggers once, now, whatever the inputs do. */
  force(): void;
  findSignals(): Promise<void>;
  reset(): void;
}

/** Everything a logic analyzer does, without its looks. */
export function useAnalyzer({ part, set, turn }: Instrument): Analyzer {
  const { core, notify } = useBench();
  const feed = ScopeFeed.of(core);
  const key = `logic:${part.id}:${useId()}`;
  const values = useMemo(() => logicValues(part), [part]);
  const params = useMemo(() => readLogic(part), [part]);
  const state = runState(part.id);
  const run = useObservable(state);
  const [columns, setColumns] = useState(0);

  useEffect(() => {
    const shown = params.power && columns > 0;
    feed.set(key, shown ? logicRequest(part.id, params, run, columns) : null);
  }, [feed, key, part.id, params, run, columns]);
  useEffect(() => () => feed.set(key, null), [feed, key]);

  const readScreen = useCallback((frame: Frame | null) => feed.screen(key, frame), [feed, key]);
  const screen = useReading(readScreen);
  const now = () => core.frame.get()?.time ?? 0;

  return {
    params,
    run,
    screen,
    readScreen,
    setColumns,
    change: set,
    turn: (label, next) => turn(label, (current) => next(readLogic(current))),
    menus: {
      title: (menu) => MENU_TITLES[menu],
      items: (menu) => menuItems(menu, params),
      values,
      change: set,
      turn: (label, next) => turn(label, (current) => next(logicValues(current))),
    },
    runStop: () =>
      state.set(screen?.status === 'stopped' ? RUNNING : { ...RUNNING, stoppedAt: now() }),
    single: () => state.set({ ...RUNNING, armedAt: now() }),
    force: () => state.set({ ...run, forcedAt: now() }),
    findSignals: async () => {
      const { inputs, channels } = logicRequest(part.id, params, RUNNING, 1);
      const gains = channels.map(({ gain }) => gain);
      const request = averagesRequest(inputs, gains, AUTOSET_WINDOW);
      const answer = await feed.once(`${key}:autoset`, request);
      const changes = answer && autoset(answer.measurements);
      if (changes) {
        state.set(RUNNING);
        set('Auto set', changes);
      } else {
        notify({
          tone: 'info',
          title: 'Auto set found nothing that changes',
          detail: 'Clip the inputs to points in the circuit, and let the simulation run.',
        });
      }
    },
    reset: () => {
      state.set(RUNNING);
      set('Reset settings', defaultParams(logicAnalyzer));
    },
  };
}
