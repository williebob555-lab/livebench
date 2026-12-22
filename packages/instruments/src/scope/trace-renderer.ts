/** One trace of one sweep, as (min, max) voltages per column. */
export interface Trace {
  columns: Float32Array;
  /** Device pixels per volt, and where 0 V is, in device pixels from the top. */
  scale: number;
  zero: number;
  color: readonly [number, number, number];
  /** 0 to 1. Older sweeps are fainter. */
  brightness: number;
}

const VERTEX = `#version 300 es
uniform sampler2D ranges;
uniform vec2 size;
uniform float scale, zero, reach, pitch;
out vec2 at;
flat out vec4 line;
void main() {
  // Two triangles per column. Instancing would be simpler, but is very slow without a GPU.
  int column = gl_VertexID / 6;
  int last = textureSize(ranges, 0).x - 1;
  vec2 range = texelFetch(ranges, ivec2(column, 0), 0).xy;
  // Missing data arrives as a huge number, because GPUs may not honour NaN.
  if (range.x > 1e20) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  vec2 before = texelFetch(ranges, ivec2(max(column - 1, 0), 0), 0).xy;
  vec2 after = texelFetch(ranges, ivec2(min(column + 1, last), 0), 0).xy;

  // Far outside the screen, floats are too coarse for a clean edge.
  vec2 y = clamp(zero - range * scale, -4.0 * size.y, 5.0 * size.y);
  // Neighbouring columns share the value at their boundary. If this one takes over where the last
  // stopped, the signal went straight through, and a slanted line is smoother than a bar.
  float near = 0.5 / scale;
  bool rises = abs(before.y - range.x) < near && abs(after.x - range.y) < near;
  bool falls = abs(before.x - range.y) < near && abs(after.y - range.x) < near;
  float slant = rises ? 0.5 * pitch : falls ? -0.5 * pitch : 0.0;
  line = vec4(-slant, y.x, slant, y.y);

  int index = gl_VertexID % 6;
  vec2 corner = vec2(index == 1 || index >= 4 ? 1 : 0, index == 2 || index == 3 || index == 5 ? 1 : 0);
  float side = reach + 0.5 * pitch;
  at = vec2(mix(-side, side, corner.x), mix(y.y - reach, y.x + reach, corner.y));
  float x = (float(column) + 0.5) * pitch + at.x;
  gl_Position = vec4(x / size.x * 2.0 - 1.0, 1.0 - at.y / size.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 color;
uniform float brightness, radius, reach;
in vec2 at;
flat in vec4 line;
out vec4 result;
void main() {
  vec2 along = line.zw - line.xy;
  float part = clamp(dot(at - line.xy, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
  float distance = length(at - line.xy - part * along);
  float core = 1.0 - smoothstep(radius - 0.5, radius + 0.5, distance);
  float glow = 0.22 * pow(max(1.0 - distance / reach, 0.0), 2.0);
  // The beam moves fast through tall columns, so they get less light.
  float light = mix(1.0, 0.5, smoothstep(12.0, 260.0, abs(along.y)));
  float alpha = max(core * light, glow * light) * brightness;
  result = vec4(color * alpha, alpha);
}`;

const UNIFORMS = [
  'size',
  'scale',
  'zero',
  'reach',
  'pitch',
  'color',
  'brightness',
  'radius',
] as const;

type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

/** Draws traces with the soft light of a phosphor screen. */
export class TraceRenderer {
  readonly #gl: WebGL2RenderingContext;
  readonly #uniforms: Uniforms;
  #upload = new Float32Array(0);

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error('This computer cannot draw the scope screen (WebGL 2 is missing)');
    this.#gl = gl;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('WebGL context was lost');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`Scope shader: ${gl.getProgramInfoLog(program)}`);
    }
    gl.useProgram(program);
    this.#uniforms = Object.fromEntries(
      UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
    ) as Uniforms;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.enable(gl.BLEND);
    // The brightest wins, so overlapping columns and sweeps do not add up to white.
    gl.blendEquation(gl.MAX);
    gl.clearColor(0, 0, 0, 0);
  }

  /** Fills the canvas. Traces are drawn in order. `ratio` is device pixels per pixel of the real display. */
  draw(traces: Trace[], ratio: number): void {
    const gl = this.#gl;
    const { width, height } = gl.canvas;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const uniform = this.#uniforms;
    gl.uniform2f(uniform.size, width, height);
    gl.uniform1f(uniform.radius, Math.max(0.8, 0.9 * ratio));
    gl.uniform1f(uniform.reach, 5 * ratio);
    for (const { columns, scale, zero, color, brightness } of traces) {
      const count = columns.length / 2;
      if (this.#upload.length < columns.length) this.#upload = new Float32Array(columns.length);
      for (let i = 0; i < columns.length; i += 1) {
        const value = columns[i] as number;
        this.#upload[i] = Number.isNaN(value) ? 1e30 : value;
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, count, 1, 0, gl.RG, gl.FLOAT, this.#upload);
      gl.uniform1f(uniform.pitch, width / count);
      gl.uniform1f(uniform.scale, scale);
      gl.uniform1f(uniform.zero, zero);
      gl.uniform3f(uniform.color, ...color);
      gl.uniform1f(uniform.brightness, brightness);
      gl.drawArrays(gl.TRIANGLES, 0, 6 * count);
    }
  }
}
