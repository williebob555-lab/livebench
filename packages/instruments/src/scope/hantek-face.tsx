import { useState } from 'react';
import { centredAt, Face, FaceKey, type FaceKeyProps } from '../shared/face.tsx';
import { MenuKnob, NextPageKey, SoftKey } from '../shared/menu.tsx';
import type { Instrument } from '../shared/use-instrument.ts';
import { advise } from './advice.ts';
import {
  AutoSetKey,
  ChannelMenuKey,
  ForceKey,
  LAMPS,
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
import { HANTEK_SIZE, hantekArt } from './hantek-art.tsx';
import { Lcd } from './lcd.tsx';

const FUNCTION_KEYS = [
  [911, 211],
  [909, 292],
  [907, 371],
  [905, 448],
  [905, 526],
] as const;

const UNUSED_KEYS: Pick<FaceKeyProps, 'at' | 'name' | 'look' | 'children'>[] = [
  { at: [1178, 148, 63, 43], name: 'Utility', look: 'dark', children: 'UTILITY' },
];

/** A working model of the Hantek DSO2D15's front panel. */
export function Hantek({ instrument }: { instrument: Instrument }) {
  const panel = usePanel(instrument);
  const { scope, menu, setMenu, open, live, lamp } = panel;
  const { params, limits, run, screen, change, turn } = scope;
  const [explains, setExplains] = useState(false);
  const advice = advise(params, limits, run, screen);

  return (
    <Face
      label="Hantek DSO2D15 oscilloscope"
      className="lb-scope lb-hantek"
      {...HANTEK_SIZE}
      art={hantekArt}
    >
      <div className="lb-lcd-frame" style={centredAt(451, 360, 770, 430)}>
        <Lcd
          scope={scope}
          brand="Hantek"
          advice={explains || advice.tone !== 'fine' ? advice : null}
          menu={menu}
          onMenu={setMenu}
          onZoomTime={panel.zoomTime}
        />
      </div>

      <PowerKey panel={panel} at={[126, 671, 42, 42]} look="round" />
      <FaceKey
        at={[912, 137, 50, 50]}
        look="oval"
        name="Menu on/off"
        help="Shows or hides the menu at the right of the screen."
        onPress={panel.showOrHide}
      >
        F0
      </FaceKey>
      {FUNCTION_KEYS.map(([x, y], index) => (
        <SoftKey key={y} panel={panel} index={index} at={[x, y, 68, 52]} look="oval">
          F{index + 1}
        </SoftKey>
      ))}
      <NextPageKey panel={panel} at={[905, 597, 50, 50]} look="oval">
        F6
      </NextPageKey>

      <MenuKnob panel={panel} at={[1062, 119, 56]} name="V0" />
      <MenuKey panel={panel} id="storage" at={[1178, 77, 63, 43]} look="dark" />
      <MenuKey panel={panel} id="measure" at={[1267, 77, 63, 43]} look="dark" />
      <MenuKey panel={panel} id="acquire" at={[1355, 77, 63, 43]} look="dark" />
      <MenuKey panel={panel} id="cursor" at={[1267, 148, 63, 43]} look="dark" />
      <MenuKey panel={panel} id="display" at={[1355, 148, 63, 43]} look="dark" />
      <AutoSetKey panel={panel} at={[1449, 78, 64, 43]} look="light" />
      <SingleKey panel={panel} at={[1449, 148, 64, 43]} look="light" />
      <RunStopKey panel={panel} at={[1532, 117, 66, 47]} look="light" />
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

      <PositionKnob panel={panel} id="ch1" at={[1048, 330, 72]} />
      <PositionKnob panel={panel} id="ch2" at={[1219, 330, 72]} />
      <ChannelMenuKey panel={panel} id="ch1" at={[1044, 411, 64, 43]} look="light" />
      <ChannelMenuKey panel={panel} id="ch2" at={[1217, 411, 64, 43]} look="light" />
      <ScaleKnob panel={panel} id="ch1" at={[1048, 522, 98]} />
      <ScaleKnob panel={panel} id="ch2" at={[1219, 522, 98]} />
      <FaceKey
        at={[1131, 411, 64, 43]}
        look="light"
        name="Math Menu"
        help="Calculates a trace from both channels, or shows a spectrum: which tones a signal contains."
        lamp={lamp(LAMPS.math, params.math !== 'off')}
        onPress={panel.toggle('math')}
      >
        MATH
        <br />
        MENU
      </FaceKey>

      <TimePositionKnob panel={panel} at={[1391, 330, 72]} />
      <MenuKey panel={panel} id="horizontal" at={[1389, 416, 63, 43]} look="dark" />
      <TimeKnob panel={panel} at={[1391, 522, 98]} />
      <LevelKnob panel={panel} at={[1526, 236, 66]} />
      <MenuKey panel={panel} id="trigger" at={[1529, 324, 63, 43]} look="dark" />

      <FaceKey
        at={[1393, 217, 42, 42]}
        look="round"
        name="Decode"
        help="Reads the bytes in a digital signal and writes them below the traces. Press again to stop."
        onPress={live(() => {
          if (menu?.menu === 'decode' || !params.decodeOn) {
            change('Switch decode', { decodeOn: !params.decodeOn });
          }
          open('decode');
        })}
      />
      <ForceKey panel={panel} at={[1529, 389, 63, 43]} look="dark" />

      <FaceKey
        at={[1281, 217, 42, 42]}
        look="round"
        name="Save to USB"
        help="Saves a picture of the screen on your computer. The Save/Recall menu can save the trace as a table, too."
        onPress={live(scope.savePicture)}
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
