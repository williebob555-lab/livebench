import type { CircuitDocument, DocumentStore } from '@livebench/document';
import {
  AudioLink,
  type BenchAccess,
  type BenchContext,
  type BenchModule,
  type CommandContribution,
  Controls,
  CoreClient,
  Cues,
  type DeviceLogs,
  type FileRequest,
  fullAccess,
  type LiveCircuit,
  type Notice,
  type PanelContribution,
  Pins,
  References,
  type SaveFileRequest,
  type ScreenContribution,
  SettingsStore,
  ValueInHand,
} from '@livebench/module';
import { Observable, type Readable } from '@livebench/ui';
import { CORE_PORT_MESSAGE, type DesktopApi, type UpdateState } from '../shared/api.ts';
import { CircuitSession } from './circuit-session.ts';
import { StatusWatch } from './circuit-status.ts';
import { CircuitSync } from './circuit-sync.ts';
import { appCommands } from './commands/app-commands.ts';
import { CommandRegistry, commandControl } from './commands/registry.ts';
import { transportCommands } from './commands/transport-commands.ts';
import { MenuCircuit } from './menu-circuit.ts';
import { partDrawSetting, realPartsSetting } from './settings.ts';
import { TimelineMarks } from './shell/timeline-marks.ts';
import { timelineGestures } from './shell/timeline-surface.ts';
import { TimelineView } from './shell/timeline-view.ts';
import { ThemeController } from './theme.ts';
import { Transport } from './transport.ts';

export type Overlay = 'none' | 'commands' | 'settings' | 'controls';

export interface PostedNotice extends Notice {
  id: number;
}

/** Shows and arranges panels. Provided by the layout while a circuit is open. */
export interface PanelHost {
  show(id: string): void;
  /** Shows a panel until the function is called, which puts back what was there before. */
  peek(id: string): () => void;
  /** Opens a panel, or closes it if it is in view. */
  toggle(id: string): void;
  reset(): void;
}

/** Everything behind the window that is not a React component. Lives as long as the window. */
export class App implements BenchContext {
  readonly core = new CoreClient();
  readonly settings: SettingsStore;
  readonly audio: AudioLink;
  readonly cues = new Cues();
  readonly theme: ThemeController['effective'];
  readonly materials: ThemeController['materials'];
  readonly circuit = new Observable<DocumentStore | null>(null);
  readonly selection = new Observable<ReadonlySet<string>>(new Set());
  readonly access = new Observable<BenchAccess>(fullAccess);
  readonly logs: DeviceLogs;
  /** Where the open circuit is running, once it does. */
  readonly live: Readable<LiveCircuit | null>;
  /** Runs in place of an open circuit while the start screen is in view. */
  readonly menuCircuit: MenuCircuit;
  readonly menuLive: Readable<LiveCircuit | null>;
  readonly music: BenchContext['music'];
  /** The screen that covers the bench, if any. */
  readonly screen = new Observable<ScreenContribution | null>(null);
  readonly controls: Controls;
  readonly commands: CommandRegistry;
  readonly session: CircuitSession;
  readonly transport: Transport;
  /** The stretch of time that the timeline shows, and what happened in it. */
  readonly timeline = new TimelineView();
  readonly marks: TimelineMarks;
  readonly overlay = new Observable<Overlay>('none');
  readonly notices = new Observable<PostedNotice[]>([]);
  readonly update = new Observable<UpdateState>({ kind: 'idle', checkedAt: null });
  readonly panels: PanelContribution[];
  readonly modules: BenchModule[];
  readonly faces: BenchContext['faces'];
  readonly insights: BenchContext['insights'];
  readonly pictures: BenchContext['pictures'];
  readonly dataSheets: BenchContext['dataSheets'];
  readonly lessons: BenchContext['lessons'];
  readonly displays: BenchContext['displays'];
  readonly devices: BenchContext['devices'];
  readonly pinnable: BenchContext['pinnable'];
  readonly pins: Pins;
  readonly valueInHand = new ValueInHand();
  readonly references = new References();
  readonly desktop: DesktopApi;
  panelHost: PanelHost | null = null;
  /** The floating panel that is open beside a page other than the bench. */
  readonly beside = new Observable<string | null>(null);

  /** What the core simulates. */
  readonly #running = new Observable<DocumentStore | null>(null);
  readonly #sync: CircuitSync;
  readonly #status: StatusWatch;
  readonly #theme: ThemeController;
  #nextNotice = 1;

