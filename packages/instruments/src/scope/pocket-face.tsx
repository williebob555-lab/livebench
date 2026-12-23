import { oscilloscope } from '@livebench/catalog';
import { formatQuantity, Tooltip } from '@livebench/ui';
import { type CSSProperties, useState } from 'react';
import { centredAt, Face, FaceKey } from '../shared/face.tsx';
import { displayOn, socketOn } from '../shared/layout.ts';
import { Bnc } from '../shared/sockets.tsx';
import type { Instrument } from '../shared/use-instrument.ts';
import { advise } from './advice.ts';
import {
  changeScale,
  LAMPS,
  moveLevel,
  movePosition,
  type Panel,
  PowerKey,
  usePanel,
} from './controls.tsx';
import type { ChannelParams } from './params.ts';
import { ScopeScreen } from './scope-screen.tsx';

const SIZE = { width: 1200, height: 760 };
/** Centre and size of the screen. */
const LCD = [435, 292, 740, 444] as const;
export const POCKET_DISPLAY = displayOn(SIZE, LCD);
const INPUT = socketOn(oscilloscope, SIZE, 'ch1', 'pocket');
const ROWS = [120, 236, 352, 468];

const screw = (x: number, y: number) => (
  <g key={`${x} ${y}`} transform={`translate(${x} ${y})`}>
    <circle r="17" fill="#0a3d3a" />
    <circle r="13" fill="#b9bdc2" />
    <path d="M-7 -7L7 7M7 -7L-7 7" stroke="#4b4e53" strokeWidth="4" strokeLinecap="round" />
    <path d="M-9 -8A12 12 0 0 1 5 -11" fill="none" stroke="#fff" strokeWidth="2.5" />
  </g>
);

const art = (
  <>
    <defs>
      <linearGradient id="pocket-case" x2="1" y2="1">
        <stop offset="0" stopColor="#2fa39a" />
        <stop offset="0.4" stopColor="#1d827b" />
        <stop offset="1" stopColor="#125a56" />
      </linearGradient>
      <linearGradient id="pocket-bezel" x2="1" y2="1">
        <stop offset="0" stopColor="#101113" />
        <stop offset="1" stopColor="#2e3034" />
      </linearGradient>
    </defs>
    <rect className="case" width="1200" height="760" rx="70" fill="url(#pocket-case)" />
    <rect
      x="5"
      y="5"
      width="1190"
      height="750"
      rx="65"
      fill="none"
      stroke="#7fd6ce"
      strokeWidth="3"
      opacity="0.45"
    />
    <rect x="42" y="42" width="786" height="500" rx="26" fill="url(#pocket-bezel)" />
    <rect x="858" y="42" width="300" height="500" rx="26" fill="#0f4a47" opacity="0.75" />
    {[screw(32, 32), screw(1168, 32), screw(32, 728), screw(1168, 728)]}
    <g fontSize="25">
      {['VOLTS', 'TIME', 'LEVEL', 'MOVE'].map((label, index) => (
        <text key={label} x="1008" y={(ROWS[index] ?? 0) + 9}>
          {label}
        </text>
      ))}
      <text x="1005" y="590" fontSize="22">
        INPUT 1 MΩ
      </text>
      <text x="350" y="600">
        COUPLING
      </text>
      <text x="136" y="600">
        RUN
      </text>
      <text x="575" y="600">
        POWER
      </text>
    </g>
    <Bnc at={INPUT} ring="#d9b91c" />
  </>
);

/** A pair of keys that go down and up. */
function Pair({ y, name, help, step }: PairProps) {
  return ([-1, 1] as const).map((direction) => (
    <FaceKey
      key={direction}
      at={[1008 + direction * 98, y, 70, 70]}
      look="round"
      name={`${name}: ${direction > 0 ? 'more' : 'less'}`}
      help={help}
      onPress={() => step(direction)}
    >
      {direction > 0 ? '+' : '−'}
    </FaceKey>
  ));
}

interface PairProps {
  y: number;
  name: string;
  help: string;
  step(direction: 1 | -1): void;
}

