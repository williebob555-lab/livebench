import { deviceId, terminalKey } from '@livebench/document';
import type { LiveCircuit } from '@livebench/module';
import type { ScopeRequest, ScopeScreen } from '@livebench/protocol';
import { formatQuantity } from '@livebench/ui';
import { averagesRequest } from '../shared/averages.ts';
import type { SupplyKnob } from './digits.ts';

export interface SupplySettings {
  power: boolean;
  voltage: number;
  currentLimit: number;
  ocp: boolean;
  on: boolean;
}

export type SupplyState = 'off' | 'cv' | 'cc' | 'tripped';

export interface SupplyReading {
  state: SupplyState;
  volts: number;
  amps: number;
}

/** What the display needs: output voltage, output current, and the two state flags. */
export function supplyRequest(partId: string, live: LiveCircuit | null): ScopeRequest | null {
  const net = (terminal: string) => live?.compiled.terminalNets.get(terminalKey(partId, terminal));
  const [positive, negative] = [net('plus'), net('minus')];
  if (positive === undefined || negative === undefined) return null;
  const device = deviceId(partId, 'output');
  return averagesRequest(
    [
      { kind: 'voltage', positive, negative },
      { kind: 'current', device, terminal: 0 },
      { kind: 'state', device, state: 'constant_current' },
      { kind: 'state', device, state: 'tripped' },
    ],
    // Taps count current into a terminal as positive; a supply shows what it gives.
    [1, -1, 1, 1],
    0.1,
  );
}

export function readSupply(settings: SupplySettings, screen: ScopeScreen | null): SupplyReading {
  const [volts, amps, limiting, tripped] = screen?.measurements ?? [];
  // `max`, so that a trip shows at once rather than after half the averaging time.
  const on = settings.power && settings.on;
  const hasTripped = on && (tripped?.max ?? 0) > 0.5;
  return {
    state: !on ? 'off' : hasTripped ? 'tripped' : (limiting?.mean ?? 0) > 0.5 ? 'cc' : 'cv',
    volts: volts?.mean ?? 0,
    amps: amps?.mean ?? 0,
  };
}

/**
 * The three lines of the U202's display. With the output off it shows what is set, and so does a
 * line that is being set.
 */
export function displayText(
  settings: SupplySettings,
  reading: SupplyReading,
  setting: SupplyKnob | null = null,
): string[] {
  const setsVoltage = setting === 'coarse' || setting === 'fine';
  // The first digit has to be there to be seen changing.
  const voltage = settings.voltage.toFixed(2).padStart(setsVoltage ? 5 : 0, '0');
  const currentLimit = settings.currentLimit.toFixed(4);
  if (reading.state === 'off' || reading.state === 'tripped') {
    return [voltage, currentLimit, reading.state === 'off' ? '-OFF' : ' OCP'];
  }
  // Rounding must not show a negative zero. The minus sign takes the place of the last digit.
  const show = (value: number, digits: number) =>
    Math.abs(value) < 0.5 * 10 ** -digits
      ? (0).toFixed(digits)
      : value.toFixed(value < 0 ? digits - 1 : digits);
  const watts = reading.volts * reading.amps;
  return [
    setsVoltage ? voltage : show(reading.volts, 2),
    setting === 'current' ? currentLimit : show(reading.amps, 4),
    show(watts, Math.abs(watts) < 100 ? 2 : 1),
  ];
}

export function explain(settings: SupplySettings, { state, volts, amps }: SupplyReading): string {
  if (!settings.power)
    return 'The supply is switched off. The rocker switch at the bottom turns it on.';
  const limit = formatQuantity(settings.currentLimit, 'A');
  switch (state) {
    case 'off':
      return `The output is off. The display shows what it will hold: up to ${formatQuantity(settings.voltage, 'V')} and ${limit}.`;
    case 'tripped':
      return `The circuit wanted more than ${limit}, so over-current protection switched the output off. Find the cause, then press On/Off to try again.`;
    case 'cc':
      return `Constant current: the circuit would take more than ${limit}, so the supply has lowered its voltage from ${formatQuantity(settings.voltage, 'V')} to ${formatQuantity(volts, 'V')} to hold the current there.`;
    case 'cv': {
      if (Math.abs(amps) < 1e-4)
        return 'Constant voltage: holding the set voltage. Nothing is drawing current yet.';
      const share = Math.round((100 * amps) / settings.currentLimit);
      return `Constant voltage: holding ${formatQuantity(volts, 'V')}. The circuit takes ${formatQuantity(amps, 'A')}, which is ${share} % of the limit.`;
    }
  }
}
