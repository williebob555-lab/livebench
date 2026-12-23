import type { ScopeMask, ScopeScreen, ScopeSpectrum } from '@livebench/protocol';
import { type CanvasPalette, formatQuantity } from '@livebench/ui';
import { css, drawLane, LANE, symbolBoxes } from '../shared/lane.ts';
import { busChannels, usesBus } from './bus.ts';
import {
  CHANNELS,
  COLUMNS_ACROSS,
  channelIndex,
  ROWS,
  type ScopeParams,
  screenWidth,
} from './params.ts';
import { READOUTS } from './readouts.ts';
import { ceil125 } from './scales.ts';

export const TRACE_TOKENS = ['channel-1', 'channel-2', 'channel-3'] as const;

/** Volts per division and position, for each trace including maths. */
export const traceScales = (p: ScopeParams) => [
  ...CHANNELS.map((key) => p.channels[key]),
  { voltsPerDiv: p.mathVoltsPerDiv, position: 0 },
];

/** The spectrum's vertical axis. 0 dBV is a sine of 1 V RMS. */
const TOP_DBV = 20;
const DB_PER_DIV = 20;
export const toDbv = (volts: number) => 20 * Math.log10(Math.max(volts, 1e-12));

interface Surface {
  context: CanvasRenderingContext2D;
  /** In CSS pixels. */
  width: number;
  height: number;
  palette: CanvasPalette;
}

/** Size of a pixel of the real display, which text and lines are measured in. */
const pixel = ({ width }: Pick<Surface, 'width'>) => width / 770;

/** Lines through whole divisions from the centre, with a scale of fifths on the axes and edges. */
export function drawGraticule({ context, width, height, palette }: Surface): void {
  context.clearRect(0, 0, width, height);
  const column = width / COLUMNS_ACROSS;
  const row = height / ROWS;
  const [middleX, middleY] = [width / 2, height / 2];
  const thin = Math.max(1, pixel({ width }));
  const across = (step: number) => {
    const count = Math.floor(middleX / step);
    return Array.from({ length: 2 * count + 1 }, (_, i) => middleX + (i - count) * step);
  };
  const down = (step: number) =>
    Array.from({ length: Math.round(height / step) + 1 }, (_, i) => i * step);

  context.lineWidth = thin;
  context.strokeStyle = css(palette['bench-grid'], 0.75);
  context.beginPath();
  for (const x of across(column)) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  for (const y of down(row)) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.rect(0, 0, width, height);
  context.stroke();

  const tick = 4 * pixel({ width });
  context.strokeStyle = css(palette['bench-grid']);
  context.beginPath();
  for (const x of across(column / 5)) {
    context.moveTo(x, middleY - tick);
    context.lineTo(x, middleY + tick);
    for (const [y, end] of [
      [0, tick],
      [height, height - tick],
    ] as const) {
      context.moveTo(x, y);
      context.lineTo(x, end);
    }
  }
  for (const y of down(row / 5)) {
    context.moveTo(middleX - tick, y);
    context.lineTo(middleX + tick, y);
    for (const [x, end] of [
      [0, tick],
      [width, width - tick],
    ] as const) {
      context.moveTo(x, y);
      context.lineTo(end, y);
    }
  }
  context.stroke();
}

/** Draws what explains the traces: where a measurement comes from, the beam, and the spectrum. */
export function drawAnnotations(
  surface: Surface,
  p: ScopeParams,
  screen: ScopeScreen | null,
  measurement: ScopeParams['measurements'][number] | null,
  mask: ScopeMask | null = null,
): void {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  if (!screen) return;
  if (screen.spectrum) drawSpectrum(surface, p, screen.spectrum);
  else drawBeam(surface, p, screen);
  if (mask && !screen.spectrum) drawMask(surface, p, screen, mask);
  if (usesBus(p) && !screen.spectrum) drawBus(surface, p, screen);
  if (measurement) drawMeasurement(surface, p, screen, measurement);
}

