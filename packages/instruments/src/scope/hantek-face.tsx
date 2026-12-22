import { formatQuantity } from '@livebench/ui';
import { type ReactNode, useState } from 'react';
import { centredAt, Face, FaceKey, type FaceKeyProps } from '../shared/face.tsx';
import { Knob } from '../shared/knob.tsx';
import { type Instrument, useInstrument } from '../shared/use-instrument.ts';
import { advise } from './advice.ts';
import { HANTEK_SIZE, hantekArt } from './hantek-art.tsx';
import { Lcd } from './lcd.tsx';
import type { MenuId } from './menus.ts';
import { type ChannelKey, channelIndex, type ScopeParams, screenWidth } from './params.ts';
import { middle, step125 } from './scales.ts';
import { adjustItem, type MenuState, menuPage, pressItem } from './side-menu.tsx';
import { useScope } from './use-scope.ts';

/** Colours of the lamps in the keys. */
const LAMPS = {
  ch1: '#ffb300',
  ch2: '#22e05a',
  math: '#ff5a4d',
  run: '#19e34b',
  stop: '#ff3b30',
  generator: '#4db8ff',
  white: '#f4fbff',
};

const FUNCTION_KEYS = [
  [911, 211],
  [909, 292],
  [907, 371],
  [905, 448],
  [905, 526],
] as const;

const twoLines = (first: string, second: string) => (
  <>
    {first}
    <br />
    {second}
  </>
);
const UNUSED_KEYS: Pick<FaceKeyProps, 'at' | 'name' | 'look' | 'children'>[] = [
  {
    at: [1178, 77, 63, 43],
    name: 'Save/Recall',
    look: 'dark',
    children: twoLines('SAVE/', 'RECALL'),
  },
  { at: [1178, 148, 63, 43], name: 'Utility', look: 'dark', children: 'UTILITY' },
  { at: [1281, 217, 42, 42], name: 'Save to USB', look: 'round' },
  { at: [1393, 217, 42, 42], name: 'Decode', look: 'round' },
  {
    at: [1529, 389, 63, 43],
    name: 'Force Trig',
    look: 'dark',
    children: twoLines('FORCE', 'TRIG'),
  },
];

/** A working model of the Hantek DSO2D15's front panel. */
export function HantekFace({ partId }: { partId: string }) {
  const instrument = useInstrument(partId);
  return instrument && <Hantek key={partId} instrument={instrument} />;
}

