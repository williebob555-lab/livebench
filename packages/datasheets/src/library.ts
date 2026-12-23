import { catalog } from '@livebench/catalog';
import { amplifiers } from './sheets/amplifiers.ts';
import { chips } from './sheets/chips.ts';
import { controls } from './sheets/controls.ts';
import { diodes } from './sheets/diodes.ts';
import { leds } from './sheets/leds.ts';
import { logic } from './sheets/logic.ts';
import { passive } from './sheets/passive.ts';
import { regulators } from './sheets/regulators.ts';
import { transistors } from './sheets/transistors.ts';
import { zeners } from './sheets/zeners.ts';
import type { DataSheet } from './types.ts';

export const sheets: DataSheet[] = [
  ...passive,
  ...diodes,
  ...leds,
  ...transistors,
  ...zeners,
  ...regulators,
  ...amplifiers,
  ...chips,
  ...logic,
  ...controls,
];

/** Every address that a sheet links to. */
export const sourceUrls: ReadonlySet<string> = new Set(
  sheets.flatMap(({ sources }) => sources.map(({ url }) => url)),
);

const byId = new Map(sheets.map((sheet) => [sheet.id, sheet]));

/** Whether the bench has this real part. Some that people own are described before they are simulated. */
export function isOnBench({ part }: DataSheet): boolean {
  const definition = part && catalog.get(part.type);
  if (!definition) return false;
  return part.preset === undefined || !!definition.presets?.some(({ id }) => id === part.preset);
}

export const sheetById = (id: string): DataSheet | undefined => byId.get(id);

/** The sheet of a real part, or the one for all parts of its type. */
export function sheetFor(type: string, preset?: string): DataSheet | undefined {
  const ofType = sheets.filter((sheet) => sheet.part?.type === type);
  return (
    ofType.find((sheet) => preset !== undefined && sheet.part?.preset === preset) ??
    // Such as another class of the same part.
    ofType.find((sheet) => preset !== undefined && sheet.aliases?.includes(preset)) ??
    ofType.find((sheet) => sheet.part?.preset === undefined) ??
    // One of the amplifiers in a chip, drawn on its own.
    (preset === undefined ? undefined : byId.get(preset))
  );
}

export function searchSheets(query: string): DataSheet[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (sheet: DataSheet) => {
    const text = [sheet.id, ...(sheet.aliases ?? []), sheet.kind, sheet.lead]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const starts = (sheet: DataSheet) => (sheet.id.toLowerCase().startsWith(words[0] ?? '') ? 0 : 1);
  return sheets.filter(matches).sort((a, b) => starts(a) - starts(b));
}

export * from './types.ts';
