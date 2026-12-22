import { defaultParams, oscilloscope, type ParamValue } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import type { Frame, ScopeScreen as Screen } from '@livebench/protocol';
import { Button, formatQuantity, Observable, Tooltip, useObservable } from '@livebench/ui';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';
import { averagesRequest } from '../shared/averages.ts';
import { InstrumentFrame } from '../shared/instrument-frame.tsx';
import { Knob } from '../shared/knob.tsx';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useReading } from '../shared/use-instrument.ts';
import { advise } from './advice.ts';
import { autoset } from './autoset.ts';
import { MENU_TITLES, type MenuId, menuItems, SOFTKEYS } from './menus.ts';
import { TRACE_TOKENS } from './overlay.ts';
import {
  CHANNELS,
  type ChannelKey,
  channelIndex,
  type RunState,
  readScope,
  type ScopeParams,
  scopeRequest,
  screenWidth,
} from './params.ts';
import { READOUTS, steady } from './readouts.ts';
import { logPosition, middle, step125 } from './scales.ts';
import { ScopeScreen } from './scope-screen.tsx';
import { SoftMenu } from './soft-menu.tsx';

/** Run state survives closing the panel, but not the app. */
const runStates = new Map<string, Observable<RunState>>();
const RUNNING: RunState = { stoppedAt: null, armedAt: null };

function runState(partId: string): Observable<RunState> {
  let state = runStates.get(partId);
  if (!state) {
    state = new Observable(RUNNING);
    runStates.set(partId, state);
  }
  return state;
}

/** Long enough to find the rhythm of anything from 5 Hz up. */
const AUTOSET_WINDOW = 0.5;

export function ScopePanel() {
  return (
    <InstrumentFrame definition={oscilloscope}>
      {(instrument) => <Scope key={instrument.part.id} instrument={instrument} />}
    </InstrumentFrame>
  );
}

