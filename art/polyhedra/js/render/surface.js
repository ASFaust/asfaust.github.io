// The materials (docs/ui.md): what the body is made of, as the few physical numbers that the fast
// view (viewer.js), the path tracer (trace.js) and the Blender scene (blender.js) all read, so that
// a material looks the same on every body and in every renderer.
//
// The numbers follow three.js's MeshPhysicalMaterial: roughness, metalness, specular (its
// specularIntensity, 0 for no highlights at all), clearcoat, transmission and ior (glass),
// subsurface (0–1: RT stands in a frosted transmission, Blender has the real thing, the fast view
// ignores it), glow (the emission, in the body's own colour, at GLOW × glow), and film (the
// iridescent colour wheel of film.js in place of the body's colour).

export const MATERIALS = ['matte', 'glossy', 'metal', 'glass', 'iridescent', 'glow'];
// the materials the soft and tube forms can have; glass and the film are built for faces only
export const FORM_MATERIALS = ['matte', 'glossy', 'metal', 'glow'];
// the emission of a glowing body at full strength
export const GLOW = 6;

// o: the viewer's options (material, rough, sss, ior, glow, spec)
export function surface(o) {
  const base = { kind: o.material, roughness: 1, metalness: 0, specular: 0, clearcoat: 0, transmission: 0, ior: 1.5, subsurface: 0, glow: 0, film: false };
  switch (o.material) {
    // no specular term at all: no highlights, reflections or Fresnel rim, so a face's brightness
    // depends only on its orientation (R2)
    case 'matte': return { ...base, subsurface: o.sss };
    case 'glossy': return { ...base, roughness: o.rough, specular: 1, clearcoat: 1, subsurface: o.sss };
    case 'metal': return { ...base, roughness: o.rough, metalness: 1, specular: 1 };
    // the fast view's glass is see-through faces without highlights (the owner disliked them);
    // the tracer and Cycles refract
    case 'glass': return { ...base, roughness: 0.03, transmission: 1, ior: o.ior };
    case 'iridescent': return { ...base, roughness: o.rough, specular: o.spec, film: true };
    case 'glow': return { ...base, glow: o.glow };
    default: return base;
  }
}
