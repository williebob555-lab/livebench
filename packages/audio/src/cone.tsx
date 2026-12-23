import { CONE } from '@livebench/looks';
import { useBench } from '@livebench/module';
import { useEffect, useRef } from 'react';
import { Body } from './body.tsx';

/** How much larger the cone looks when it comes forward as far as it can. */
const REACH = 0.045;

/** The speaker, whose cone moves as far as the sound at this output is loud. */
export function Cone({ slot, muted }: { slot: number; muted: boolean }) {
  const { audio } = useBench();
  const cone = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let animation = 0;
    let swing = 0;
    let side = 1;
    const draw = () => {
      const levels = audio.levels.get();
      const peak = muted || still.matches ? 0 : Math.min(1, levels?.output.sourcePeak[slot] ?? 0);
      swing += (Math.sqrt(peak) - swing) * 0.35;
      // It vibrates too fast to be followed, so each picture shows it at the other end.
      side = -side;
      const isAtRest = swing < 0.004;
      if (cone.current) cone.current.style.scale = isAtRest ? '' : `${1 + side * REACH * swing}`;
      animation = isAtRest ? 0 : requestAnimationFrame(draw);
    };
    const stop = audio.levels.subscribe(() => {
      if (animation === 0) animation = requestAnimationFrame(draw);
    });
    return () => {
      stop();
      cancelAnimationFrame(animation);
    };
  }, [audio, slot, muted]);

  return <Body type="audio-output" pieces={[{ at: CONE, ref: cone }]} />;
}