function Scope({ instrument }: { instrument: Instrument }) {
  const { part, set, turn } = instrument;
  const { core, notify } = useBench();
  const feed = ScopeFeed.of(core);
  const key = `scope:${part.id}:${useId()}`;
  const params = useMemo(() => readScope(part), [part]);
  const run = runState(part.id);
  const running = useObservable(run);
  const [columns, setColumns] = useState(0);
  const [menu, setMenu] = useState<MenuId | null>('ch1');
  const [pointedAt, setPointedAt] = useState<number | null>(null);

  useEffect(() => {
    if (columns > 0) feed.set(key, scopeRequest(part.id, params, running, columns));
  }, [feed, key, part.id, params, running, columns]);
  useEffect(() => () => feed.set(key, null), [feed, key]);

  const readScreen = (frame: Frame | null) => feed.screen(key, frame);
  const screen = useReading(readScreen);

  const change = (label: string, changes: Record<string, ParamValue>) => set(label, changes);
  const now = () => core.frame.get()?.time ?? 0;

  const findSignal = async () => {
    const probe = `${key}:autoset`;
    const { inputs, channels } = scopeRequest(part.id, params, RUNNING, 1);
    const gains = channels.map(({ gain }) => gain);
    feed.set(probe, averagesRequest(inputs, gains, AUTOSET_WINDOW));
    const answer = await nextScreen(feed, core.frame, probe);
    feed.set(probe, null);
    const changes = answer && autoset(params, answer.measurements);
    if (changes) {
      run.set(RUNNING);
      set('Auto set', changes);
    } else {
      notify({
        tone: 'info',
        title: 'Auto set found no signal',
        detail: 'Connect a probe tip to a point in the circuit, and let the simulation run.',
      });
    }
  };

  const advice = advise(params, running, screen);
  const toggleMenu = (id: MenuId) => setMenu(menu === id ? null : id);
  /** First press shows a hidden trace, the next opens its menu, and one more hides it. */
  const pressChannel = (id: ChannelKey) => {
    if (!params.channels[id].on) change(`Show ${id.toUpperCase()}`, { [`${id}On`]: true });
    else if (menu === id) change(`Hide ${id.toUpperCase()}`, { [`${id}On`]: false });
    setMenu(id);
  };
  const stopped = screen?.status === 'stopped';

  return (
    <div className="lb-scope">
      <div className="lb-scope-display" data-theme="dark">
        <StatusBar params={params} screen={screen} />
        <ScopeScreen
          params={params}
          readScreen={readScreen}
          highlight={params.measurements.find(({ slot }) => slot === pointedAt) ?? null}
          onColumns={setColumns}
          onTurn={(label, changes) => turn(label, () => changes)}
          onZoomTime={(steps) => turn('Set time per division', () => scaleTime(params, steps))}
        />
        {menu && (
          <SoftMenu
            key={menu}
            title={MENU_TITLES[menu]}
            items={menuItems(menu, params)}
            softkeys={SOFTKEYS}
            values={{ ...defaultParams(oscilloscope), ...part.params }}
            onChange={(label, id, value) => change(label, { [id]: value })}
          />
        )}
        <Readings params={params} screen={screen} onPoint={setPointedAt} />
      </div>

      <p className="lb-instrument-advice" data-tone={advice.tone}>
        <span>{advice.text}</span>
        {advice.fix && (
          <Button onClick={() => advice.fix && change(advice.fix.label, advice.fix.changes)}>
            {advice.fix.label}
          </Button>
        )}
      </p>

      <div className="lb-scope-controls">
        <Group title="Menus" area="menus">
          <div className="lb-key-grid">
            <Key
              active={menu === 'measure'}
              onPress={() => toggleMenu('measure')}
              help="Choose up to four values to read from the traces."
            >
              Measure
            </Key>
            <Key
              active={menu === 'cursor'}
              onPress={() => toggleMenu('cursor')}
              help="Two lines you drag to measure times or voltages by hand."
            >
              Cursor
            </Key>
            <Key
              active={menu === 'display'}
              onPress={() => toggleMenu('display')}
              help="How long earlier traces keep glowing."
            >
              Display
            </Key>
            <Key
              active={menu === 'generator'}
              lit={params.generatorOn}
              onPress={() => {
                if (menu === 'generator' || !params.generatorOn) {
                  change('Switch generator', { generatorOn: !params.generatorOn });
                }
                setMenu('generator');
              }}
              help="Switches the test signal at GEN OUT on or off, and opens its settings."
            >
              Wave Gen
            </Key>
          </div>
          <div className="lb-key-grid">
            <Key
              state={stopped ? 'stop' : 'run'}
              onPress={() => run.set(stopped ? RUNNING : { ...RUNNING, stoppedAt: now() })}
              help="Freezes the picture. The circuit keeps running."
            >
              Run/Stop
            </Key>
            <Key
              lit={running.armedAt !== null}
              onPress={() => run.set({ stoppedAt: null, armedAt: now() })}
              help="Waits for one trigger, draws it, and keeps it."
            >
              Single
            </Key>
            <Key
              onPress={findSignal}
              help="Finds the signal and chooses settings that show it well."
            >
              Auto Set
            </Key>
            <Key
              onPress={() => {
                run.set(RUNNING);
                // Which probe switch is set is a fact about the probe, not the scope.
                const { ch1ProbeSwitch, ch2ProbeSwitch, ...rest } = defaultParams(oscilloscope);
                change('Reset settings', rest);
              }}
              help="Puts every setting back to where it was when new."
            >
              Default
            </Key>
          </div>
        </Group>

        <Group title="Vertical" area="vertical">
          {CHANNELS.map((id) => {
            const { voltsPerDiv, position, probe, on } = params.channels[id];
            const name = id.toUpperCase();
            const tint = TRACE_TOKENS[id === 'ch1' ? 0 : 1];
            return (
              <div className="lb-knob-column" key={id} data-off={!on || undefined}>
                <Knob
                  label={`${name} position`}
                  description="Moves the trace up or down."
                  value={`${position} div`}
                  position={0.5 + position / 16}
                  centred
                  size="small"
                  tint={tint}
                  push={{
                    label: 'centre it',
                    run: () => change(`Centre ${name}`, { [`${id}Position`]: 0 }),
                  }}
                  onTurn={(steps, fine) =>
                    turn(`Move ${name}`, (current) => ({
                      [`${id}Position`]: limit(
                        readScope(current).channels[id].position + steps * (fine ? 0.02 : 0.1),
                        8,
                      ),
                    }))
                  }
                />
                <Key
                  active={menu === id}
                  lit={on}
                  tint={tint}
                  onPress={() => pressChannel(id)}
                  help={`Shows ${name} and opens its menu. Press again to hide it.`}
                >
                  {name}
                </Key>
                <Knob
                  label={`${name} volts per division`}
                  description="Clockwise makes the trace taller."
                  value={`${formatQuantity(voltsPerDiv, 'V')} per division`}
                  position={1 - logPosition(voltsPerDiv, 2e-3 * probe, 10 * probe)}
                  size="large"
                  tint={tint}
                  onTurn={(steps) =>
                    turn(`Set ${name} volts per division`, (current) => ({
                      [`${id}VoltsPerDiv`]: step125(
                        readScope(current).channels[id].voltsPerDiv,
                        -steps,
                        2e-3 * probe,
                        10 * probe,
                      ),
                    }))
                  }
                />
                <output className="lb-reading">{formatQuantity(voltsPerDiv, 'V')}</output>
              </div>
            );
          })}
          <div className="lb-knob-column" data-narrow>
            <Key
              active={menu === 'math'}
              lit={params.math !== 'off'}
              tint="channel-3"
              onPress={() => toggleMenu('math')}
              help="Calculates a trace from both channels, or shows a spectrum: which tones a signal contains."
            >
              Math
            </Key>
          </div>
        </Group>

        <Group title="Horizontal" area="horizontal">
          <div className="lb-knob-column">
            <Knob
              label="Horizontal position"
              description="Moves the trigger point left or right."
              value={formatQuantity(params.timeOffset, 's')}
              position={0.5 - params.timeOffset / screenWidth(params)}
              centred
              size="small"
              push={{
                label: 'centre it',
                run: () => change('Centre trigger point', { timeOffset: 0 }),
              }}
              onTurn={(steps, fine) =>
                turn('Set horizontal position', (current) => {
                  const { timeOffset, secondsPerDiv } = readScope(current);
                  const next = timeOffset - steps * secondsPerDiv * (fine ? 0.02 : 0.1);
                  return { timeOffset: Number(next.toPrecision(10)) };
                })
              }
            />
            <Key
              active={menu === 'horizontal'}
              onPress={() => toggleMenu('horizontal')}
              help="Type exact times."
            >
              Menu
            </Key>
            <Knob
              label="Time per division"
              description="Clockwise shows less time in more detail."
              value={`${formatQuantity(params.secondsPerDiv, 's')} per division`}
              position={1 - logPosition(params.secondsPerDiv, 2e-9, 100)}
              size="large"
              onTurn={(steps) =>
                turn('Set time per division', (current) => scaleTime(readScope(current), -steps))
              }
            />
            <output className="lb-reading">{formatQuantity(params.secondsPerDiv, 's')}</output>
          </div>
        </Group>

        <Group title="Trigger" area="trigger">
          <div className="lb-knob-column">
            <Knob
              label="Trigger level"
              description="The voltage at which each drawing starts."
              value={formatQuantity(params.triggerLevel, 'V')}
              position={
                0.5 + params.triggerLevel / params.channels[params.triggerSource].voltsPerDiv / 8
              }
              centred
              size="small"
              push={{
                label: 'set it to the middle of the signal',
                run: () => {
                  const m = screen?.measurements[channelIndex(params.triggerSource)];
                  if (m) {
                    change('Set trigger level to 50%', {
                      triggerLevel: middle(m.min, m.max),
                    });
                  }
                },
              }}
              onTurn={(steps, fine) =>
                turn('Set trigger level', (current) => {
                  const p = readScope(current);
                  const step = p.channels[p.triggerSource].voltsPerDiv * (fine ? 0.01 : 0.05);
                  return { triggerLevel: Number((p.triggerLevel + steps * step).toPrecision(6)) };
                })
              }
            />
            <Key
              active={menu === 'trigger'}
              onPress={() => toggleMenu('trigger')}
              help="What the scope waits for before it draws."
            >
              Menu
            </Key>
            <output className="lb-reading">{formatQuantity(params.triggerLevel, 'V')}</output>
          </div>
        </Group>
      </div>
    </div>
  );
}

