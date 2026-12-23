import type { ParamValue } from '@livebench/catalog';
import type { Turn } from './model.ts';
import type { PartPictures } from './picture.ts';

export interface PaintRequest {
  type: string;
  params: Record<string, ParamValue>;
  preset?: string | undefined;
  turn: Turn;
  /** As the real package it has on a breadboard. */
  isPackage?: boolean;
  /** Pixels per grid unit. */
  unit: number;
}

export type PaintJob = PaintRequest & { id: number };
export type PaintResult = { id: number; pictures?: PartPictures };

const WORKERS = 2;

interface Waiting {
  request: PaintRequest;
  isUrgent: boolean;
  isWanted: () => boolean;
  resolve: (pictures: PartPictures | undefined) => void;
}

interface Helper {
  worker: Worker;
  current: Waiting | undefined;
}

let helpers: Helper[] | null = null;
const queue: Waiting[] = [];
let count = 0;

/**
 * Paints a part without holding up the page. Undefined if the part has no look, or if `isWanted`
 * says that nobody waits for it any more when its turn comes. Urgent ones, such as those on the
 * bench, come before pictures in lists.
 */
export function paintLater(
  request: PaintRequest,
  {
    isUrgent = false,
    isWanted = () => true,
  }: { isUrgent?: boolean; isWanted?: () => boolean } = {},
): Promise<PartPictures | undefined> {
  helpers ??= Array.from({ length: WORKERS }, start);
  return new Promise((resolve) => {
    const waiting = { request, isUrgent, isWanted, resolve };
    const at = isUrgent ? queue.findIndex((other) => !other.isUrgent) : -1;
    if (at >= 0) queue.splice(at, 0, waiting);
    else queue.push(waiting);
    for (const helper of helpers ?? []) next(helper);
  });
}

function start(): Helper {
  const worker = new Worker(new URL('./painter.worker.ts', import.meta.url), { type: 'module' });
  const helper: Helper = { worker, current: undefined };
  const finish = (pictures: PartPictures | undefined) => {
    helper.current?.resolve(pictures);
    helper.current = undefined;
    next(helper);
  };
  worker.onmessage = ({ data }: MessageEvent<PaintResult>) => finish(data.pictures);
  worker.onerror = (event) => {
    console.error('A part could not be painted', event.message);
    finish(undefined);
  };
  return helper;
}

function next(helper: Helper): void {
  while (!helper.current) {
    const waiting = queue.shift();
    if (!waiting) return;
    if (!waiting.isWanted()) {
      waiting.resolve(undefined);
      continue;
    }
    helper.current = waiting;
    count += 1;
    helper.worker.postMessage({ ...waiting.request, id: count } satisfies PaintJob);
  }
}
