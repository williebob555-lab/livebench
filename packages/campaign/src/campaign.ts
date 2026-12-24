import { catalog } from '@livebench/catalog';
import type { DocumentStore } from '@livebench/document';
import {
  type BenchContext,
  CORNERS,
  CoreCommandError,
  type Corner,
  fullAccess,
  type Pin,
  type Setting,
} from '@livebench/module';
import { Observable, type Readable } from '@livebench/ui';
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
import { type Condition, conditionsOf, restoreSettings } from './model/given.ts';
import { AGAIN, guideOf } from './model/guide.ts';
import { applyChange, type Handout, helpWith } from './model/helping.ts';
import {
  bonusKey,
  type CampaignEvent,
  latestRun,
  ownedEquipment,
  type Progress,
  parseLog,
  serializeLog,
  skillState,
  stepKey,
  summarize,
} from './model/progress.ts';
import type { Challenge, Equipment, GuideStep, Skill } from './model/types.ts';

export const TREE_SCREEN = 'campaign.tree';
export const CHALLENGE_PANEL = 'campaign.challenge';
export const GOALS_PIN = 'campaign.goals';
const LOG_KIND = 'Campaign/Progress';
const DAMAGED_LOG_KIND = 'Campaign/Damaged progress';

/** The card with the goals, or null for those who have closed it. */
export const goalsCard: Setting<Pin | null> = {
  key: 'campaign.goalsCard',
  default: { id: GOALS_PIN, corner: 'top-left' },
  accepts: (value): value is Pin | null =>
    value === null || CORNERS.includes((value as Pin | undefined)?.corner as Corner),
};

/** Whether challenges lead the way step by step. Those who know their way switch it off. */
const isGuided: Setting<boolean> = {
  key: 'campaign.guided',
  default: true,
  accepts: (value): value is boolean => typeof value === 'boolean',
};

/** The key under which progress remembers a step of the way through a challenge. */
const wayKey = (step: GuideStep): string => `way:${step.id}`;

/** Where the learner is on the way through the open challenge. */
export interface Way {
  /** Index of the step on show. After the last one comes the test. */
  at: number;
  /** Ids of the steps that are worked out. */
  worked: ReadonlySet<string>;
  /** Whether the learner has asked to be led. */
  begun: boolean;
}

/** What was earned while the LiveBench folder could not be written, as a log. */
const unsavedEvents: Setting<string> = {
  key: 'campaign.unsaved',
  default: '',
  accepts: (value): value is string => typeof value === 'string',
};

/**
 * The run that this computer knew of last. It tells when another device has reset the campaign, and
 * which run it is while the LiveBench folder cannot be read.
 */
