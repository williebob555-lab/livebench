import { type Catalog, faceOf, type PartControl } from '@livebench/catalog';
import type { CircuitDocument, Part, Wire } from '@livebench/document';
import type { CircuitStatus } from '@livebench/protocol';
import type { Detail, Moment } from './recipes.ts';

export interface Happening {
  moment: Moment;
  detail?: Detail;
}

/** Moves shorter than this are adjustments, which would only click along. */
const SHORTEST_MOVE = 1.5;

/** What someone at the bench would hear between two states of a circuit. At most two sounds. */
export function heardBetween(
  before: CircuitDocument,
  after: CircuitDocument,
  catalog: Catalog,
): Happening[] {
  if (before.parts === after.parts && before.wires === after.wires) return [];
  const operated = findOperated(before, after, catalog);
  if (operated) return [operated];

  const joined = joinsIn(after) - joinsIn(before);
  const joining: Happening[] = joined > 0 ? [{ moment: 'connect' }] : [];
  const added = Object.values(after.parts).filter((part) => !before.parts[part.id]);
  if (added.length > 0) return [putDown(added, catalog), ...joining];
  if (Object.keys(before.parts).some((id) => !after.parts[id])) return [{ moment: 'remove' }];

  const touched = leadsIn(after) - leadsIn(before);
  if (touched !== 0) return [{ moment: touched > 0 ? 'connect' : 'disconnect' }];
  if (retouched(before, after)) return [{ moment: 'connect' }];

  const moved = Object.values(after.parts).filter((part) => {
    const was = before.parts[part.id];
    if (!was || was === part) return false;
    const distance = Math.hypot(part.at.x - was.at.x, part.at.y - was.at.y);
    return distance >= SHORTEST_MOVE || (part.onBoard && !was.onBoard);
  });
  if (moved.length > 0) return [putDown(moved, catalog), ...joining];
  if (joined < 0) return [{ moment: 'disconnect' }];
  return joining;
}

/** A group lands together, so it is heard as its heaviest part. */
function putDown(parts: Part[], catalog: Catalog): Happening {
  if (parts.every((part) => part.onBoard)) return { moment: 'plug' };
  const heavy = parts.some((part) => {
    const definition = catalog.get(part.type);
    return part.type === 'breadboard' || (definition && faceOf(definition, part.model));
  });
  return { moment: 'place', detail: { weight: heavy ? 'heavy' : 'light' } };
}

const SOUNDS: Partial<Record<PartControl['kind'], Moment>> = {
  toggle: 'switch',
  push: 'button',
  pulse: 'button',
};

/** The switch or button that was used, if that is what happened. */
function findOperated(
  before: CircuitDocument,
  after: CircuitDocument,
  catalog: Catalog,
): Happening | null {
  for (const part of Object.values(after.parts)) {
    const was = before.parts[part.id];
    if (!was || was.params === part.params) continue;
    const definition = catalog.get(part.type);
    for (const control of definition?.controls ?? []) {
      // This kind changes nothing in the circuit.
      if (control.kind === 'press') continue;
      const moment = SOUNDS[control.kind];
      if (!moment) continue;
      const standard = definition?.params.find(({ id }) => id === control.param)?.default;
      const now = part.params[control.param] ?? standard;
      if (now === (was.params[control.param] ?? standard)) continue;
      return { moment, detail: { way: now === false ? 'off' : 'on' } };
    }
  }
  return null;
}

/** Counts what is wired. A junction in a wire makes two wires of it, but joins nothing new. */
function joinsIn({ wires, junctions }: CircuitDocument): number {
  const drawn = (wire: Wire) => !wire.plugged;
  return Object.values(wires).filter(drawn).length - Object.keys(junctions).length;
}

const targetsOf = (part: Part) => Object.values(part.leads ?? {}).flatMap(({ on }) => on ?? []);

const leadsIn = ({ parts }: CircuitDocument): number =>
  Object.values(parts).reduce((sum, part) => sum + targetsOf(part).length, 0);

/** Whether a probe went from one contact straight to another. */
function retouched(before: CircuitDocument, after: CircuitDocument): boolean {
  return Object.values(after.parts).some((part) => {
    const was = before.parts[part.id];
    if (!was || was.leads === part.leads) return false;
    return JSON.stringify(targetsOf(was)) !== JSON.stringify(targetsOf(part));
  });
}

const DESTROYED: Record<string, Moment> = {
  'electrolytic-capacitor': 'burst',
  fuse: 'blown',
  lamp: 'blown',
};

/** The sounds of parts that have failed since. */
export function destroyedBetween(
  before: CircuitStatus | null,
  after: CircuitStatus | null,
  typeOf: (device: string) => string | undefined,
): Happening[] {
  // An opened circuit reports what it is already like.
  if (!before || !after) return [];
  const known = new Set(before.failures.map(({ device, time }) => `${device} ${time}`));
  const fresh = after.failures.filter(({ device, time }) => !known.has(`${device} ${time}`));
  const moments = fresh.map(({ device }) => DESTROYED[typeOf(device) ?? ''] ?? 'burnt');
  return [...new Set(moments)].map((moment) => ({ moment }));
}
