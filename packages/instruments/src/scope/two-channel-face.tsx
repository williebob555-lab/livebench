import { oscilloscope } from '@livebench/catalog';
import { centredAt, Face, FaceKey } from '../shared/face.tsx';
import { displayOn, socketOn } from '../shared/layout.ts';
import { MenuKnob, NextPageKey, SoftKey } from '../shared/menu.tsx';
import { Bnc } from '../shared/sockets.tsx';
import type { Instrument } from '../shared/use-instrument.ts';
import { advise } from './advice.ts';
import {
  AutoSetKey,
  ChannelMenuKey,
  LevelKnob,
  MenuKey,
  PositionKnob,
  PowerKey,
  RunStopKey,
  ScaleKnob,
  SingleKey,
  TimeKnob,
  TimePositionKnob,
  usePanel,
} from './controls.tsx';
import { Lcd } from './lcd.tsx';

const SIZE = { width: 1300, height: 720 };
/** Centre and size of the screen. */
const LCD = [372, 292, 640, 384] as const;
export const TWO_CHANNEL_DISPLAY = displayOn(SIZE, LCD);
const at = (terminal: string) => socketOn(oscilloscope, SIZE, terminal, 'twoChannel');
const CALIBRATOR = at('calibrator');
/** Channel 1, channel 2, horizontal, trigger. */
const COLUMNS = [870, 985, 1100, 1215] as const;
const [ONE, TWO, TIME, TRIGGER] = COLUMNS;

const art = (
  <>
    <defs>
      <linearGradient id="two-case" x2="1" y2="1">
        <stop offset="0" stopColor="#f3efe3" />
        <stop offset="0.5" stopColor="#e2ddcd" />
        <stop offset="1" stopColor="#c4bfae" />
      </linearGradient>
      <linearGradient id="two-bezel" x2="1" y2="1">
        <stop offset="0" stopColor="#2a2d36" />
        <stop offset="1" stopColor="#4a4e5a" />
      </linearGradient>
    </defs>
    <rect className="case" width="1300" height="720" rx="30" fill="url(#two-case)" />
    <path
      d="M4 690V34Q4 4 34 4H1266"
      fill="none"
      stroke="#fff"
      strokeWidth="4"
      opacity="0.8"
      strokeLinecap="round"
    />
    <rect x="26" y="66" width="776" height="452" rx="22" fill="url(#two-bezel)" />
    <text x="44" y="47" className="name start-text">
      2-CHANNEL DIGITAL OSCILLOSCOPE
    </text>
    <text x="800" y="47" className="rating">
      20 MHz
    </text>
    <g className="panels">
      <rect x="818" y="196" width="222" height="342" rx="14" />
      <rect x="1048" y="196" width="104" height="342" rx="14" />
      <rect x="1160" y="196" width="112" height="342" rx="14" />
    </g>
    <g fontSize="15">
      <text x="929" y="220">
        VERTICAL
      </text>
      <text x={TIME} y="220">
        HORIZ
      </text>
      <text x={TRIGGER} y="220">
        TRIGGER
      </text>
    </g>
    <g fontSize="12.5">
      <text x={ONE} y="242">
        POSITION
      </text>
      <text x={TWO} y="242">
        POSITION
      </text>
      <text x={TIME} y="242">
        POSITION
      </text>
      <text x={TRIGGER} y="242">
        LEVEL
      </text>
      <text x={ONE} y="409">
        VOLTS/DIV
      </text>
      <text x={TWO} y="409">
        VOLTS/DIV
      </text>
      <text x={TIME} y="409">
        SEC/DIV
      </text>
      <text x={TRIGGER} y="409">
        SELECT
      </text>
    </g>
    <g fontSize="17">
      <text x="870" y="572">
        CH1
      </text>
      <text x="1015" y="572">
        CH2
      </text>
      <text x="1215" y="572" fontSize="13">
        PROBE CHECK
      </text>
      <text x="1215" y="660" fontSize="13">
        5 V 1 kHz
      </text>
    </g>
    <text x="942" y="700" fontSize="13">
      1 MΩ 300 V CAT II
    </text>
    {/* Vents and feet */}
    <path
      d="M250 590V676M280 590V676M310 590V676M340 590V676M370 590V676M400 590V676M430 590V676M460 590V676"
      stroke="#a19c8b"
      strokeWidth="9"
      strokeLinecap="round"
    />
    <path
      d="M254 592V676M284 592V676M314 592V676M344 592V676M374 592V676M404 592V676M434 592V676M464 592V676"
      stroke="#fffdf3"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <Bnc at={at('ch1')} ring="#f2d21b" />
    <Bnc at={at('ch2')} ring="#8fd42c" />
    <g transform={`translate(${CALIBRATOR.x} ${CALIBRATOR.y})`}>
      <rect x="-13" y="-22" width="26" height="44" rx="5" fill="#8d8979" />
      <rect x="-7" y="-17" width="14" height="34" rx="3" fill="#d9bc7e" />
      <circle r="4" fill="#3a2f1c" />
    </g>
  </>
);

