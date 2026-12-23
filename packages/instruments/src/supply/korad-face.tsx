import { formatQuantity, Tooltip } from '@livebench/ui';
import { centredAt, Face, FaceKey } from '../shared/face.tsx';
import { Knob } from '../shared/knob.tsx';
import { displayOn } from '../shared/layout.ts';
import type { Instrument } from '../shared/use-instrument.ts';
import { type SupplyKnob, useDigits } from './digits.ts';
import { KORAD_SIZE, koradArt } from './korad-art.tsx';
import { displayText, explain } from './reading.ts';
import { SevenSegment } from './seven-segment.tsx';
import { turnCurrentLimit, turnVoltage, useSupply } from './use-supply.ts';

/** The digits on the black glass, without the print above them. */
export const KORAD_DISPLAY = displayOn(KORAD_SIZE, [340, 605, 632, 850]);

/** A working model of the Korad U202's front panel. */
export function Korad({ instrument }: { instrument: Instrument }) {
  const { part, set } = instrument;
  const { settings, reading } = useSupply(part);
  const { digits, setting, press, touch } = useDigits(part.id, settings.power);
  const lines = settings.power ? displayText(settings, reading, setting) : [];
  const blinking = (unit: 'V' | 'A' | 'W') => {
    if (!setting || unit !== (setting === 'current' ? 'A' : 'V')) return null;
    // Power of ten 0 is the second digit of the voltage line and the first of the current line.
    return (unit === 'V' ? 2 : 0) - digits[setting];
  };
  const knob = (id: SupplyKnob) => {
    const unit = id === 'current' ? 'A' : 'V';
    const step = 10 ** digits[id];
    return {
      value: `${formatQuantity(id === 'current' ? settings.currentLimit : settings.voltage, unit, 4)}, ${formatQuantity(step, unit)} per click`,
      onTurn: (steps: number) => {
        if (!settings.power) return;
        touch(id);
        if (id === 'current') turnCurrentLimit(instrument, steps * step);
        else turnVoltage(instrument, steps * step);
      },
      push: {
        label: 'go to the next digit. The one that a turn changes blinks',
        run: () => settings.power && press(id),
      },
    };
  };

  return (
    <Face label="Korad U202 power supply" className="lb-korad" {...KORAD_SIZE} art={koradArt}>
      <Tooltip title="Display" description={explain(settings, reading)} side="right">
        <div
          className="lb-korad-display"
          style={centredAt(372, 605, 560, 730)}
          data-off={settings.power ? undefined : ''}
        >
          {(['V', 'A', 'W'] as const).map((unit, index) => (
            <div key={unit}>
              <SevenSegment text={lines[index] ?? ''} cells={5} blinking={blinking(unit)} />
              <span>{unit}</span>
            </div>
          ))}
        </div>
      </Tooltip>

      <Knob
        at={[822, 211, 168]}
        label="Voltage, coarse"
        description="Turns the first two digits of the set voltage."
        {...knob('coarse')}
      />
      <Knob
        at={[822, 497, 168]}
        label="Voltage, fine"
        description="Turns the last two digits of the set voltage."
        {...knob('fine')}
      />
      <Knob
        at={[822, 780, 168]}
        label="Current limit"
        description="Turns the digits of the current limit, the most the supply lets through."
        {...knob('current')}
      />
      <FaceKey
        at={[822, 1056, 94, 94]}
        look="round"
        name="OCP"
        help="Over-current protection. Switches off at the current limit, instead of holding the current there."
        lamp={settings.power && settings.ocp ? '#ffffff' : null}
        pressed={settings.ocp}
        onPress={() => settings.power && set('Switch OCP', { ocp: !settings.ocp })}
      />
      <FaceKey
        at={[822, 1234, 94, 94]}
        look="round"
        name="On/Off"
        help="Connects the output terminals. Set voltage and current limit first."
        lamp={settings.power && settings.on && reading.state !== 'tripped' ? '#ffffff' : null}
        pressed={settings.on}
        onPress={() => {
          // After a trip the output is already off, so one press clears it.
          if (settings.power) set('Switch output', { on: !settings.on });
        }}
      />
      <Tooltip title="Power" description="The main switch. Your settings are kept.">
        <button
          type="button"
          className="lb-korad-rocker"
          aria-label="Power"
          aria-pressed={settings.power}
          style={centredAt(183, 1564, 108, 164)}
          onClick={() => set('Switch supply', { power: !settings.power })}
        >
          <i>I</i>
          <i>O</i>
        </button>
      </Tooltip>
    </Face>
  );
}
