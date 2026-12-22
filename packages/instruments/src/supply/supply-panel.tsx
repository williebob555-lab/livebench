import { defaultParams, powerSupply } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import { formatQuantity, Tooltip, useObservable } from '@livebench/ui';
import { useEffect, useId, useMemo } from 'react';
import { InstrumentFrame } from '../shared/instrument-frame.tsx';
import { Knob } from '../shared/knob.tsx';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useReading } from '../shared/use-instrument.ts';
import { OperatingPoint } from './operating-point.tsx';
import { displayText, explain, readSupply, type SupplySettings, supplyRequest } from './reading.ts';
import { SevenSegment } from './seven-segment.tsx';

const MAX_VOLTS = 30;
const MAX_AMPS = 5.1;
const defaults = defaultParams(powerSupply);

export function SupplyPanel() {
  return (
    <InstrumentFrame definition={powerSupply}>
      {(instrument) => <Supply key={instrument.part.id} instrument={instrument} />}
    </InstrumentFrame>
  );
}

const settingsOf = (part: Instrument['part']) =>
  ({ ...defaults, ...part.params }) as unknown as SupplySettings;

function Supply({ instrument: { part, set, turn } }: { instrument: Instrument }) {
  const { core, live } = useBench();
  const circuit = useObservable(live);
  const feed = ScopeFeed.of(core);
  const key = `supply:${part.id}:${useId()}`;
  const settings = useMemo(() => settingsOf(part), [part]);
  useEffect(() => {
    feed.set(key, supplyRequest(part.id, circuit));
  }, [feed, key, part.id, circuit]);
  useEffect(() => () => feed.set(key, null), [feed, key]);

  const reading = readSupply(
    settings,
    useReading((frame) => feed.screen(key, frame)),
  );
  const lines = displayText(settings, reading);

  const turnVoltage = (step: number) => (steps: number) =>
    turn('Set voltage', (current) => ({
      voltage: limit(settingsOf(current).voltage + steps * step, MAX_VOLTS),
    }));

  return (
    <div className="lb-supply">
      <div className="lb-supply-face" data-theme="dark">
        <header>
          <strong>KORAD</strong> U202 <small>0–30 V, 0–5 A</small>
        </header>
        <div className="lb-supply-display" data-state={reading.state}>
          {(['V', 'A', 'W'] as const).map((unit, index) => (
            <div key={unit}>
              <SevenSegment text={lines[index] ?? ''} cells={5} />
              <span>{unit}</span>
            </div>
          ))}
          <ul aria-label="Indicators">
            <Lamp
              name="CV"
              lit={reading.state === 'cv'}
              help="Constant voltage: the supply holds the voltage you set."
            />
            <Lamp
              name="CC"
              lit={reading.state === 'cc'}
              help="Constant current: the limit is reached, and the voltage gives way."
            />
            <Lamp name="OCP" lit={settings.ocp} help="Over-current protection is armed." />
          </ul>
        </div>
        <div className="lb-supply-knobs">
          <LabelledKnob name="Voltage coarse">
            <Knob
              label="Voltage, coarse"
              description="Changes the set voltage by 1 V per click."
              value={formatQuantity(settings.voltage, 'V', 4)}
              position={settings.voltage / MAX_VOLTS}
              onTurn={turnVoltage(1)}
            />
          </LabelledKnob>
          <LabelledKnob name="Voltage fine">
            <Knob
              label="Voltage, fine"
              description="Changes the set voltage by 0.01 V per click, or 0.1 V with Shift."
              value={formatQuantity(settings.voltage, 'V', 4)}
              // Within the volt that the coarse knob is at.
              position={settings.voltage % 1}
              onTurn={(steps, shift) => turnVoltage(shift ? 0.1 : 0.01)(steps)}
            />
          </LabelledKnob>
          <LabelledKnob name="Current">
            <Knob
              label="Current limit"
              description="The most the supply lets through. 10 mA per click, or 1 mA with Shift."
              value={formatQuantity(settings.currentLimit, 'A', 4)}
              position={settings.currentLimit / MAX_AMPS}
              onTurn={(steps, fine) =>
                turn('Set current limit', (current) => ({
                  currentLimit: limit(
                    settingsOf(current).currentLimit + steps * (fine ? 0.001 : 0.01),
                    MAX_AMPS,
                  ),
                }))
              }
            />
          </LabelledKnob>
          <PushButton
            name="OCP"
            pressed={settings.ocp}
            help="Over-current protection. Switches off at the current limit, instead of holding the current there."
            onPress={() => set('Switch OCP', { ocp: !settings.ocp })}
          />
          <PushButton
            name="ON/OFF"
            pressed={settings.on}
            help="Connects the output terminals. Set voltage and current limit first."
            onPress={() => {
              // After a trip the output is already off, so one press tries again.
              if (reading.state === 'tripped') set('Switch output', { on: false });
              else set('Switch output', { on: !settings.on });
            }}
          />
        </div>
        <footer aria-hidden="true">
          <i data-post="plus" />
          <i data-post="minus" />
          <i data-post="earth" />
          <span>+</span>
          <span>−</span>
          <span>GND</span>
        </footer>
      </div>
      <div className="lb-supply-insight">
        <p className="lb-instrument-advice" data-tone={ADVICE_TONES[reading.state]}>
          <span>{explain(settings, reading)}</span>
        </p>
        <OperatingPoint settings={settings} reading={reading} />
      </div>
    </div>
  );
}

const ADVICE_TONES = { off: 'fine', cv: 'fine', cc: 'hint', tripped: 'problem' };

function Lamp({ name, lit, help }: { name: string; lit: boolean; help: string }) {
  return (
    <Tooltip title={name} description={help}>
      <li data-lit={lit || undefined}>{name}</li>
    </Tooltip>
  );
}

function LabelledKnob({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <small>{name}</small>
      {children}
    </div>
  );
}

interface PushButtonProps {
  name: string;
  pressed: boolean;
  help: string;
  onPress(): void;
}

function PushButton({ name, pressed, help, onPress }: PushButtonProps) {
  return (
    <div>
      <small>{name}</small>
      <Tooltip title={name} description={help}>
        <button
          type="button"
          className="lb-push"
          aria-label={name}
          aria-pressed={pressed}
          onClick={onPress}
        />
      </Tooltip>
    </div>
  );
}

const limit = (value: number, max: number) => Number(Math.min(max, Math.max(0, value)).toFixed(4));
