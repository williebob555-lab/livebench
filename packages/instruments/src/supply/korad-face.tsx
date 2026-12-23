import { formatQuantity, Tooltip } from '@livebench/ui';
import { centredAt, Face, FaceKey } from '../shared/face.tsx';
import { Knob } from '../shared/knob.tsx';
import type { Instrument } from '../shared/use-instrument.ts';
import { KORAD_SIZE, koradArt } from './korad-art.tsx';
import { displayText, explain } from './reading.ts';
import { SevenSegment } from './seven-segment.tsx';
import { turnCurrentLimit, turnVoltage, useSupply } from './use-supply.ts';

/** A working model of the Korad U202's front panel. */
export function Korad({ instrument }: { instrument: Instrument }) {
  const { part, set } = instrument;
  const { settings, reading } = useSupply(part);
  const lines = settings.power ? displayText(settings, reading) : [];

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
              <SevenSegment text={lines[index] ?? ''} cells={5} />
              <span>{unit}</span>
            </div>
          ))}
        </div>
      </Tooltip>

      <Knob
        at={[822, 211, 168]}
        label="Voltage, coarse"
        description="Changes the set voltage by 1 V per click."
        value={formatQuantity(settings.voltage, 'V', 4)}
        onTurn={(steps) => turnVoltage(instrument, steps)}
      />
      <Knob
        at={[822, 497, 168]}
        label="Voltage, fine"
        description="Changes the set voltage by 0.1 V per click, or 0.01 V with Shift."
        value={formatQuantity(settings.voltage, 'V', 4)}
        onTurn={(steps, fine) => turnVoltage(instrument, steps * (fine ? 0.01 : 0.1))}
      />
      <Knob
        at={[822, 780, 168]}
        label="Current limit"
        description="The most the supply lets through. 10 mA per click, or 1 mA with Shift."
        value={formatQuantity(settings.currentLimit, 'A', 4)}
        onTurn={(steps, fine) => turnCurrentLimit(instrument, steps * (fine ? 0.001 : 0.01))}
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
