import { REELS } from '@livebench/looks';
import { useEffect, useRef } from 'react';
import { Body } from './body.tsx';
import { useClip } from './clip-view.tsx';
import { usePlayhead } from './playhead.ts';

/** In layout units: an empty reel, and how much the whole recording adds to it. */
const EMPTY = 22;
const FULL = 46;
/** How fast the tape runs, in layout units per second. */
const SPEED = 90;

/** The recorder with its two reels. The tape moves with the circuit's time, also backwards. */
export function Tape({ partId, path, repeat }: { partId: string; path: string; repeat: boolean }) {
  const clip = useClip(path);
  const seconds = clip?.state === 'ready' ? clip.info.seconds : 0;
  const playhead = usePlayhead(partId, seconds, repeat);
  const left = useRef<HTMLCanvasElement>(null);
  const right = useRef<HTMLCanvasElement>(null);
  const stock = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let animation = 0;
    let shown = -1;
    const draw = () => {
      animation = requestAnimationFrame(draw);
      const position = playhead();
      if (position === shown) return;
      shown = position;
      const share = seconds > 0 ? position / seconds : 0;
      const radii = [radiusAt(1 - share), radiusAt(share)];
      [left, right].forEach(({ current }, index) => {
        // A full reel turns more slowly than an empty one.
        const turn = (position * SPEED) / (radii[index] ?? EMPTY);
        if (current) current.style.rotate = `${-turn}rad`;
        stock.current?.style.setProperty(`--reel-${index}`, `${radii[index]}`);
      });
    };
    draw();
    return () => cancelAnimationFrame(animation);
  }, [playhead, seconds]);

  return (
    <Body
      type="audio-file"
      pieces={[left, right].map((ref, index) => ({ at: REELS[index] ?? { x: 0, y: 0 }, ref }))}
    >
      <div ref={stock} className="audio-tape" data-loaded={seconds > 0 || undefined}>
        {REELS.map(({ x, y }, index) => (
          <i
            key={x}
            style={
              {
                left: `${((x + 4) / 8) * 100}%`,
                '--at': y * 40,
                '--reel': `var(--reel-${index}, ${EMPTY})`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </Body>
  );
}

/** The same length of tape takes up the same area on both reels. */
const radiusAt = (share: number): number =>
  Math.sqrt(EMPTY ** 2 + share * (FULL ** 2 - EMPTY ** 2));
