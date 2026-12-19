# The Controls: Appearance, Scene, Export

> **Status:** designed and reviewed 2026-12-19, built the same night (U2, U3); owner to judge. Shape and Realization stay as they are (owner: "the graph and realization parts of the right panel are all right already"). **Code:** `index.html`, `js/ui/look.js` (what shows: `SHOW`), `js/ui/presets.js`, `js/ui/state.js` (keys), `js/render/surface.js` (materials). **Backlog:** U2, U3, R24–R26.

## Why

The owner, 2026-12-19: "the style UI is bloated af. the overall UX for style and scene needs a rework … i think overall the concept of "material" makes more sense, which then decides which sliders are visible", and: "when you select a style preset, some sliders etc are hidden, that's a stupid feature that i want removed".

What is wrong now (Appearance has 31 controls in one flat list, Scene 12):

1. **Three overlapping words for what the object is made of.** *Style* (solid, glass, frame), *Material* (matte, glossy, iridescent) and *Form* (faces, soft, tubes), plus loose sliders that are materials in all but name: *Metal*, *Glow*, *Subsurface*, *Refraction*, *Specular*, *Roughness*. Several combinations do nothing (glass ignores the material; tubes ignore the style; roughness shows only for iridescent or forms).
2. **The Look menu is a mode.** It hides the controls it does not use, so a control the owner wants is gone until they switch to Custom, and the look stays selected after they have changed everything it set.
3. **Looks leak into each other.** Each look sets only some keys, so going paper → godrays → tubes keeps the dark background and the dark ink of the first two (seen in `tests/shots.txt`: the tubes and soft links carry `bg=dark`, `ink=dark`, `hid=0.3`).
4. **Picture-wide things sit in Appearance:** *Grain* is about the paper, not the object.
5. **Depth of field** has a focus slider in units that do not match the shape (R24) and does not show in the fast view.
6. **Export** is closed by default, so the Blender scene button is easy to miss (R26).

## The design (reviewed 2026-12-19)

A subagent reviewed the first draft against the code; its findings and the changes they led to are under *Review* below. This is the design as built.

### Appearance: what the object is

Four groups. **Which controls show follows only from the choices in them, never from a preset**: a control shows when it would change the picture, and is absent when it would not (owner: "material … then decides which sliders are visible").

