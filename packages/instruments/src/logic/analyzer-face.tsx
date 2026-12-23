import { LOGIC_INPUTS, logicAnalyzer } from '@livebench/catalog';
import { formatQuantity } from '@livebench/ui';
import { LAMPS, zoomed } from '../scope/controls.tsx';
import { centredAt, Face, FaceKey } from '../shared/face.tsx';
import { Knob } from '../shared/knob.tsx';
import { displayOn, socketOn } from '../shared/layout.ts';
import { MenuKnob, NextPageKey, SoftKey, useMenus } from '../shared/menu.tsx';
import type { Instrument } from '../shared/use-instrument.ts';
import { Display } from './display.tsx';
import type { LogicMenu } from './menus.ts';
import { screenWidth } from './params.ts';
import { useAnalyzer } from './use-analyzer.ts';

const SIZE = { width: 1500, height: 800 };
/** Centre and size of the screen. */
const LCD = [520, 340, 900, 540] as const;
export const ANALYZER_DISPLAY = displayOn(SIZE, LCD);
const at = (terminal: string) => socketOn(logicAnalyzer, SIZE, terminal);
const COLUMNS = [1124, 1223, 1322, 1421] as const;
const PINS = [
  { id: 'ground', name: 'GND', color: '#14171a' },
  ...LOGIC_INPUTS.map(({ id, color }) => ({ id, name: id.toUpperCase(), color })),
];

const art = (
  <>
    <defs>
      <linearGradient id="logic-rubber" x2="1" y2="1">
        <stop offset="0" stopColor="#f59a3c" />
        <stop offset="0.5" stopColor="#e27a1c" />
        <stop offset="1" stopColor="#b5570c" />
      </linearGradient>
      <linearGradient id="logic-case" x2="1" y2="1">
        <stop offset="0" stopColor="#2a6b72" />
        <stop offset="0.5" stopColor="#1d525a" />
        <stop offset="1" stopColor="#133b42" />
      </linearGradient>
      <linearGradient id="logic-bezel" x2="1" y2="1">
        <stop offset="0" stopColor="#0b1517" />
        <stop offset="1" stopColor="#22393d" />
      </linearGradient>
    </defs>
    {/* A rubber boot around the case, thicker at the corners. */}
    <rect className="case" width="1500" height="800" rx="64" fill="url(#logic-rubber)" />
    <path
      d="M8 720V64Q8 8 64 8H1420"
      fill="none"
      stroke="#ffd09a"
      strokeWidth="5"
      strokeLinecap="round"
      opacity="0.75"
    />
    <path
      d="M250 6V20M280 6V20M310 6V20M1190 6V20M1220 6V20M1250 6V20M250 780V794M280 780V794M310 780V794M1190 780V794M1220 780V794M1250 780V794"
      stroke="#9b4a09"
      strokeWidth="9"
      strokeLinecap="round"
    />
    <path
      d="M88 24H1412L1476 88V712L1412 776H88L24 712V88Z"
      fill="url(#logic-case)"
      stroke="#8f4408"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <path
      d="M28 706V90L90 28H1408"
      fill="none"
      stroke="#8fc8cd"
      strokeWidth="2.5"
      opacity="0.6"
      strokeLinejoin="round"
    />
    <rect x="62" y="46" width="996" height="588" rx="22" fill="url(#logic-bezel)" />
    <path d="M82 632H1040Q1056 632 1056 614V70" fill="none" stroke="#5f9aa0" strokeWidth="2" />
    <text x="1078" y="82" className="start-text" fontSize="34">
      LOGIC ANALYZER
    </text>
    <text x="1078" y="108" className="start-text faint" fontSize="17">
      8 INPUTS · 1 MΩ · ±15 V
    </text>
    <g fontSize="16">
      <text x="1155" y="304">
        TIME/DIV
      </text>
      <text x="1375" y="304">
        POSITION
      </text>
      <text x="1155" y="478">
        LEVEL
      </text>
      <text x="1375" y="478">
        SELECT
      </text>
    </g>
    {/* The strip with the pins that the leads plug onto. */}
    <rect x="160" y="700" width="1180" height="78" rx="14" fill="#0d2a2f" />
    <path d="M166 770V714Q166 704 176 704H1330" fill="none" stroke="#051416" strokeWidth="5" />
    {PINS.map(({ id, name, color }) => {
      const { x, y } = at(id);
      return (
        <g key={id}>
          <rect x={x - 46} y="650" width="92" height="38" rx="8" fill={color} />
          <text
            x={x}
            y="676"
            fontSize="22"
            style={{ fill: id === 'ground' ? '#f1f2f4' : '#14171a' }}
          >
            {name}
          </text>
          <rect x={x - 21} y={y - 21} width="42" height="42" rx="5" fill="#070b0c" />
          <path
            d={`M${x - 21} ${y + 21}H${x + 21}V${y - 21}`}
            fill="none"
            stroke="#3f7178"
            strokeWidth="2"
          />
          <rect x={x - 7} y={y - 7} width="14" height="14" rx="2" fill="#d9b25a" />
          <path
            d={`M${x - 7} ${y + 6}V${y - 7}H${x + 6}`}
            fill="none"
            stroke="#ffeab0"
            strokeWidth="2"
          />
        </g>
      );
    })}
  </>
);

