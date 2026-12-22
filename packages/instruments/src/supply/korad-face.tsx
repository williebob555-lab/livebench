import { defaultParams, powerSupply } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import { formatQuantity, Tooltip, useObservable } from '@livebench/ui';
import { useEffect, useId, useMemo } from 'react';
import { centredAt, Face, FaceKey } from '../shared/face.tsx';
import { Knob } from '../shared/knob.tsx';
import { useLimits } from '../shared/limits.ts';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useInstrument, useReading } from '../shared/use-instrument.ts';
import { KORAD_SIZE, koradArt } from './korad-art.tsx';
import {
  displayText,
  explain,
  readSupply,
  type SupplyReading,
  type SupplySettings,
  supplyRequest,
} from './reading.ts';
import { SevenSegment } from './seven-segment.tsx';

const defaults = defaultParams(powerSupply);
const settingsOf = (part: Instrument['part']) =>
  ({ ...defaults, ...part.params }) as unknown as SupplySettings;

/** What a supply is set to and what it is delivering, from the running circuit. */
export function useSupply(part: Instrument['part']): {
  settings: SupplySettings;
  reading: SupplyReading;
} {
  const { core, live } = useBench();
  const circuit = useObservable(live);
  const feed = ScopeFeed.of(core);
  const key = `supply:${part.id}:${useId()}`;
  const settings = useMemo(() => settingsOf(part), [part]);
  useEffect(() => {
    feed.set(key, supplyRequest(part.id, circuit));
  }, [feed, key, part.id, circuit]);
  useEffect(() => () => feed.set(key, null), [feed, key]);
  const screen = useReading((frame) => feed.screen(key, frame));
  return { settings, reading: readSupply(settings, screen) };
}

/** A working model of the Korad U202's front panel. */
export function KoradFace({ partId }: { partId: string }) {
  const instrument = useInstrument(partId);
  return instrument && <Korad key={partId} instrument={instrument} />;
}

function Korad({ instrument: { part, set, turn } }: { instrument: Instrument }) {
  const { settings, reading } = useSupply(part);
  const limits = useLimits('korad-u202');
  const lines = settings.power ? displayText(settings, reading) : [];

  const turnVoltage = (step: number) => (steps: number) =>
    turn('Set voltage', (current) => ({
      voltage: within(
        settingsOf(current).voltage + steps * Math.max(step, limits.voltageStep),
        limits.minVoltage,
        limits.maxVoltage,
      ),
    }));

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
        onTurn={turnVoltage(1)}
      />
      <Knob
        at={[822, 497, 168]}
        label="Voltage, fine"
        description="Changes the set voltage by 0.1 V per click, or 0.01 V with Shift."
        value={formatQuantity(settings.voltage, 'V', 4)}
        onTurn={(steps, fine) => turnVoltage(fine ? 0.01 : 0.1)(steps)}
      />
      <Knob
        at={[822, 780, 168]}
        label="Current limit"
        description="The most the supply lets through. 10 mA per click, or 1 mA with Shift."
        value={formatQuantity(settings.currentLimit, 'A', 4)}
        onTurn={(steps, fine) =>
          turn('Set current limit', (current) => ({
            currentLimit: within(
              settingsOf(current).currentLimit +
                steps * Math.max(fine ? 0.001 : 0.01, limits.currentStep),
              limits.minCurrentLimit,
              limits.maxCurrent,
            ),
          }))
        }
      />
      {limits.overCurrentProtection && (
        <FaceKey
          at={[822, 1056, 94, 94]}
          look="round"
          name="OCP"
          help="Over-current protection. Switches off at the current limit, instead of holding the current there."
          lamp={settings.power && settings.ocp ? '#ffffff' : null}
          pressed={settings.ocp}
          onPress={() => settings.power && set('Switch OCP', { ocp: !settings.ocp })}
        />
      )}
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

const within = (value: number, min: number, max: number) =>
  Number(Math.min(max, Math.max(min, value)).toFixed(4));
