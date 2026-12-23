import { catalog } from '@livebench/catalog';
import type { DocumentStore } from '@livebench/document';
import { type BenchContext, CoreCommandError, fullAccess, type Setting } from '@livebench/module';
import { Observable } from '@livebench/ui';
import { equipment, partPrice, paths, rules, skillById, skills } from './content/index.ts';
import { campaignAccess, upgradeInstruments } from './model/access.ts';
import {
  addListening,
  type CheckResult,
  gradeReport,
  type Obstacle,
  prepareCheck,
  restoreGiven,
  startingCircuit,
} from './model/check.ts';
import {
  bonusKey,
  type CampaignEvent,
  ownedEquipment,
  type Progress,
  parseLog,
  serializeLog,
  skillState,
  stepKey,
  summarize,
} from './model/progress.ts';
import type { Equipment, Skill } from './model/types.ts';

export const TREE_SCREEN = 'campaign.tree';
export const CHALLENGE_PANEL = 'campaign.challenge';
export const GOALS_PIN = 'campaign.goals';
const LOG_KIND = 'Campaign/Progress';
const DAMAGED_LOG_KIND = 'Campaign/Damaged progress';

/** The goals are put up by themselves once, so that everyone knows of the card. */
const goalsShown: Setting<boolean> = {
  key: 'campaign.goalsShown',
  default: false,
  accepts: (value): value is boolean => typeof value === 'boolean',
};

/** What was earned while the LiveBench folder could not be written, as a log. */
const unsavedEvents: Setting<string> = {
  key: 'campaign.unsaved',
  default: '',
  accepts: (value): value is string => typeof value === 'string',
};

/** What passing brought, for celebrating it. */
export interface Winnings {
  skill: Skill;
  money: number;
  parts: string[];
  gift: Equipment | null;
  opened: Skill[];
}

export type CheckState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'obstacle'; obstacle: Obstacle }
  | { kind: 'failed'; message: string }
  | {
      kind: 'done';
      result: CheckResult;
      /** The circuit has been changed since. */
      outdated: boolean;
      cost: number;
      winnings: Winnings | null;
      /** Parts on the bench that were broken. The test used fresh ones. */
      broken: number;
    };

type NewEvent<E = CampaignEvent> = E extends CampaignEvent ? Omit<E, 'id' | 'at'> : never;

/** The campaign of this window: progress, the open challenge and checking it. */
export class Campaign {
  readonly progress = new Observable<Progress>(summarize([], rules.startingMoney));
  /** False until the saved progress has been read. */
  readonly ready = new Observable(false);
  /** The LiveBench folder is gone, and with it the progress. */
  readonly lost = new Observable(false);
  /** The skill shown beside the tree. */
  readonly selected = new Observable<string | null>(null);
  readonly view = new Observable<'tree' | 'shop'>('tree');
  readonly check = new Observable<CheckState>({ kind: 'idle' });
  /** The skill that the open circuit belongs to. */
  readonly current = new Observable<Skill | null>(null);

  readonly #bench: BenchContext;
  /** Passed, but not seen on the map yet. */
  #news: Winnings | null = null;
  #own: CampaignEvent[] = [];
  #others: CampaignEvent[] = [];
  /** What the last test was given. */
  #tested: string | null = null;
  /** Counts circuits and edits, so that a late result is not mistaken for a current one. */
  #revision = 0;

  constructor(bench: BenchContext) {
    this.#bench = bench;
  }

