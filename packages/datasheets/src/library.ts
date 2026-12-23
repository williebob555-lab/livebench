import { transistors } from './sheets/transistors.ts';
import type { DataSheet } from './types.ts';

export const sheets: DataSheet[] = [...transistors];

/** Every address that a sheet links to. */
export const sourceUrls: ReadonlySet<string> = new Set(
  sheets.flatMap(({ sources }) => sources.map(({ url }) => url)),
);

const byId = new Map(sheets.map((sheet) => [sheet.id, sheet]));

export const sheetById = (id: string): DataSheet | undefined => byId.get(id);

/** The sheet of a real part, or the one for all parts of its type. */
export function sheetFor(type: string, preset?: string): DataSheet | undefined {
  const ofType = sheets.filter((sheet) => sheet.part?.type === type);
  return (
    ofType.find((sheet) => preset !== undefined && sheet.part?.preset === preset) ??
    ofType.find((sheet) => sheet.part?.preset === undefined)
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