const knownRun: Setting<number> = {
  key: 'campaign.run',
  default: 0,
  accepts: (value): value is number => Number.isSafeInteger(value) && Number(value) >= 0,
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
      /** Where a test had other settings than the bench, by test. */
      conditions: Record<string, Condition[]>;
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
  /** The user is being asked whether to begin the campaign again. */
  readonly askingReset = new Observable(false);
  readonly check = new Observable<CheckState>({ kind: 'idle' });
  /** The skill that the open circuit belongs to. */
  readonly current = new Observable<Skill | null>(null);

  readonly way = new Observable<Way>({ at: 0, worked: new Set(), begun: false });
  readonly guided: Readable<boolean>;

  readonly #bench: BenchContext;
  /** Passed, but not seen on the map yet. */
  #news: Winnings | null = null;
  #own: CampaignEvent[] = [];
  #others: CampaignEvent[] = [];
  /** How often the campaign has been reset. */
  #run: number;
  #stopWatching = () => {};
  #stopCard = () => {};
  /** What the last test was given. */
  #tested: string | null = null;
  /** Counts circuits and edits, so that a late result is not mistaken for a current one. */
  #revision = 0;

  constructor(bench: BenchContext) {
    this.#bench = bench;
    this.guided = bench.settings.watch(isGuided);
    this.#run = bench.settings.get(knownRun);
  }

  start(): () => void {
    const stops = [
      this.#bench.circuit.subscribe(() => this.#follow()),
      this.#bench.logs.onChange(() => this.#load()),
      () => this.#stopWatching(),
    ];
    this.#follow();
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

  /** What can be started because this one is passed, on its own path. A choice if several. */
  following(skill: Skill): Skill[] {
    return skills.filter(
      (each) =>
        each.path === skill.path &&
        each.challenge !== undefined &&
        each.after.includes(skill.id) &&
        this.stateOf(each) === 'open',
    );
  }

  /** On to the next challenge, or to the map where there is a choice or the path ends. */
  goOn(skill: Skill): Promise<void> | void {
    const [next, ...others] = this.following(skill);
    if (next && others.length === 0) return this.open(next);
    this.show('tree', next?.id ?? skill.id);
  }

  show(view: 'tree' | 'shop', skill?: string): void {
    this.view.set(view);
    if (skill) this.selected.set(skill);
    this.#bench.showScreen(TREE_SCREEN);
  }

  /** Passed, and not being solved once more. Only then its conclusions are on show. */
  isSolved(skill: Skill): boolean {
    const { passed, replaying } = this.progress.get();
    return passed.has(skill.id) && !replaying.has(skill.id);
  }

  /** Its circuit has been opened before, so there is something to continue. */
  wasBegun(skill: Skill): boolean {
    const { begun, passed, studied } = this.progress.get();
    return (
      begun.has(skill.id) ||
      passed.has(skill.id) ||
      [...studied].some((key) => key.startsWith(`${skill.id}/`))
    );
  }

  /**
   * Opens the circuit of a challenge, or puts the starting parts on a new bench. With `restart` it
   * always does the latter, and the earlier circuit moves to the "Older versions" folder.
   */
  async open(skill: Skill, { restart = false } = {}): Promise<void> {
    const { challenge } = skill;
    if (!challenge || this.stateOf(skill) === 'locked') return;
    if (restart || this.current.get()?.id !== skill.id) {
      // One from before a reset can still arrive from another device.
      if (this.#run > 0 && !(await this.#retireCircuits())) return;
      // Once it is open, its first step may count as done.
      const wasBegun = this.wasBegun(skill);
      const opened = await this.#bench.openCircuit(
        `Campaign/${skill.title.replace(/[:?]/g, '')}.livebench`,
        () => startingCircuit(skill, challenge, catalog, this.#run),
        { restart },
      );
      if (!opened) return;
      if (opened === 'created' && !restart && wasBegun) {
        this.#bench.notify({
          tone: 'info',
          title: `"${skill.title}" starts afresh`,
          detail:
            'Its circuit was no longer in your LiveBench folder. What you have earned stays yours.',
        });
      }
      const { begun, passed } = this.progress.get();
      if (!begun.has(skill.id)) this.#record({ kind: 'begun', skill: skill.id });
      if (restart && passed.has(skill.id)) this.#record({ kind: 'restarted', skill: skill.id });
      if (restart) this.way.set({ at: 0, worked: new Set(), begun: false });
    }
    this.#bench.circuit
      .get()
      ?.edit('Use better instruments', (draft) => upgradeInstruments(draft, this.owned()));
    this.#restoreSettings(challenge);
    this.#bench.showScreen(null);
    // The bench has to be on screen before it can show a panel.
    setTimeout(() => this.#bench.showPanel(CHALLENGE_PANEL));
  }

  /** Begins the campaign again from nothing. Resolves to false if that was not possible. */
  async reset(): Promise<boolean> {
    if (!this.ready.get()) return false;
    const run = this.#run + 1;
    if (!(await this.#retireCircuits(run))) return false;
    this.#news = null;
    this.selected.set(null);
    this.#record({ kind: 'reset', run });
    // Closing the open challenge has led to the start screen.
    this.show('tree');
    this.#bench.notify({
      tone: 'info',
      title: 'Your campaign starts from the beginning',
      detail: 'Your earlier challenge circuits are in the "Older versions" folder.',
    });
    return true;
  }

  buy(item: Equipment): void {
    if (this.progress.get().money < item.price || this.owned().includes(item)) return;
    this.#record({ kind: 'bought', equipment: item.id, price: item.price });
    this.#bench.cues.give('bought');
  }

  /** Whether the goals show on the bench while another panel covers the challenge. */
  wantGoalsCard(isWanted: boolean): void {
    this.#bench.settings.set(goalsCard, isWanted ? goalsCard.default : null);
  }

  /**
   * Takes the card with the goals off the bench for as long as the challenge has a panel of its
   * own on show. Ends when the result is called.
   */
  coverGoals(): () => void {
    const { pins, settings } = this.#bench;
    const find = () => pins.list.get().find(({ id }) => id === GOALS_PIN);
    // Taking it off here is no wish to be without it.
    this.#stopCard();
    const card = find();
    if (card) {
      settings.set(goalsCard, card);
      pins.close(GOALS_PIN);
    }
    return () => {
      const wanted = settings.get(goalsCard);
      if (!wanted || find()) return;
      pins.toggle(GOALS_PIN);
      pins.move(GOALS_PIN, wanted.corner);
      if (wanted.width !== undefined) pins.change(GOALS_PIN, { width: wanted.width });
      // Closed by hand, it stays away.
      this.#stopCard = pins.list.subscribe(() => {
        if (!find()) settings.set(goalsCard, null);
      });
    };
  }

  /** Remembers that a step of the theory is done. */
  study(skill: Skill, step: string): void {
    if (this.progress.get().studied.has(stepKey(skill.id, step))) return;
    this.#record({ kind: 'studied', skill: skill.id, step });
  }

  setGuided(on: boolean): void {
    this.#bench.settings.set(isGuided, on);
  }

  /** Shows another step of the way. */
  goTo(at: number): void {
    this.way.set({ ...this.way.get(), at, begun: true });
  }

  /** Remembers that a step of the way is worked out. */
  work(step: GuideStep): void {
    const skill = this.current.get();
    if (!skill) return;
    const way = this.way.get();
    this.way.set({ ...way, worked: new Set([...way.worked, step.id]) });
    this.study(skill, wayKey(step));
  }

  /** Hands out a part of the open challenge, ready with its values. */
  take({ type, preset, params, name }: Handout, withPointer: boolean): void {
    this.#bench.valueInHand.taker?.hold(
      {
        type,
        ...(preset !== undefined && { preset }),
        ...(params && { params }),
        ...(name !== undefined && { name }),
      },
      withPointer,
    );
  }

  /** Does on the bench what a step asks for, as far as it is not done, and lets it run. */
  build(step: GuideStep): void {
    const skill = this.current.get();
    const store = this.#bench.circuit.get();
    const guide = skill && guideOf(skill);
    if (!skill?.challenge || !guide || !store) return;
    const { assembly, changes } = helpWith(store.get(), skill.challenge, guide, step, catalog);
    const { core, runCommand, valueInHand } = this.#bench;
    // As on a real bench: switch off, change something, and switch on again. New parts have no
    // charge yet, and put into a running circuit, they could send a jolt through the others.
    const wasRunning = core.frame.get()?.playing ?? false;
    if (wasRunning) runCommand('transport.toggle');
    const isRewired = assembly.wires.length > 0 || (assembly.remove?.length ?? 0) > 0;
    if (assembly.parts.length > 0 || isRewired) {
      valueInHand.taker?.build(assembly);
      if (assembly.parts.length > 0) setTimeout(() => runCommand('workspace.fit'));
    }
    if (changes.length > 0) {
      store.edit(changes.length > 1 ? 'Change the values' : 'Change a value', (draft) => {
        for (const change of changes) applyChange(draft, change);
      });
    }
    // With a connection missing, the others could get more than they stand.
    const { yours } = helpWith(store.get(), skill.challenge, guide, step, catalog);
    if (yours && yours.open.length > 0) runCommand('transport.startOver');
    else if (wasRunning) runCommand('transport.runFromStart');
    else this.tryOut(step);
  }

  /** Runs what a step has built, if there is something to see. */
  tryOut(step: GuideStep): void {
    const skill = this.current.get();
    const steps = (skill && guideOf(skill)?.steps) ?? [];
    // The next step may ask what the bench shows, and then it should not have to be started first.
    const isWatched = step.watch !== undefined || steps[steps.indexOf(step) + 1]?.watch;
    this.#bench.runCommand(isWatched ? 'transport.runFromStart' : 'transport.startOver');
  }

  /** The exercise after a challenge pays once. */
  understand(skill: Skill): void {
    const { passed, bonuses } = this.progress.get();
    if (!passed.has(skill.id) || bonuses.has(bonusKey(skill.id, AGAIN))) return;
    this.#record({ kind: 'bonus', skill: skill.id, bonus: AGAIN, reward: rules.again });
    this.#bench.cues.give('passed');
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
    // Undo, or a file from an older version, can have brought other values back.
    this.#restoreSettings(challenge);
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
      if (result.passed && this.progress.get().replaying.has(skill.id)) {
        this.#record({ kind: 'repeated', skill: skill.id });
      }
      const broken = this.#bench.status.get()?.failures ?? [];
      if (result.passed) await this.#replace(broken.map(({ device }) => device));
      if (this.#bench.circuit.get() !== store) return;
      this.check.set({
        kind: 'done',
        result,
        conditions: Object.fromEntries(
          challenge.tests.map(({ id }) => [id, conditionsOf(challenge, id, document, catalog)]),
        ),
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

  /** Moves the circuits of challenges from before this run out of the way. */
  async #retireCircuits(run = this.#run): Promise<boolean> {
    try {
      await this.#bench.retireChallenges(run);
      return true;
    } catch (error) {
      this.#bench.notify({
        tone: 'problem',
        title: 'Your earlier challenge circuits could not be put away',
        detail: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /** The test uses the challenge's own values, so the bench must have them too. */
  #restoreSettings(challenge: Challenge): void {
    const store = this.#bench.circuit.get();
    if (!store) return;
    const names = restoreSettings(structuredClone(store.get()), challenge, catalog);
    if (names.length === 0) return;
    store.edit('Restore given settings', (draft) => {
      restoreSettings(draft, challenge, catalog);
    });
    const list = new Intl.ListFormat('en', { type: 'conjunction' }).format(names);
    this.#bench.notify({
      tone: 'info',
      title: `${list} ${names.length === 1 ? 'has its' : 'have their'} own values again`,
      detail:
        'Changes to the parts of a challenge do not reach its test, so its readings could not match your bench.',
    });
  }

  /** Whether the open circuit belongs to the campaign as it is now, and not to one before a reset. */
  #isOfThisRun(): boolean {
    const mark = this.#bench.circuit.get()?.get().campaign;
    return mark !== undefined && (mark.run ?? 0) === this.#run;
  }

  /** Takes over the circuit that is open now. */
  #follow(): void {
    this.#stopWatching();
    const store = this.#bench.circuit.get();
    const skill = this.#isOfThisRun() && store?.get().campaign?.skill;
    this.current.set((skill && skillById.get(skill)) || null);
    this.way.set(this.#wayFromStart());
    this.#revision += 1;
    this.check.set({ kind: 'idle' });
    this.#stopWatching = store?.subscribe(() => this.#edited()) ?? (() => {});
    this.#updateAccess();
  }

  /** Goes on where the learner left, or from the start for a challenge that is solved once more. */
  #wayFromStart(): Way {
    const skill = this.current.get();
    const steps = (skill && guideOf(skill)?.steps) ?? [];
    const { studied, replaying } = this.progress.get();
    const worked =
      skill && !replaying.has(skill.id)
        ? steps.filter((step) => studied.has(stepKey(skill.id, wayKey(step))))
        : [];
    const first = steps.findIndex((step) => !worked.includes(step));
    return {
      at: first < 0 ? Math.max(0, steps.length - 1) : first,
      worked: new Set(worked.map(({ id }) => id)),
      begun: worked.length > 0,
    };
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
      const known = this.#bench.settings.get(knownRun);
      this.ready.set(true);
      this.#update();
      const { worked, begun } = this.way.get();
      if (worked.size === 0 && !begun) this.way.set(this.#wayFromStart());
      if (this.#own.length > events.length) this.#save();
      if (this.#run > known && (await this.#retireCircuits()) && this.#own.length > 0) {
        this.#bench.notify({
          tone: 'info',
          title: 'Your campaign was reset on another device',
          detail: 'Your earlier challenge circuits are in the "Older versions" folder.',
        });
      }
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
      ...events.map(
        (event) =>
          ({
            ...(this.#run > 0 && { run: this.#run }),
            ...event,
            id: crypto.randomUUID(),
            at,
          }) as CampaignEvent,
      ),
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
    const events = [...this.#others, ...this.#own];
    // Without the folder, this computer may not know of the last reset from its events alone.
    const run = Math.max(latestRun(events), this.ready.get() ? 0 : this.#run);
    const isNewRun = run !== this.#run;
    this.#run = run;
    if (isNewRun && this.ready.get()) this.#bench.settings.set(knownRun, run);
    this.progress.set(summarize(events, rules.startingMoney));
    if (isNewRun) this.#follow();
    else this.#updateAccess();
  }

  #updateAccess(): void {
    const store: DocumentStore | null = this.#bench.circuit.get();
    const skill = this.current.get() ?? undefined;
    this.#bench.access.set(
      store && this.#isOfThisRun()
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
