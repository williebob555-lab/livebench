import { catalog, type Point } from '@livebench/catalog';
import { type DeviceType, type PartPictures, type Picture, paintLater } from '@livebench/looks';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';

/** The width of every device in the grid units that it is drawn in. */
const WIDTH = 8;
/** Pixels per grid unit. The next larger one is used, and painted only when that changes. */
const DETAILS = [40, 70, 110, 160];

interface BodyProps {
  type: DeviceType;
  /** Pieces that move: where each one belongs, and where to find it while it is moved. */
  pieces?: { at: Point; ref: RefObject<HTMLCanvasElement | null> }[];
  /** Lies on the device, below those pieces. */
  children?: ReactNode;
}

/** The device itself, painted under its controls. */
export function Body({ type, pieces = [], children }: BodyProps) {
  const art = useRef<HTMLCanvasElement>(null);
  const [pictures, setPictures] = useState<PartPictures | null>(null);
  const tall = WIDTH / (catalog.get(type)?.face?.aspect ?? 1);

  useEffect(() => {
    const frame = art.current?.parentElement;
    if (!frame) return;
    let wanted = 0;
    const observer = new ResizeObserver(async () => {
      const needed = (frame.clientWidth * devicePixelRatio) / WIDTH;
      const unit = DETAILS.find((detail) => detail >= needed) ?? (DETAILS.at(-1) as number);
      if (needed === 0 || unit === wanted) return;
      wanted = unit;
      const painted = await paintLater(
        { type, params: {}, turn: {}, unit },
        { isUrgent: true, isWanted: () => wanted === unit },
      );
      if (painted && wanted === unit) setPictures(painted);
    });
    observer.observe(frame);
    return () => {
      wanted = 0;
      observer.disconnect();
    };
  }, [type]);

  useEffect(() => {
    if (!pictures) return;
    if (art.current) copy(pictures.art, art.current);
    for (const { ref } of pieces) {
      if (ref.current && pictures.moving) copy(pictures.moving, ref.current);
    }
  });

  const place = (picture: Picture | undefined, at: Point) =>
    picture && {
      left: `${((picture.extent.x + at.x + WIDTH / 2) / WIDTH) * 100}%`,
      top: `${((picture.extent.y + at.y) / tall) * 100}%`,
      width: `${(picture.extent.width / WIDTH) * 100}%`,
      height: `${(picture.extent.height / tall) * 100}%`,
    };
  return (
    <div className="audio-body" aria-hidden>
      <canvas ref={art} style={place(pictures?.art, { x: 0, y: 0 })} />
      {children}
      {pieces.map(({ at, ref }) => (
        <canvas key={`${at.x} ${at.y}`} ref={ref} style={place(pictures?.moving, at)} />
      ))}
    </div>
  );
}

const shown = new WeakMap<HTMLCanvasElement, Picture>();

function copy(picture: Picture, onto: HTMLCanvasElement): void {
  if (shown.get(onto) === picture) return;
  shown.set(onto, picture);
  onto.width = picture.canvas.width;
  onto.height = picture.canvas.height;
  onto.getContext('2d')?.drawImage(picture.canvas, 0, 0);
}