/** A plain bench scope: two inputs, cursors and averaging, but no math, spectrum or generator. */
export function TwoChannelScope({ instrument }: { instrument: Instrument }) {
  const panel = usePanel(instrument);
  const { scope, menu, setMenu } = panel;
  const advice = advise(scope.params, scope.limits, scope.run, scope.screen);
  return (
    <Face label="Two-channel oscilloscope" className="lb-scope lb-two" {...SIZE} art={art}>
      <div className="lb-lcd-frame" style={centredAt(...LCD)}>
        <Lcd
          scope={scope}
          advice={advice.tone !== 'fine' ? advice : null}
          menu={menu}
          onMenu={setMenu}
          onZoomTime={panel.zoomTime}
        />
      </div>
      {[0, 1, 2, 3, 4].map((index) => (
        <SoftKey
          key={index}
          panel={panel}
          index={index}
          at={[748, 160 + 70.4 * index, 62, 42]}
          look="light"
        >
          F{index + 1}
        </SoftKey>
      ))}
      <NextPageKey panel={panel} at={[748, 492, 62, 32]} look="light">
        MORE
      </NextPageKey>
      <PowerKey panel={panel} at={[90, 634, 66, 66]} look="round" />

      <RunStopKey panel={panel} at={[ONE, 78, 88, 48]} look="light" />
      <SingleKey panel={panel} at={[TWO, 78, 88, 48]} look="light" />
      <AutoSetKey panel={panel} at={[TIME, 78, 88, 48]} look="light" />
      <FaceKey
        at={[TRIGGER, 78, 88, 48]}
        look="light"
        name="Default Setup"
        help="Puts every setting back to where it was when new."
        onPress={panel.live(scope.reset)}
      >
        DEFAULT
        <br />
        SETUP
      </FaceKey>
      <MenuKey panel={panel} id="measure" at={[ONE, 148, 88, 48]} look="light" />
      <MenuKey panel={panel} id="cursor" at={[TWO, 148, 88, 48]} look="light" />
      <MenuKey panel={panel} id="acquire" at={[TIME, 148, 88, 48]} look="light" />
      <MenuKey panel={panel} id="display" at={[TRIGGER, 148, 88, 48]} look="light" />

      <PositionKnob panel={panel} id="ch1" at={[ONE, 288, 70]} />
      <PositionKnob panel={panel} id="ch2" at={[TWO, 288, 70]} />
      <TimePositionKnob panel={panel} at={[TIME, 288, 70]} />
      <LevelKnob panel={panel} at={[TRIGGER, 288, 70]} />
      <ChannelMenuKey panel={panel} id="ch1" at={[ONE, 364, 72, 44]} look="light" />
      <ChannelMenuKey panel={panel} id="ch2" at={[TWO, 364, 72, 44]} look="light" />
      <MenuKey panel={panel} id="horizontal" at={[TIME, 364, 72, 44]} look="light" />
      <MenuKey panel={panel} id="trigger" at={[TRIGGER, 364, 72, 44]} look="light" />
      <ScaleKnob panel={panel} id="ch1" at={[ONE, 472, 94]} />
      <ScaleKnob panel={panel} id="ch2" at={[TWO, 472, 94]} />
      <TimeKnob panel={panel} at={[TIME, 472, 94]} />
      <MenuKnob panel={panel} name="Select" at={[TRIGGER, 472, 80]} />
    </Face>
  );
}