  start(): () => void {
    let stopWatching = () => {};
    const follow = () => {
      stopWatching();
      const store = this.#bench.circuit.get();
      const skill = store?.get().campaign?.skill;
      this.current.set((skill && skillById.get(skill)) || null);
      this.#revision += 1;
      this.check.set({ kind: 'idle' });
      stopWatching = store?.subscribe(() => this.#edited()) ?? (() => {});
      this.#updateAccess();
    };
    const stops = [
      this.#bench.circuit.subscribe(follow),
      this.#bench.logs.onChange(() => this.#load()),
      () => stopWatching(),
    ];
    follow();
    this.#load();
    return () => {
      for (const stop of stops) stop();
    };
  }

  stateOf(skill: Skill) {
    return skillState(skill, this.progress.get());
  }

  owned(): Equipment[] {
    return ownedEquipment(this.progress.get(), skills, equipment);
  }

  /** What the map has to show, once. */
  takeNews(): Winnings | null {
    const news = this.#news;
    this.#news = null;
    return news;
  }

  /** What to suggest: the first skill that can be started now. */
  next(): Skill {
    const open = skills.filter((skill) => this.stateOf(skill) === 'open');
    return open.find((skill) => skill.challenge) ?? open[0] ?? (skills[0] as Skill);
  }

  show(view: 'tree' | 'shop', skill?: string): void {
    this.view.set(view);
    if (skill) this.selected.set(skill);
    this.#bench.showScreen(TREE_SCREEN);
  }

  /** Opens the circuit of a challenge, or puts the starting parts on a new bench. */
  async open(skill: Skill): Promise<void> {
    const { challenge } = skill;
    if (!challenge || this.stateOf(skill) === 'locked') return;
    if (this.current.get()?.id !== skill.id) {
      const opened = await this.#bench.openCircuit(
        `Campaign/${skill.title.replace(/[:?]/g, '')}.livebench`,
        () => startingCircuit(skill, challenge, catalog),
      );
      if (!opened) return;
      const progress = this.progress.get();
      const wasBegun =
        progress.begun.has(skill.id) ||
        progress.passed.has(skill.id) ||
        [...progress.studied].some((key) => key.startsWith(`${skill.id}/`));
      if (opened === 'created' && wasBegun) {
        this.#bench.notify({
          tone: 'info',
          title: `"${skill.title}" starts afresh`,
          detail:
            'Its circuit was no longer in your LiveBench folder. What you have earned stays yours.',
        });
      }
      if (!progress.begun.has(skill.id)) this.#record({ kind: 'begun', skill: skill.id });
    }
    this.#bench.circuit
      .get()
      ?.edit('Use better instruments', (draft) => upgradeInstruments(draft, this.owned()));
    this.#bench.showScreen(null);
    if (!this.#bench.settings.get(goalsShown)) {
      this.#bench.settings.set(goalsShown, true);
      if (!this.#bench.pins.isPinned(GOALS_PIN).get()) this.#bench.pins.toggle(GOALS_PIN);
    }
    // The bench has to be on screen before it can show a panel.
    setTimeout(() => this.#bench.showPanel(CHALLENGE_PANEL));
  }

  buy(item: Equipment): void {
    if (this.progress.get().money < item.price || this.owned().includes(item)) return;
    this.#record({ kind: 'bought', equipment: item.id, price: item.price });
    this.#bench.cues.give('bought');
  }

  /** Remembers that a step of the theory is done. */
  study(skill: Skill, step: string): void {
    if (this.progress.get().studied.has(stepKey(skill.id, step))) return;
    this.#record({ kind: 'studied', skill: skill.id, step });
  }

  restoreGivenParts(): void {
    const challenge = this.current.get()?.challenge;
    if (!challenge) return;
    this.#bench.circuit
      .get()
      ?.edit('Restore given parts', (draft) => restoreGiven(draft, challenge, catalog));
  }

  /** Puts a speaker output on the bench and starts the circuit, so that it can be heard. */
  listen(): void {
    const places = this.current.get()?.challenge?.listen;
    if (!places) return;
    this.#bench.circuit
      .get()
      ?.edit('Listen to the circuit', (draft) => addListening(draft, places, catalog));
    setTimeout(() => this.#bench.runCommand('workspace.fit'));
  }

  async runCheck(): Promise<void> {
    const skill = this.current.get();
    const store = this.#bench.circuit.get();
    if (!skill?.challenge || !store || this.check.get().kind === 'running') return;
    const { challenge } = skill;
    const document = store.get();
    const access = this.#bench.access.get();
    const prepared = prepareCheck(document, challenge, catalog, (t) => access.part(t).available);
    if ('kind' in prepared) {
      this.check.set({ kind: 'obstacle', obstacle: prepared });
      return;
    }
    const revision = this.#revision;
    this.check.set({ kind: 'running' });
    this.#tested = JSON.stringify(prepared.trial);
    try {
      const report = await this.#bench.core.request('trial.run', prepared.trial);
      if (this.#bench.circuit.get() !== store) return;
      const result = gradeReport(report, challenge, document);
      const cost = this.#charge(skill, result);
      this.#bench.cues.give(result.passed ? 'passed' : 'notPassed');
      const winnings = result.passed ? this.#reward(skill, result) : null;
      const broken = this.#bench.status.get()?.failures ?? [];
      if (result.passed) await this.#replace(broken.map(({ device }) => device));
      if (this.#bench.circuit.get() !== store) return;
      this.check.set({
        kind: 'done',
        result,
        broken: broken.length,
        outdated: revision !== this.#revision && this.#isOutdated(),
        cost,
        winnings,
      });
    } catch (error) {
      if (!(error instanceof CoreCommandError)) throw error;
      if (this.#bench.circuit.get() !== store) return;
      this.check.set({ kind: 'failed', message: error.message });
    }
  }

  /** Puts fresh parts on the bench, so that it shows the circuit that has passed at work. */
  async #replace(devices: string[]): Promise<void> {
    for (const device of devices) {
      // A part can be gone or repaired by now, which is just as well.
      await this.#bench.core.request('circuit.repair', { device }).catch(() => {});
    }
  }

  #edited(): void {
    this.#revision += 1;
    const check = this.check.get();
    if (check.kind === 'done') {
      const outdated = this.#isOutdated();
      if (outdated !== check.outdated) this.check.set({ ...check, outdated });
    } else if (check.kind !== 'running') this.check.set({ kind: 'idle' });
  }

  /** Moving parts and turning given knobs, as many challenges ask for, does not change the test. */
  #isOutdated(): boolean {
    const challenge = this.current.get()?.challenge;
    const document = this.#bench.circuit.get()?.get();
    if (!challenge || !document) return true;
    const prepared = prepareCheck(document, challenge, catalog, () => true);
    return 'kind' in prepared || JSON.stringify(prepared.trial) !== this.#tested;
  }

  #charge(skill: Skill, result: CheckResult): number {
    if (rules.destroyedParts === 'free') return 0;
    const parts = result.destroyed
      .filter((part) => !part.given)
      .map(({ type }) => ({ type, price: partPrice(type) }));
    const total = parts.reduce((sum, part) => sum + part.price, 0);
    // Nobody goes into debt: what cannot be paid for is forgiven.
    if (total === 0 || total > this.progress.get().money) return 0;
    this.#record({ kind: 'destroyed', skill: skill.id, parts });
    return total;
  }

  /** Null if there was nothing left to win. */
  #reward(skill: Skill, result: CheckResult): Winnings | null {
    const { challenge } = skill;
    if (!challenge) return null;
    const before = this.progress.get();
    const wasPassed = before.passed.has(skill.id);
    const stateBefore = new Map(skills.map((s) => [s.id, skillState(s, before)]));
    const events: NewEvent[] = wasPassed
      ? []
      : [{ kind: 'passed', skill: skill.id, reward: challenge.reward }];
    for (const bonus of challenge.bonuses) {
      if (!result.bonuses[bonus.id]?.met) continue;
      if (before.bonuses.has(bonusKey(skill.id, bonus.id))) continue;
      events.push({ kind: 'bonus', skill: skill.id, bonus: bonus.id, reward: bonus.reward });
    }
    if (events.length === 0) return null;
    this.#record(...events);
    const after = this.progress.get();
    const had = new Set(skills.filter((s) => before.passed.has(s.id)).flatMap((s) => s.parts));
    const winnings: Winnings = {
      skill,
      money: after.money - before.money,
      parts: wasPassed ? [] : skill.parts.filter((part) => !had.has(part)),
      gift: wasPassed ? null : (equipment.find((item) => item.id === skill.gift) ?? null),
      opened: skills.filter(
        (s) => stateBefore.get(s.id) === 'locked' && skillState(s, after) === 'open',
      ),
    };
    if (!wasPassed) this.#news = winnings;
    return winnings;
  }

  async #load(): Promise<void> {
    try {
      const logs = await this.#bench.logs.read(LOG_KIND);
      const unsaved = parseLog(this.#bench.settings.get(unsavedEvents)) ?? [];
      this.lost.set(logs === null);
      if (!logs) {
        // The app says so. Until the folder is back, new events are kept on this computer.
        this.ready.set(false);
        this.#own = union(this.#own, unsaved);
        this.#update();
        return;
      }
      const { own, others } = logs;
      let events = own === null ? [] : parseLog(own);
      if (events === null) {
        // Keep it for a rescue by hand, and go on, so that nothing earned from now on is lost.
        await this.#bench.logs.write(DAMAGED_LOG_KIND, own ?? '');
        events = [];
        this.#bench.notify({
          tone: 'problem',
          title: 'Your campaign progress on this computer was damaged',
          detail:
            'A copy of the file is in the LiveBench folder, under Campaign. Progress from your other devices is still there.',
        });
      }
      // Events recorded while reading are not in the file yet.
      this.#own = union(events, this.#own, unsaved);
      this.#others = others.flatMap((text) => parseLog(text) ?? []);
      this.#update();
      this.ready.set(true);
      if (this.#own.length > events.length) this.#save();
    } catch (error) {
      this.#bench.notify({
        tone: 'problem',
        title: 'Your campaign progress could not be read',
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }

  #record(...events: NewEvent[]): void {
    const at = Date.now();
    this.#own = [
      ...this.#own,
      ...events.map((event) => ({ ...event, id: crypto.randomUUID(), at }) as CampaignEvent),
    ];
    this.#update();
    this.#save();
  }

  async #save(): Promise<void> {
    const { settings, logs } = this.#bench;
    const text = serializeLog(this.#own);
    // Never replace a file that could not be read.
    if (!this.ready.get()) return settings.set(unsavedEvents, text);
    try {
      await logs.write(LOG_KIND, text);
      if (settings.get(unsavedEvents)) settings.set(unsavedEvents, '');
    } catch {
      settings.set(unsavedEvents, text);
      this.#bench.notify({
        tone: 'problem',
        title: 'Your campaign progress is not in your LiveBench folder yet',
        detail: 'It is kept on this computer, and goes there as soon as the folder can be written.',
      });
    }
  }

  #update(): void {
    this.progress.set(summarize([...this.#others, ...this.#own], rules.startingMoney));
    this.#updateAccess();
  }

  #updateAccess(): void {
    const store: DocumentStore | null = this.#bench.circuit.get();
    const skill = this.current.get() ?? undefined;
    this.#bench.access.set(
      store?.get().campaign
        ? campaignAccess(this.progress.get(), skill, {
            skills,
            paths,
            equipment,
            show: (place) =>
              place === 'shop' ? this.show('shop') : this.show('tree', place.skill),
          })
        : fullAccess,
    );
  }
}

function union(...logs: CampaignEvent[][]): CampaignEvent[] {
  return [...new Map(logs.flat().map((event) => [event.id, event])).values()];
}
