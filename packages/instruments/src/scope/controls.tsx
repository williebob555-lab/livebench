import { formatQuantity } from '@livebench/ui';
import { type ReactNode, useState } from 'react';
import { FaceKey, type FaceKeyProps } from '../shared/face.tsx';
import { Knob } from '../shared/knob.tsx';
import type { Instrument } from '../shared/use-instrument.ts';
import type { MenuId } from './menus.ts';
import {
  type ChannelKey,
  channelIndex,
  type ScopeParams,
  screenWidth,
  triggerLevels,
} from './params.ts';
import { middle, step125 } from './scales.ts';
import { adjustItem, type MenuState, menuPage, pressItem } from './side-menu.tsx';
import { type Scope, useScope } from './use-scope.ts';

/** Colours of the lamps in the keys. */
export const LAMPS = {
  ch1: '#ffb300',
  ch2: '#22e05a',
  math: '#ff5a4d',
  run: '#19e34b',
  stop: '#ff3b30',
  generator: '#4db8ff',
  white: '#f4fbff',
};

/** A scope together with the state of its menus. */
export interface Panel {
  scope: Scope;
  menu: MenuState | null;
  setMenu(menu: MenuState | null): void;
  open(id: MenuId): void;
  /** Opens a menu, or closes it if it is the open one. */
  toggle(id: MenuId): () => void;
  /** Shows the last menu again, or hides the open one. */
  showOrHide(): void;
  /** Without power, keys and knobs do nothing. */
  live(action: () => void): () => void;
  lamp(color: string, lit: boolean): string | null;
  zoomTime(steps: number): void;
}

export function usePanel(instrument: Instrument): Panel {
  const scope = useScope(instrument);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [last, setLast] = useState<MenuId>('ch1');
  const { power } = scope.params;
  const live = (action: () => void) => () => {
    if (power) action();
  };
  const open = (id: MenuId) => {
    setMenu({ menu: id, page: 0, focus: null });
    setLast(id);
  };
  return {
    scope,
    menu,
    setMenu,
    open,
    toggle: (id) => live(() => (menu?.menu === id ? setMenu(null) : open(id))),
    showOrHide: live(() => (menu ? setMenu(null) : open(last))),
    live,
    lamp: (color, lit) => (power && lit ? color : null),
    zoomTime: (steps) =>
      scope.turn('Set time per division', (current) => {
        const { minSecondsPerDiv } = scope.limits;
        const secondsPerDiv = step125(current.secondsPerDiv, steps, minSecondsPerDiv, 100);
        // Keeps the trigger point where it is on the screen.
        const timeOffset = (current.timeOffset * secondsPerDiv) / current.secondsPerDiv;
        return { secondsPerDiv, timeOffset: Number(timeOffset.toPrecision(10)) };
      }),
  };
}

interface KnobPlace {
  panel: Panel;
  at: readonly [x: number, y: number, diameter: number];
}

export function PositionKnob({ panel, at, id }: KnobPlace & { id: ChannelKey }) {
  const { scope, live } = panel;
  const name = id.toUpperCase();
  return (
    <Knob
      at={at}
      label={`${name} position`}
      description="Moves the trace up or down."
      value={`${scope.params.channels[id].position} div`}
      push={{
        label: 'centre it',
        run: live(() => scope.change(`Centre ${name}`, { [`${id}Position`]: 0 })),
      }}
      onTurn={(steps, fine) => movePosition(panel, id, steps * (fine ? 0.02 : 0.1))}
    />
  );
}

export function movePosition({ scope }: Panel, id: ChannelKey, divisions: number): void {
  if (!scope.params.power) return;
  scope.turn(`Move ${id.toUpperCase()}`, ({ channels }) => ({
    [`${id}Position`]: limit(channels[id].position + divisions, 8),
  }));
}

export function ScaleKnob({ panel, at, id }: KnobPlace & { id: ChannelKey }) {
  return (
    <Knob
      at={at}
      label={`${id.toUpperCase()} volts per division`}
      description="Clockwise makes the trace taller."
      value={`${formatQuantity(panel.scope.params.channels[id].voltsPerDiv, 'V')} per division`}
      onTurn={(steps) => changeScale(panel, id, -steps)}
    />
  );
}

