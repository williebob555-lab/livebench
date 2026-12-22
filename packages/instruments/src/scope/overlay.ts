import type { ScopeScreen, ScopeSpectrum } from '@livebench/protocol';
import { type CanvasPalette, formatQuantity } from '@livebench/ui';
import { CHANNELS, COLUMNS_ACROSS, channelIndex, ROWS, type ScopeParams } from './params.ts';
import { READOUTS } from './readouts.ts';
import { ceil125 } from './scales.ts';

const css = (color: number, alpha = 1) =>
  `rgb(${color >> 16} ${(color >> 8) & 255} ${color & 255} / ${alpha})`;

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

export function drawGraticule({ context, width, height, palette }: Surface): void {
  context.clearRect(0, 0, width, height);
  const column = width / COLUMNS_ACROSS;
  const row = height / ROWS;
  const snap = (value: number) => Math.round(value) + 0.5;
  context.lineWidth = 1;
  context.strokeStyle = css(palette['line-strong'], 0.32);
  context.beginPath();
  for (let i = 1; i < COLUMNS_ACROSS; i += 1) {
    context.moveTo(snap(i * column), 0);
    context.lineTo(snap(i * column), height);
  }
  for (let i = 1; i < ROWS; i += 1) {
    context.moveTo(0, snap(i * row));
    context.lineTo(width, snap(i * row));
  }
  context.stroke();
  // The middle lines are divided into fifths, for reading by eye.
  context.strokeStyle = css(palette['line-strong'], 0.75);
  context.beginPath();
  context.moveTo(snap(width / 2), 0);
  context.lineTo(snap(width / 2), height);
  context.moveTo(0, snap(height / 2));
  context.lineTo(width, snap(height / 2));
  for (let i = 1; i < COLUMNS_ACROSS * 5; i += 1) {
    context.moveTo(snap((i * column) / 5), height / 2 - 2);
    context.lineTo(snap((i * column) / 5), height / 2 + 3);
  }
  for (let i = 1; i < ROWS * 5; i += 1) {
    context.moveTo(width / 2 - 2, snap((i * row) / 5));
    context.lineTo(width / 2 + 3, snap((i * row) / 5));
  }
  context.stroke();
}

/** Draws what explains the traces: where a measurement comes from, the beam, and the spectrum. */
export function drawAnnotations(
  surface: Surface,
  p: ScopeParams,
  screen: ScopeScreen | null,
  measurement: ScopeParams['measurements'][number] | null,
): void {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  if (!screen) return;
  if (screen.spectrum) drawSpectrum(surface, p, screen.spectrum);
  else drawBeam(surface, p, screen);
  if (measurement) drawMeasurement(surface, p, screen, measurement);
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
    const glow = context.createRadialGradient(x, y, 0, x, y, 11);
    glow.addColorStop(0, css(palette.ink));
    glow.addColorStop(0.25, css(palette[token], 0.9));
    glow.addColorStop(1, css(palette[token], 0));
    context.fillStyle = glow;
    context.fillRect(x - 11, y - 11, 22, 22);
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
    const y = height - 26;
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
  const toX = (hertz: number) => (hertz / p.fftSpan) * width;
  const toY = (volts: number) => ((TOP_DBV - toDbv(volts)) / DB_PER_DIV) * (height / ROWS);

  // Several bins can share a pixel; the strongest is the one that matters.
  context.beginPath();
  let pixel = -1;
  let strongest = 0;
  magnitude.forEach((value, bin) => {
    const x = Math.round(toX(bin * resolution));
    if (x !== pixel) {
      if (pixel >= 0) context.lineTo(pixel, toY(strongest));
      pixel = x;
      strongest = 0;
    }
    strongest = Math.max(strongest, value);
  });
  context.strokeStyle = css(color);
  context.lineWidth = 1.5;
  context.lineJoin = 'round';
  context.stroke();
  context.lineTo(width, height);
  context.lineTo(0, height);
  context.fillStyle = css(color, 0.12);
  context.fill();

  context.font = `11px ${getComputedStyle(context.canvas).fontFamily}`;
  context.fillStyle = css(palette['ink-2']);
  context.textAlign = 'right';
  for (let row = 1; row < ROWS; row += 1) {
    const level = `${TOP_DBV - row * DB_PER_DIV} dBV`.replace('-', '\u2212');
    context.fillText(level, width - 6, (row * height) / ROWS - 4);
  }
  context.textAlign = 'center';
  // Round numbers are easier to read than whole divisions, which mean time here.
  const step = ceil125(p.fftSpan / 12, 1, 1e8);
  context.beginPath();
  context.strokeStyle = css(palette['ink-2']);
  for (let hertz = step; hertz < p.fftSpan * 0.93; hertz += step) {
    context.moveTo(toX(hertz), height);
    context.lineTo(toX(hertz), height - 5);
    context.fillText(formatQuantity(hertz, 'Hz'), toX(hertz), height - 9);
  }
  context.stroke();
  if (!distortion) return;

  context.fillStyle = css(palette.ink);
  [distortion.level, ...distortion.harmonics.slice(0, 8)].forEach((level, index) => {
    const x = toX(distortion.fundamental * (index + 1));
    // Harmonics lost in the noise are not worth pointing out.
    if (x > width - 12 || toDbv(level) < toDbv(distortion.level) - 100) return;
    context.fillText(index === 0 ? 'f' : `${index + 1}f`, x, Math.max(12, toY(level) - 7));
  });
}
