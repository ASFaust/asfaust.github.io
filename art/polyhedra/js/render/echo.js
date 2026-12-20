// Echo (posters C2, C3, docs/posters.md): many frames of the view accumulated into one picture, a
// long exposure of an optimizer run or of the shape turning. Each frame is drawn by the viewer as
// usual (with lines and depth of field) on a transparent background, copied off the canvas, and
// folded into a floating-point accumulation on the GPU; the background colour, the mask, the last
// frame on top and the grain are applied once at the end. Values are the canvas's display (sRGB)
// values, premultiplied by coverage, so blending works on what the page shows.

import * as THREE from '../../vendor/three.module.min.js';

export const BLENDS = ['over', 'add', 'lighten', 'darken', 'average', 'difference', 'ink'];
export const MASKS = ['none', 'inside', 'outside'];

const VERTEX = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// One frame folded in. acc holds (colour, coverage); the frame is premultiplied (the canvas is).
const FOLD = `
uniform sampler2D tAcc, tFrame, tPrev;
uniform int uBlend;
uniform bool uFirst;
uniform vec3 uBg, uTint;
uniform float uOpacity, uGain, uTintAmount, uN, uWeight, uTintMode;
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// the frame's own colour, tinted towards the time's colour at the same lightness
vec4 tinted(vec4 f) {
  vec3 c = f.rgb / max(f.a, 1e-4);
  // 0: the tint's hue at the frame's brightness; 1 (duotone): the tint's own colour, shaded by
  // the frame (a white face in full light is the tint itself)
  vec3 t = uTintMode > 0.5 ? uTint * min(lum(c) * 1.25, 1.0) : uTint * lum(c) / max(lum(uTint), 0.05);
  c = mix(c, t, uTintAmount);
  return vec4(c * f.a, f.a);
}
void main() {
  vec4 acc = texture2D(tAcc, vUv), f = tinted(texture2D(tFrame, vUv)), p = tinted(texture2D(tPrev, vUv));
  vec3 fo = f.rgb + uBg * (1.0 - f.a), po = p.rgb + uBg * (1.0 - p.a);   // over the background
  vec4 r = acc;
  if (uBlend == 0) r = f * (uOpacity * uWeight) + acc * (1.0 - f.a * uOpacity * uWeight);
  else if (uBlend == 1) r = vec4(acc.rgb + f.rgb * uWeight, max(acc.a, f.a));
  else if (uBlend == 2) r = vec4(uFirst ? fo : max(acc.rgb, fo), 1.0);
  else if (uBlend == 3) r = vec4(uFirst ? fo : min(acc.rgb, fo), 1.0);
  else if (uBlend == 4) r = vec4(acc.rgb + fo / uN, 1.0);
  else if (uBlend == 5) r = vec4(acc.rgb + (uFirst ? vec3(0.0) : abs(fo - po) * uWeight), max(acc.a, f.a));
  else if (uBlend == 6) {
    // ink: how much dark the frame lays down, absorbed per channel; with colour over time the
    // ink absorbs the tint's complement, so it shows in the tint
    vec4 raw = texture2D(tFrame, vUv);
    float ink = raw.a * (1.0 - lum(raw.rgb / max(raw.a, 1e-4)));
    vec3 absorb = mix(vec3(1.0), vec3(1.0) - 0.85 * uTint / max(max(uTint.r, max(uTint.g, uTint.b)), 1e-4), uTintAmount);
    r = vec4(acc.rgb + ink * absorb * uWeight, max(acc.a, raw.a));
  }
  gl_FragColor = r;
}`;

