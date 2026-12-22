import { formatQuantity } from '@livebench/ui';
import { ceil125 } from '../scope/scales.ts';
import type { SupplyReading, SupplySettings } from './reading.ts';

const WIDTH = 220;
const HEIGHT = 150;
const LEFT = 44;
const BOTTOM = 24;
const TOP = 12;

/**
 * Voltage against current. The supply can only be on the outline, and the circuit decides where:
 * on the flat part it holds the voltage, on the steep part it holds the current.
 */
export function OperatingPoint({
  settings,
  reading,
}: {
  settings: SupplySettings;
  reading: SupplyReading;
}) {
  const volts = ceil125(Math.max(settings.voltage, 1) * 1.1, 1, 50);
  const amps = ceil125(Math.max(settings.currentLimit, 1e-3) * 1.1, 1e-3, 10);
  const x = (value: number) => LEFT + (value / amps) * (WIDTH - LEFT - 12);
  const y = (value: number) => HEIGHT - BOTTOM - (value / volts) * (HEIGHT - BOTTOM - TOP);
  const [corner, ceiling] = [x(settings.currentLimit), y(settings.voltage)];
  const active = reading.state === 'cv' || reading.state === 'cc';
  // A discharging capacitor can push the point off the chart for a moment.
  const pointX = Math.min(WIDTH - 6, Math.max(LEFT, x(reading.amps)));
  const pointY = Math.min(y(0), Math.max(6, y(reading.volts)));

  return (
    <figure className="lb-operating-point">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={
          active
            ? `Output at ${formatQuantity(reading.volts, 'V')} and ${formatQuantity(reading.amps, 'A')}`
            : 'Output off'
        }
      >
        <path className="axis" d={`M${LEFT} ${TOP}V${y(0)}H${WIDTH - 8}`} />
        <path className="area" d={`M${LEFT} ${ceiling}H${corner}V${y(0)}H${LEFT}Z`} />
        <path
          className="limit"
          data-active={reading.state === 'cv' || undefined}
          d={`M${LEFT} ${ceiling}H${corner}`}
        />
        <path
          className="limit"
          data-active={reading.state === 'cc' || undefined}
          d={`M${corner} ${ceiling}V${y(0)}`}
        />
        <text x={LEFT - 5} y={ceiling + 4} textAnchor="end">
          {formatQuantity(settings.voltage, 'V')}
        </text>
        <text x={corner} y={HEIGHT - 9} textAnchor="middle">
          {formatQuantity(settings.currentLimit, 'A')}
        </text>
        {active && (
          <>
            <path className="guide" d={`M${LEFT} ${pointY}H${pointX}V${y(0)}`} />
            <circle style={{ translate: `${pointX}px ${pointY}px` }} r="5" />
          </>
        )}
      </svg>
      <figcaption>Where the output is now. The top edge is CV, the right edge is CC.</figcaption>
    </figure>
  );
}
