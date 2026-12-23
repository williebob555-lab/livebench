import { Color, Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';

const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
uniform vec2 uSize;
uniform vec2 uOrigin;
uniform float uScale;
out vec2 vBench;
out vec2 vPlace;
void main() {
  gl_Position = vec4(aPosition.x * 2.0 - 1.0, 1.0 - aPosition.y * 2.0, 0.0, 1.0);
  vPlace = aPosition;
  vBench = uOrigin + aPosition * uSize / uScale;
}`;

const fragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vBench;
in vec2 vPlace;
uniform float uScale;
uniform vec3 uMat;
uniform vec3 uPrint;
uniform float uDark;
out vec4 finalColor;

float random(vec2 at) {
  vec3 p = fract(vec3(at.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 color = uMat;

  // The mat's texture stays with the circuit when the view moves. From far away it is not seen.
  float near = smoothstep(10.0, 26.0, uScale);
  vec2 thread = vBench * 9.0;
  float weave = sin(thread.x * 6.2832) * sin(thread.y * 6.2832);
  float speck = random(floor(vBench * 26.0)) - 0.5;
  color *= 1.0 + near * (0.022 * weave * smoothstep(20.0, 40.0, uScale) + 0.05 * speck);

  // Far out, every second line of dots goes, so that the grid never becomes a haze.
  float spacing = exp2(max(0.0, ceil(log2(14.0 / uScale))));
  vec2 offset = (fract(vBench / spacing + 0.5) - 0.5) * spacing * uScale;
  float radius = max(0.9, uScale * 0.045);
  float dots = 1.0 - smoothstep(radius - 0.5, radius + 0.6, length(offset));
  // Printed lines every ten steps, as on a cutting mat.
  vec2 far = abs(fract(vBench / (10.0 * spacing) + 0.5) - 0.5) * 10.0 * spacing * uScale;
  float lines = 1.0 - smoothstep(0.4, 1.3, min(far.x, far.y));
  color = mix(color, uPrint, max(dots, 0.42 * lines));

  // The lamp at the upper left lights a wide pool, and the far corners fall into shade.
  float distance = length((vPlace - vec2(0.3, 0.16)) * vec2(1.0, 0.92));
  float lamp = mix(1.0, 1.42 - 0.95 * smoothstep(0.0, 1.05, distance), mix(0.3, 1.0, uDark));
  color *= lamp * mix(vec3(1.0), vec3(1.05, 1.0, 0.92), 1.0 - smoothstep(0.0, 0.8, distance));

  // Breaks up the steps between neighbouring shades.
  color += (random(gl_FragCoord.xy) - 0.5) / 200.0;
  finalColor = vec4(color, 1.0);
}`;

/** The mat that the circuit lies on, with its printed grid. */
export class GridLayer {
  readonly mesh: Mesh<Geometry, Shader>;
  readonly #uniforms = new UniformGroup({
    uSize: { value: new Float32Array(2), type: 'vec2<f32>' },
    uOrigin: { value: new Float32Array(2), type: 'vec2<f32>' },
    uScale: { value: 24, type: 'f32' },
    uMat: { value: new Float32Array(3), type: 'vec3<f32>' },
    uPrint: { value: new Float32Array(3), type: 'vec3<f32>' },
    uDark: { value: 1, type: 'f32' },
  });

  constructor() {
    this.mesh = new Mesh({
      geometry: new Geometry({
        attributes: { aPosition: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]) },
        indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
      }),
      shader: Shader.from({
        gl: { vertex, fragment, name: 'bench-grid' },
        resources: { grid: this.#uniforms },
      }),
    });
    this.mesh.eventMode = 'none';
  }

  setColors(mat: number, print: number, dark: boolean): void {
    const { uniforms } = this.#uniforms;
    uniforms.uMat.set(new Color(mat).toRgbArray().slice(0, 3));
    uniforms.uPrint.set(new Color(print).toRgbArray().slice(0, 3));
    uniforms.uDark = dark ? 1 : 0;
    this.#uniforms.update();
  }

  setView(width: number, height: number, left: number, top: number, scale: number): void {
    const { uniforms } = this.#uniforms;
    uniforms.uSize.set([width, height]);
    uniforms.uOrigin.set([left, top]);
    uniforms.uScale = scale;
    this.#uniforms.update();
  }
}
