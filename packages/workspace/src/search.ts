import { type Catalog, type PartCategory, type PartDefinition, partKey } from '@livebench/catalog';
import { inSentence } from './labels.ts';

export interface Found {
  definition: PartDefinition;
  preset?: string;
  /** Shown next to the name: the preset's description, or what the part does. */
  description: string;
}

/**
 * Finds parts by name, by purpose, or by the name of a real part such as '2N3904'. The user's own
 * parts come before others that match as well.
 */
export function searchParts(
  catalog: Catalog,
  query: string,
  owned: ReadonlySet<string> = new Set(),
): Found[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results: { found: Found; score: number }[] = [];
  for (const definition of catalog.all()) {
    if (definition.isUnlisted) continue;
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
        const own = owned.has(partKey(definition.type, id)) ? OWN : 0;
        results.push({ found, score: presetScore / 2 + own });
      }
    }
  }
  const seen = new Set<string>();
  return results
    .sort((a, b) => b.score - a.score)
    .map(({ found }) => found)
    .filter(({ preset }) => {
      // A real part such as the LM358 can be found as one amplifier or as the whole chip.
      if (preset === undefined) return true;
      if (seen.has(preset)) return false;
      seen.add(preset);
      return true;
    });
}

/** What it is called in a list. 'red' alone says too little, while '2N3904' says it all. */
export function nameInList({
  definition,
  preset,
}: {
  definition: PartDefinition;
  preset?: string | undefined;
}): string {
  if (preset === undefined) return definition.name;
  if (/\d/.test(preset)) return preset;
  return `${preset.charAt(0).toUpperCase()}${preset.slice(1)} ${inSentence(definition.name)}`;
}

/** The user's own parts, real ones by their number, in the order of the catalog. */
export function ownParts(catalog: Catalog, owned: ReadonlySet<string>): Found[] {
  return catalog.all().flatMap((definition): Found[] => {
    const { type, presets = [], explanation, simulation } = definition;
    const own = presets
      .filter(({ id }) => owned.has(partKey(type, id)))
      .map(({ id, description }) => ({ definition, preset: id, description }));
    // A row of zeners from 2.7 to 33 V is one drawer, not a page of pictures.
    if (own.length > 0 && own.length <= MANY) return own;
    // Ground and connectors are always at hand: nothing about them is a matter of the kit.
    const isOwn =
      own.length > 0 ||
      owned.has(type) ||
      simulation.kind === 'ground' ||
      type.startsWith('screw-terminal') ||
      type.startsWith('pin-header');
    return isOwn ? [{ definition, description: explanation.summary }] : [];
  });
}

/** More real parts of one type than this are listed as that type. */
const MANY = 12;

/** Lifts the user's own parts over others that match about as well. */
const OWN = 1;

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
  logic: 'Digital logic',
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
  logic: 'Logic',
  electromechanical: 'Controls',
  audio: 'Audio',
  instrument: 'Instruments',
};
