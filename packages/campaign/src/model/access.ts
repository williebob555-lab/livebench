import { catalog, type InstrumentLimits } from '@livebench/catalog';
import type { CircuitDocument } from '@livebench/document';
import type { BenchAccess } from '@livebench/module';
import { alwaysThere, relatives } from '../content/relatives.ts';
import { adjustableParams } from './given.ts';
import { ownedEquipment, type Progress } from './progress.ts';
import type { Equipment, Path, Skill } from './types.ts';

interface World {
  skills: readonly Skill[];
  paths: readonly Path[];
  equipment: readonly Equipment[];
  /** Leads the user to a skill, or to the shop. */
  show(place: { skill: string } | 'shop'): void;
}

/** The best grade owned of an instrument. */
export function bestGrade(owned: readonly Equipment[], instrument: string): Equipment | undefined {
  return owned
    .filter((item) => item.instrument === instrument)
    .toSorted((a, b) => b.grade - a.grade)[0];
}

/** Swaps the instruments of a circuit for better ones that have been bought since. */
export function upgradeInstruments(document: CircuitDocument, owned: readonly Equipment[]): void {
  for (const part of Object.values(document.parts)) {
    const best = bestGrade(owned, part.type);
    if (!best) continue;
    const present = equipmentOf(owned, part.type, part.model);
    // A grade that is not owned, or the full instrument, was not chosen here. Leave it alone.
    if (!present || present.grade >= best.grade) continue;
    if (best.limits) part.model = best.limits.model;
    else delete part.model;
    // Every model has its own size.
    delete part.width;
  }
}

const equipmentOf = (owned: readonly Equipment[], type: string, model: string | undefined) =>
  owned.find((item) => item.instrument === type && item.limits?.model === model);

/**
 * What a campaign circuit may use: parts of passed skills, parts on loan for the skill being
 * worked on, and equipment that is owned.
 */
export function campaignAccess(
  progress: Progress,
  current: Skill | undefined,
  { skills, paths, equipment, show }: World,
): BenchAccess {
  const later = new Set(current?.challenge?.later);
  const parts = new Set(current?.parts.filter((part) => !later.has(part)));
  for (const skill of skills) {
    if (progress.passed.has(skill.id)) for (const part of skill.parts) parts.add(part);
  }
  const owned = ownedEquipment(progress, skills, equipment);
  const lastOfIntroduction = skills.findLast((skill) => skill.path === null);
  /** The skill that gives a part which no challenge is about. */
  const relativeOf = (type: string) =>
    skills.find((skill) => skill.id === relatives[type]) ?? lastOfIntroduction;
  const isInstrument = (type: string) => equipment.some((item) => item.instrument === type);

  return {
    part: (type) => {
      if (isInstrument(type)) {
        if (bestGrade(owned, type)) return { available: true };
        const giver = skills.find((skill) =>
          equipment.some((item) => item.id === skill.gift && item.instrument === type),
        );
        return {
          available: false,
          reason: giver
            ? `Comes with "${giver.title}", or buy one in the shop.`
            : 'Buy one in the shop.',
          show: () => show('shop'),
        };
      }
      if (parts.has(type) || alwaysThere.has(type)) return { available: true };
      const teachers = skills.filter((skill) => skill.parts.includes(type));
      const givers = teachers.length > 0 ? teachers : [relativeOf(type)];
      const [giver] = givers;
      if (!giver || progress.passed.has(giver.id)) return { available: true };
      const path = paths.find(({ id }) => id === giver.path);
      const where = path ? ` on the path "${path.title}"` : '';
      // Everyone comes through the introduction, so its parts need no second way.
      const others = path && givers.length > 1 ? ' and elsewhere' : '';
      return {
        available: false,
        reason: `Unlocks with "${giver.title}"${where}${others}.`,
        show: () => show({ skill: giver.id }),
      };
    },
    fixed: (partId, param) => {
      const given = current?.challenge?.given.find(({ id }) => id === partId);
      if (!current?.challenge || !given) return null;
      if (param && adjustableParams(given, current.challenge, catalog).has(param)) return null;
      return `Set by the challenge. The test uses the same ${given.role}.`;
    },
    limits: <T extends keyof InstrumentLimits>(type: T) =>
      (bestGrade(owned, type)?.limits ?? null) as InstrumentLimits[T] | null,
  };
}
