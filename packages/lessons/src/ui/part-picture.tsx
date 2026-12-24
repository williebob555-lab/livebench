import { catalog, effectiveParams } from '@livebench/catalog';
import { paintLater } from '@livebench/looks';
import { useEffect, useState } from 'react';
import type { FigurePart } from '../circuit.ts';

interface Subject {
  type: string;
  params: Record<string, number>;
  preset?: string;
}

interface Painted {
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Painted once for each kind of part, because the steps of a lesson show the same ones. */
const painted = new Map<string, Promise<Painted | undefined>>();

/** Pixels per grid unit, sharp enough for a large window on a dense screen. */
const FINENESS = 72;

async function paint({ type, params, preset }: Subject): Promise<Painted | undefined> {
  const definition = catalog.get(type);
  if (!definition) return undefined;
  const pictures = await paintLater({
    type,
    params: effectiveParams(definition, preset ? { params, preset } : { params }),
    preset: preset ?? definition.defaultPreset,
    turn: {},
    unit: FINENESS,
  });
  if (!pictures) return undefined;
  const { canvas, extent } = pictures.art;
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  copy.getContext('2d')?.drawImage(canvas, 0, 0);
  return { url: copy.toDataURL(), ...extent };
}

/** A real part around the origin, one unit of the bench's grid being `unit` long. */
export function PartPicture({ subject, unit }: { subject: Subject; unit: number }) {
  const key = JSON.stringify(subject);
  const [picture, setPicture] = useState<{ key: string; of: Painted | undefined }>();
  useEffect(() => {
    let isShown = true;
    const job = painted.get(key) ?? paint(JSON.parse(key));
    painted.set(key, job);
    job.then((of) => isShown && setPicture({ key, of }));
    return () => {
      isShown = false;
    };
  }, [key]);
  // Until the next one is painted, the last one stays.
  if (!picture?.of) return null;
  const { url, x, y, width, height } = picture.of;
  return (
    <image
      href={url}
      x={x * unit}
      y={y * unit}
      width={width * unit}
      height={height * unit}
      preserveAspectRatio="none"
    />
  );
}

export function subjectOf(part: FigurePart): Subject {
  if (part.kind === 'led') return { type: 'led', params: {}, preset: part.color };
  if (part.kind === 'sensor') return { type: 'photoresistor', params: {} };
  // The bands of a resistor would give away what the learner has to find.
  return { type: 'resistor', params: { resistance: part.unknown ? 0 : part.ohms } };
}
