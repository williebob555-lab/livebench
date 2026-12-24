import { useEffect, useRef, useState } from 'react';

/** Follows its goal within a moment, so that a change can be watched. */
export function useGliding(goal: number[]): number[] {
  const [shown, setShown] = useState(goal);
  const latest = useRef(shown);
  const key = goal.join();
  useEffect(() => {
    const to = key.split(',').map(Number);
    const from = latest.current;
    const show = (values: number[]) => {
      latest.current = values;
      setShown(values);
    };
    if (from.length !== to.length || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      show(to);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const time = Math.min(1, Math.max(0, now - start) / 900);
      const share = 1 - (1 - time) ** 3;
      show(to.map((value, i) => (from[i] ?? value) + (value - (from[i] ?? value)) * share));
      if (time < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return shown.length === goal.length ? shown : goal;
}
