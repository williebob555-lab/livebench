import { useBench } from '@livebench/module';
import type { AudioLevels } from '@livebench/protocol';
import { useEffect, useRef, useState } from 'react';

/** A finding stays on screen this long after it stops being true, so it can be read. */
const LINGER = 1500;

/**
 * Turns the fast levels into something to read. The first change shows at once; going back to
 * 'idle' waits, so that text does not flicker.
 */
export function useReading<T extends string | number>(
  judge: (levels: AudioLevels) => T | 'idle',
): T | 'idle' {
  const { audio } = useBench();
  const [reading, setReading] = useState<T | 'idle'>('idle');
  const latest = useRef(judge);
  latest.current = judge;
  useEffect(() => {
    let changedAt = 0;
    let shown: T | 'idle' = 'idle';
    return audio.levels.subscribe(() => {
      const levels = audio.levels.get();
      const next = levels ? latest.current(levels) : 'idle';
      const now = performance.now();
      if (next === shown) {
        changedAt = now;
        return;
      }
      const wait = next === 'idle' ? LINGER : shown === 'idle' ? 0 : 300;
      if (now - changedAt < wait) return;
      shown = next;
      changedAt = now;
      setReading(next);
    });
  }, [audio]);
  return reading;
}
