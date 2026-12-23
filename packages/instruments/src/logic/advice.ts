import type { ScopeScreen } from '@livebench/protocol';
import { formatQuantity } from '@livebench/ui';
import { type Advice, adviseBaud } from '../scope/advice.ts';
import { hasClock, usesBus } from '../scope/bus.ts';
import { fittingLevel, moves } from './autoset.ts';
import {
  type InputId,
  inputIndex,
  type LogicParams,
  numberInputs,
  serialInputs,
  shownInputs,
  triggerInputs,
} from './params.ts';

const volts = (value: number) => formatQuantity(value, 'V');
const names = (ids: InputId[]) => {
  const list = ids.map((id) => id.toUpperCase());
  return list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
};

/** Says what misleads or what the analyzer is waiting for, or null if the picture is right. */
export function adviseLogic(p: LogicParams, screen: ScopeScreen | null): Advice | null {
  if (!screen) return null;
  if (!p.connected.includes(true)) {
    return {
      tone: 'fine',
      text: 'Clip D0 to a point in the circuit, and the black lead to its ground.',
    };
  }
  if (!p.grounded) {
    return {
      tone: 'hint',
      text: 'The black ground lead is not connected. The analyzer then has nothing to compare the voltages with.',
    };
  }

  const loose = (ids: InputId[]) => ids.filter((id) => !p.connected[inputIndex(id)]);
  const uses = [
    { what: 'The trigger needs', ids: triggerInputs(p) },
    { what: 'Decode needs', ids: usesBus(p) ? serialInputs(p) : [] },
    { what: 'The number needs', ids: p.numberOn ? numberInputs(p) : [] },
  ];
  for (const { what, ids } of uses) {
    const missing = loose(ids);
    if (missing.length === 0) continue;
    return {
      tone: 'hint',
      text: `${what} ${names(missing)}, which ${missing.length === 1 ? 'is' : 'are'} not connected.`,
    };
  }
  if (p.numberOn && numberInputs(p).length < Number(p.numberBits)) {
    return {
      tone: 'hint',
      text: `From ${p.numberFrom.toUpperCase()} on there are only ${numberInputs(p).length} inputs, so the number has fewer than ${p.numberBits} bits.`,
    };
  }

  const measured = screen.measurements;
  for (const id of shownInputs(p)) {
    const m = measured[inputIndex(id)];
    if (!m || !moves(m) || (m.min < p.logicLevel && m.max > p.logicLevel)) continue;
    const better = fittingLevel(measured) ?? p.logicLevel;
    const helps = better > m.min && better < m.max;
    return {
      tone: 'hint',
      text: `${id.toUpperCase()} moves between ${volts(m.min)} and ${volts(m.max)}, but the logic level is ${volts(p.logicLevel)}, so it always counts as ${m.min >= p.logicLevel ? 'high' : 'low'}.`,
      ...(helps && {
        fix: { label: `Set level to ${volts(better)}`, changes: { logicLevel: better } },
      }),
    };
  }

  if (usesBus(p) && hasClock(p.decodeProtocol) && p.decodeSource === p.decodeData) {
    return {
      tone: 'problem',
      text: 'The clock and the data are set to the same input. Choose the other one in the Decode menu.',
    };
  }
  const misread = usesBus(p) ? adviseBaud(p, screen) : null;
  if (misread) return misread;
  if (screen.status === 'triggered' || screen.status === 'stopped') return null;

  if (p.triggerType === 'pattern' && triggerInputs(p).length === 0) {
    return {
      tone: 'hint',
      text: 'Every input of the pattern is set to X, which means it does not matter. Set at least one to 1 or 0 in the Trigger menu.',
    };
  }
  const source = p.triggerSource.toUpperCase();
  const m = measured[inputIndex(p.triggerSource)];
  if (p.triggerType === 'edge' && m && !moves(m)) {
    const other = shownInputs(p).find((id) => moves(measured[inputIndex(id)]));
    return {
      tone: 'hint',
      text: `${source} stays ${m.mean >= p.logicLevel ? 'high' : 'low'}, so there is nothing to trigger on.`,
      ...(other && {
        fix: { label: `Use ${other.toUpperCase()}`, changes: { triggerSource: other } },
      }),
    };
  }
  if (screen.status !== 'armed') return null;
  const event = {
    edge: `${source} to change`,
    pulse: `the right pulse on ${source}`,
    pattern: `the pattern on ${names(triggerInputs(p))}`,
    serial: 'what the Trigger menu says on the line that Decode reads',
  }[p.triggerType];
  return { tone: 'fine', text: `Waiting for ${event}.` };
}
