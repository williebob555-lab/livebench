import { join } from 'node:path';
import {
  app,
  MessageChannelMain,
  type UtilityProcess,
  utilityProcess,
  type WebContents,
} from 'electron';

const RESTART_LIMIT = 3;
const RESTART_WINDOW_MS = 60_000;

/**
 * Runs the simulation and audio process, and connects the window to it. If the process stops, it
 * is started again, unless it keeps stopping.
 */
export class CoreHost {
  #process: UtilityProcess | null = null;
  #window: WebContents | null = null;
  #stops: number[] = [];
  #stopping = false;

  /** Gives the window a direct line to the core. Called again whenever the window reloads. */
  connect(window: WebContents): void {
    this.#window = window;
    const process = this.#process ?? this.#start();
    const { port1, port2 } = new MessageChannelMain();
    process.postMessage(null, [port1]);
    window.postMessage('core:port', null, [port2]);
  }

  stop(): void {
    this.#stopping = true;
    this.#process?.kill();
  }

  #start(): UtilityProcess {
    const library = app.isPackaged
      ? join(process.resourcesPath, 'core', 'bench_core.node')
      : join(
          app.getAppPath(),
          'build/core',
          process.platform === 'win32' ? 'win' : 'linux',
          'bench_core.node',
        );
    const child = utilityProcess.fork(join(import.meta.dirname, 'core.js'), [library], {
      serviceName: 'LiveBench core',
      stdio: 'inherit',
    });
    child.on('exit', (code) => {
      this.#process = null;
      if (!this.#stopping) this.#recover(code);
    });
    this.#process = child;
    return child;
  }

  #recover(code: number): void {
    console.error(`The core process stopped with code ${code}`);
    const now = Date.now();
    this.#stops = [...this.#stops.filter((time) => now - time < RESTART_WINDOW_MS), now];
    const final = this.#stops.length > RESTART_LIMIT;
    const window = this.#window;
    if (!window || window.isDestroyed()) return;
    window.send('core:stopped', final);
    if (!final) this.connect(window);
  }
}
