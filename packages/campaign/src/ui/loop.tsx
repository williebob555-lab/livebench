import type { LoopReading } from '../model/check.ts';
import type { Loop } from '../model/types.ts';
import { formatValue, keepUnits } from './text.tsx';

/** Rounded as people calculate, so that the numbers on the screen add up. */
const round = (value: number) => Number(value.toPrecision(2));

/** Whether current flows in the loop as meant. Otherwise the shares say nothing. */
const isWhole = ({ source, keeper, current }: LoopReading, { wanted }: Loop): boolean =>
  source > 0 && keeper > 0.05 * source && keeper < 0.8 * source && current > 0.02 * wanted;

const leftOver = ({ source, keeper }: LoopReading) => round(round(source) - round(keeper));

/** Why this current flows and not the wanted one, with the values of the learner's own circuit. */
export function explainLoop(loop: Loop, reading: LoopReading | null | undefined) {
  if (!reading || !isWhole(reading, loop)) return undefined;
  const { source, keeper, wanted } = loop;
  const volts = (value: number) => formatValue(round(value), 'V');
  const [all, kept, left] = [volts(reading.source), volts(reading.keeper), leftOver(reading)];
  const now = formatValue(round(reading.current), 'A');
  const aim = formatValue(wanted, 'A');
  const resistance = (reading.source - reading.keeper) / reading.current;
  // The usual mix-up: worked out as if the resistor had the whole voltage to itself.
  const isMixUp = Math.abs((resistance * wanted) / reading.source - 1) < 0.06;
  const start = isMixUp
    ? `${all} ÷ ${aim} makes ${formatValue(round(resistance), 'Ω')}, and that would be right if the resistor had the whole ${all}. But the ${keeper.name} sits in the same loop. It takes its ${kept} first, whatever the resistor is,`
    : `The ${keeper.name} takes its ${kept} of the ${source.name}’s ${all} first, whatever the resistor is,`;
  return `${start} and the resistor gets what is left: ${volts(left)}. They push ${now} through it. Divide these ${volts(left)} by the ${aim} that you want.`;
}

/** Who has how much of the voltage, to scale. */
export function LoopShares({ loop, reading }: { loop: Loop; reading: LoopReading | null }) {
  if (!reading || !isWhole(reading, loop)) return null;
  const left = leftOver(reading);
  const kept = round(reading.keeper);
  return (
    <figure className="loop-shares">
      <figcaption>
        {keepUnits(
          `Who has the ${formatValue(round(reading.source), 'V')} of the ${loop.source.name}`,
        )}
      </figcaption>
      <div>
        <span style={{ flexGrow: kept }} data-keeper>
          {loop.keeper.name} <strong>{formatValue(kept, 'V')}</strong>
        </span>
        <span style={{ flexGrow: left }}>
          Resistor <strong>{formatValue(left, 'V')}</strong>
        </span>
      </div>
    </figure>
  );
}
