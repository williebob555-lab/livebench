import type { Point } from '@livebench/catalog';
import {
  Buffer,
  BufferImageSource,
  BufferUsage,
  Color,
  Geometry,
  Mesh,
  Shader,
  UniformGroup,
} from 'pixi.js';

/** A line that can carry current: a wire, or a conducting path inside a symbol. */
export interface Ribbon {
  /** Bench coordinates in grid units. */
  points: Point[];
}

export interface RibbonState {
  /** Voltage at the two ends, from -1 to 1 of the display scale. Null when nothing is simulated. */
  start: number | null;
  end: number;
  /** RMS of the part that alternates too fast to follow, on the same scale. */
  startSwing: number;
  endSwing: number;
  phase: number;
  flow: number;
  swing: number;
  /** 0 to 1: how strongly the outline shows that it is selected or under the pointer. */
  emphasis: number;
  /** Uses the warning colour. */
  faulty: boolean;
  /** The stretch along it that lies inside a part, and how much of that shows, from 0 to 1. */
  covered?: [number, number] | undefined;
  inside: number;
  /** Below 1 while it disappears. */
  opacity: number;
  /** Where a flash that runs along it is, in grid units from its start. Null without one. */
  flash: number | null;
}

export interface RibbonColors {
  negative: number;
  zero: number;
  positive: number;
  idle: number;
  edge: number;
  core: number;
  emphasis: number;
  danger: number;
}

const TEXELS = 4;
const FLOATS = TEXELS * 4;
/** The outline around a selected wire needs this much room, as a multiple of the half width. */
const REACH = 2.6;
/** Where the shadow of a wire falls, in grid units. The lamp stands at the upper left. */
const SHADOW = { x: 0.055, y: 0.08 };

const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec2 aNormal;
in vec2 aAlong; // distance from the start, whole length
in float aSide;
in float aRow;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uHalfWidth;
uniform vec2 uShift;

out vec2 vAlong;
out vec2 vNormal;
out float vAcross;
flat out int vRow;

void main() {
  float reach = uHalfWidth * ${REACH.toFixed(1)};
  vec2 position = aPosition + uShift + aNormal * aSide * reach;
  mat3 matrix = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((matrix * vec3(position, 1.0)).xy, 0.0, 1.0);
  vAlong = aAlong;
  vNormal = aNormal;
  vAcross = aSide * reach;
  vRow = int(aRow + 0.5);
}`;

const fragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec2 vAlong;
in vec2 vNormal;
in float vAcross;
flat in int vRow;
out vec4 finalColor;

uniform sampler2D uState;
uniform float uHalfWidth;
uniform float uDark;
uniform float uShowVoltage;
uniform vec3 uNegative;
uniform vec3 uZero;
uniform vec3 uPositive;
uniform vec3 uIdle;
uniform vec3 uEdge;
uniform vec3 uCore;
uniform vec3 uEmphasis;
uniform vec3 uDanger;

const float SPACING = 1.1;

void main() {
  vec4 a = texelFetch(uState, ivec2(0, vRow), 0); // start, end, phase, flow
  vec4 b = texelFetch(uState, ivec2(1, vRow), 0); // swing, emphasis, faulty, live
  float across = abs(vAcross);
  float pixel = fwidth(vAcross);
  float body = 1.0 - smoothstep(uHalfWidth - pixel, uHalfWidth + pixel * 0.5, across);

  vec4 c = texelFetch(uState, ivec2(2, vRow), 0); // startSwing, endSwing, flash, has flash
  float part = vAlong.x / max(vAlong.y, 1e-4);
  // A voltage that alternates faster than the display shows both of its colours as bands.
  float band = sin(vAlong.x * 6.2832 / 2.2) * 1.414;
  float volts = clamp(mix(a.x, a.y, part) + mix(c.x, c.y, part) * band, -1.0, 1.0);
  // The square root keeps small voltages distinguishable from zero.
  float strength = sqrt(abs(volts));
  vec3 hue = mix(uZero, volts < 0.0 ? uNegative : uPositive, strength * uShowVoltage);
  vec3 lit = mix(uIdle, hue, b.w);
  lit = mix(lit, uDanger, b.z);

  // Moving charge: rounded marks with a tail behind them, so direction shows even in a still image.
  float strengthOfFlow = max(abs(a.w), b.x);
  float along = fract((vAlong.x - a.z) / SPACING);
  if (a.w < 0.0) along = 1.0 - along;
  float x = (along - 0.5) * SPACING; // mark centre at zero, moving towards +x
  float tail = abs(a.w) >= b.x ? 0.42 : 0.12;
  float radius = uHalfWidth * 0.86;
  float behind = clamp(-x / tail, 0.0, 1.0);
  float local = x > 0.0 ? length(vec2(x, across)) : across / max(1.0 - 0.75 * behind, 0.05);
  float mark = 1.0 - smoothstep(radius - pixel, radius + pixel * 0.5, local);
  mark *= x > 0.0 ? 1.0 : 1.0 - behind;
  mark *= b.w * smoothstep(0.0, 0.2, strengthOfFlow);

  // Round insulation, lit by the lamp at the upper left.
  float side = clamp(vAcross / uHalfWidth, -1.0, 1.0);
  vec3 facing = vec3(normalize(vNormal) * side, sqrt(1.0 - min(0.98, side * side)));
  float light = max(0.0, dot(facing, vec3(-0.37, -0.51, 0.776)));
  float shine = pow(max(0.0, 2.0 * light * facing.z - 0.776), 26.0);

  // Darkened a little while it is live, so that the bright marks stand out.
  vec3 wire = mix(lit, mix(uEdge, lit, mix(0.9, 0.78, uDark)), b.w);
  wire = wire * (0.2 + 0.95 * light * light) + 0.4 * shine;
  vec3 markColor = mix(uEdge, mix(lit, uCore, 0.8), uDark);
  vec3 color = mix(wire, markColor, mark);

  // A dark edge, like the outline of a patch cable, keeps crossing wires apart.
  float edge = 1.0 - smoothstep(uHalfWidth * 1.3, uHalfWidth * 1.3 + pixel, across);
  color = mix(uEdge, color, body);
  body = edge;

  float flash = c.w * exp(-pow((vAlong.x - c.z) / 0.75, 2.0));
  color = mix(color, uCore, 0.85 * flash);
  float halo = max(b.y, 0.8 * flash) * (1.0 - smoothstep(uHalfWidth * 2.4, uHalfWidth * 2.4 + pixel * 1.5, across));
  vec4 d = texelFetch(uState, ivec2(3, vRow), 0); // covered from, to, how much shows, opacity
  float inside = step(d.x, vAlong.x) * step(vAlong.x, d.y);
  float shown = mix(1.0, d.z, inside);
  float alpha = max(body, halo) * shown * d.w;
  vec3 outline = mix(uEmphasis, uDanger, b.z);
  finalColor = vec4(mix(outline, color, body) * alpha, alpha);
}`;

const shadowFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec2 vAlong;
in float vAcross;
flat in int vRow;
out vec4 finalColor;

uniform sampler2D uState;
uniform float uHalfWidth;

void main() {
  vec4 d = texelFetch(uState, ivec2(3, vRow), 0);
  float inside = step(d.x, vAlong.x) * step(vAlong.x, d.y);
  float soft = 1.0 - smoothstep(uHalfWidth * 0.5, uHalfWidth * 2.1, abs(vAcross));
  finalColor = vec4(0.0, 0.0, 0.0, 0.72 * soft * (1.0 - inside) * d.w);
}`;

/** Draws every wire and conducting path in a single draw call. State changes only touch a texture. */
export class RibbonLayer {
  readonly mesh: Mesh<Geometry, Shader>;
  /** Drawn separately, because it falls on the bench under everything else. */
  readonly shadow: Mesh<Geometry, Shader>;
  readonly #uniforms: UniformGroup;
  readonly #shadowUniforms = new UniformGroup({
    uHalfWidth: { value: 0.1, type: 'f32' },
    uShift: { value: new Float32Array([SHADOW.x, SHADOW.y]), type: 'vec2<f32>' },
  });
  #rows = 0;
  #data = new Float32Array(FLOATS);
  #source: BufferImageSource;

  constructor() {
    this.#source = stateTexture(this.#data, 1);
    this.#uniforms = new UniformGroup({
      uHalfWidth: { value: 0.1, type: 'f32' },
      uShift: { value: new Float32Array(2), type: 'vec2<f32>' },
      uDark: { value: 1, type: 'f32' },
      uShowVoltage: { value: 1, type: 'f32' },
      uNegative: { value: new Float32Array(3), type: 'vec3<f32>' },
      uZero: { value: new Float32Array(3), type: 'vec3<f32>' },
      uPositive: { value: new Float32Array(3), type: 'vec3<f32>' },
      uIdle: { value: new Float32Array(3), type: 'vec3<f32>' },
      uEdge: { value: new Float32Array(3), type: 'vec3<f32>' },
      uCore: { value: new Float32Array(3), type: 'vec3<f32>' },
      uEmphasis: { value: new Float32Array(3), type: 'vec3<f32>' },
      uDanger: { value: new Float32Array(3), type: 'vec3<f32>' },
    });
    const shader = Shader.from({
      gl: { vertex, fragment, name: 'ribbons' },
      resources: { ribbons: this.#uniforms, uState: this.#source },
    });
    this.mesh = new Mesh({ geometry: buildGeometry([]), shader });
    this.mesh.eventMode = 'none';
    this.shadow = new Mesh({
      geometry: this.mesh.geometry,
      shader: Shader.from({
        gl: { vertex, fragment: shadowFragment, name: 'ribbon-shadows' },
        resources: { ribbons: this.#shadowUniforms, uState: this.#source },
      }),
    });
    this.shadow.eventMode = 'none';
  }

  setRibbons(ribbons: readonly Ribbon[]): void {
    const before = this.mesh.geometry;
    this.mesh.geometry = buildGeometry(ribbons);
    this.shadow.geometry = this.mesh.geometry;
    before.destroy(true);
    this.mesh.visible = ribbons.length > 0;
    this.shadow.visible = this.mesh.visible;
    if (ribbons.length > this.#rows) {
      this.#rows = Math.max(64, 2 * ribbons.length);
      this.#data = new Float32Array(this.#rows * FLOATS);
      const old = this.#source;
      this.#source = stateTexture(this.#data, this.#rows);
      for (const { shader } of [this.mesh, this.shadow]) {
        if (shader) shader.resources.uState = this.#source;
      }
      old.destroy();
    }
  }

  setState(row: number, state: RibbonState): void {
    const at = row * FLOATS;
    const data = this.#data;
    data[at] = state.start ?? 0;
    data[at + 1] = state.end;
    data[at + 2] = state.phase;
    data[at + 3] = state.flow;
    data[at + 4] = state.swing;
    data[at + 5] = state.emphasis;
    data[at + 6] = state.faulty ? 1 : 0;
    data[at + 7] = state.start === null ? 0 : 1;
    data[at + 8] = state.startSwing;
    data[at + 9] = state.endSwing;
    data[at + 10] = state.flash ?? 0;
    data[at + 11] = state.flash === null ? 0 : 1;
    data[at + 12] = state.covered?.[0] ?? -2;
    data[at + 13] = state.covered?.[1] ?? -1;
    data[at + 14] = state.inside;
    data[at + 15] = state.opacity;
  }

  /** Sends the states to the graphics card. */
  upload(): void {
    this.#source.update();
  }

  setStyle(colors: RibbonColors, dark: boolean): void {
    const { uniforms } = this.#uniforms;
    const set = (name: string, color: number) =>
      (uniforms[name] as Float32Array).set(new Color(color).toRgbArray().slice(0, 3));
    set('uNegative', colors.negative);
    set('uZero', colors.zero);
    set('uPositive', colors.positive);
    set('uIdle', colors.idle);
    set('uEdge', colors.edge);
    set('uCore', colors.core);
    set('uEmphasis', colors.emphasis);
    set('uDanger', colors.danger);
    uniforms.uDark = dark ? 1 : 0;
    this.#uniforms.update();
  }

  setView(halfWidth: number, showVoltage: boolean): void {
    this.#uniforms.uniforms.uHalfWidth = halfWidth;
    this.#uniforms.uniforms.uShowVoltage = showVoltage ? 1 : 0;
    this.#uniforms.update();
    this.#shadowUniforms.uniforms.uHalfWidth = halfWidth;
    this.#shadowUniforms.update();
  }
}

const stateTexture = (resource: Float32Array, height: number) =>
  new BufferImageSource({
    resource,
    width: TEXELS,
    height,
    format: 'rgba32float',
    scaleMode: 'nearest',
    alphaMode: 'no-premultiply-alpha',
    autoGarbageCollect: false,
  });

/** Two vertices per point, joined with mitres that are cut off at sharp corners. */
function buildGeometry(ribbons: readonly Ribbon[]): Geometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  let count = 0;
  ribbons.forEach(({ points }, row) => {
    const distances = [0];
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1] as Point;
      const b = points[index] as Point;
      distances.push((distances[index - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
    }
    const length = distances.at(-1) ?? 0;
    if (length === 0) return;
    points.forEach((point, index) => {
      const normal = mitre(points[index - 1], point, points[index + 1]);
      for (const side of [-1, 1]) {
        vertices.push(point.x, point.y, normal.x, normal.y, distances[index] as number, length);
        vertices.push(side, row);
      }
      if (index > 0) {
        indices.push(count - 2, count - 1, count, count - 1, count, count + 1);
      }
      count += 2;
    });
  });
  if (count === 0) {
    vertices.push(...new Array(8 * 3).fill(0));
    indices.push(0, 1, 2);
  }
  const buffer = new Buffer({
    data: new Float32Array(vertices),
    usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
  });
  const stride = 8 * 4;
  return new Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x2', stride, offset: 0 },
      aNormal: { buffer, format: 'float32x2', stride, offset: 8 },
      aAlong: { buffer, format: 'float32x2', stride, offset: 16 },
      aSide: { buffer, format: 'float32', stride, offset: 24 },
      aRow: { buffer, format: 'float32', stride, offset: 28 },
    },
    indexBuffer: new Uint32Array(indices),
  });
}

function mitre(before: Point | undefined, at: Point, after: Point | undefined): Point {
  const direction = (a: Point, b: Point): Point | undefined => {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return length === 0 ? undefined : { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  };
  const incoming = before && direction(before, at);
  const outgoing = after && direction(at, after);
  const a = incoming ?? outgoing ?? { x: 1, y: 0 };
  const b = outgoing ?? a;
  const x = -(a.y + b.y);
  const y = a.x + b.x;
  const size = Math.hypot(x, y);
  if (size < 1e-6) return { x: -a.y, y: a.x };
  const stretch = Math.min(1.8, 2 / size);
  return { x: (x / size) * stretch, y: (y / size) * stretch };
}