export function changeScale({ scope }: Panel, id: ChannelKey, steps: number): void {
  if (!scope.params.power) return;
  const { limits } = scope;
  scope.turn(`Set ${id.toUpperCase()} volts per division`, ({ channels }) => {
    const { voltsPerDiv, probe } = channels[id];
    const [min, max] = [limits.minVoltsPerDiv * probe, limits.maxVoltsPerDiv * probe];
    return { [`${id}VoltsPerDiv`]: step125(voltsPerDiv, steps, min, max) };
  });
}

export function TimeKnob({ panel, at }: KnobPlace) {
  const { params } = panel.scope;
  return (
    <Knob
      at={at}
      label="Time per division"
      description="Clockwise shows less time in more detail."
      value={`${formatQuantity(params.secondsPerDiv, 's')} per division, ${formatQuantity(screenWidth(params), 's')} on the screen`}
      onTurn={(steps) => params.power && panel.zoomTime(-steps)}
    />
  );
}

export function TimePositionKnob({ panel, at }: KnobPlace) {
  const { scope, live } = panel;
  return (
    <Knob
      at={at}
      label="Horizontal position"
      description="Moves the trigger point left or right."
      value={formatQuantity(scope.params.timeOffset, 's')}
      push={{
        label: 'centre it',
        run: live(() => scope.change('Centre trigger point', { timeOffset: 0 })),
      }}
      onTurn={(steps, fine) =>
        scope.params.power &&
        scope.turn('Set horizontal position', (current) => {
          const step = current.secondsPerDiv * (fine ? 0.02 : 0.1);
          return { timeOffset: Number((current.timeOffset - steps * step).toPrecision(10)) };
        })
      }
    />
  );
}

export function LevelKnob({ panel, at }: KnobPlace) {
  const { params, screen, change } = panel.scope;
  const levels = triggerLevels(params);
  return (
    <Knob
      at={at}
      label="Trigger level"
      description="The voltage at which each drawing starts."
      value={levels[0] ? formatQuantity(levels[0].volts, 'V') : 'Not used'}
      push={{
        label: 'set it to the middle of the signal',
        run: panel.live(() => {
          const changes: Record<string, number> = {};
          for (const { id, channel } of ['pattern', 'serial'].includes(params.triggerType)
            ? levels
            : levels.slice(0, 1)) {
            const m = screen?.measurements[channelIndex(channel)];
            if (m) changes[id] = middle(m.min, m.max);
          }
          if (Object.keys(changes).length > 0) change('Set trigger level to 50%', changes);
        }),
      }}
      onTurn={(steps, fine) => moveLevel(panel, steps * (fine ? 0.2 : 1))}
    />
  );
}

/** One step is a twentieth of a division. */
export function moveLevel({ scope }: Panel, steps: number): void {
  if (!scope.params.power) return;
  scope.turn('Set trigger level', (p: ScopeParams) => {
    const [level] = triggerLevels(p);
    if (!level) return {};
    const step = p.channels[level.channel].voltsPerDiv * 0.05;
    return { [level.id]: Number((level.volts + steps * step).toPrecision(6)) };
  });
}

const limit = (value: number, size: number) =>
  Number(Math.min(size, Math.max(-size, value)).toFixed(3));

/** The knob that changes whichever menu entry is picked. */
export function MenuKnob({ panel, at, name }: KnobPlace & { name: string }) {
  const { scope, menu, setMenu } = panel;
  const item = menu && menuPage(menu, scope).items.find(({ id }) => id === menu.focus);
  return (
    <Knob
      at={at}
      label={item ? item.label : name}
      description="Changes the menu entry that is picked with a function key."
      value={item ? 'picked' : 'nothing picked'}
      push={{ label: 'finish', run: () => menu && setMenu({ ...menu, focus: null }) }}
      onTurn={(steps, fine) => scope.params.power && item && adjustItem(item, steps, fine, scope)}
    />
  );
}

type KeyPlace = Pick<FaceKeyProps, 'at' | 'look'> & { panel: Panel; children?: ReactNode };

export function SoftKey({ panel, index, ...key }: KeyPlace & { index: number }) {
  const { scope, menu, setMenu, live } = panel;
  const item = menu ? menuPage(menu, scope).items[index] : undefined;
  return (
    <FaceKey
      {...key}
      name={item ? `F${index + 1}: ${item.label}` : `F${index + 1}`}
      help={item?.help ?? 'Picks the menu entry beside it.'}
      onPress={live(() => {
        if (menu && item) setMenu(pressItem(item, menu, scope));
      })}
    />
  );
}

