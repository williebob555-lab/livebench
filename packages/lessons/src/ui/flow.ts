import { type RefObject, useEffect, useRef } from 'react';

export type Spot = readonly [x: number, y: number];

export interface Stream {
  path: readonly Spot[];
  amps: number;
}

/** Distance between two dots. */
const APART = 34;

/** How fast dots move, in units of the picture per second. Slower than in proportion, so that a
 *  tenth of the current still moves and ten times the current can still be followed. */
const speedOf = (amps: number): number => Math.min(420, 46 * (Math.max(0, amps) / 0.002) ** 0.7);

function along(path: readonly Spot[], distance: number): Spot | undefined {
  let left = distance;
  for (let i = 1; i < path.length; i++) {
    const [[x1, y1], [x2, y2]] = [path[i - 1] as Spot, path[i] as Spot];
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (left <= length) {
      const share = length ? left / length : 0;
      return [x1 + (x2 - x1) * share, y1 + (y2 - y1) * share];
    }
    left -= length;
  }
  return undefined;
}

const lengthOf = (path: readonly Spot[]): number =>
  path.reduce((sum, [x, y], i) => {
    const before = path[i - 1];
    return before ? sum + Math.hypot(x - before[0], y - before[1]) : 0;
  }, 0);

/** Moves dots along the streams. They are drawn past React, because they move in every frame. */
export function useFlow(group: RefObject<SVGGElement | null>, streams: readonly Stream[]): void {
  // How far the dots of each stream have come, kept while the circuit changes its shape.
  const { current: phases } = useRef<number[]>([]);
  useEffect(() => {
    const parent = group.current;
    if (!parent) return;
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let before = performance.now();
    const draw = (now: number) => {
      const passed = Math.min(0.1, (now - before) / 1000);
      before = now;
      let used = 0;
      streams.forEach(({ path, amps }, index) => {
        const phase = ((phases[index] ?? 0) + (isStill ? 0 : speedOf(amps) * passed)) % APART;
        phases[index] = phase;
        const length = lengthOf(path);
        for (let at = phase; at < length; at += APART) {
          const spot = along(path, at);
          if (!spot) break;
          let dot = parent.children[used];
          if (!dot) {
            dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            dot.setAttribute('r', '3.6');
            parent.append(dot);
          }
          dot.setAttribute('cx', spot[0].toFixed(1));
          dot.setAttribute('cy', spot[1].toFixed(1));
          used += 1;
        }
      });
      while (parent.children.length > used) parent.lastElementChild?.remove();
      if (!isStill) frame = requestAnimationFrame(draw);
    };
    draw(before);
    return () => cancelAnimationFrame(frame);
  }, [group, streams, phases]);
}
