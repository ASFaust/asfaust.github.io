// The stage: the lights (a key light with the ground's shadow, a sky, a warm light inside) and the
// ground (a floor, or a backdrop curving up behind the shape). Built into the viewer (the path
// tracer and the Blender export read viewer.key, viewer.stage and so on).

import * as THREE from '../../vendor/three.module.min.js';

const DEG = Math.PI / 180;
export const GROUNDS = ['none', 'floor', 'backdrop'];
// where the key light comes from, in the camera's frame turned only about the vertical (x right,
// y up, z towards the camera), so a preset keeps its place in the picture as the camera goes round
// none: no key light and almost no sky, for a light inside the shape (godrays)
const LIGHTS = { soft: [-2, 3, 4], top: [0.3, 4, 0.8], side: [-4, 1.2, 0.6], rim: [1.5, 2.5, -3], none: null };
export const LIGHT_NAMES = Object.keys(LIGHTS);
// the fog of RT and the Blender scene: a box this wide (world units: the shape fits the unit
// sphere) round the shape, and its density at full strength
export const FOG_BOX = 8, FOG_DENSITY = 0.6;
// the light inside at full strength (candela, falling off with the square of the distance)
const INNER = 36;

export function buildStage(v) {
  v.key = new THREE.DirectionalLight(0xffffff, 1.6);
  // the shadow on the ground: the shape fits the unit sphere, so a small box around it will do
  Object.assign(v.key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 1, far: 14 });
  v.key.shadow.mapSize.set(2048, 2048);
  v.key.shadow.bias = -0.0005;
  v.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.5);
  // a warm point light at the shape's centre (Scene: Light inside)
  v.inner = new THREE.PointLight(0xffe8cc, 0, 0, 2);
  v.scene.add(v.key, v.key.target, v.hemi, v.inner);
  v.renderer.shadowMap.enabled = true;
  v.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // The stage: a floor, and for the backdrop a wall curving up from it behind the shape. The wall
  // turns with the camera, so it is always behind; the floor is far wider than the view.
  v.stageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.15 });
  v.stage = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), v.stageMat);
  floor.rotation.x = -Math.PI / 2;
  v.wall = new THREE.Group();
  const R = 2.5, back = 3.5;
  const curve = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 80, 48, 1, true, Math.PI, Math.PI / 2), v.stageMat);
  curve.rotation.z = Math.PI / 2;
  curve.position.set(0, R, -back + R);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), v.stageMat);
  wall.position.set(0, R + 20, -back);
  v.wall.add(curve, wall);
  for (const m of [floor, curve, wall]) m.receiveShadow = true;
  curve.material = v.stageMat.clone(); curve.material.side = THREE.BackSide;
  v.stage.add(floor, v.wall);
  v.scene.add(v.stage);
}

// the ground, the lights and the background for the viewer's options
export function placeStage(v) {
  const o = v.opts, on = o.ground !== 'none', az = o.azim * DEG;
  v.stage.visible = on;
  v.wall.visible = o.ground === 'backdrop';
  v.wall.rotation.y = az;
  v.scene.background = on ? new THREE.Color(o.stage) : null;
  const dark = o.light === 'none', k = LIGHTS[o.light] || LIGHTS.soft;
  v.key.position.set(k[0], k[1], k[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), az).add(v.target);
  v.key.target.position.copy(v.target);
  v.key.castShadow = on;
  v.key.intensity = dark ? 0 : 1.6;
  v.hemi.intensity = dark ? 0.04 : 0.5;
  v.inner.position.copy(v.target);
  v.inner.intensity = INNER * o.inner;
  v.inner.visible = o.inner > 0;
  }
