# The Controls: Appearance, Scene, Export

> **Status:** design proposed by a session (2026-12-19), for backlog U2 and U3; under review. Shape and Realization stay as they are (owner: "the graph and realization parts of the right panel are all right already"). **Code:** `index.html`, `js/main.js` (to be split into `js/ui/`). **Backlog:** U2, U3, R24–R26.

## Why

The owner, 2026-12-19: "the style UI is bloated af. the overall UX for style and scene needs a rework … i think overall the concept of "material" makes more sense, which then decides which sliders are visible", and: "when you select a style preset, some sliders etc are hidden, that's a stupid feature that i want removed".

What is wrong now (Appearance has 31 controls in one flat list, Scene 12):

1. **Three overlapping words for what the object is made of.** *Style* (solid, glass, frame), *Material* (matte, glossy, iridescent) and *Form* (faces, soft, tubes), plus loose sliders that are materials in all but name: *Metal*, *Glow*, *Subsurface*, *Refraction*, *Specular*, *Roughness*. Several combinations do nothing (glass ignores the material; tubes ignore the style; roughness shows only for iridescent or forms).
2. **The Look menu is a mode.** It hides the controls it does not use, so a control the owner wants is gone until he switches to Custom, and the look stays selected after he has changed everything it set.
3. **Looks leak into each other.** Each look sets only some keys, so going paper → godrays → tubes keeps the dark background and the dark ink of the first two (seen in `tests/shots.txt`: the tubes and soft links carry `bg=dark`, `ink=dark`, `hid=0.3`).
4. **Picture-wide things sit in Appearance:** *Grain* is about the paper, not the object.
5. **Depth of field** has a focus slider in units that do not match the shape (R24) and does not show in the fast view.
6. **Export** is closed by default, so the Blender scene button is easy to miss (R26).

## The model

What the object is, in four independent parts, each its own group of controls in Appearance:

| Part | Choice | Its controls (shown only for that choice) |
|---|---|---|
| **Body**: what solid is drawn | Faces · Tiles (detached) · Soft (smoothed) · Tubes (along the edges) · None (edges only) | Tiles: gap, thickness. Tubes: width, rounding. Tubes and None: *core* (a smooth metal body inside, a fraction of the size). |
| **Material**: what the body is made of | Matte · Glossy · Metal · Glass · Wax · Iridescent · Glowing | Matte: none. Glossy: roughness. Metal: roughness. Glass: refraction, roughness. Wax: subsurface depth. Iridescent: bands, band width, angle, holo, cycles, shine, roughness. Glowing: glow. |
| **Colour** | One colour · By kind of face | One colour: a tone picker. By kind: by sides / symmetry orbit / origin, and a palette with its swatches (and hue, chroma for the generated one). Iridescent takes hue and chroma of its colour wheel instead. |
| **Edges** | Drawn · Painted · None | Drawn: width, thinner with depth, hidden lines (when the body lets one see through: glass or none). Painted: width, even width on the screen or not. Both: colour (auto, dark, light, from the palette). |

Visibility follows only from these choices, never from a preset: a control shows when the choice it belongs to is made, and otherwise is not there, because it would do nothing (owner: "material … then decides which sliders are visible").

**Presets** stay, as a menu at the top of Appearance ("Start from…": paper drawing, mathy, sculpture, tiles, glass, iridescent, godrays, tubes, glowing lines, soft). A preset is an action, not a mode: it sets *every* part of the look (body, material, colour, edges) and the scene keys it needs, from one complete table, so nothing leaks from the one before; then the menu goes back to "Start from…" and hides nothing. The URL does not record it (`lk` goes).

**Scene**, in groups:

| Group | Controls |
|---|---|
| **Background** | Light · Dark · Paper; *grain* (moved here from Appearance); transparent (moved here from Export: it decides what the picture is, and RT shows it) |
| **Ground** | None · Floor · Backdrop; height above it |
| **Light** | Upper left · Above · Side · Behind · None; light inside; fog |
| **Camera** | orientation (free or a symmetric view); camera height; perspective; turn by itself |
| **Lens** | depth of field; focus, from the shape's nearest point (0) to its farthest (1), computed live from the camera (R24); the fast view shows the blur too (R25) |

**Export** opens by default and leads with the two ways to a final picture: *Render & save PNG* (size, samples, denoise) and *Save Blender scene* (R26), then OBJ and STL.

## How it maps to the renderers

The viewer, the tracer and the Blender script read one resolved description, made in one place (`js/ui/look.js`, `resolve(state)`) from the state above:

- `body`: the form (faces, tiles, soft, tubes, none) and its geometry numbers;
- `material`: `{ kind, colour source, roughness, metalness, transmission, ior, subsurface, emission, specular, iridescent mixer }`, the same few physical numbers for every body, so any material works on any body in all three renderers (today metal and glow work only on tubes and soft, glass only on faces);
- `edges`, `scene` as now.

The physical numbers per material: matte (rough 1, no specular), glossy (rough slider, clearcoat), metal (metalness 1, rough slider), glass (transmission 1, ior slider), wax (subsurface slider; RT stands in a thin rough transmission, as now), iridescent (film.js, as now), glowing (emission slider in the colour).

## URL keys

Old links need not keep their look (owner, 2026-10-24: "forget about old URLs"), but the catalogue's links (`js/ui/examples.js`) carry `e`, `c`, `pal`, `h`, `ink`, `fov`, which keep their meaning. New or changed: `b` body (default faces), `mat` material (now one of seven), `fo` focus (0–1, nearest to farthest; old −1..1 values map to (fo + 1) / 2), `core` (was `ins`). Gone: `st` (style: glass is a material, frame is body none), `lk`, `mt`, `gl`, `ss` fold into their materials' sliders (`gl` glow, `ss` subsurface keep their keys as those sliders).

## Open questions for the review

- Is *Wax* better as a subsurface slider on Matte and Glossy than as a material of its own?
- Should Tiles be a body, or a switch ("detach faces") that works with Faces and Soft?
- Grain in Scene → Background: right place?
