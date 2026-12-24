import { PRODUCT_NAME } from '@livebench/protocol';
import type { CircuitDocument, Endpoint } from './types.ts';

/** The message is written for the user. */
export class FileError extends Error {
  override name = 'FileError';
}

const CURRENT_VERSION = 1;

/**
 * Upgrades from each older version to the next one. When the format changes, raise
 * CURRENT_VERSION and add the step from the previous version here.
 */
const migrations: Record<number, (file: Record<string, unknown>) => Record<string, unknown>> = {};

export function serializeDocument(document: CircuitDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

/**
 * Reads a circuit file. Wires that lead nowhere are left out rather than costing the whole circuit,
 * and `onLost` is told how many.
 */
export function parseDocument(text: string, onLost?: (wires: number) => void): CircuitDocument {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new FileError('This file is damaged or is not a circuit file.');
  }
  if (!isRecord(file) || file.format !== 'livebench' || typeof file.version !== 'number') {
    throw new FileError(`This is not a ${PRODUCT_NAME} circuit file.`);
  }
  if (file.version > CURRENT_VERSION) {
    throw new FileError(
      `This circuit was saved by a newer version of ${PRODUCT_NAME}. Update the app to open it.`,
    );
  }
  let current = file;
  for (let version = file.version; version < CURRENT_VERSION; version += 1) {
    const migrate = migrations[version];
    if (!migrate) throw new FileError(`Circuit file version ${version} is not supported.`);
    current = migrate(current);
  }
  current = withoutLostWires(current, onLost);
  validate(current);
  return current as unknown as CircuitDocument;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPoint = (value: unknown): boolean =>
  isRecord(value) && Number.isInteger(value.x) && Number.isInteger(value.y);

/** Lead tips and instrument sizes are not bound to the grid. */
const isFreePoint = (value: unknown): boolean =>
  isRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y);

const isParam = (value: unknown): boolean =>
  typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);

function withoutLostWires(
  file: Record<string, unknown>,
  onLost?: (wires: number) => void,
): Record<string, unknown> {
  const { parts, junctions, wires } = file;
  // What else is wrong with the file is for `validate` to say.
  if (!isRecord(parts) || !isRecord(junctions) || !isRecord(wires)) return file;
  const isLost = (end: unknown): boolean =>
    isRecord(end) &&
    ((typeof end.junction === 'string' && !Object.hasOwn(junctions, end.junction)) ||
      (typeof end.part === 'string' && !Object.hasOwn(parts, end.part)));
  const kept = Object.entries(wires).filter(
    ([, wire]) => !(isRecord(wire) && (isLost(wire.from) || isLost(wire.to))),
  );
  const lost = Object.keys(wires).length - kept.length;
  if (lost > 0) onLost?.(lost);
  const ids = new Set(kept.map(([id]) => id));
  // The tip of a lead on a wire that is not there stays where it is, on nothing.
  const letGo = (lead: unknown): unknown => {
    if (!isRecord(lead) || !isRecord(lead.on)) return lead;
    const { on, ...free } = lead;
    const isGone = typeof lead.on.wire === 'string' && !ids.has(lead.on.wire);
    return isGone || isLost(on) ? free : lead;
  };
  const released = Object.entries(parts).map(([id, part]) => {
    if (!isRecord(part) || !isRecord(part.leads)) return [id, part];
    const leads = Object.entries(part.leads).map(([name, lead]) => [name, letGo(lead)]);
    return [id, { ...part, leads: Object.fromEntries(leads) }];
  });
  return { ...file, parts: Object.fromEntries(released), wires: Object.fromEntries(kept) };
}

function validate(file: Record<string, unknown>): void {
  const damaged = (what: string): never => {
    throw new FileError(`This circuit file is damaged: ${what}.`);
  };
  const collection = (name: string): Record<string, unknown>[] => {
    const items = file[name];
    if (!isRecord(items)) return damaged(`its ${name} are missing`);
    return Object.entries(items).map(([id, item]) => {
      if (!isRecord(item) || item.id !== id) return damaged(`one of its ${name} is unreadable`);
      return item;
    });
  };

  if (typeof file.id !== 'string' || typeof file.title !== 'string') damaged('it has no title');
  if (
    file.campaign !== undefined &&
    !(
      isRecord(file.campaign) &&
      typeof file.campaign.skill === 'string' &&
      (file.campaign.run === undefined || Number.isSafeInteger(file.campaign.run))
    )
  ) {
    damaged('its campaign entry is unreadable');
  }
  const parts = new Set<unknown>();
  for (const part of collection('parts')) {
    const valid =
      typeof part.type === 'string' &&
      typeof part.name === 'string' &&
      isPoint(part.at) &&
      [0, 90, 180, 270].includes(part.rotation as number) &&
      typeof part.mirrored === 'boolean' &&
      (part.preset === undefined || typeof part.preset === 'string') &&
      (part.model === undefined || typeof part.model === 'string') &&
      (part.onBoard === undefined || typeof part.onBoard === 'boolean') &&
      (part.width === undefined || Number.isFinite(part.width)) &&
      isRecord(part.params) &&
      Object.values(part.params).every(isParam) &&
      (part.links === undefined ||
        (isRecord(part.links) &&
          Object.values(part.links).every((link) => typeof link === 'string')));
    if (!valid) damaged(`the part ${String(part.name ?? part.id)} is unreadable`);
    parts.add(part.id);
  }
  const junctions = new Set<unknown>();
  for (const junction of collection('junctions')) {
    if (!isPoint(junction.at)) damaged('a wire junction has no position');
    junctions.add(junction.id);
  }
  const connects = (end: unknown): end is Endpoint =>
    isRecord(end) &&
    ('junction' in end
      ? junctions.has(end.junction)
      : parts.has(end.part) && typeof end.terminal === 'string');
  const wires = new Set<unknown>();
  for (const wire of collection('wires')) {
    wires.add(wire.id);
    if (!connects(wire.from) || !connects(wire.to)) damaged('a wire leads to a missing part');
    if (!Array.isArray(wire.via) || !wire.via.every(isPoint)) damaged('a wire has no path');
    if (
      (wire.color !== undefined && typeof wire.color !== 'string') ||
      (wire.shaped !== undefined && typeof wire.shaped !== 'boolean') ||
      (wire.direct !== undefined && typeof wire.direct !== 'boolean') ||
      (wire.plugged !== undefined && typeof wire.plugged !== 'boolean')
    ) {
      damaged('a wire is unreadable');
    }
  }
  for (const part of collection('parts')) {
    const { leads = {} } = part;
    const valid =
      isRecord(leads) &&
      Object.values(leads).every(
        (lead) =>
          isRecord(lead) &&
          isFreePoint(lead.at) &&
          (lead.on === undefined ||
            connects(lead.on) ||
            (isRecord(lead.on) && wires.has(lead.on.wire))),
      );
    if (!valid) damaged(`the leads of ${String(part.name)} are unreadable`);
  }
  for (const note of collection('notes')) {
    if (!isPoint(note.at) || typeof note.text !== 'string') damaged('a note is unreadable');
  }
}
