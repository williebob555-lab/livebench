import { catalog, effectiveParams, faceOf, type PartDefinition } from '@livebench/catalog';
import {
  type CircuitDocument,
  endpointPosition,
  type Part,
  type Point,
  partToBench,
} from '@livebench/document';
import { paintLater } from '@livebench/looks';
import { useEffect, useRef } from 'react';

const WIDTH = 288;
const HEIGHT = 168;
const MARGIN = 12;

/** Parts with a front panel belong to the bench and not to the circuit, so they are left out. */
const partsOf = (document: CircuitDocument) =>
  Object.values(document.parts).flatMap((part) => {
    const definition = catalog.get(part.type);
    return definition && !faceOf(definition, part.model) ? [{ part, definition }] : [];
  });

function boundsOf(document: CircuitDocument) {
  const points = partsOf(document).flatMap(({ part, definition }) => {
    const { x, y, width, height } = definition.symbol.bounds;
    return [partToBench(part, { x, y }), partToBench(part, { x: x + width, y: y + height })];
  });
  points.push(...Object.values(document.wires).flatMap(({ via }) => via));
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/** The circuit as it lies on the bench, made small. */
export function CircuitPicture({ document }: { document: CircuitDocument }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current;
    const pen = target?.getContext('2d');
    if (!target || !pen) return;
    let isShown = true;
    const density = window.devicePixelRatio;
    target.width = WIDTH * density;
    target.height = HEIGHT * density;
    const { left, top, width, height } = boundsOf(document);
    const scale = Math.min((WIDTH - 2 * MARGIN) / width, (HEIGHT - 2 * MARGIN) / height);
    pen.scale(density, density);
    pen.translate((WIDTH - scale * width) / 2, (HEIGHT - scale * height) / 2);
    pen.scale(scale, scale);
    pen.translate(-left, -top);
    drawWires(pen, document, getComputedStyle(target).color);
    for (const { part, definition } of partsOf(document)) {
      if (definition.simulation.kind === 'ground') {
        drawSymbol(pen, part, definition);
        continue;
      }
      const params = effectiveParams(definition, part);
      paintLater(
        {
          type: part.type,
          params,
          preset: part.preset,
          turn: { rotation: part.rotation, mirrored: part.mirrored },
          unit: scale * density,
        },
        { isWanted: () => isShown },
      ).then((pictures) => {
        if (!isShown || !pictures) return;
        pen.save();
        pen.translate(part.at.x, part.at.y);
        for (const picture of [pictures.shadow, pictures.art, pictures.moving]) {
          if (!picture) continue;
          const { x, y, width, height } = picture.extent;
          pen.drawImage(picture.canvas, x, y, width, height);
        }
        pen.restore();
      });
    }
    return () => {
      isShown = false;
    };
  }, [document]);
  return <canvas ref={canvas} className="example-picture" />;
}

/** Ground is no object, so it has no picture but its symbol. */
function drawSymbol(pen: CanvasRenderingContext2D, part: Part, { symbol }: PartDefinition) {
  pen.save();
  pen.translate(part.at.x, part.at.y);
  pen.rotate((part.rotation * Math.PI) / 180);
  if (part.mirrored) pen.scale(-1, 1);
  for (const { d } of [...(symbol.conductors ?? []), ...(symbol.strokes ?? [])]) {
    pen.stroke(new Path2D(d));
  }
  pen.restore();
}

function drawWires(pen: CanvasRenderingContext2D, document: CircuitDocument, color: string) {
  pen.strokeStyle = color;
  pen.lineWidth = 0.28;
  pen.lineCap = 'round';
  for (const { from, to, via } of Object.values(document.wires)) {
    const ends = [from, to].map((end) => endpointPosition(document, catalog, end));
    const [first, last] = ends as [Point, Point];
    pen.beginPath();
    pen.moveTo(first.x, first.y);
    let before = first;
    via.forEach((corner, index) => {
      const next = via[index + 1] ?? last;
      const reach = Math.min(0.8, distance(before, corner) / 2, distance(corner, next) / 2);
      pen.arcTo(corner.x, corner.y, next.x, next.y, reach);
      before = corner;
    });
    pen.lineTo(last.x, last.y);
    pen.stroke();
  }
}

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
