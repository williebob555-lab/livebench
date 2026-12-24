import type { Equipment, Skill } from './types.ts';

/**
 * Progress is a log of things that happened. Every device appends to a log of its own, so two
 * devices never write the same file, and the state is worked out from all logs together.
 *
 * A reset begins a new run, and only the events of the newest run count. That way, it also clears
 * what another device did before it heard of the reset, whatever the clocks of the two say.
 */
export type CampaignEvent = {
  id: string;
  at: number;
  /** How often the campaign had been reset by then. Never, if it is left out. */
  run?: number;
} & (
  | { kind: 'reset' }
  | { kind: 'passed'; skill: string; reward: number }
  | { kind: 'bonus'; skill: string; bonus: string; reward: number }
  | { kind: 'bought'; equipment: string; price: number }
  | { kind: 'destroyed'; skill: string; parts: { type: string; price: number }[] }
  | { kind: 'studied'; skill: string; step: string }
  | { kind: 'begun'; skill: string }
  /** Begun again after it was passed, and passed once more. */
  | { kind: 'restarted' | 'repeated'; skill: string }
);

export interface Progress {
  money: number;
  passed: ReadonlySet<string>;
  /** '<skill>/<bonus>' */
  bonuses: ReadonlySet<string>;
  equipment: ReadonlySet<string>;
  /** Steps of the theory that are done: '<skill>/<step>' */
  studied: ReadonlySet<string>;
  /** Skills whose challenge has been opened. */
  begun: ReadonlySet<string>;
  /** Passed skills that were restarted, and have not been solved again since. */
  replaying: ReadonlySet<string>;
}

export type SkillState = 'locked' | 'open' | 'passed';

export const stepKey = (skill: string, step: string): string => `${skill}/${step}`;

export const bonusKey = (skill: string, bonus: string): string => `${skill}/${bonus}`;

/** The run that the campaign is in, counted from 0. */
export function latestRun(events: Iterable<CampaignEvent>): number {
  let latest = 0;
  for (const { run = 0 } of events) latest = Math.max(latest, run);
  return latest;
}

/** The same whatever order the logs arrive in, and however often an event is repeated. */
export function summarize(events: Iterable<CampaignEvent>, startingMoney: number): Progress {
  const unique = new Map<string, CampaignEvent>();
  const all = [...events];
  const latest = latestRun(all);
  for (const event of all) if ((event.run ?? 0) === latest) unique.set(event.id, event);
  const ordered = [...unique.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));

  const passed = new Set<string>();
  const bonuses = new Set<string>();
  const equipment = new Set<string>();
  const studied = new Set<string>();
  const begun = new Set<string>();
  const replaying = new Set<string>();
  let cents = Math.round(startingMoney * 100);
  /** Passing or buying the same thing on two devices before they synced counts once. */
  const first = (set: Set<string>, key: string) => !set.has(key) && set.add(key);
  for (const event of ordered) {
    switch (event.kind) {
      case 'passed':
        if (first(passed, event.skill)) cents += Math.round(event.reward * 100);
        break;
      case 'bonus':
        if (first(bonuses, bonusKey(event.skill, event.bonus))) {
          cents += Math.round(event.reward * 100);
        }
        break;
      case 'bought':
        if (first(equipment, event.equipment)) cents -= Math.round(event.price * 100);
        break;
      case 'destroyed':
        for (const part of event.parts) cents -= Math.round(part.price * 100);
        break;
      case 'studied':
        studied.add(stepKey(event.skill, event.step));
        break;
      case 'begun':
        begun.add(event.skill);
        break;
      case 'restarted':
        replaying.add(event.skill);
        break;
      case 'repeated':
        replaying.delete(event.skill);
        break;
    }
  }
  return { money: cents / 100, passed, bonuses, equipment, studied, begun, replaying };
}

export function skillState(skill: Skill, progress: Progress): SkillState {
  if (progress.passed.has(skill.id)) return 'passed';
  const open = skill.after.length === 0 || skill.after.some((id) => progress.passed.has(id));
  return open ? 'open' : 'locked';
}

/** Equipment that is owned: bought, or given for passing a skill. */
export function ownedEquipment(
  progress: Progress,
  skills: readonly Skill[],
  equipment: readonly Equipment[],
): Equipment[] {
  const gifts = new Set(
    skills.filter((skill) => progress.passed.has(skill.id)).map((skill) => skill.gift),
  );
  return equipment.filter((item) => progress.equipment.has(item.id) || gifts.has(item.id));
}

const isEvent = (value: unknown): value is CampaignEvent => {
  const event = value as Partial<CampaignEvent> | null;
  if (typeof event?.id !== 'string' || typeof event.at !== 'number') return false;
  if (event.run !== undefined && !(Number.isSafeInteger(event.run) && event.run >= 0)) return false;
  switch (event.kind) {
    case 'passed':
      return typeof event.skill === 'string' && Number.isFinite(event.reward);
    case 'bonus':
      return (
        typeof event.skill === 'string' &&
        typeof event.bonus === 'string' &&
        Number.isFinite(event.reward)
      );
    case 'bought':
      return typeof event.equipment === 'string' && Number.isFinite(event.price);
    case 'destroyed':
      return Array.isArray(event.parts) && event.parts.every((p) => Number.isFinite(p?.price));
    case 'studied':
      return typeof event.skill === 'string' && typeof event.step === 'string';
    case 'begun':
    case 'restarted':
    case 'repeated':
      return typeof event.skill === 'string';
    case 'reset':
      return event.run !== undefined;
    default:
      return false;
  }
};

interface LogFile {
  format: 'livebench-campaign';
  version: 1;
  events: CampaignEvent[];
}

export function serializeLog(events: readonly CampaignEvent[]): string {
  const file: LogFile = { format: 'livebench-campaign', version: 1, events: [...events] };
  return `${JSON.stringify(file, null, 1)}\n`;
}

/** Null if the text is not a log. Events that this version does not know are left out. */
export function parseLog(text: string): CampaignEvent[] | null {
  try {
    const file = JSON.parse(text) as Partial<LogFile> | null;
    if (file?.format !== 'livebench-campaign' || !Array.isArray(file.events)) return null;
    return file.events.filter(isEvent);
  } catch {
    return null;
  }
}
