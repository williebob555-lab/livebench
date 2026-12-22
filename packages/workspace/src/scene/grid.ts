import { Color, Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';

const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
uniform vec2 uSize;
uniform vec2 uOrigin;
uniform float uScale;
out vec2 vBench;
void main() {
  gl_Position = vec4(aPosition.x * 2.0 - 1.0, 1.0 - aPosition.y * 2.0, 0.0, 1.0);
  vBench = uOrigin + aPosition * uSize / uScale;
}`;

const fragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vBench;
uniform float uScale;
uniform vec3 uDotColor;
out vec4 finalColor;

float dots(float spacing, float radius) {
  vec2 offset = (fract(vBench / spacing + 0.5) - 0.5) * spacing * uScale;
  return 1.0 - smoothstep(radius - 0.6, radius + 0.6, length(offset));
}

void main() {
  float small = dots(1.0, 1.0) * smoothstep(9.0, 16.0, uScale);
  float large = dots(5.0, clamp(uScale * 0.075, 1.0, 2.2));
  float alpha = max(small * 0.8, large);
  finalColor = vec4(uDotColor * alpha, alpha);
}`;

/** The dotted grid of the bench mat. Every fifth dot is larger, and small ones fade when far out. */
export class GridLayer {
  readonly mesh: Mesh<Geometry, Shader>;
  readonly #uniforms = new UniformGroup({
    uSize: { value: new Float32Array(2), type: 'vec2<f32>' },
    uOrigin: { value: new Float32Array(2), type: 'vec2<f32>' },
    uScale: { value: 24, type: 'f32' },
    uDotColor: { value: new Float32Array(3), type: 'vec3<f32>' },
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

  setColor(color: number): void {
    const target = this.#uniforms.uniforms.uDotColor;
    target.set(new Color(color).toRgbArray().slice(0, 3));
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