/** A hand-sized scope with one input and a screen so coarse that its pixels show. */
export function PocketScope({ instrument }: { instrument: Instrument }) {
  const panel = usePanel(instrument);
  const { scope, live } = panel;
  const { params, screen } = scope;
  const [r1 = 0, r2 = 0, r3 = 0, r4 = 0] = ROWS;
  return (
    <Face label="Pocket oscilloscope" className="lb-scope lb-pocket" {...SIZE} art={art}>
      <div className="lb-lcd-frame" style={centredAt(...LCD)}>
        <PocketScreen panel={panel} />
      </div>
      <Pair
        y={r1}
        name="Volts per division"
        help="How many volts one square is tall. Less makes the trace taller."
        step={(direction) => changeScale(panel, 'ch1', direction)}
      />
      <Pair
        y={r2}
        name="Time per division"
        help="How much time one square is wide. Less shows more detail."
        step={(direction) => params.power && panel.zoomTime(direction)}
      />
      <Pair
        y={r3}
        name="Trigger level"
        help="The voltage at which each drawing starts."
        step={(direction) => moveLevel(panel, 2 * direction)}
      />
      <Pair
        y={r4}
        name="Position"
        help="Moves the trace up or down."
        step={(direction) => movePosition(panel, 'ch1', 0.5 * direction)}
      />
      <FaceKey
        at={[136, 662, 84, 84]}
        look="round"
        name="Run/Stop"
        help="Freezes the picture. The circuit keeps running."
        lamp={panel.lamp(screen?.status === 'stopped' ? LAMPS.stop : LAMPS.run, true)}
        onPress={live(scope.runStop)}
      />
      <Coupling
        value={params.channels.ch1.coupling}
        onChange={(coupling) => scope.change('Set coupling', { ch1Coupling: coupling })}
      />
      <PowerKey panel={panel} at={[575, 662, 64, 64]} look="round" />
    </Face>
  );
}

const COUPLINGS: ChannelParams['coupling'][] = ['ac', 'dc', 'gnd'];

/** A slide switch with three positions. */
function Coupling({ value, onChange }: CouplingProps) {
  return (
    <Tooltip
      title={`Coupling: ${value.toUpperCase()}`}
      description="DC shows everything. AC removes the steady part. GND shows where 0 V is."
    >
      <div
        className="lb-slide"
        role="radiogroup"
        aria-label="Coupling"
        style={
          {
            ...centredAt(350, 662, 216, 72),
            '--slot': COUPLINGS.indexOf(value),
            '--slots': COUPLINGS.length,
          } as CSSProperties
        }
      >
        {COUPLINGS.map((option) => (
          // biome-ignore lint/a11y/useSemanticElements: a slide switch, drawn as one
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === value}
            onClick={() => onChange(option)}
          >
            {option.toUpperCase()}
          </button>
        ))}
      </div>
    </Tooltip>
  );
}

interface CouplingProps {
  value: ChannelParams['coupling'];
  onChange(value: ChannelParams['coupling']): void;
}

function PocketScreen({ panel }: { panel: Panel }) {
  const { scope, zoomTime } = panel;
  const { params, limits, run, screen, readScreen, setColumns, change, turn } = scope;
  const [asked, setAsked] = useState(false);
  if (!params.power) return <div className="lb-lcd" data-off="" />;
  const advice = advise(params, limits, run, screen);
  const { voltsPerDiv, coupling, probe } = params.channels.ch1;
  return (
    <div className="lb-lcd">
      <header className="lb-pocket-line">
        <b>{formatQuantity(voltsPerDiv, 'V')}</b>
        <b>{formatQuantity(params.secondsPerDiv, 's')}</b>
        <span>{coupling.toUpperCase()}</span>
        <span>{probe}X</span>
        <button type="button" data-tone={advice.tone} onClick={() => setAsked(!asked)}>
          ?
        </button>
      </header>
      <div className="lb-lcd-wave">
        <ScopeScreen
          params={params}
          readScreen={readScreen}
          pixels={300}
          highlight={null}
          onColumns={setColumns}
          onTurn={(label, changes) => turn(label, () => changes)}
          onZoomTime={zoomTime}
        />
        {(asked || advice.tone === 'problem') && (
          <p className="lb-lcd-advice" data-tone={advice.tone}>
            <span>{advice.text}</span>
            {advice.fix && (
              <button
                type="button"
                onClick={() => advice.fix && change(advice.fix.label, advice.fix.changes)}
              >
                {advice.fix.label}
              </button>
            )}
          </p>
        )}
      </div>
      <footer className="lb-pocket-line">
        <span>{screen ? STATUS[screen.status] : ''}</span>
        <span>
          {{ rising: 'Rising', falling: 'Falling', either: 'Any' }[params.triggerSlope]} edge at{' '}
          {formatQuantity(params.triggerLevel, 'V')}
        </span>
      </footer>
    </div>
  );
}

const STATUS = {
  armed: 'WAIT',
  triggered: 'TRIG',
  free: 'AUTO',
  roll: 'ROLL',
  stopped: 'HOLD',
} as const;