// The picture: the accumulation over the background, masked by the last frame, the last frame on
// top if wanted.
const FINISH = `
uniform sampler2D tAcc, tLast;
uniform int uBlend, uMask;
uniform bool uLastOnTop;
uniform vec3 uBg;
uniform float uExposure;
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec4 acc = texture2D(tAcc, vUv), last = texture2D(tLast, vUv);
  vec3 c;
  if (uBlend == 0) c = acc.rgb + uBg * (1.0 - acc.a);
  else if (uBlend == 1) c = uBg + acc.rgb * uExposure;
  // light grounds: the changes darken it (as ink), dark ones: they light it
  else if (uBlend == 5) c = lum(uBg) > 0.5 ? uBg - acc.rgb * uExposure : uBg + acc.rgb * uExposure;
  // layers of ink: the paper dimmed by exp(-density), so it darkens ever more slowly, never past
  // black
  else if (uBlend == 6) c = uBg * exp(-3.0 * acc.rgb * uExposure);
  else c = acc.rgb;
  if (uMask == 1) c = mix(uBg, c, last.a);
  if (uMask == 2) c = mix(uBg, c, 1.0 - last.a);
  if (uLastOnTop) c = last.rgb + c * (1.0 - last.a);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// a render target as a PNG, read in strips (an 8192² picture at once is 256 MB) and turned the
// right way up (GL counts rows from the bottom)
async function readBack(r, target, size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), STRIP = 256;
  for (let y = 0; y < size; y += STRIP) {
    const h = Math.min(STRIP, size - y), px = new Uint8Array(size * h * 4);
    r.readRenderTargetPixels(target, 0, y, size, h, px);
    const img = ctx.createImageData(size, h), row = size * 4;
    for (let k = 0; k < h; k++) img.data.set(px.subarray(k * row, (k + 1) * row), (h - 1 - k) * row);
    ctx.putImageData(img, 0, size - y - h);
  }
  return await new Promise(res => canvas.toBlob(res, 'image/png'));
}

// the 99.5th percentile of the accumulation's strongest channel, over the pixels with anything,
// read from a small copy
const COPY = `uniform sampler2D tAcc; varying vec2 vUv; void main() { gl_FragColor = texture2D(tAcc, vUv); }`;
function brightest(r, acc, camera) {
  const n = 256, small = new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, depthBuffer: false });
  const copy = pass(COPY, { tAcc: { value: acc.texture } });
  try {
    r.setRenderTarget(small);
    r.render(copy.scene, camera);
    const px = new Uint16Array(n * n * 4);
    r.readRenderTargetPixels(small, 0, 0, n, n, px);
    const v = [];
    for (let i = 0; i < px.length; i += 4) {
      const m = Math.max(THREE.DataUtils.fromHalfFloat(px[i]), THREE.DataUtils.fromHalfFloat(px[i + 1]), THREE.DataUtils.fromHalfFloat(px[i + 2]));
      if (m > 1e-4) v.push(m);
    }
    if (!v.length) return 1;
    v.sort((a, b) => a - b);
    return v[Math.min(v.length - 1, Math.floor(v.length * 0.995))];
  } finally { small.dispose(); copy.material.dispose(); }
}

function pass(fragment, uniforms) {
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: fragment, uniforms, depthTest: false, depthWrite: false });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  scene.children[0].frustumCulled = false;
  return { scene, material, uniforms };
}

// Draws count frames and returns the echo as a PNG blob. frame(i) sets up the i-th (positions or
// turn); weight(i) how much it counts (1: fully; over, add, difference, ink); tint(i) is its colour over time ([r, g, b] display values) or null. The viewer is left
// as it was.
export async function echo(v, { size, count, frame, weight = null, tintMode = 'hue', blend = 'over', opacity = 0.2, gain = 0.1, tint = null, tintAmount = 0, mask = 'none', lastOnTop = false, background = '#ffffff', onProgress }) {
  const r = v.renderer, ratio = r.getPixelRatio(), o = v.opts;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const target = () => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  let acc = target(), next = target();
  // two copies of the canvas, the frame and the one before (for the difference), copied on the
  // GPU from the drawing buffer as it is: premultiplied, display values
  const copy = () => new THREE.FramebufferTexture(size, size);
  let cur = copy(), prev = copy();
  // display values, as the canvas holds (a Color made from a hex string holds linear ones)
  const bg = { r: 0, g: 0, b: 0 };
  new THREE.Color(background).getRGB(bg, THREE.SRGBColorSpace);
  const fold = pass(FOLD, {
    tAcc: { value: null }, tFrame: { value: null }, tPrev: { value: null }, uBlend: { value: BLENDS.indexOf(blend) }, uFirst: { value: true },
    uBg: { value: new THREE.Vector3(bg.r, bg.g, bg.b) }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uOpacity: { value: opacity }, uGain: { value: gain }, uWeight: { value: 1 }, uTintMode: { value: tintMode === 'colour' ? 1 : 0 },
    uTintAmount: { value: 0 }, uN: { value: count },
  });
  const finish = pass(FINISH, {
    tAcc: { value: null }, tLast: { value: null }, uBlend: { value: BLENDS.indexOf(blend) }, uMask: { value: MASKS.indexOf(mask) },
    uLastOnTop: { value: lastOnTop }, uBg: { value: new THREE.Vector3(bg.r, bg.g, bg.b) }, uExposure: { value: 1 },
  });
  // the frames: no ground, no background, no grain (it would add up)
  const saved = { stage: v.stage.visible, background: v.scene.background, grain: o.grain, clear: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha() };
  v.exporting = true;
  try {
    r.setPixelRatio(1);
    r.setSize(size, size, false);
    o.grain = 0;
    // a first frame drawn and thrown away: the very first draw after a change of material now
    // and then came out with the lines only (the seam of a knot showed as an empty outline)
    await frame(0);
    v.stage.visible = false; v.scene.background = null;
    v.placeCamera(1);
    r.setRenderTarget(null); r.setClearColor(0x000000, 0); r.clear();
    v.draw();
    r.setRenderTarget(acc); r.setClearColor(0x000000, 0); r.clear();
    for (let i = 0; i < count; i++) {
      await frame(i);
      v.stage.visible = false;
      v.scene.background = null;
      v.placeCamera(1);
      r.setRenderTarget(null);
      r.setClearColor(0x000000, 0);
      r.clear();
      v.draw();
      [cur, prev] = [prev, cur];
      r.copyFramebufferToTexture(cur);
      const t = tint ? tint(i) : null;
      fold.uniforms.tAcc.value = acc.texture;
      fold.uniforms.tFrame.value = cur;
      fold.uniforms.tPrev.value = prev;
      fold.uniforms.uFirst.value = i === 0;
      fold.uniforms.uWeight.value = weight ? weight(i) : 1;
      fold.uniforms.uTintAmount.value = t ? tintAmount : 0;
      if (t) fold.uniforms.uTint.value.set(...t);
      r.setRenderTarget(next);
      r.render(fold.scene, camera);
      [acc, next] = [next, acc];
      if (onProgress) onProgress(i + 1);
      // a frame a time, so the page stays responsive
      if (i % 4 === 3) await new Promise(res => requestAnimationFrame(res));
    }
    finish.uniforms.tAcc.value = acc.texture;
    finish.uniforms.tLast.value = cur;
    // Add, difference and ink expose themselves: the brightest of what built up (the 99.5th percentile)
    // is full strength, times gain, whatever the number of frames
    if (blend === 'add' || blend === 'difference' || blend === 'ink') finish.uniforms.uExposure.value = gain / Math.max(1e-4, brightest(r, acc, camera));
    // The picture is made off screen and read back in strips: the canvas itself proved unreliable
    // to read here (toBlob sometimes got an empty buffer, tested 2026-12-19, Chromium 131).
    const out = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
    try {
      r.setRenderTarget(out);
      r.render(finish.scene, camera);
      o.grain = saved.grain;
      v.drawGrain();
      return await readBack(r, out, size);
    } finally { out.dispose(); }
  } finally {
    o.grain = saved.grain;
    v.stage.visible = saved.stage;
    v.scene.background = saved.background;
    r.setRenderTarget(null);
    r.setClearColor(saved.clear, saved.alpha);
    r.setPixelRatio(ratio);
    for (const t of [acc, next]) t.dispose();
    for (const t of [cur, prev]) t.dispose();
    for (const p of [fold, finish]) p.material.dispose();
    v.exporting = false;
    v.resize();
    v.request();
  }
}
