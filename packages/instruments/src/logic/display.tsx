import { LOGIC_INPUTS } from '@livebench/catalog';
import type { ScopeScreen } from '@livebench/protocol';
import { formatQuantity, Tooltip } from '@livebench/ui';
import type { CSSProperties } from 'react';
import { type MenuState, SideMenu } from '../shared/menu.tsx';
import { adviseLogic } from './advice.ts';
import { moves } from './autoset.ts';
import type { LogicMenu } from './menus.ts';
import { INPUTS, inputIndex, type LogicParams, serialInputs } from './params.ts';
import { DIAGRAM, layout, TimingView } from './timing-view.tsx';
import type { Analyzer } from './use-analyzer.ts';

const tint = (index: number) => ({ '--tint': LOGIC_INPUTS[index]?.color }) as CSSProperties;
const px = (pixels: number) => `calc(${pixels} * var(--p))`;

interface DisplayProps {
  analyzer: Analyzer;
  menu: MenuState<LogicMenu> | null;
  onMenu(menu: MenuState<LogicMenu>): void;
  onZoomTime(steps: number): void;
}

/** The analyzer's 800 by 480 display. Sizes in its styles are pixels of it. */
export function Display({ analyzer, menu, onMenu, onZoomTime }: DisplayProps) {
  const { params, screen, readScreen, setColumns, change, turn, menus } = analyzer;
  if (!params.power) return <div className="lb-lcd" data-off="" />;
  const advice = adviseLogic(params, screen);
  const { left, top, width, height } = DIAGRAM;
  const { inputs, texts } = layout(params);
  return (
    <div className="lb-lcd lb-logic-lcd">
      <StatusBar params={params} screen={screen} />
      <div className="lb-logic-names" style={{ top: px(top), width: px(left) }}>
        {inputs.map(({ id, middle }) => (
          <strong
            key={id}
            data-loose={params.connected[inputIndex(id)] ? undefined : ''}
            style={{ ...tint(inputIndex(id)), top: px(middle) }}
          >
            {id.toUpperCase()}
          </strong>
        ))}
        {texts.map(({ id, middle }) => (
          <small key={id} style={{ top: px(middle) }}>
            {id === 'number' ? 'Number' : PROTOCOL_NAMES[params.decodeProtocol]}
          </small>
        ))}
      </div>
      <div
        className="lb-logic-plot"
        style={{ left: px(left), top: px(top), width: px(width), height: px(height) }}
      >
        <TimingView
          params={params}
          readScreen={readScreen}
          onColumns={setColumns}
          onTurn={(label, changes) => turn(label, () => changes)}
          onZoomTime={onZoomTime}
        />
      </div>
      {advice && (
        <p
          className="lb-lcd-advice lb-logic-advice"
          data-tone={advice.tone}
          data-narrow={menu ? '' : undefined}
        >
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
      <Cards params={params} screen={screen} />
      {menu && <SideMenu menus={menus} state={menu} onChange={onMenu} />}
    </div>
  );
}

const PROTOCOL_NAMES = { uart: 'UART', i2c: 'I²C', spi: 'SPI', can: 'CAN', lin: 'LIN' };

const STATUS_WORDS = {
  armed: ['READY', 'Waiting for a trigger.'],
  triggered: ['TRIG', 'Triggered: each drawing starts at a trigger.'],
  free: ['AUTO', 'Drawing without a trigger.'],
  roll: ['ROLL', 'The picture scrolls from right to left.'],
  stopped: ['STOP', 'The picture is frozen.'],
} as const;

function StatusBar({ params, screen }: { params: LogicParams; screen: ScopeScreen | null }) {
  const [word, help] = screen ? STATUS_WORDS[screen.status] : ['–', 'Waiting for the simulation.'];
  return (
    <header className="lb-lcd-status">
      <Tooltip title={word} description={help}>
        <em data-status={screen?.status}>{word}</em>
      </Tooltip>
      <Tooltip title="Time per division" description="How much time one square is wide.">
        <span>
          <i>H</i> {formatQuantity(params.secondsPerDiv, 's')}
        </span>
      </Tooltip>
      <Tooltip
        title="Logic level"
        description="Every voltage above it counts as high, and everything below as low."
      >
        <span>
          <i>L</i> {formatQuantity(params.logicLevel, 'V')}
        </span>
      </Tooltip>
      <Tooltip title="Delay" description="Time from the trigger to the middle of the screen.">
        <span>
          <i>D</i> {formatQuantity(params.timeOffset, 's')}
        </span>
      </Tooltip>
      <Tooltip title="Trigger" description="What starts each drawing.">
        <span>
          <i>T</i> <TriggerWords params={params} />
        </span>
      </Tooltip>
      {params.cursors && <CursorReading params={params} />}
    </header>
  );
}

const SLOPE_SIGNS = { rising: '↗', falling: '↘', either: '↕' };
const WHEN_SIGNS = { longer: '>', shorter: '<', equal: '=' };
const PATTERN_SIGNS = { high: '1', low: '0', x: 'X' };

function TriggerWords({ params: p }: { params: LogicParams }) {
  const source = p.triggerSource;
  switch (p.triggerType) {
    case 'edge':
      return (
        <b style={tint(inputIndex(source))}>
          {source.toUpperCase()} {SLOPE_SIGNS[p.triggerSlope]}
        </b>
      );
    case 'pulse':
      return (
        <b style={tint(inputIndex(source))}>
          {source.toUpperCase()} {p.triggerPolarity === 'positive' ? 'high' : 'low'}{' '}
          {WHEN_SIGNS[p.triggerWhen]} {formatQuantity(p.triggerTime, 's')}
        </b>
      );
    case 'pattern':
      return INPUTS.map((id, index) => (
        <b key={id} style={tint(index)}>
          {PATTERN_SIGNS[p.pattern[index] ?? 'x']}
        </b>
      ));
    case 'serial':
      return (
        <b style={tint(inputIndex(serialInputs(p).at(-1) ?? 'd0'))}>
          {PROTOCOL_NAMES[p.decodeProtocol]}
        </b>
      );
  }
}

/** What each input does: how often it repeats, or where it stays. */
function Cards({ params, screen }: { params: LogicParams; screen: ScopeScreen | null }) {
  return (
    <footer className="lb-logic-cards">
      {INPUTS.map((id, index) => {
        const m = params.connected[index] ? screen?.measurements[index] : null;
        const text = !m
          ? '–'
          : !moves(m)
            ? m.mean >= params.logicLevel
              ? 'high'
              : 'low'
            : m.frequency > 0
              ? formatQuantity(m.frequency, 'Hz')
              : 'changes';
        return (
          <Tooltip
            key={id}
            title={`${id.toUpperCase()}: ${params.connected[index] ? text : 'not connected'}`}
            description={
              m
                ? `Between ${formatQuantity(m.min, 'V')} and ${formatQuantity(m.max, 'V')} on this screen.`
                : 'What this input does will be written here.'
            }
            side="top"
          >
            <div data-on={m ? '' : undefined} style={tint(index)}>
              {text}
            </div>
          </Tooltip>
        );
      })}
    </footer>
  );
}

function CursorReading({ params }: { params: LogicParams }) {
  const time = Math.abs(params.cursorB - params.cursorA) * params.secondsPerDiv;
  return (
    <Tooltip
      title="Between the cursors"
      description="The time from A to B, and how often something with that period repeats."
    >
      <span>
        <i>AB</i> {formatQuantity(time, 's', 4)} <small>{formatQuantity(1 / time, 'Hz', 4)}</small>
      </span>
    </Tooltip>
  );
}
