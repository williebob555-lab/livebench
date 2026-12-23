/**
 * The simulation and audio process. All work happens in the native library; this only passes
 * messages between it and the window.
 */
import { createRequire } from 'node:module';
import type { CoreError, FromCore, ToCore } from '@livebench/protocol';

interface NativeCore {
  /** Runs a command. Takes and returns JSON; a failure is a JSON `CoreError`. */
  request(command: string, args: string): { ok: boolean; json: string };
  /** The newest frame, in the layout described in packages/protocol/src/frame.ts. */
  frame(): ArrayBuffer | null;
  /** Tests a part on a worker thread. Takes and returns JSON like `request`. */
  runTester(args: string): Promise<{ ok: boolean; json: string }>;
}

interface NativeLibrary {
  Core: new () => NativeCore;
  /** Tests a circuit on a worker thread. Takes and returns JSON like `request`. */
  runTrial(args: string): Promise<{ ok: boolean; json: string }>;
}

const libraryPath = process.argv[2];
if (!libraryPath) throw new Error('The core process needs the path of the native library');
const library: NativeLibrary = createRequire(import.meta.url)(libraryPath);
const core = new library.Core();

let current: Electron.MessagePortMain | null = null;

process.parentPort.on('message', (event) => {
  const [port] = event.ports;
  if (!port) return;
  // The window has reloaded, so its old port leads nowhere.
  current?.close();
  current = port;
  port.on('message', async ({ data }) => {
    port.postMessage(await answer(data as ToCore));
  });
  port.start();
});

function answer(message: ToCore): FromCore | Promise<FromCore> {
  if (message.kind === 'frame') {
    return { kind: 'frame', data: core.frame() };
  }
  const args = JSON.stringify(message.args);
  if (message.command === 'trial.run') {
    return library.runTrial(args).then((reply) => toMessage(message.id, reply));
  }
  if (message.command === 'tester.run') {
    return core.runTester(args).then((reply) => toMessage(message.id, reply));
  }
  return toMessage(message.id, core.request(message.command, args));
}

function toMessage(id: number, { ok, json }: { ok: boolean; json: string }): FromCore {
  return ok
    ? { kind: 'result', id, value: JSON.parse(json) }
    : { kind: 'error', id, error: JSON.parse(json) as CoreError };
}