  constructor(desktop: DesktopApi, modules: BenchModule[]) {
    this.desktop = desktop;
    this.modules = modules;
    this.panels = modules.flatMap((module) => module.panels ?? []);
    this.logs = desktop.logs;
    this.music = desktop.music;
    this.faces = Object.assign({}, ...modules.map((module) => module.faces));
    this.insights = Object.assign({}, ...modules.map((module) => module.insights));
    this.pictures = Object.assign({}, ...modules.map((module) => module.pictures));
    const sheets = modules.find((module) => module.dataSheets)?.dataSheets;
    this.dataSheets = {
      has: (type, preset) => sheets?.has(type, preset) ?? false,
      open: (type, preset) => sheets?.open(this, type, preset),
    };
    this.settings = new SettingsStore(desktop.initialSettings, desktop.setSetting);
    const lessons = modules.find((module) => module.lessons)?.lessons;
    this.lessons = {
      all: lessons?.all ?? [],
      reached: lessons?.reached(this) ?? new Observable({}),
      open: (id) => lessons?.open(this, id),
    };
    this.displays = Object.assign({}, ...modules.map((module) => module.displays));
    this.devices = Object.assign({}, ...modules.map((module) => module.devices));
    const pinnable = modules.flatMap((module) => module.pins ?? []);
    this.pinnable = Object.fromEntries(pinnable.map((pin) => [pin.id, pin]));
    this.pins = new Pins(this.settings, new Map(pinnable.map(({ id, corner }) => [id, corner])));
    this.audio = new AudioLink(this.core, this.settings);
    this.#theme = new ThemeController(this.settings, desktop);
    this.theme = this.#theme.effective;
    this.materials = this.#theme.materials;
    this.session = new CircuitSession(desktop, this.circuit, (notice) => this.notify(notice));
    this.menuCircuit = new MenuCircuit(this.settings);
    // The menu must not move the speakers of the user, who has not asked for any sound.
    this.#sync = new CircuitSync(
      this.core,
      this.#running,
      (circuit) => circuit === this.menuCircuit.store,
    );
    this.live = this.#sync.liveOf(this.circuit);
    this.menuLive = this.#sync.liveOf(new Observable(this.menuCircuit.store));
    this.#status = new StatusWatch(
      this.core,
      () => this.circuit.get() !== null,
      (device) => this.#partName(device),
      (notice) => this.notify(notice),
      (title) => this.notices.set(this.notices.get().filter((notice) => notice.title !== title)),
    );
    this.transport = new Transport({
      core: this.core,
      live: this.live,
      mark: this.timeline.step,
      restart: async () => {
        await this.#sync.restart();
        this.timeline.home();
      },
      notify: (notice) => this.notify(notice),
    });
    this.marks = new TimelineMarks(this.core, this.live, this.status);
    const commands: CommandContribution[] = [
      ...appCommands(this),
      ...transportCommands(this.transport, this.timeline),
      {
        id: 'simulation.realParts',
        title: 'Use real or exact parts',
        description:
          'Real parts stray from their printed values, each within its tolerance. Exact ones do not.',
        keywords: ['tolerance', 'spread', 'ideal'],
        menu: { name: 'Simulation', group: 3 },
        run: () => {
          const real = !this.settings.get(realPartsSetting);
          this.settings.set(realPartsSetting, real);
          this.notify({
            tone: 'info',
            title: real ? 'Parts now stray from their printed values' : 'All parts are exact',
            detail: real
              ? 'Each one is a little different, within its tolerance.'
              : 'Every part has precisely its printed value.',
          });
        },
      },
      {
        id: 'simulation.drawParts',
        title: 'Take other parts from the drawer',
        description:
          'Swaps every part for another of the same kind, to see if the circuit still works.',
        keywords: ['tolerance', 'spread', 'random'],
        menu: { name: 'Simulation', group: 3 },
        run: () => this.drawParts(),
      },
      ...this.panels.map((panel) => this.#panelCommand(panel)),
      ...modules.flatMap((module) => module.commands ?? []),
    ];
    const gestures = modules.flatMap((module) => module.gestures ?? []);
    this.controls = new Controls(this.settings, [
      ...gestures.map((gesture) => ({ ...gesture, group: 'Mouse', kind: 'mouse' as const })),
      ...timelineGestures,
      ...commands.map(commandControl),
    ]);
    this.commands = new CommandRegistry(this, commands, this.controls);
  }

  get status() {
    return this.#status.status;
  }

  get circuitError() {
    return this.#sync.error;
  }

  start(): void {
    this.#theme.start();
    this.commands.listen(window);
    this.#connectCore();
    this.audio.start();
    this.#chooseParts();
    this.menuCircuit.start(this.core, this.menuLive);
    const chooseRunning = () => {
      const inMenu = this.menuCircuit.shown.get() ? this.menuCircuit.store : null;
      this.#running.set(this.circuit.get() ?? inMenu);
    };
    this.circuit.subscribe(chooseRunning);
    this.menuCircuit.shown.subscribe(chooseRunning);
    this.#sync.start();
    this.#status.start();
    this.marks.start();
    this.transport.speed.subscribe(() => this.timeline.setSpeed(this.transport.speed.get()));
    this.transport.start();
    this.session.start();
    // Opening or closing a circuit always leads to it, or to the start screen.
    this.circuit.subscribe(() => {
      this.showScreen(null);
      // They were about the circuit before.
      this.notices.set([]);
    });
    this.desktop.updates.state().then((state) => this.update.set(state));
    this.desktop.updates.onState((state) => this.update.set(state));
    for (const module of this.modules) {
      const stop = module.start?.(this);
      if (stop) window.addEventListener('pagehide', stop);
    }
  }

  readonly runCommand = (id: string): void => this.commands.run(id);

  readonly showPanel = (id: string): void => this.panelHost?.show(id);

  readonly peekPanel = (id: string): (() => void) => this.panelHost?.peek(id) ?? (() => {});

  readonly showScreen = (id: string | null): void => {
    const screens = this.modules.flatMap((module) => module.screens ?? []);
    this.screen.set(screens.find((screen) => screen.id === id) ?? null);
  };

  /** The start screen, after offering to save the circuit. */
  readonly goHome = async (): Promise<void> => {
    if (this.circuit.get()) await this.session.close();
    else this.showScreen(null);
  };

  readonly openCircuit = (
    path: string,
    create: () => CircuitDocument,
    options?: { restart?: boolean },
  ) => this.session.openOrCreate(path, create, options);
  readonly retireChallenges = (run: number): Promise<void> => this.session.retireChallenges(run);
  readonly startCircuit = (document: CircuitDocument): Promise<boolean> =>
    this.session.begin(document);
  readonly chooseFile = (request: FileRequest): Promise<string | null> =>
    this.desktop.files.choose(request);
  readonly readTextFile = (request: FileRequest): Promise<{ name: string; text: string } | null> =>
    this.desktop.files.readText(request);
  readonly saveFile = (request: SaveFileRequest): Promise<string | null> =>
    this.desktop.files.export(request);

  readonly notify = (notice: Notice): void => {
    const id = this.#nextNotice++;
    // Repeating a message replaces it, so that the same problem never piles up.
    const others = this.notices.get().filter((other) => other.title !== notice.title);
    this.notices.set([...others, { ...notice, id }].slice(-4));
    if (notice.tone === 'info') setTimeout(() => this.dismissNotice(id), 6000);
  };

  readonly dismissNotice = (id: number): void =>
    this.notices.set(this.notices.get().filter((notice) => notice.id !== id));

  /** Builds the circuit from other parts with real tolerances. */
  readonly drawParts = (): void => {
    this.settings.set(partDrawSetting, this.settings.get(partDrawSetting) + 1);
    this.settings.set(realPartsSetting, true);
    this.notify({
      tone: 'info',
      title: 'These are other parts now',
      detail: 'Each strays from its printed value in its own way, within its tolerance.',
    });
  };

  /** Restarts into the downloaded version, after offering to save. */
  async installUpdate(): Promise<void> {
    if (await this.session.leave()) this.desktop.updates.install();
  }

  /** Devices of an instrument are called by its part's id, a colon and their own name. */
  #partName(device: string): string {
    const [part = device] = device.split(':');
    return this.circuit.get()?.get().parts[part]?.name ?? device;
  }

  #chooseParts(): void {
    const real = this.settings.watch(realPartsSetting);
    const draw = this.settings.watch(partDrawSetting);
    const send = () => {
      if (this.core.status.get() !== 'ready') return;
      // A challenge is tested with exact parts, so its bench has them too.
      const strays = real.get() && !this.circuit.get()?.get().campaign;
      this.core
        .request('circuit.setSpread', { draw: strays ? draw.get() : null })
        .catch((error) => console.error('The parts were not exchanged', error));
    };
    this.core.status.subscribe(send);
    real.subscribe(send);
    draw.subscribe(send);
    this.circuit.subscribe(send);
    send();
  }

  #connectCore(): void {
    window.addEventListener('message', (event) => {
      const [port] = event.ports;
      if (event.source === window && event.data === CORE_PORT_MESSAGE && port) {
        this.core.connect(port);
      }
    });
    this.desktop.core.onStopped((final) => {
      this.core.disconnect(final ? 'failed' : 'restarting');
      this.notify(
        final
          ? {
              tone: 'problem',
              title: 'The simulation keeps stopping',
              detail: 'Your circuit is safe. Save it, then restart the app.',
            }
          : {
              tone: 'info',
              title: 'The simulation was restarted',
              detail: 'It stopped unexpectedly. Your circuit is unchanged.',
            },
      );
    });
    this.desktop.core.connect();
  }

  #panelCommand(panel: PanelContribution): CommandContribution {
    return {
      id: `panel.${panel.id}`,
      title: `Show ${panel.title}`,
      description: `Opens the ${panel.title} panel, or brings it to the front.`,
      menu: { name: 'View', group: 1 },
      ...panel.command,
      enabled: () =>
        panel.placement === 'floating' ||
        (this.circuit.get() !== null && this.screen.get() === null),
      run: () => {
        if (panel.placement !== 'floating') this.showPanel(panel.id);
        else if (this.panelHost) this.panelHost.toggle(panel.id);
        else this.beside.set(this.beside.get() === panel.id ? null : panel.id);
      },
    };
  }
}
