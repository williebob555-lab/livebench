import { catalog } from '@livebench/catalog';
import type { CircuitDocument } from '@livebench/document';
import type { BenchContext } from '@livebench/module';
import { destroyedBetween, heardBetween } from './moments.ts';
import { BenchPlayer } from './player.ts';

const players = new WeakMap<BenchContext, BenchPlayer>();

export function playerOf(bench: BenchContext): BenchPlayer {
  let player = players.get(bench);
  if (!player) {
    player = new BenchPlayer(bench.settings, bench.audio);
    players.set(bench, player);
  }
  return player;
}

/** Listens to everything that happens in the open circuit, whoever caused it. */
export function startBenchSounds(bench: BenchContext): () => void {
  const player = playerOf(bench);
  let known: CircuitDocument | null = null;
  let status = bench.status.get();
  let leaveCircuit = () => {};

  const follow = () => {
    leaveCircuit();
    const store = bench.circuit.get();
    known = store?.get() ?? null;
    status = null;
    leaveCircuit =
      store?.subscribe(() => {
        const next = store.get();
        if (known) player.happen(heardBetween(known, next, catalog));
        known = next;
      }) ?? (() => {});
  };
  const stops = [
    bench.circuit.subscribe(follow),
    bench.cues.listen((cue) => player.happen([{ moment: cue }])),
    bench.status.subscribe(() => {
      const next = bench.status.get();
      const frame = bench.core.frame.get();
      // Moving through history passes failures too, but nothing breaks then.
      if (frame?.playing && !frame.backward) {
        const typeOf = (device: string) => known?.parts[device.split(':')[0] ?? '']?.type;
        player.happen(destroyedBetween(status, next, typeOf));
      }
      status = next;
    }),
    () => leaveCircuit(),
  ];
  follow();
  return () => {
    for (const stop of stops) stop();
  };
}