export function NextPageKey({ panel, ...key }: KeyPlace) {
  const { scope, menu, setMenu, live } = panel;
  return (
    <FaceKey
      {...key}
      name="Next page"
      help="Turns the page of a menu that has more than five entries."
      onPress={live(() => {
        if (!menu) return;
        const { page, pages } = menuPage(menu, scope);
        setMenu({ ...menu, page: (page + 1) % pages, focus: null });
      })}
    />
  );
}

export function PowerKey({ panel, ...key }: KeyPlace) {
  const { params, change } = panel.scope;
  return (
    <FaceKey
      {...key}
      name={params.power ? 'Switch off' : 'Switch on'}
      help="Power. Your settings are kept."
      lamp={params.power ? LAMPS.white : null}
      pressed={params.power}
      onPress={() => change('Switch scope', { power: !params.power })}
    >
      <svg viewBox="-10 -10 20 20" aria-hidden="true">
        <path d="M-4 -4.5A6 6 0 1 0 4 -4.5M0 -7V0" />
      </svg>
    </FaceKey>
  );
}

export function AutoSetKey({ panel, ...key }: KeyPlace) {
  return (
    <FaceKey
      {...key}
      name="Auto Set"
      help="Finds the signal and chooses settings that show it well."
      onPress={panel.live(panel.scope.findSignal)}
    >
      AUTO
      <br />
      SET
    </FaceKey>
  );
}

export function SingleKey({ panel, ...key }: KeyPlace) {
  return (
    <FaceKey
      {...key}
      name="Single"
      help="Waits for one trigger, draws it, and keeps it."
      lamp={panel.lamp(LAMPS.ch2, panel.scope.run.armedAt !== null)}
      onPress={panel.live(panel.scope.single)}
    >
      SINGLE
      <br />
      SEQ
    </FaceKey>
  );
}

export function ForceKey({ panel, ...key }: KeyPlace) {
  return (
    <FaceKey
      {...key}
      name="Force Trig"
      help="Draws once from this moment, even if the trigger never comes. Useful in Normal mode and after Single."
      onPress={panel.live(panel.scope.force)}
    >
      FORCE
      <br />
      TRIG
    </FaceKey>
  );
}

export function RunStopKey({ panel, ...key }: KeyPlace) {
  const stopped = panel.scope.screen?.status === 'stopped';
  return (
    <FaceKey
      {...key}
      name="Run/Stop"
      help="Freezes the picture. The circuit keeps running."
      lamp={panel.lamp(stopped ? LAMPS.stop : LAMPS.run, true)}
      onPress={panel.live(panel.scope.runStop)}
    >
      RUN
      <br />
      STOP
    </FaceKey>
  );
}

/** First press shows a hidden trace, the next opens its menu, and one more hides it. */
export function ChannelMenuKey({ panel, id, ...key }: KeyPlace & { id: ChannelKey }) {
  const { scope, menu, open, live, lamp } = panel;
  const name = id.toUpperCase();
  const { on } = scope.params.channels[id];
  return (
    <FaceKey
      {...key}
      name={`${name} Menu`}
      help={`Shows ${name} and opens its menu. Press again to hide it.`}
      lamp={lamp(LAMPS[id], on)}
      onPress={live(() => {
        if (!on) scope.change(`Show ${name}`, { [`${id}On`]: true });
        else if (menu?.menu === id) scope.change(`Hide ${name}`, { [`${id}On`]: false });
        open(id);
      })}
    >
      {name}
      <br />
      MENU
    </FaceKey>
  );
}

const MENU_KEYS = {
  measure: ['Measure', 'Choose values to read from the traces.'],
  acquire: [
    'Acquire',
    'How the signal is turned into samples: averaging against noise, catching spikes, and memory.',
  ],
  cursor: ['Cursor', 'Two lines you drag to measure times or voltages by hand.'],
  display: ['Display', 'How long earlier traces keep glowing.'],
  horizontal: ['Horiz Menu', 'Type exact times.'],
  trigger: ['Trig Menu', 'What the scope waits for before it draws.'],
  storage: ['Save/Recall', 'Stores settings, and keeps a trace on the screen to compare with.'],
} as const;

/** A key with its name on it, one word to a line. */
export function MenuKey({ panel, id, ...key }: KeyPlace & { id: keyof typeof MENU_KEYS }) {
  const [name, help] = MENU_KEYS[id];
  const [first, second] = name.toUpperCase().split(/ |(?<=\/)/);
  return (
    <FaceKey {...key} name={name} help={help} onPress={panel.toggle(id)}>
      {first}
      {second && <br />}
      {second}
    </FaceKey>
  );
}
