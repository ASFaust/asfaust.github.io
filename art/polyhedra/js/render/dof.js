// Depth of field in the fast view (R25): the scene is drawn into a texture with its depth, and a
// gather pass spreads every pixel over its circle of confusion. The path tracer and Cycles do
// depth of field for real; this is the preview for composing, with the same lens (Viewer.lens),
// so the blur sits where the traced one will.
//
// The gather ("scatter as gather"): a pixel takes every sample of a disc round it whose own circle
// reaches it. A sample behind the pixel counts with at most the pixel's own circle, so a blurred
// background does not spread over a sharp shape in front of it, while a blurred front spreads over
// everything behind. The depth comes from a second pass with every face opaque and writing depth
// (glass faces do not write depth when drawn), so glass blurs at its own depth.
//
// The disc gathered at a pixel is as wide as the largest circle near it: a first pass takes the
// largest radius over each TILE × TILE block and its eight neighbours, so small blurs get as many
// samples as large ones.
//
// The colour target is linear and in half floats; the pass applies the renderer's tone mapping and
// output colour space, as drawing to the screen would.

import * as THREE from '../../vendor/three.module.min.js';

// samples in the disc, and the largest circle gathered, as a fraction of the picture's height
const SAMPLES = 96, MAX_FRACTION = 0.06, TILE = 16;

const VERTEX = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAGMENT = `
#include <common>
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform vec2 uRes;
uniform float uNear;
uniform float uFar;
uniform float uCoc;
uniform float uFocus;
uniform float uMax;
uniform sampler2D uTiles;
varying vec2 vUv;
// the view depth of a depth-buffer value (perspective)
float viewDepth(float z) { return uNear * uFar / (uFar - z * (uFar - uNear)); }
// the radius in pixels of the circle of confusion at a depth-buffer value
float radius(float z) { float w = viewDepth(z); return min(uMax, 0.5 * uCoc * abs(w - uFocus) / w); }
void main() {
  float z0 = texture2D(uDepth, vUv).x, r0 = radius(z0), w0 = viewDepth(z0);
  vec4 c0 = texture2D(uColor, vUv);
  // premultiplied, so that a transparent background blends right
  vec4 sum = vec4(c0.rgb * c0.a, c0.a);
  float weight = 1.0;
  float reach = texture2D(uTiles, vUv).x;
  if (reach > 0.5) {
    for (int i = 1; i < ${SAMPLES}; i++) {
      // a golden-angle spiral fills the disc of the largest circle near here evenly
      float f = float(i) / float(${SAMPLES} - 1), d = sqrt(f) * reach, a = float(i) * 2.39996323;
      vec2 uv = vUv + d * vec2(cos(a), sin(a)) / uRes;
      float z = texture2D(uDepth, uv).x, r = radius(z);
      // behind the pixel, a sample spreads no farther than the pixel's own circle
      if (viewDepth(z) > w0) r = min(r, r0);
      float w = smoothstep(d - 1.0, d + 1.0, r) / max(r * r, 1.0);
      vec4 c = texture2D(uColor, uv);
      sum += w * vec4(c.rgb * c.a, c.a);
      weight += w;
    }
  }
  sum /= weight;
  gl_FragColor = vec4(sum.a > 1e-5 ? sum.rgb / sum.a : vec3(0.0), sum.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// the largest radius over a block of TILE × TILE pixels and the eight blocks round it, sampling
// every second pixel
const TILES = `
uniform sampler2D uDepth;
uniform vec2 uRes;
uniform float uNear;
uniform float uFar;
uniform float uCoc;
uniform float uFocus;
uniform float uMax;
varying vec2 vUv;
float viewDepth(float z) { return uNear * uFar / (uFar - z * (uFar - uNear)); }
float radius(float z) { float w = viewDepth(z); return min(uMax, 0.5 * uCoc * abs(w - uFocus) / w); }
void main() {
  vec2 origin = floor(gl_FragCoord.xy) * ${TILE}.0 - ${TILE}.0;
  float most = 0.0;
  for (int j = 0; j < ${3 * TILE}; j += 2) for (int i = 0; i < ${3 * TILE}; i += 2) {
    vec2 q = origin + vec2(float(i), float(j)) + 0.5;
    if (q.x < 0.0 || q.y < 0.0 || q.x > uRes.x || q.y > uRes.y) continue;
    most = max(most, radius(texture2D(uDepth, q / uRes).x));
  }
  gl_FragColor = vec4(most, 0.0, 0.0, 1.0);
}`;

export class DepthOfField {
  constructor() {
    this.color = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    // the colour target's own multisampled depth cannot be read; a second target holds it
    this.depth = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) });
    this.depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.uniforms = {
      uColor: { value: this.color.texture }, uDepth: { value: this.depth.depthTexture }, uRes: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 0.1 }, uFar: { value: 10 }, uCoc: { value: 0 }, uFocus: { value: 1 }, uMax: { value: 0 },
    };
    this.tiles = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.uniforms.uTiles = { value: this.tiles.texture };
    this.material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.uniforms, depthTest: false, depthWrite: false, toneMapped: true });
    this.tileMat = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: TILES, uniforms: this.uniforms, depthTest: false, depthWrite: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(quad);
    this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  // Draws scene through camera to the screen with depth of field. blur is Viewer.blurPixels();
  // skip lists objects left out of the depth pass (faces that show only their painted edges).
  render(renderer, scene, camera, blur, skip = []) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.color.width !== size.x || this.color.height !== size.y) {
      this.color.setSize(size.x, size.y); this.depth.setSize(size.x, size.y);
      this.tiles.setSize(Math.ceil(size.x / TILE), Math.ceil(size.y / TILE));
    }
    renderer.setRenderTarget(this.color);
    renderer.clear();
    renderer.render(scene, camera);

    const bg = scene.background, shown = skip.map(o => o.visible);
    skip.forEach(o => { o.visible = false; });
    scene.overrideMaterial = this.depthMat; scene.background = null;
    renderer.setRenderTarget(this.depth);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null; scene.background = bg;
    skip.forEach((o, i) => { o.visible = shown[i]; });

    renderer.setRenderTarget(null);
    const u = this.uniforms;
    u.uRes.value.set(size.x, size.y);
    u.uNear.value = camera.near; u.uFar.value = camera.far;
    u.uCoc.value = blur.coc; u.uFocus.value = blur.focus;
    // the largest circle the shape and the stage can have here, capped
    const most = Math.max(...[blur.near, blur.far, camera.far].map(w => 0.5 * blur.coc * Math.abs(w - blur.focus) / Math.max(w, 1e-3)));
    u.uMax.value = Math.min(most, MAX_FRACTION * size.y);
    const quad = this.scene.children[0];
    quad.material = this.tileMat;
    renderer.setRenderTarget(this.tiles);
    renderer.render(this.scene, this.flat);
    renderer.setRenderTarget(null);
    quad.material = this.material;
    renderer.render(this.scene, this.flat);
  }
}