const STATUS_WORDS = {
  armed: ['READY', 'Waiting for a trigger.'],
  triggered: ["TRIG'D", 'Each drawing starts at a trigger.'],
  free: ['AUTO', 'Drawing without a trigger.'],
  roll: ['ROLL', 'The trace scrolls from right to left.'],
  stopped: ['STOP', 'The picture is frozen.'],
} as const;

function StatusBar({ params, screen }: { params: ScopeParams; screen: Screen | null }) {
  const [word, help] = screen ? STATUS_WORDS[screen.status] : ['–', 'Waiting for the simulation.'];
  const source = params.triggerSource;
  return (
    <div className="lb-scope-status lb-reading">
      <Tooltip title={word} description={help}>
        <strong data-status={screen?.status}>{word}</strong>
      </Tooltip>
      <span>M {formatQuantity(params.secondsPerDiv, 's')}</span>
      <span>Pos {formatQuantity(params.timeOffset, 's')}</span>
      <span className="lb-scope-trigger">
        T {TRIGGER_SIGNS[params.triggerType] ?? SLOPE_SIGNS[params.triggerSlope]}{' '}
        <b data-tint={TRACE_TOKENS[channelIndex(source)]}>{source.toUpperCase()}</b>{' '}
        {formatQuantity(params.triggerLevel, 'V')}
      </span>
    </div>
  );
}

