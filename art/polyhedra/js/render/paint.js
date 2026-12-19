// The faces' shader: three.js's physical material with the edges painted onto the faces, the
// iridescent film per pixel, and the glow (render/surface.js).

import { IRI_GLSL } from './film.js';

// Every triangle drawn carries, at each corner, the signed distances to three lines of its face's
// boundary: for the fan triangle of side k, the lines through sides k − 1, k and k + 1. Distance
// to a line is affine in the plane, so it interpolates exactly; the fragment takes the smallest
// and paints the edge where that is below the half-width. In the frame style everything else is
// cut away. With uScreen the distances are measured in pixels instead: an affine function divided
// by the length of its screen gradient is the distance in pixels to where it is zero, so the band
// keeps its width however the face is tilted (each face paints half the line).

export function paintEdges(material, uniforms) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 edist;\nvarying vec3 vEdist;\nattribute vec2 film;\nvarying vec2 vFilm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdist = edist;\nvFilm = film;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uGlow;')
      .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform vec3 uInk;\nuniform float uWidth;\nuniform float uFrame;\nuniform float uScreen;\nuniform float uDepth;\nuniform float uRef;\nuniform float uFilm;\nvarying vec3 vEdist;\nvarying vec2 vFilm;\n' + IRI_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // the iridescent colour, per pixel, from the face's own normal and the view (film.js)
        if (uFilm > 0.5) {
          vec3 V = normalize(-vViewPosition), fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          diffuseColor.rgb = iriColour(vFilm, dot(fn, V) < 0.0 ? -fn : fn, V, viewMatrix);
        }
        float line = 0.0;
        if (uScreen > 0.5) {
          vec3 g = vec3(length(vec2(dFdx(vEdist.x), dFdy(vEdist.x))), length(vec2(dFdx(vEdist.y), dFdy(vEdist.y))), length(vec2(dFdx(vEdist.z), dFdy(vEdist.z))));
          vec3 px = vEdist / max(g, vec3(1e-12));
          float ed = min(px.x, min(px.y, px.z));
          float w = uWidth * pow(uRef / vViewPosition.z, uDepth);
          line = uWidth > 0.0 ? 1.0 - smoothstep(w - 0.5, w + 0.5, ed) : 0.0;
        } else {
          float ed = min(vEdist.x, min(vEdist.y, vEdist.z));
          float fw = fwidth(ed);
          line = uWidth > 0.0 ? 1.0 - smoothstep(uWidth - fw, uWidth + fw, ed) : 0.0;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, uInk, line);
        diffuseColor.a = mix(diffuseColor.a, 1.0, line);
        if (uFrame > 0.5) {
          if (line < 0.01) discard;
          diffuseColor.a = line;
        }`);
  };
}
