import type { Catalog, PartCategory, PartDefinition } from '@livebench/catalog';

export interface Found {
  definition: PartDefinition;
  preset?: string;
  /** Shown next to the name: the preset's description, or what the part does. */
  description: string;
}

/** Finds parts by name, by purpose, or by the name of a real part such as '2N3904'. */
export function searchParts(catalog: Catalog, query: string): Found[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results: { found: Found; score: number }[] = [];
  for (const definition of catalog.all()) {
    const { name, keywords, explanation, presets, category } = definition;
    const score = match(words, name, [...keywords, category], explanation.summary);
    if (score > 0) {
      results.push({ found: { definition, description: explanation.summary }, score });
    }
    if (words.length === 0) continue;
    for (const { id, description } of presets ?? []) {
      const presetScore = match(words, id, [name], description);
      if (presetScore > 0 && match(words, name, keywords, '') === 0) {
        // Below a part that matches as well, since that one offers all its real parts.
        const found = { definition, preset: id, description };
        results.push({ found, score: presetScore / 2 });
      }
    }
  }
  return results.sort((a, b) => b.score - a.score).map(({ found }) => found);
}

/** Every word has to match somewhere. The start of the name counts most. */
function match(words: string[], name: string, keywords: string[], text: string): number {
  const title = name.toLowerCase();
  const extra = keywords.map((keyword) => keyword.toLowerCase());
  let total = 1;
  for (const word of words) {
    if (title.startsWith(word)) total += 10;
    else if (title.includes(word)) total += 6;
    else if (extra.some((keyword) => keyword.startsWith(word))) total += 5;
    else if (extra.some((keyword) => keyword.includes(word))) total += 2;
    else if (word.length > 2 && text.toLowerCase().includes(word)) total += 1;
    else return 0;
  }
  return total;
}

export const categoryNames: Record<PartCategory, string> = {
  power: 'Power',
  passive: 'Passive',
  semiconductor: 'Semiconductors',
  integrated: 'Integrated circuits',
  electromechanical: 'Switches and controls',
  audio: 'Audio',
  instrument: 'Instruments and board',
};

/** Short enough for the tabs along the list. */
export const categoryTabs: Record<PartCategory, string> = {
  power: 'Power',
  passive: 'Passive',
  semiconductor: 'Semiconductors',
  integrated: 'Chips',
  electromechanical: 'Controls',
  audio: 'Audio',
  instrument: 'Instruments',
};