const MENU_KEYS: { id: LogicMenu; name: string; help: string }[] = [
  {
    id: 'inputs',
    name: 'Inputs',
    help: 'The voltage between high and low, and which inputs are shown.',
  },
  { id: 'trigger', name: 'Trigger', help: 'What the analyzer waits for before it draws.' },
];

/** An instrument of our own design, not a copy of a real one. */
export function LogicAnalyzer({ instrument }: { instrument: Instrument }) {
  const analyzer = useAnalyzer(instrument);
  const { params, screen, run, change, turn } = analyzer;
  const panel = useMenus(analyzer.menus, 'trigger');
  const { live, menu, open } = panel;
  const lamp = (color: string, lit: boolean) => (params.power && lit ? color : null);
  const zoomTime = (steps: number) =>
    turn('Set time per division', (current) => zoomed(current, steps, 10e-9, 10));
  const key = (column: 0 | 1 | 2 | 3, row: number) =>
    [COLUMNS[column], 158 + 72 * row, 88, 52] as const;
  const stopped = screen?.status === 'stopped';

  /** The first press switches it on and shows its menu, one while the menu is open switches it off. */
  const switchable = (id: 'decode' | 'number', param: 'decodeOn' | 'numberOn', name: string) =>
    live(() => {
      if (menu?.menu === id || !params[param])
        change(`Switch ${name}`, { [param]: !params[param] });
      open(id);
    });

  return (
    <Face label="Logic analyzer" className="lb-logic" {...SIZE} art={art}>
      <div className="lb-lcd-frame" style={centredAt(...LCD)}>
        <Display analyzer={analyzer} menu={menu} onMenu={panel.setMenu} onZoomTime={zoomTime} />
      </div>
      {[0, 1, 2, 3, 4].map((index) => (
        <SoftKey
          key={index}
          panel={panel}
          index={index}
          at={[1012, 154.4 + 99 * index, 66, 48]}
          look="light"
        >
          F{index + 1}
        </SoftKey>
      ))}
      <NextPageKey panel={panel} at={[1012, 606, 66, 34]} look="light">
        MORE
      </NextPageKey>

      <FaceKey
        at={key(0, 0)}
        look="light"
        name="Run/Stop"
        help="Freezes the picture. The circuit keeps running."
        lamp={lamp(stopped ? LAMPS.stop : LAMPS.run, true)}
        onPress={live(analyzer.runStop)}
      >
        RUN
        <br />
        STOP
      </FaceKey>
      <FaceKey
        at={key(1, 0)}
        look="light"
        name="Single"
        help="Waits for one trigger, draws it, and keeps it."
        lamp={lamp(LAMPS.ch2, run.armedAt !== null)}
        onPress={live(analyzer.single)}
      >
        SINGLE
      </FaceKey>
      <FaceKey
        at={key(2, 0)}
        look="light"
        name="Force"
        help="Draws once from this moment, even if the trigger never comes."
        onPress={live(analyzer.force)}
      >
        FORCE
      </FaceKey>
      <FaceKey
        at={key(3, 0)}
        look="light"
        name="Auto Set"
        help="Finds the logic level, the time base and a trigger that suit what is connected."
        onPress={live(() => void analyzer.findSignals())}
      >
        AUTO
        <br />
        SET
      </FaceKey>
      {MENU_KEYS.map(({ id, name, help }, index) => (
        <FaceKey
          key={id}
          at={key(index as 0 | 1, 1)}
          look="light"
          name={name}
          help={help}
          onPress={panel.toggle(id)}
        >
          {name.toUpperCase()}
        </FaceKey>
      ))}
      <FaceKey
        at={key(2, 1)}
        look="light"
        name="Decode"
        help="Reads the bytes on a serial line and writes them below the inputs. Press again to stop."
        lamp={lamp(LAMPS.generator, params.decodeOn)}
        onPress={switchable('decode', 'decodeOn', 'Decode')}
      >
        DECODE
      </FaceKey>
      <FaceKey
        at={key(3, 1)}
        look="light"
        name="Number"
        help="Reads several inputs together as one number, such as the count of a counter. Press again to stop."
        lamp={lamp(LAMPS.generator, params.numberOn)}
        onPress={switchable('number', 'numberOn', 'Number')}
      >
        NUMBER
      </FaceKey>

      <Knob
        at={[1155, 384, 130]}
        label="Time per division"
        description="Clockwise shows less time in more detail."
        value={`${formatQuantity(params.secondsPerDiv, 's')} per division, ${formatQuantity(screenWidth(params), 's')} on the screen`}
        onTurn={(steps) => live(() => zoomTime(-steps))()}
      />
      <Knob
        at={[1375, 384, 104]}
        label="Horizontal position"
        description="Moves the trigger point left or right."
        value={formatQuantity(params.timeOffset, 's')}
        push={{
          label: 'centre it',
          run: live(() => change('Centre trigger point', { timeOffset: 0 })),
        }}
        onTurn={(steps, fine) =>
          live(() =>
            turn('Set horizontal position', (current) => {
              const step = current.secondsPerDiv * (fine ? 0.02 : 0.1);
              return { timeOffset: Number((current.timeOffset - steps * step).toPrecision(10)) };
            }),
          )()
        }
      />
      <Knob
        at={[1155, 556, 104]}
        label="Logic level"
        description="Every voltage above it counts as high, and everything below as low."
        value={formatQuantity(params.logicLevel, 'V')}
        push={{
          label: 'back to 1.5 V',
          run: live(() => change('Set logic level', { logicLevel: 1.5 })),
        }}
        onTurn={(steps, fine) =>
          live(() =>
            turn('Set logic level', ({ logicLevel }) => {
              const next = logicLevel + steps * (fine ? 0.01 : 0.1);
              return { logicLevel: Number(Math.min(15, Math.max(-15, next)).toFixed(2)) };
            }),
          )()
        }
      />
      <MenuKnob panel={panel} at={[1375, 556, 104]} name="Select" />

      <FaceKey
        at={[1421, 676, 78, 44]}
        look="light"
        name="Cursors"
        help="Two lines you drag to measure the time between any two moments."
        lamp={lamp(LAMPS.white, params.cursors)}
        onPress={live(() => change('Switch cursors', { cursors: !params.cursors }))}
      >
        A | B
      </FaceKey>
      <FaceKey
        at={[92, 722, 58, 58]}
        look="round"
        name={params.power ? 'Switch off' : 'Switch on'}
        help="Power. Your settings are kept."
        lamp={params.power ? LAMPS.white : null}
        pressed={params.power}
        onPress={() => change('Switch analyzer', { power: !params.power })}
      >
        <svg viewBox="-10 -10 20 20" aria-hidden="true">
          <path d="M-4 -4.5A6 6 0 1 0 4 -4.5M0 -7V0" />
        </svg>
      </FaceKey>
      <FaceKey
        at={[1406, 734, 78, 34]}
        look="light"
        name="Default setup"
        help="Puts every setting back to where it was when new."
        onPress={live(analyzer.reset)}
      >
        RESET
      </FaceKey>
    </Face>
  );
}
