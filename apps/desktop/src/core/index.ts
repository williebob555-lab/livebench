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
}

const libraryPath = process.argv[2];
if (!libraryPath) throw new Error('The core process needs the path of the native library');
const library: { Core: new () => NativeCore } = createRequire(import.meta.url)(libraryPath);
const core = new library.Core();

let current: Electron.MessagePortMain | null = null;

process.parentPort.on('message', (event) => {
  const [port] = event.ports;
  if (!port) return;
  // The window has reloaded, so its old port leads nowhere.
  current?.close();
  current = port;
  port.on('message', ({ data }) => {
    port.postMessage(answer(data as ToCore));
  });
  port.start();
});

function answer(message: ToCore): FromCore {
  if (message.kind === 'frame') {
    return { kind: 'frame', data: core.frame() };
  }
  const { ok, json } = core.request(message.command, JSON.stringify(message.args));
  return ok
    ? { kind: 'result', id: message.id, value: JSON.parse(json) }
    : { kind: 'error', id: message.id, error: JSON.parse(json) as CoreError };
}
