// Paper grain (R10): specks and a soft mottle laid over the finished picture, darkening it a
// little. Fixed in the picture, not on the shape, so it does not crawl as the shape turns; its scale
// follows the picture's height (CELLS cells from top to bottom), so an export of any size looks
// like the view.
//
// The random numbers come from an integer hash (PCG), not from the usual fract(sin(dot(p, k)) * big):
// GPUs evaluate sin with little precision at large arguments, which made the grain show slightly
// tilted vertical stripes (owner, 2026-12-19). The specks are round dots, not cells, and the mottle is gradient noise, which has no grid
// direction. tests/grain.mjs measures the result for stripes.

import * as THREE from '../../vendor/three.module.min.js';

// grain cells from the top of the picture to the bottom
export const CELLS = 800;

export const GRAIN_GLSL = `
uniform float uGrain;
uniform float uHeight;
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
// uniform in [0, 1), independent for every integer cell
float hash(ivec2 c, uint salt) { return float(pcg(uint(c.x) ^ pcg(uint(c.y) ^ pcg(salt)))) * (1.0 / 4294967296.0); }
// gradient noise: a random unit gradient at each lattice point, blended with a quintic
float gnoise(vec2 p, uint salt) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a0 = 6.2831853 * hash(i, salt), a1 = 6.2831853 * hash(i + ivec2(1, 0), salt);
  float a2 = 6.2831853 * hash(i + ivec2(0, 1), salt), a3 = 6.2831853 * hash(i + ivec2(1, 1), salt);
  float n0 = dot(vec2(cos(a0), sin(a0)), f), n1 = dot(vec2(cos(a1), sin(a1)), f - vec2(1.0, 0.0));
  float n2 = dot(vec2(cos(a2), sin(a2)), f - vec2(0.0, 1.0)), n3 = dot(vec2(cos(a3), sin(a3)), f - vec2(1.0));
  return 0.5 + mix(mix(n0, n1, u.x), mix(n2, n3, u.x), u.y);
}
void main() {
  // the picture's pixels in grain cells; the coordinates stay small, well within float precision
  vec2 p = gl_FragCoord.xy / uHeight * ${CELLS.toFixed(1)};
  // Specks: one round dot per cell, at a random place in it, of a random size and darkness, so
  // that no grid shows (square cells of a non-integer number of pixels beat against the pixels
  // into stripes). Each pixel looks at the dots of its own and the eight cells round it, and
  // takes the darkest it overlaps, antialiased over its own width in cells.
  float px = max(fwidth(p.x), 1e-3), speck = 0.0;
  ivec2 c0 = ivec2(floor(p));
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 c = c0 + ivec2(i, j);
    vec2 at = vec2(c) + vec2(hash(c, 4u), hash(c, 5u));
    float r = 0.3 + 0.35 * hash(c, 6u);
    float cover = clamp((r - length(p - at)) / px + 0.5, 0.0, 1.0);
    speck = max(speck, cover * pow(hash(c, 1u), 6.0));
  }
  float mottle = gnoise(p / 9.0, 2u) * 0.6 + gnoise(p / 3.0, 3u) * 0.4;
  gl_FragColor = vec4(0.0, 0.0, 0.0, uGrain * (0.18 * speck + 0.07 * mottle));
}`;

// The grain as a pass over whatever the renderer has drawn: draw(renderer, strength 0..1).
export class Grain {
  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: { uGrain: { value: 0 }, uHeight: { value: 1 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: GRAIN_GLSL, transparent: true, depthTest: false, depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  draw(renderer, strength) {
    if (!strength) return;
    const u = this.material.uniforms;
    u.uGrain.value = strength;
    u.uHeight.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
  }
}