const SLOPE_SIGNS = { rising: '↗', falling: '↘', either: '↕' };
const TRIGGER_SIGNS: Partial<Record<ScopeParams['triggerType'], string>> = {
  pulse: 'Pulse',
  transition: 'Slope',
  timeout: 'Overtime',
  window: 'Window',
  interval: 'Interval',
  runt: 'Under Amp',
};

interface ReadingsProps {
  params: ScopeParams;
  screen: Screen | null;
  onPoint(slot: number | null): void;
}

function Readings({ params, screen, onPoint }: ReadingsProps) {
  const options = oscilloscope.params.find(({ id }) => id === 'measure1');
  const name = (type: string) =>
    (options?.kind === 'choice' && options.options.find(({ value }) => value === type)?.label) ||
    type;
  const distortion = screen?.spectrum?.distortion;
  return (
    <div className="lb-scope-readings lb-reading">
      <div>
        {CHANNELS.filter((key) => params.channels[key].on).map((key) => {
          const { voltsPerDiv, coupling, probe, invert } = params.channels[key];
          return (
            <span key={key} data-tint={TRACE_TOKENS[channelIndex(key)]}>
              <b>{key.toUpperCase()}</b> {COUPLING_SIGNS[coupling]}{' '}
              {formatQuantity(voltsPerDiv, 'V')}
              <small>
                {probe}X{invert && ' inv'}
              </small>
            </span>
          );
        })}
        {params.math !== 'off' && params.math !== 'fft' && (
          <span data-tint="channel-3">
            <b>MATH</b>{' '}
            {formatQuantity(params.mathVoltsPerDiv, params.math === 'multiply' ? 'V²' : 'V')}
          </span>
        )}
        {params.cursors !== 'off' && <CursorReading params={params} />}
      </div>
      <div>
        {params.math === 'fft' ? (
          <Spectrum distortion={distortion ?? null} />
        ) : (
          params.measurements.map(({ slot, type, source }) => {
            const m = screen?.measurements[channelIndex(source)];
            const readout = READOUTS[type];
            return (
              <Tooltip key={slot} title={name(type)} description={readout?.help} side="top">
                <button
                  type="button"
                  className="lb-scope-measurement"
                  data-tint={TRACE_TOKENS[channelIndex(source)]}
                  onPointerEnter={() => onPoint(slot)}
                  onPointerLeave={() => onPoint(null)}
                  onFocus={() => onPoint(slot)}
                  onBlur={() => onPoint(null)}
                >
                  <small>{name(type)}</small>
                  {m && screen && readout ? readout.text(m, screen) : '–'}
                </button>
              </Tooltip>
            );
          })
        )}
      </div>
    </div>
  );
}

