import { oscilloscope, readWave, type ScopeLimits, WAVE_POINTS } from '@livebench/catalog';
import type { ScopeScreen as Screen } from '@livebench/protocol';
import { formatQuantity, Tooltip } from '@livebench/ui';
import { useState } from 'react';
import { type MenuState, SideMenu } from '../shared/menu.tsx';
import type { Advice } from './advice.ts';
import { DrawingPad } from './drawing-pad.tsx';
import type { MenuId } from './menus.ts';
import { TRACE_TOKENS } from './overlay.ts';
import {
  CHANNELS,
  type ChannelKey,
  channelIndex,
  memoryDepth,
  type ScopeParams,
  sampleRate,
} from './params.ts';
import { READOUTS, steady } from './readouts.ts';
import { ScopeScreen } from './scope-screen.tsx';
import type { Scope } from './use-scope.ts';

interface LcdProps {
  scope: Scope;
  /** The maker's name in the corner. */
  brand?: string;
  /** Null while nothing needs saying. */
  advice: Advice | null;
  menu: MenuState<MenuId> | null;
  onMenu(menu: MenuState<MenuId>): void;
  onZoomTime(steps: number): void;
}

/** The scope's 800 by 480 display. Sizes in its styles are pixels of the real one. */
export function Lcd({ scope, brand, advice, menu, onMenu, onZoomTime }: LcdProps) {
  const { params, limits, screen, readScreen, setColumns, change, turn } = scope;
  const [pointedAt, setPointedAt] = useState<number | null>(null);
  if (!params.power) return <div className="lb-lcd" data-off="" />;
  return (
    <div className="lb-lcd" ref={scope.lcd}>
      <StatusBar scope={scope} brand={brand} />
      <div className="lb-lcd-wave">
        <ScopeScreen
          params={params}
          readScreen={readScreen}
          kept={scope.kept}
          mask={scope.mask}
          highlight={params.measurements.find(({ slot }) => slot === pointedAt) ?? null}
          onColumns={setColumns}
          onTurn={(label, changes) => turn(label, () => changes)}
          onZoomTime={onZoomTime}
        />
        {advice && (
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
        {params.cursors !== 'off' && params.math !== 'fft' && <CursorReading params={params} />}
        {scope.mask && screen && <TestResult {...screen.mask} />}
        <Readings params={params} screen={screen} onPoint={setPointedAt} />
      </div>
      {scope.drawing && <DrawingPad scope={scope} onClose={() => scope.setDrawing(false)} />}
      <Cards params={params} limits={limits} />
      {scope.info && <Info limits={limits} />}
      {menu && <SideMenu menus={scope.menus} state={menu} onChange={onMenu} />}
    </div>
  );
}

function TestResult({ tested, failed }: Screen['mask']) {
  return (
    <Tooltip
      title="Pass/Fail"
      description="Sweeps that stayed between the limits, and sweeps that did not. Faster than 2000 per second, some are skipped."
      side="top"
    >
      <p className="lb-lcd-test" data-failed={failed > 0 || undefined}>
        <span>Pass {tested - failed}</span>
        <span>Fail {failed}</span>
      </p>
    </Tooltip>
  );
}

/** What this scope can do, as its menu tells it. */
function Info({ limits }: { limits: ScopeLimits }) {
  const { bandwidth, sampleRate, memory, bits, minSecondsPerDiv, minVoltsPerDiv, generator } =
    limits;
  const rows = [
    ['Bandwidth', formatQuantity(bandwidth, 'Hz'), 'A sine at this frequency reads 30\u202f% low.'],
    ['Sample rate', formatQuantity(sampleRate, 'Sa/s'), 'With one channel. Two channels share it.'],
    ['Memory', formatQuantity(memory, 'pt'), 'Samples in one sweep.'],
    ['Resolution', `${bits} bit`, `${2 ** bits} steps from bottom to top.`],
    ['Fastest sweep', `${formatQuantity(minSecondsPerDiv, 's')}/div`, ''],
    ['Most sensitive', `${formatQuantity(minVoltsPerDiv, 'V')}/div`, 'With a 1X probe.'],
    ...(generator
      ? [
          [
            'Generator',
            `up to ${formatQuantity(generator.maxFrequency, 'Hz')}, ${formatQuantity(generator.maxAmplitude, 'V')}pp`,
            '',
          ],
        ]
      : []),
  ];
  return (
    <dl className="lb-lcd-info">
      {rows.map(([name, value, meaning]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
          <dd>{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

const STATUS_WORDS = {
  armed: ['READY', 'Waiting for a trigger.'],
  triggered: ['TD', 'Triggered: each drawing starts at a trigger.'],
  free: ['AUTO', 'Drawing without a trigger.'],
  roll: ['ROLL', 'The trace scrolls from right to left.'],
  stopped: ['STOP', 'The picture is frozen.'],
} as const;

function StatusBar({ scope, brand }: { scope: Scope; brand: string | undefined }) {
  const { params, limits, screen } = scope;
  const [word, help] = screen ? STATUS_WORDS[screen.status] : ['–', 'Waiting for the simulation.'];
  return (
    <header className="lb-lcd-status">
      {brand && <strong>{brand}</strong>}
      <Tooltip title={word} description={help}>
        <em data-status={screen?.status}>{word}</em>
      </Tooltip>
      <Tooltip title="Time per division" description="How much time one square is wide.">
        <span>
          <i>H</i> {formatQuantity(params.secondsPerDiv, 's')}
        </span>
      </Tooltip>
      <Tooltip
        title="Sample rate and memory"
        description="How often the scope measures the voltage, and how many samples one sweep has. More memory, in the Acquire menu, allows a higher rate."
      >
        <span>
          {formatQuantity(sampleRate(params, limits), 'Sa/s', 3)}{' '}
          <small>{formatQuantity(memoryDepth(params, limits), 'pt')}</small>
        </span>
      </Tooltip>
      <AcquisitionState params={params} screen={screen} />
      <Tooltip title="Delay" description="Time from the trigger to the middle of the screen.">
        <span>
          <i>D</i> {formatQuantity(params.timeOffset, 's')}
        </span>
      </Tooltip>
      <Tooltip
        title="Trigger"
        description={
          params.triggerType === 'pattern'
            ? 'What CH1 and CH2 have to be at the same moment: high, low, or X for either.'
            : params.triggerType === 'serial'
              ? 'Each drawing starts when Decode finds what the Trigger menu says.'
              : 'The voltage at which each drawing starts.'
        }
      >
        <span>
          <i>T</i>{' '}
          {params.triggerType === 'pattern' ? (
            CHANNELS.map((key) => (
              <b key={key} data-tint={TRACE_TOKENS[channelIndex(key)]}>
                {PATTERN_SIGNS[params.channels[key].pattern]}
              </b>
            ))
          ) : (
            <b data-tint={TRACE_TOKENS[channelIndex(params.triggerSource)]}>
              {TRIGGER_SIGNS[params.triggerType] ?? SLOPE_SIGNS[params.triggerSlope]}
              {params.triggerType !== 'serial' && ` ${formatQuantity(params.triggerLevel, 'V')}`}
            </b>
          )}
        </span>
      </Tooltip>
    </header>
  );
}

/** Says so when the trace is more than plain samples. */
function AcquisitionState({ params, screen }: { params: ScopeParams; screen: Screen | null }) {
  if (params.acquireMode === 'normal') return null;
  const [word, help] = {
    average: [
      `Avg ${screen?.averaged ?? 0}/${params.averages}`,
      'Sweeps in the average so far. The rest have not happened yet.',
    ],
    peak: ['Peak', 'The highest and lowest value in every column are drawn.'],
    highResolution: ['HR', 'Every sample is the average of many readings.'],
  }[params.acquireMode] as [string, string];
  return (
    <Tooltip title={word} description={help}>
      <span>{word}</span>
    </Tooltip>
  );
}

const SLOPE_SIGNS = { rising: '↗', falling: '↘', either: '↕' };
const PATTERN_SIGNS = { high: 'H', low: 'L', x: 'X' };
const TRIGGER_SIGNS: Partial<Record<ScopeParams['triggerType'], string>> = {
  pulse: 'Pulse',
  transition: 'Slope',
  timeout: 'Over',
  window: 'Win',
  interval: 'Intv',
  runt: 'Runt',
  video: 'Video',
  serial: 'Serial',
};

/** The channel and generator settings along the bottom. */
function Cards({ params, limits }: { params: ScopeParams; limits: ScopeLimits }) {
  const shape = GENERATOR_SHAPES[params.generatorShape] ?? drawnShape(params.generatorWave);
  return (
    <footer className="lb-lcd-cards">
      {CHANNELS.map((key) => (
        <ChannelCard key={key} id={key} params={params} />
      ))}
      {limits.generator && (
        <Tooltip
          title="Signal generator"
          description="The waveform at GEN OUT, its frequency, height and offset."
          side="top"
        >
          <div data-card="generator" data-on={params.generatorOn || undefined}>
            <strong>G</strong>
            <svg viewBox="0 0 40 14" aria-hidden="true">
              <path d={shape} />
            </svg>
            <span>{formatQuantity(params.generatorFrequency, 'Hz')}</span>
            <span>{formatQuantity(params.generatorAmplitude, 'V')}pp</span>
            <span>
              {params.generatorMode === 'continuous'
                ? formatQuantity(params.generatorOffset, 'V')
                : MODE_WORDS[params.generatorMode]}
            </span>
          </div>
        </Tooltip>
      )}
      {params.math !== 'off' && params.math !== 'fft' && (
        <div data-card="math">
          M {formatQuantity(params.mathVoltsPerDiv, params.math === 'multiply' ? 'V²' : 'V')}
        </div>
      )}
    </footer>
  );
}

const MODE_WORDS = { am: 'AM', fm: 'FM', burst: 'Burst' };

const drawnShape = (wave: string) =>
  `M${readWave(wave)
    .map((y, i) => `${2 + (i * 36) / WAVE_POINTS} ${7 - 5 * y}`)
    .join('L')}`;

const GENERATOR_SHAPES: Record<string, string> = {
  sine: 'M2 7C7 -3 15 -3 20 7S33 17 38 7',
  square: 'M2 12V2H20V12H38V2',
  triangle: 'M2 7L11 2L29 12L38 7',
  ramp: 'M2 12L20 2V12L38 2',
  exponential: 'M2 12C5 4 9 2 20 2C23 10 27 12 38 12',
  noise: 'M2 7L5 3L8 11L11 5L14 9L17 1L20 12L23 6L26 9L29 2L32 11L35 5L38 8',
  dc: 'M2 7H38',
};

function ChannelCard({ id, params }: { id: ChannelKey; params: ScopeParams }) {
  const { on, voltsPerDiv, coupling, probe, invert } = params.channels[id];
  return (
    <Tooltip
      title={`${id.toUpperCase()} settings`}
      description={`${coupling.toUpperCase()} coupling, ${probe}X probe${invert ? ', inverted' : ''}. One square is ${formatQuantity(voltsPerDiv, 'V')} tall.`}
      side="top"
    >
      <div data-card="" data-on={on || undefined} data-tint={TRACE_TOKENS[channelIndex(id)]}>
        <strong>{id.slice(2)}</strong>
        <span>
          {coupling.toUpperCase()}
          {invert && ' ↓'}
          {probe !== 10 && <small> {probe}X</small>}
        </span>
        <b>{formatQuantity(voltsPerDiv, 'V')}</b>
      </div>
    </Tooltip>
  );
}

interface ReadingsProps {
  params: ScopeParams;
  screen: Screen | null;
  onPoint(slot: number | null): void;
}

/** Measured values, over the bottom of the traces. */
function Readings({ params, screen, onPoint }: ReadingsProps) {
  if (params.math === 'fft') {
    return (
      <div className="lb-lcd-readings">
        <SpectrumReadings distortion={screen?.spectrum?.distortion ?? null} />
      </div>
    );
  }
  const options = oscilloscope.params.find(({ id }) => id === 'measure1');
  const name = (type: string) =>
    (options?.kind === 'choice' && options.options.find(({ value }) => value === type)?.label) ||
    type;
  return (
    <div className="lb-lcd-readings">
      {params.measurements.map(({ slot, type, source }) => {
        const m = screen?.measurements[channelIndex(source)];
        const readout = READOUTS[type];
        return (
          <Tooltip key={slot} title={name(type)} description={readout?.help} side="top">
            <button
              type="button"
              data-tint={TRACE_TOKENS[channelIndex(source)]}
              onPointerEnter={() => onPoint(slot)}
              onPointerLeave={() => onPoint(null)}
              onFocus={() => onPoint(slot)}
              onBlur={() => onPoint(null)}
            >
              {name(type)}={m && screen && readout ? readout.text(m, screen) : '–'}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

type Distortion = NonNullable<Screen['spectrum']>['distortion'];

function SpectrumReadings({ distortion }: { distortion: Distortion }) {
  if (!distortion) return <span>No single tone stands out.</span>;
  const percent = (value: number) => `${(100 * value).toPrecision(3)}\u202f%`;
  const entries = [
    ['Tone', steady(distortion.fundamental, 'Hz', 5), 'The strongest frequency in the signal.'],
    ['Level', steady(distortion.level, 'V'), 'RMS voltage of that tone alone.'],
    [
      'THD',
      percent(distortion.thd),
      'Total harmonic distortion: how much the circuit adds at multiples of the tone. Under 0.1 % is hard to hear.',
    ],
    [
      'THD+N',
      percent(distortion.thdPlusNoise),
      'Everything that is not the tone, including noise and hum.',
    ],
  ] as const;
  return entries.map(([label, value, help]) => (
    <Tooltip key={label} title={label} description={help} side="top">
      <button type="button" data-tint="channel-3">
        {label}={value}
      </button>
    </Tooltip>
  ));
}

function CursorReading({ params }: { params: ScopeParams }) {
  const distance = Math.abs(params.cursorB - params.cursorA);
  if (params.cursors === 'time') {
    const time = distance * params.secondsPerDiv;
    return (
      <p className="lb-lcd-cursors">
        ΔT={formatQuantity(time, 's', 4)}
        <br />
        1/ΔT={formatQuantity(1 / time, 'Hz', 4)}
      </p>
    );
  }
  const { voltsPerDiv } = params.channels[params.triggerSource];
  return (
    <p className="lb-lcd-cursors" data-tint={TRACE_TOKENS[channelIndex(params.triggerSource)]}>
      ΔV={formatQuantity(distance * voltsPerDiv, 'V', 4)}
    </p>
  );
}