function Hantek({ instrument }: { instrument: Instrument }) {
  const scope = useScope(instrument);
  const { params, limits, run, screen, change, turn } = scope;
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [lastMenu, setLastMenu] = useState<MenuId>('ch1');
  const [explains, setExplains] = useState(false);

  const { power } = params;
  /** Without power, keys and knobs do nothing. */
  const live = (action: () => void) => () => {
    if (power) action();
  };
  const lamp = (color: string, lit: boolean) => (power && lit ? color : null);

  const open = (id: MenuId) => {
    setMenu({ menu: id, page: 0, focus: null });
    setLastMenu(id);
  };
  const toggleMenu = (id: MenuId) => live(() => (menu?.menu === id ? setMenu(null) : open(id)));
  /** First press shows a hidden trace, the next opens its menu, and one more hides it. */
  const pressChannel = (id: ChannelKey) =>
    live(() => {
      if (!params.channels[id].on) change(`Show ${id.toUpperCase()}`, { [`${id}On`]: true });
      else if (menu?.menu === id) change(`Hide ${id.toUpperCase()}`, { [`${id}On`]: false });
      open(id);
    });

  const page = menu && menuPage(menu, scope);
  const focused = page?.items.find(({ id }) => id === menu?.focus);
  const zoomTime = (steps: number) =>
    turn('Set time per division', (current) => {
      const secondsPerDiv = step125(current.secondsPerDiv, steps, limits.minSecondsPerDiv, 100);
      // Keeps the trigger point where it is on the screen.
      const timeOffset = (current.timeOffset * secondsPerDiv) / current.secondsPerDiv;
      return { secondsPerDiv, timeOffset: Number(timeOffset.toPrecision(10)) };
    });

  const advice = advise(params, run, screen);
  const stopped = screen?.status === 'stopped';

  return (
    <Face
      label="Hantek DSO2D15 oscilloscope"
      className="lb-hantek"
      {...HANTEK_SIZE}
      art={hantekArt}
    >
      <div className="lb-hantek-lcd" style={centredAt(451, 360, 770, 430)}>
        <Lcd
          scope={scope}
          advice={explains || advice.tone !== 'fine' ? advice : null}
          menu={menu}
          onMenu={setMenu}
          onZoomTime={zoomTime}
        />
      </div>

      <FaceKey
        at={[126, 671, 42, 42]}
        look="round"
        name={power ? 'Switch off' : 'Switch on'}
        help="Power. Your settings are kept."
        lamp={power ? LAMPS.white : null}
        pressed={power}
        onPress={() => change('Switch scope', { power: !power })}
      >
        <svg viewBox="-10 -10 20 20" aria-hidden="true">
          <path d="M-4 -4.5A6 6 0 1 0 4 -4.5M0 -7V0" />
        </svg>
      </FaceKey>

      <FaceKey
        at={[912, 137, 50, 50]}
        look="oval"
        name="Menu on/off"
        help="Shows or hides the menu at the right of the screen."
        onPress={live(() => (menu ? setMenu(null) : open(lastMenu)))}
      >
        F0
      </FaceKey>
      {FUNCTION_KEYS.map(([x, y], index) => {
        const item = page?.items[index];
        return (
          <FaceKey
            key={y}
            at={[x, y, 68, 52]}
            look="oval"
            name={item ? `F${index + 1}: ${item.label}` : `F${index + 1}`}
            help={item?.help ?? 'Picks the menu entry beside it.'}
            onPress={live(() => {
              if (menu && item) setMenu(pressItem(item, menu, scope));
            })}
          >
            F{index + 1}
          </FaceKey>
        );
      })}
      <FaceKey
        at={[905, 597, 50, 50]}
        look="oval"
        name="Next page"
        help="Turns the page of a menu that has more than five entries."
        onPress={live(() => {
          if (menu && page) setMenu({ ...menu, page: (page.page + 1) % page.pages, focus: null });
        })}
      >
        F6
      </FaceKey>

      <Knob
        at={[1062, 119, 56]}
        label={focused ? focused.label : 'V0'}
        description="Changes the menu entry that is picked with a function key."
        value={focused ? 'picked' : 'nothing picked'}
        push={{ label: 'finish', run: () => menu && setMenu({ ...menu, focus: null }) }}
        onTurn={(steps, fine) => power && focused && adjustItem(focused, steps, fine, scope)}
      />
      <MenuKey
        at={[1267, 77]}
        name="Measure"
        onPress={toggleMenu('measure')}
        help="Choose up to four values to read from the traces."
      />
      <MenuKey
        at={[1355, 77]}
        name="Acquire"
        onPress={toggleMenu('acquire')}
        help="How the signal is turned into samples: averaging against noise, catching spikes, and memory."
      />
      <MenuKey
        at={[1267, 148]}
        name="Cursor"
        onPress={toggleMenu('cursor')}
        help="Two lines you drag to measure times or voltages by hand."
      />
      <MenuKey
        at={[1355, 148]}
        name="Display"
        onPress={toggleMenu('display')}
        help="How long earlier traces keep glowing."
      />

      <FaceKey
        at={[1449, 78, 64, 43]}
        look="light"
        name="Auto Set"
        help="Finds the signal and chooses settings that show it well."
        onPress={live(scope.findSignal)}
      >
        AUTO
        <br />
        SET
      </FaceKey>
      <FaceKey
        at={[1449, 148, 64, 43]}
        look="light"
        name="Single"
        help="Waits for one trigger, draws it, and keeps it."
        lamp={lamp(LAMPS.ch2, run.armedAt !== null)}
        onPress={live(scope.single)}
      >
        SINGLE
        <br />
        SEQ
      </FaceKey>
      <FaceKey
        at={[1532, 117, 66, 47]}
        look="light"
        name="Run/Stop"
        help="Freezes the picture. The circuit keeps running."
        lamp={lamp(stopped ? LAMPS.stop : LAMPS.run, true)}
        onPress={live(scope.runStop)}
      >
        RUN
        <br />
        STOP
      </FaceKey>
      <FaceKey
        at={[1051, 217, 42, 42]}
        look="round"
        name="Default Setup"
        help="Puts every setting back to where it was when new."
        onPress={live(scope.reset)}
      />
      <FaceKey
        at={[1166, 217, 42, 42]}
        look="round"
        name="Help"
        help="Keeps a line on the screen that says in plain words what the scope is doing."
        pressed={explains}
        onPress={live(() => setExplains(!explains))}
      />

      {(['ch1', 'ch2'] as const).map((id) => {
        const { voltsPerDiv, position, probe, on } = params.channels[id];
        const name = id.toUpperCase();
        const x = id === 'ch1' ? 1048 : 1219;
        if (channelIndex(id) >= limits.channels) return null;
        return (
          <div key={id}>
            <Knob
              at={[x, 330, 72]}
              label={`${name} position`}
              description="Moves the trace up or down."
              value={`${position} div`}
              push={{
                label: 'centre it',
                run: live(() => change(`Centre ${name}`, { [`${id}Position`]: 0 })),
              }}
              onTurn={(steps, fine) =>
                power &&
                turn(`Move ${name}`, ({ channels }) => ({
                  [`${id}Position`]: limit(channels[id].position + steps * (fine ? 0.02 : 0.1), 8),
                }))
              }
            />
            <FaceKey
              at={[id === 'ch1' ? 1044 : 1217, 411, 64, 43]}
              look="light"
              name={`${name} Menu`}
              help={`Shows ${name} and opens its menu. Press again to hide it.`}
              lamp={lamp(LAMPS[id], on)}
              onPress={pressChannel(id)}
            >
              {name}
              <br />
              MENU
            </FaceKey>
            <Knob
              at={[x, 522, 98]}
              label={`${name} volts per division`}
              description="Clockwise makes the trace taller."
              value={`${formatQuantity(voltsPerDiv, 'V')} per division`}
              onTurn={(steps) =>
                power &&
                turn(`Set ${name} volts per division`, ({ channels }) => ({
                  [`${id}VoltsPerDiv`]: step125(
                    channels[id].voltsPerDiv,
                    -steps,
                    limits.minVoltsPerDiv * probe,
                    limits.maxVoltsPerDiv * probe,
                  ),
                }))
              }
            />
          </div>
        );
      })}
      <FaceKey
        at={[1131, 411, 64, 43]}
        look="light"
        name="Math Menu"
        help="Calculates a trace from both channels, or shows a spectrum: which tones a signal contains."
        lamp={lamp(LAMPS.math, params.math !== 'off')}
        onPress={toggleMenu('math')}
      >
        MATH
        <br />
        MENU
      </FaceKey>

      <Knob
        at={[1391, 330, 72]}
        label="Horizontal position"
        description="Moves the trigger point left or right."
        value={formatQuantity(params.timeOffset, 's')}
        push={{
          label: 'centre it',
          run: live(() => change('Centre trigger point', { timeOffset: 0 })),
        }}
        onTurn={(steps, fine) =>
          power &&
          turn('Set horizontal position', (current) => {
            const step = current.secondsPerDiv * (fine ? 0.02 : 0.1);
            return { timeOffset: Number((current.timeOffset - steps * step).toPrecision(10)) };
          })
        }
      />
      <MenuKey
        at={[1389, 416]}
        name="Horiz Menu"
        onPress={toggleMenu('horizontal')}
        help="Type exact times."
      />
      <Knob
        at={[1391, 522, 98]}
        label="Time per division"
        description="Clockwise shows less time in more detail."
        value={`${formatQuantity(params.secondsPerDiv, 's')} per division, ${formatQuantity(screenWidth(params), 's')} on the screen`}
        onTurn={(steps) => power && zoomTime(-steps)}
      />

      <Knob
        at={[1526, 236, 66]}
        label="Trigger level"
        description="The voltage at which each drawing starts."
        value={formatQuantity(params.triggerLevel, 'V')}
        push={{
          label: 'set it to the middle of the signal',
          run: live(() => {
            const m = screen?.measurements[channelIndex(params.triggerSource)];
            if (m) change('Set trigger level to 50%', { triggerLevel: middle(m.min, m.max) });
          }),
        }}
        onTurn={(steps, fine) =>
          power &&
          turn('Set trigger level', (current) => ({
            triggerLevel: levelAfter(current, steps, fine),
          }))
        }
      />
      <MenuKey
        at={[1529, 324]}
        name="Trig Menu"
        onPress={toggleMenu('trigger')}
        help="What the scope waits for before it draws."
      />

      {UNUSED_KEYS.map(({ name, ...key }) => (
        <FaceKey key={name} name={name} help="Not simulated yet." onPress={() => {}} {...key} />
      ))}

      {limits.generator && (
        <FaceKey
          at={[1517, 456, 66, 45]}
          look="light"
          name="Wave Gen"
          help="Switches the test signal at GEN OUT on or off, and opens its settings."
          lamp={lamp(LAMPS.generator, params.generatorOn)}
          onPress={live(() => {
            if (menu?.menu === 'generator' || !params.generatorOn) {
              change('Switch generator', { generatorOn: !params.generatorOn });
            }
            open('generator');
          })}
        >
          WAVE
          <br />
          GEN
        </FaceKey>
      )}
      {limits.generator && (
        <FaceKey
          at={[1513, 519, 44, 44]}
          look="round"
          name="Burst"
          help="Sends one burst when the generator is in burst mode and its source is manual. Otherwise it sets that up."
          onPress={live(() => {
            const { generatorMode, burstSource, generatorOn } = params;
            if (generatorOn && generatorMode === 'burst' && burstSource === 'manual') {
              turn('Send a burst', (current) => ({ burstCount: current.burstCount + 1 }));
            } else {
              change('Set up bursts', {
                generatorOn: true,
                generatorMode: 'burst',
                burstSource: 'manual',
              });
              open('generator');
            }
          })}
        />
      )}
    </Face>
  );
}

interface MenuKeyProps {
  at: readonly [x: number, y: number];
  name: string;
  help: string;
  onPress(): void;
}

function MenuKey({ at: [x, y], name, help, onPress }: MenuKeyProps) {
  const lines: ReactNode[] = name.toUpperCase().split(' ');
  return (
    <FaceKey at={[x, y, 63, 43]} look="dark" name={name} help={help} onPress={onPress}>
      {lines[0]}
      {lines[1] && <br />}
      {lines[1]}
    </FaceKey>
  );
}

function levelAfter(p: ScopeParams, steps: number, fine: boolean): number {
  const step = p.channels[p.triggerSource].voltsPerDiv * (fine ? 0.01 : 0.05);
  return Number((p.triggerLevel + steps * step).toPrecision(6));
}

const limit = (value: number, size: number) =>
  Number(Math.min(size, Math.max(-size, value)).toFixed(3));