/** Where the trace must not go, and in red where it went all the same. */
function drawMask(surface: Surface, p: ScopeParams, screen: ScopeScreen, mask: ScopeMask) {
  const { context, width, height, palette } = surface;
  const px = pixel(surface);
  const { voltsPerDiv, position } = p.channels[p.maskSource];
  const toY = (v: number) => height / 2 - (v / voltsPerDiv + position) * (height / ROWS);
  const start = p.timeOffset - screenWidth(p) / 2;
  const toX = (t: number) => ((t - start) / screenWidth(p)) * width;
  const count = mask.low.length;
  const step = (mask.to - mask.from) / count;

  for (const [limit, edge] of [
    [mask.high, 0],
    [mask.low, height],
  ] as const) {
    const line = limit.flatMap((v, i) =>
      v === null ? [] : [{ x: toX(mask.from + (i + 0.5) * step), y: toY(v) }],
    );
    const [first, last] = [line[0], line.at(-1)];
    if (!first || !last) continue;
    context.beginPath();
    for (const { x, y } of line) context.lineTo(x, y);
    context.strokeStyle = css(palette[TRACE_TOKENS[2]], 0.8);
    context.lineWidth = px;
    context.stroke();
    context.lineTo(last.x, edge);
    context.lineTo(first.x, edge);
    context.fillStyle = css(palette[TRACE_TOKENS[2]], 0.2);
    context.fill();
  }

  const sweep = screen.sweeps.find(({ complete }) => complete);
  const columns = sweep?.channels[mask.channel];
  if (!sweep || !columns || sweep.trigger === null) return;
  const across = (sweep.to - sweep.from) / (columns.length / 2);
  context.fillStyle = css(palette.danger);
  for (let i = 0; i < columns.length / 2; i += 1) {
    const time = sweep.from + (i + 0.5) * across - sweep.trigger;
    const at = Math.floor((time - mask.from) / step);
    const [low, high] = [columns[2 * i] ?? 0, columns[2 * i + 1] ?? 0];
    const [least, most] = [mask.low[at] ?? -Infinity, mask.high[at] ?? Infinity];
    if (!(low < least || high > most)) continue;
    context.fillRect(
      toX(time) - 1.5 * px,
      toY(high) - 2 * px,
      3 * px,
      toY(low) - toY(high) + 4 * px,
    );
  }
}

/** What the bus says, in a lane along the bottom. */
function drawBus(surface: Surface, p: ScopeParams, screen: ScopeScreen) {
  const { context, width, height, palette } = surface;
  const sweep = screen.sweeps.find((candidate) => candidate.complete) ?? screen.sweeps[0];
  if (!sweep || screen.symbols.length === 0) return;
  const px = pixel(surface);
  const [half, middle] = [12 * px, height - 44 * px];
  const color = palette[TRACE_TOKENS[busChannels(p).at(-1) === 'ch2' ? 1 : 0]];
  const colors = {
    data: color,
    name: palette['channel-3'],
    fault: palette.danger,
    other: palette['ink-2'],
  };
  context.fillStyle = css(LANE, 0.82);
  context.fillRect(0, middle - half - 4 * px, width, 2 * half + 8 * px);
  drawLane(
    { context, left: 0, right: width, middle, half, px, color, ink: palette.ink },
    symbolBoxes(
      screen.symbols,
      p,
      colors,
      (t) => ((t - sweep.from) / (sweep.to - sweep.from)) * width,
    ),
  );
}

/** The bright spot at the point being drawn, which shows when time runs slowly. */
function drawBeam(
  { context, width, height, palette }: Surface,
  p: ScopeParams,
  screen: ScopeScreen,
) {
  const sweep = screen.sweeps[0];
  if (!sweep || sweep.complete) return;
  traceScales(p).forEach(({ voltsPerDiv, position }, index) => {
    const columns = sweep.channels[index];
    const token = TRACE_TOKENS[index];
    if (!columns || !token) return;
    let last = columns.length - 1;
    while (last > 0 && Number.isNaN(columns[last])) last -= 2;
    if (last <= 0) return;
    const value = ((columns[last] as number) + (columns[last - 1] as number)) / 2;
    const x = ((last + 1) / columns.length) * width;
    const y = height / 2 - (value / voltsPerDiv + position) * (height / ROWS);
    const reach = 11 * pixel({ width });
    const glow = context.createRadialGradient(x, y, 0, x, y, reach);
    glow.addColorStop(0, css(palette.ink));
    glow.addColorStop(0.25, css(palette[token], 0.9));
    glow.addColorStop(1, css(palette[token], 0));
    context.fillStyle = glow;
    context.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);
  });
}