| Group | Choice | Controls |
|---|---|---|
| **Body** | Faces · Soft (smoothed) · Tubes (along the edges) · Edges only | Faces: *Detach* (gap, 0 off) and, when detached, *Thickness*. Tubes: *Width*, *Rounding*. Every body: *Core*, a smooth metal body inside (0 off). |
| **Material** (not for Edges only) | Matte · Glossy · Metal · Glass · Iridescent · Glowing | Matte: *Subsurface*. Glossy: *Roughness*, *Subsurface*. Metal: *Roughness*. Glass: *Refraction*. Iridescent: *Bands*, *Shine*, *Roughness*, and under "more": *Band width*, *Angle*, *Holo*, *Cycles*. Glowing: *Glow*. Glass and Iridescent are offered for Faces only (the fast view and the tracer's baking handle them only there). |
| **Colour** (not for Edges only) | One colour · By sides · By symmetry · By origin | One colour: a tone picker (own state, `tn`). The others: a palette with swatches, and hue and chroma for the generated one. Soft and Tubes: one colour only. Iridescent: hue and chroma of its colour wheel. |
| **Edges** (Faces and Edges only) | *Width* (0 none) · kind: drawn, painted, painted even | *Colour* (auto, dark, light, from the palette); *Hidden lines* when one can see through (glass, or edges only) and drawn; *Thinner with depth* for drawn and painted even. |

Sliders that only RT and Blender show (subsurface, refraction, fog) say so in their label.

**Start from…**, a menu above the groups, holds the presets (paper drawing, mathy, sculpture, tiles, glass, iridescent, godrays, tubes, glowing lines, soft). Choosing one is an action: it sets every key of the list below from one table (`js/ui/presets.js`), so nothing is left over from before, and the menu returns to "Start from…". Nothing is hidden and the URL does not record it.

*Set by every preset:* body, gap, thickness, tube width, rounding, core; material, roughness, subsurface, refraction, glow, shine, the iridescent mixer and band width; colouring, palette, tone; edge width, kind, thinner with depth, hidden lines, edge colour; background, ground, light, light inside, fog, grain. *Never touched:* the hue and chroma, a custom palette's colours, orientation, camera height and azimuth, perspective, depth of field, focus, turning by itself.

### Scene: where it is and how it is seen

| Group | Controls |
|---|---|
| **Background** | Light · Dark · Paper (follows the page's theme until chosen); *Grain* (moved here: it covers the whole picture; not in the Blender scene) |
| **Ground** | None · Floor · Backdrop; *Height above it* (with a ground) |
| **Light** | Upper left · Above · Side · Behind · None; *Light inside*; *Fog* (RT, Blender) |
| **Camera** | *Orientation* (free or a symmetric view); *Camera height*; *Perspective*; *Depth of field*; *Focus* (with depth of field; 0 the shape's nearest point, 1 its farthest, R24); *Turn by itself* |

### Export: the final picture

Open by default. *Render & save PNG* and *Save Blender scene* side by side (R26), with what they share: image size, samples, denoise, transparent background. Then OBJ and STL.

### One description for three renderers

`js/ui/look.js` turns the state into the viewer's options; `js/render/surface.js` turns the material into physical numbers (roughness, metalness, specular, clearcoat, transmission, refraction, subsurface, emission) that the fast view (`viewer.js`), the path tracer (`trace.js`) and the Blender script (`blender.js`) all read, so a material looks the same on every body and in every renderer. "See-through" (glass, or edges only) decides the automatic edge colour and whether hidden lines can show, in all three.

### URL keys

The catalogue's links keep working: `n`, `m`, `e`, `c`, `pal`, `pc`, `h`, `ch`, `ink`, `fov`, `ln` keep their meaning. New: `b` body (`faces`, `soft`, `tubes`, `lines`), `tn` tone, `core` (was `ins`). `mat` is one of the six materials. `fo` is 0–1. Gone: `st` (glass is a material, frame is the body Edges only), `lk`, `mt`, `ins`, `fm`. Old appearance values are not converted (docs/README.md: no compatibility code for appearance keys).

## Review

The first draft (Body · Material · Colour · Edges, with Tiles a body and Wax a material) was reviewed by a subagent on 2026-12-19. Verdict: right direction; presets as actions, visibility from choices and grain in Scene fix real problems; but the four groups were not independent. Taken over:

- **Edges depend on the body**: the soft and tube forms draw no lines (`drawLines` returns for them; Blender drops them), so Edges shows only for Faces and Edges only.
- **Colour by kind means nothing on tubes**, and soft takes one colour: one colour only for them.
- **Wax lost the soft look** (glossy + subsurface): subsurface is a slider on Matte and Glossy instead of a material.
- **Core** worked with every body already: offered for all.
- **Tone and palette shared a key** (the tone picker wrote a one-colour custom palette, so going to One colour and back wiped a custom palette): the tone has its own key.
- **Automatic edge colour and hidden lines were keyed on the style**: now on "see-through".
- **No conversion of old `fo` values** (house rule).
- **Presets list every key they set** (above); hue and a custom palette survive them, the tone does not.
- **Blender's Freestyle lines are drawn after the render**, so Cycles' depth of field never blurs them: handled with R26.
- **Tiles** are a *Detach* slider under Faces, not a body (tiles at gap 0 would look like faces).
- **Camera and Lens** merged into one Camera group; *Transparent* stays in Export (it is about the file).
- The iridescent mixer's four rarer sliders go under "more".

Not taken: none.