const COUPLING_SIGNS = { dc: '⎓', ac: '∿', gnd: '⏚' };

type Distortion = NonNullable<Screen['spectrum']>['distortion'];

function Spectrum({ distortion }: { distortion: Distortion }) {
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
      <button type="button" className="lb-scope-measurement" data-tint="channel-3">
        <small>{label}</small>
        {value}
      </button>
    </Tooltip>
  ));
}

function CursorReading({ params }: { params: ScopeParams }) {
  const distance = Math.abs(params.cursorB - params.cursorA);
  if (params.cursors === 'time') {
    const time = distance * params.secondsPerDiv;
    return (
      <span>
        <b>A–B</b> {formatQuantity(time, 's', 4)}
        <small>1/Δ {formatQuantity(1 / time, 'Hz', 4)}</small>
      </span>
    );
  }
  const { voltsPerDiv } = params.channels[params.triggerSource];
  return (
    <span data-tint={TRACE_TOKENS[channelIndex(params.triggerSource)]}>
      <b>A–B</b> {formatQuantity(distance * voltsPerDiv, 'V', 4)}
    </span>
  );
}

interface KeyProps {
  children: ReactNode;
  help: string;
  onPress(): void;
  /** Its menu is open. */
  active?: boolean;
  /** Its lamp is on. */
  lit?: boolean;
  state?: 'run' | 'stop';
  tint?: string | undefined;
}

function Key({ children, help, onPress, active = false, lit = false, state, tint }: KeyProps) {
  return (
    <Tooltip title={String(children)} description={help}>
      <button
        type="button"
        className="lb-key"
        aria-pressed={active}
        data-lit={lit || undefined}
        data-state={state}
        data-tint={tint}
        onClick={onPress}
      >
        {children}
      </button>
    </Tooltip>
  );
}

function Group({ title, area, children }: { title: string; area: string; children: ReactNode }) {
  return (
    <fieldset className="lb-key-group" data-area={area}>
      <legend>{title}</legend>
      <div>{children}</div>
    </fieldset>
  );
}

/** Keeps the trigger point where it is on the screen. */
function scaleTime(p: ScopeParams, steps: number): Record<string, ParamValue> {
  const secondsPerDiv = step125(p.secondsPerDiv, steps, 2e-9, 100);
  const timeOffset = Number(((p.timeOffset * secondsPerDiv) / p.secondsPerDiv).toPrecision(10));
  return { secondsPerDiv, timeOffset };
}

const limit = (value: number, size: number) =>
  Number(Math.min(size, Math.max(-size, value)).toFixed(3));

/** Waits for the first frame that holds a newly requested screen. */
function nextScreen(
  feed: ScopeFeed,
  frames: { get(): Frame | null; subscribe(listener: () => void): () => void },
  key: string,
): Promise<Screen | null> {
  return new Promise((resolve) => {
    const finish = (screen: Screen | null) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(screen);
    };
    const timer = setTimeout(() => finish(null), 1000);
    const unsubscribe = frames.subscribe(() => {
      const screen = feed.screen(key, frames.get());
      if (screen) finish(screen);
    });
  });
}