function drawMeasurement(
  { context, width, height, palette }: Surface,
  p: ScopeParams,
  screen: ScopeScreen,
  { type, source }: ScopeParams['measurements'][number],
) {
  const readout = READOUTS[type];
  const index = channelIndex(source);
  const m = screen.measurements[index];
  const sweep = screen.sweeps.find((candidate) => candidate.complete) ?? screen.sweeps[0];
  const scale = traceScales(p)[index];
  if (!readout || !m || !sweep || !scale) return;
  const toX = (t: number) => ((t - sweep.from) / (sweep.to - sweep.from)) * width;
  const toY = (v: number) =>
    height / 2 - (v / scale.voltsPerDiv + scale.position) * (height / ROWS);

  context.strokeStyle = css(palette.ink, 0.9);
  context.fillStyle = css(palette.ink, 0.09);
  context.lineWidth = 1;
  const span = readout.span?.(m);
  if (span) {
    const [from, to] = [toX(span.from), toX(span.to)];
    context.fillRect(from, 0, to - from, height);
    context.beginPath();
    for (const x of [from, to]) {
      context.moveTo(x, 0);
      context.lineTo(x, height);
    }
    // A dimension line, as on a drawing.
    const y = height - 30 * pixel({ width });
    context.moveTo(from, y);
    context.lineTo(to, y);
    context.stroke();
  }
  const levels = readout.levels?.(m) ?? [];
  context.setLineDash([5, 4]);
  context.beginPath();
  for (const level of levels) {
    context.moveTo(0, toY(level));
    context.lineTo(width, toY(level));
  }
  context.stroke();
  context.setLineDash([]);
  if (levels.length === 2) {
    const [a = 0, b = 0] = levels.map(toY);
    context.fillRect(0, Math.min(a, b), width, Math.abs(a - b));
  }
}

function drawSpectrum(
  { context, width, height, palette }: Surface,
  p: ScopeParams,
  { magnitude, resolution, distortion }: ScopeSpectrum,
) {
  const color = palette['channel-3'];
  const px = pixel({ width });
  const toX = (hertz: number) => (hertz / p.fftSpan) * width;
  const toY = (volts: number) => ((TOP_DBV - toDbv(volts)) / DB_PER_DIV) * (height / ROWS);

  // Several bins can share a pixel; the strongest is the one that matters.
  context.beginPath();
  let last = -1;
  let strongest = 0;
  magnitude.forEach((value, bin) => {
    const x = Math.round(toX(bin * resolution));
    if (x !== last) {
      if (last >= 0) context.lineTo(last, toY(strongest));
      last = x;
      strongest = 0;
    }
    strongest = Math.max(strongest, value);
  });
  context.strokeStyle = css(color);
  context.lineWidth = Math.max(1, 1.5 * px);
  context.lineJoin = 'round';
  context.stroke();
  context.lineTo(width, height);
  context.lineTo(0, height);
  context.fillStyle = css(color, 0.12);
  context.fill();

  context.font = `${12 * px}px ${getComputedStyle(context.canvas).fontFamily}`;
  context.fillStyle = css(palette['ink-2']);
  context.textAlign = 'right';
  for (let row = 1; row < ROWS; row += 1) {
    const level = `${TOP_DBV - row * DB_PER_DIV} dBV`.replace('-', '\u2212');
    context.fillText(level, width - 6 * px, (row * height) / ROWS - 4 * px);
  }
  context.textAlign = 'center';
  // Round numbers are easier to read than whole divisions, which mean time here.
  const step = ceil125(p.fftSpan / 12, 1, 1e8);
  context.beginPath();
  context.strokeStyle = css(palette['ink-2']);
  for (let hertz = step; hertz < p.fftSpan * 0.93; hertz += step) {
    context.moveTo(toX(hertz), height);
    context.lineTo(toX(hertz), height - 5 * px);
    context.fillText(formatQuantity(hertz, 'Hz'), toX(hertz), height - 28 * px);
  }
  context.stroke();
  if (!distortion) return;

  context.fillStyle = css(palette.ink);
  [distortion.level, ...distortion.harmonics.slice(0, 8)].forEach((level, index) => {
    const x = toX(distortion.fundamental * (index + 1));
    // Harmonics lost in the noise are not worth pointing out.
    if (x > width - 12 * px || toDbv(level) < toDbv(distortion.level) - 100) return;
    context.fillText(
      index === 0 ? 'f' : `${index + 1}f`,
      x,
      Math.max(12 * px, toY(level) - 7 * px),
    );
  });
}
