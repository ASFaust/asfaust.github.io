# Backlog

The only task list. Every item has an ID, says why it exists, where to start, and when it is done; the knowledge behind it lives in the linked doc. To work on an item, read [README.md](README.md) first, then the item, then its linked section.

When you finish an item: move it to *Done* with the date and one line; put the findings, including negative results, in the linked doc; fix anything stale you noticed. When the owner raises something new, add it here with an ID in the right track, and the details in a topic doc.

**The owner's list of 2026-12-19 comes first** (the section below). **Tracks, in the owner's order of priority (2026-10-23):** Rendering (R) is the next big task. Examples (U1) is done. Exploration (X) is a separate research project. Optimizers (O) are mostly paused. Goal A (A) and low priority (L) are leftovers.

## Owner's list of 2026-12-19 (U, P, R): done, for the owner to judge

Given by the owner on 2026-12-19, to work on overnight; one session works through it on the branch `polyhedra-ui-rework`. The owner's words are quoted. Every item moves to *Done* with a line when finished.

| ID | item | done when |
|---|---|---|
| ~~R23~~ | **Done 2026-12-19.** **Grain without stripes.** "the noise is correlated when you select a grainy background. that's bad", "slightly tilted vertical stripes". → [R10](rendering.md#r10-paper-finish) | `tests/grain.mjs` passes and the old grain fails it. |
| ~~U2~~ | **Done 2026-12-19.** **No hidden controls per look.** "when you select a style preset, some sliders etc are hidden, that's a stupid feature that i want removed". | Choosing a look hides nothing. |
| ~~U3~~ | **Done 2026-12-19.** **Redesign Appearance and Scene.** "the style UI is bloated af. the overall UX for style and scene needs a rework … you can redesign and streamline the whole UI. but honestly, the graph and realization parts of the right panel are all right already. i think overall the concept of "material" makes more sense, which then decides which sliders are visible. idk, maybe also or instead other abstractions, id like a subagent reviewed design from you for this page". Owner to judge. → [ui.md](ui.md) | Design doc with the review; built; renders of every former look still reachable. |
| ~~R24~~ | **Done 2026-12-19.** **Focus range follows the shape.** "depth of field focal point slider should always go from nearest point to farthest point of the polyhedron. that needs to be computed live based on fov and perspective and the 3d shape and whatnot". | Focus 0 is sharp at the shape's nearest point, 1 at its farthest, for any view, zoom, field of view and orientation. |
| ~~R25~~ | **Done 2026-12-19.** **Drawn edges blurred with depth of field.** "drawn edges arent blurred with FOV right now, they stay sharp" (meaning depth of field). → [R4](rendering.md#r4-depth-of-field) | Lines blur like the faces behind them in RT, the fast view and Blender. |
| ~~R26~~ | **Done 2026-12-19.** **Blender scene export, tested.** "an "export blender scene" button. you can install blender to test it. i want to render some really high res versions of these and the browser RT is kinda slow for that". Owner to try a big render. | The button is in plain sight; the script renders every look in Blender 4.2 headless, matching the page. |
| ~~P1~~ | **Done 2026-12-19.** **File structure.** "this project is getting pretty big. for your and my sanity it might be better to split it into a sensible file structure for more manageable development." | `main.js` only wires the panels; no module over ~500 lines without a reason. |
| ~~P2~~ | **Done 2026-12-19.** **Documentation structure.** "set up a documentation structure if none is yet set up … regarding documentation and development style you have free rein". | docs/README.md says how to develop and test; every new module documented. |

## Posters for Christmas (C): from 2026-12-19

The owner, 2026-12-19: "i am planning to gift some prints of those, maybe as posters in a collage or arrangement, for Christmas. i need to refine the iridescent shader, mostly just playing with the sliders, it has a lot of those. do you have some ideas for collages? a few years ago i made a 3x3 collage which showed how a cube got several operators applied and changed over time. i made it a poster. "conway polyhedron operators" on top and the operator under each evolution of the cube. maybe a star or a tree instead of a sequence? arrows from an initial shape either in the middle or from the top or bottom to derived shapes. sometimes even merging when dual-op is the same as op-dual", and: "an artsy one could also be an echo of an optimization run. meaning: a transparent overlay of how the shape evolves under a shape optimizer over time. different temporal accumulations such as transparency, add, diff, mask, etc, maybe with color changing over time as an option, could look nice. or instead of an optimization, maybe just how a shape is turning."

Print size: A2 at 300 dpi is about 4961 × 7016 px; text as vector (SVG), pictures from Blender.

Then: "yeah actually build all of those operator and echo posters you suggested. put that in a backlog or other document so that you dont forget the overview". The overview, designs and status are in [posters.md](posters.md).

| ID | item | done when |
|---|---|---|
| C1 | **Built 2026-12-19**, owner to try. Iridescent variations sheet (*Try variations…*). | The owner finds a setting they like with it. |
| C2 | **Built 2026-12-19** (the Echo panel; 2026-12-20: every round recorded, spacing by change interpolated, *Run the last step again*, moving and scaling, add and difference auto-exposed). Echo of an optimizer run: accumulated frames, blend modes, colour over time, mask. | A print-size echo from the page. |
| C3 | **Built 2026-12-19** (the Echo panel). Echo of the shape turning. | As C2. |
| C4 | **Built 2026-12-20** (`poster.html`). Operator graph poster: arrows labelled by operator, equal shapes merged, tree (columns) and radial layouts. | An SVG poster. |
| C5 | **Built 2026-12-20** (`poster.html`). Dual pairs poster. | An SVG poster. |
| C6 | **Built 2026-12-20** (`poster.html`). Periodic table poster (seeds × operators). | An SVG poster. |
| C7 | **Built 2026-12-20** (`poster.html`). Spectral starts poster (one graph, 16 shapes). | An SVG poster. |
| C8 | **Built 2026-12-20** (`poster.html`). Morph strip (truncation depth). | An SVG poster. |

## Rendering (R): [rendering.md](rendering.md)

Suggested start: R21 (the owner tests RT; R20 and R22 are in); O1 is in; X8 is next.

| ID | item | done when |
|---|---|---|
| R8 | **Iridescent reworked**, built 2026-10-23 and reworked with the owner: a colour wheel at a phase mixed from bands, angle and holo, each with a slider (face rings tried and removed 2026-10-24), times Cycles, plus Specular and Roughness; per pixel in the fast view, baked on subdivided faces in RT, nodes in Blender. Owner to judge. → [R8](rendering.md#r8-iridescent-reworked) | Owner approves a render. |
| R21 | **Render toggle** (the RT checkbox), built 2026-10-23, owner to test (it froze the desktop before the tile change; untested since). Then: light tuning, denoiser on or off by default. → [Render toggle](rendering.md#the-render-toggle-r21) | Sculpture renders with shadows and creases from the page, 2048² in under a minute, without freezing the desktop. |
| R10 | **Paper finish**, built 2026-10-24: Paper background and a Grain slider in the paper look. Owner to judge; AO and hatching not done. → [R10](rendering.md#r10-paper-finish) | Approved by the owner. |
| R11–R19 | Older ideas: staging, glow lines and bloom, tubes, smooth subdivision, fake SSS, real glass, per-face painting, turntable export, orthographic camera. → [rendering.md](rendering.md#older-ideas-still-open) | Each when its look is confirmed. |

## Exploration (X): [exploration.md](exploration.md)

The tools (X1 self-intersection, X2 survey harness) are built; each question starts with a survey.

| ID | item | done when |
|---|---|---|
| X3 | **Shapes realizable with regular faces only non-convexly** (`ebC`): direct constraint solver (also settles `sktJ45`), a search, predictors (the symmetry-adapted constraint count), classes by look. → [X3](exploration.md#x3-shapes-realizable-with-regular-faces-only-non-convexly) | A first list of such shapes and a tested predictor, or a recorded negative result. |
| X4 | **When does regular-then-flat stay clean** (no self-intersection; convex faces); deltahedra as the special case. → [X4](exploration.md#x4-when-does-regular-then-flat-stay-clean) | A survey and a rule with its counterexamples. |
| X5 | **Which graphs give affine stars**; test the zone hypothesis (self-crossing zones collapse). → [X5](exploration.md#x5-which-graphs-give-affine-stars) | Zone counts and collapse predictions checked on the known cases. |
| X6 | **Several resting points of Regular faces**: list them by many symmetric starts and clustering. → [X6](exploration.md#x6-several-resting-points-of-regular-faces) | Counts for `dosmA5` and a few others. |
| X7 | **Predict and classify in general**, from the accumulated surveys. → [X7](exploration.md#x7-predicting-and-classifying-in-general) | Ongoing; rules recorded as found. |
| X8 | **LLM-guided search for nice renders** (first run by hand 2026-10-24: 12-shape gallery, findings in the doc. **Paused by the owner** the same day: they will decide later how to go on) (owner, 2026-10-23): a loop in which a vision-capable model proposes shapes, optimizer chains and render settings (look, scene, light, camera), looks at the renders, and keeps what it judges nice or artsy, building a gallery and notes on what works. → [X8](exploration.md#x8-llm-guided-search-for-nice-renders) | A first run with its gallery shown to the owner, and the harness documented. |

## Optimizers (O): [realization/README.md](realization/README.md#goal-b-artsy-shapes)

The owner has mostly stopped looking for new artsy optimizers (2026-10-23). The one experiment wanted, O1, is built (see Done); what follows from it waits for the owner's verdict on its renders.

**Parked** (do not start without the owner): random weights per symmetry orbit, as a switch next to Whiten ([spectral.md](realization/spectral.md#owners-observations)); per-orbit k for Star faces; the isotoxal star target for `anzD`-like faces ([regular-faces.md](realization/regular-faces.md#open-questions)); the scrape-off morph; spectral leftovers (mirrored duplicates, 4+-dimensional eigenspaces, characters, a sparse solver: [spectral.md](realization/spectral.md#open-parked-only-if-the-owner-finds-a-concrete-need)).

## Goal A (A)

| ID | item | done when |
|---|---|---|
| A1 | **Canonical tangles on `ckmU5` and `cmU5`** (owner's example): inward faces after 60,000 rounds, from the build and from Face mean; Readable inherits it. Is it the basin or the iteration? → [canonical.md](realization/canonical.md#failure-modes) | The cause is known, and fixed or documented as a limit. |

## Low priority (L)

| ID | item |
|---|---|
| L1 | Canonical speed-ups: 3 of 60 random strings hit the 60,000-round cap (`zcmJ17`, `nzbY6`, `kksJ17`); the page shows progress live. → [canonical.md](realization/canonical.md#ideas) |
| L2 | Vertex and edge orbits for colouring and ink (the orbits exist in `views()`; camera presets are done in R20). → [symmetry.md](symmetry.md#open) |

## Done

- **2026-12-19.** Tile controls: "tiles need to be better controllable. need to be able to make them thinner without stepping. tiles are often just very thin. so log spaced controls for that maybe?" (owner, 2026-12-19). Thickness is logarithmic from 0.002 to 1 edge length (far left flat); Detach goes as the square of the slider, so small gaps get most of its travel (`js/ui/look.js`).
- **2026-12-19.** U2, U3 The Appearance and Scene panels redesigned ([ui.md](ui.md)): Body (faces, soft, tubes, edges only), Material (matte, glossy, metal, glass, iridescent, glowing), Colour, Edges; what shows follows from those choices only; the looks are now presets in a one-shot "Start from…" menu (`js/ui/presets.js`). One surface description for the viewer, RT and Blender (`js/render/surface.js`). Every former look renders as before (`tests/shots.txt`). New URL keys `b`, `tn`, `core`.
- **2026-12-19.** R25 in Blender, R26 With depth of field the Blender scene builds the lines as thin geometry, so Cycles blurs them; hidden lines match the page's shade. Export panel open, Save Blender scene beside Render & save. All 18 test scenes render in Blender 4.2 headless (`tests/blender.mjs`), about 8 s each at 512² and 64 samples on the test machine's GPU.
- **2026-12-19.** P1 `main.js` split into `js/ui/` (state, shape, realize, look, presets, export); the viewer's shader, stage and pointer into `js/render/paint.js`, `stage.js`, `pointer.js`. `viewer.js` stays at about 680 lines: one class whose methods share its state. P2 docs/README.md: module map and how to run the browser tests.
- **2026-12-19.** R24 Focus 0–1 from the shape's nearest to its farthest point, live (`Viewer.lens`). R25 in the page: depth of field in the fast view (`js/render/dof.js`) and on the drawn lines (`js/render/lines.js`); Blender's lines still to do (with R26). → [R4](rendering.md#r4-depth-of-field)
- **2026-12-19.** R23 Grain without stripes: integer hash, round specks, gradient-noise mottle (`js/render/grain.js`); `tests/grain.mjs` checks for a direction. → [R10](rendering.md#r10-paper-finish)
- **2026-12-19.** P1, first step: the modules in `js/graph`, `js/realize`, `js/render`, `js/ui`; every render unchanged (`tests/shots.mjs`, `tests/compare.py`).
- **2026-10-24.** O1 Symmetric random start: random points made exactly symmetric under a chosen subgroup (all, rotations, round a face or vertex), kept by the optimizers after it; 36 sample renders and findings shown to the owner. → [realization/README.md](realization/README.md#goal-b-artsy-shapes)
- **2026-10-24.** R1 Looks: a Look menu with eleven looks (paper, mathy, sculpture, tiles, glass, iridescent, godrays, tubes, glowing lines, soft, plus custom), each with only its controls; Tone (the site's OKLCh picker), Subsurface, Refraction, Light inside, Fog, Form, Tube width, Rounding, Glow, Metal, Inset. Approved by the owner; no preset left unused; old URLs dropped by the owner. The Examples menu is now Favourites, at the top of Shape. → [R1](rendering.md#r1-looks-instead-of-materials--palettes--styles)
- **2026-10-23.** X1 self-intersection test (`js/selfx.js`, `selfX` in `metrics()`), calibrated: 0 on every catalogue shape, many on stellations; X2 survey harness (`tests/survey.mjs`, CSV or JSON, optional screenshots). → [exploration.md](exploration.md#tools)
- **2026-10-23.** R7 Detached solid faces: *Detach faces* and *Tile thickness* in Appearance (URL `gap`, `thk`); the tiles are drawn, traced, sent to Blender and saved as OBJ/STL in place of the faces (`js/tiles.js`). → [rendering.md](rendering.md#r7-detached-solid-faces)
- **2026-10-23.** R4 Depth of field: *Depth of field* and *Focus* in the Scene panel (URL `dof`, `fo`), traced by RT (PhysicalCamera) and carried into the Blender scene; the fast view stays sharp, and the drawn lines stay sharp. Found on the way: a white background traced black (library bug, worked round). → [rendering.md](rendering.md#r4-depth-of-field)
- **2026-10-23.** U1 Examples menu under Named shapes: all 29 catalogue entries in five groups, with the owner's short names (`js/examples.js`); choosing one opens its link. The chain format moved to `js/chain.js` so `tests/examples.mjs` replays every link exactly as the page does; all match the catalogue's faces, inward faces and reflex edges (and its round counts), about 4 minutes in all.
- **2026-10-23.** R3: AO removed from the fast view (owner: RT does creases): GTAO, the composer, the two sliders and the vendored add-ons only they used; old links with `ao`/`aos` still load (unknown keys are ignored). → [rendering.md](rendering.md#r3-remove-ambient-occlusion-from-the-rasterizer)
- **2026-10-23.** R22 Blender scene script: *Save Blender scene* in Export downloads a Python file that rebuilds the RT scene for Cycles (faces with their colours, material, stage, key area light, sky, camera, drawn lines as Freestyle) at the export size and samples; tested on Blender 4.2 and 5.1 against the page's RT export. Owner to try it on the 3090. → [rendering.md](rendering.md#the-blender-scene-r22)
- **2026-10-23.** Render button renamed RT and made a checkbox toggle (owner).
- **2026-10-23.** R20 Scene panel: orientation (free, or symmetric views from `views()` in symmetry.js: stand on a face, vertex or edge orbit, labelled by axis order; dragging then orbits the camera), ground (none, floor with fog, curved backdrop that turns with the camera), height above the ground, camera height, light presets in the camera's frame, shadow on the ground, explicit light/dark background (seeded by the theme), perspective and spin moved here. Owner to try composing with it. → [rendering.md](rendering.md#the-scene-r20)
- **2026-10-23.** R9 spike: three-gpu-pathtracer 0.0.23 runs on three r170 without a build step, 256 samples at 2048² in 21 s on the RTX 3090; Cycles is 2.5–5× faster but leaves the page. Recommendation: a path-traced Render in the page (R20). Spike in `spikes/r9-pathtracer/`. → [rendering.md](rendering.md#r9-ray-tracer-spike)
- **2026-10-23.** R5 closed by the owner: the drawn lines' *Hidden lines* slider covers frame and glass; fog and lighter back faces not needed so far. → [rendering.md](rendering.md#r5-attenuate-what-is-behind-glass-and-frame)
- **2026-10-23.** R6: *Edge type* dropdown (painted, painted even width, drawn on the screen); drawn lines (`js/lines.js`) use a face-ID buffer for visibility, so they work with faces on and off; hidden-line opacity and thinner-with-depth sliders. Owner chose drawn. Glass now follows the material's specular. → [rendering.md](rendering.md#r6-lines-drawn-onto-the-screen)
- **2026-10-23.** R2, small form: matte is diffuse-only (`specularIntensity` 0), metal deleted; glossy, iridescent and glass keep specular (owner unsure what looks good). → [rendering.md](rendering.md#r2-no-specular-highlights)
- **2026-10-23.** Docs consolidated: one backlog with IDs; uniform status blocks; favourites merged into [catalogue.md](catalogue.md); user-experience.md folded into README (workflows, decisions) and regular-faces.md (Whiten, Mix, Stellate); planes.md renamed readable.md; new [exploration.md](exploration.md) and a rewritten [rendering.md](rendering.md) from the owner's notes of this date. Dropped: "colour by balance" (the readability research it served is done).
- **2026-10-22.** Optimizer UX, the owner's seven requests: Whiten (ZCA) replaces centre/orthogonalise/normalise; Keep symmetry switch; spectral stepper for touch; clickable Steps list (states kept in the worker); Share prunes the chain by replay; Stellate; Equal edges; Mix (the single buttons on the same engine, bit-identical); Shake. `tests/optimizers.mjs`. → [regular-faces.md](realization/regular-faces.md)
- **2026-10-21.** Spectral matrix dropdown (adjacency, Laplacian, vertex mean, face mean), starts capped at 100; the first start is convex on about half of the random strings. → [spectral.md](realization/spectral.md#findings-2026-10-21)
- **2026-10-21.** Spectral init: exactly symmetric starts from whole eigenspaces, labelled by density; eigensolver 6× faster. Star faces with the pointedness rule; from stellated starts it finds the uniform star polyhedra exactly. → [spectral.md](realization/spectral.md)
- **2026-10-21.** Face mean optimizer (power iteration; with whitening, the spectral face-mean layout). → [regular-faces.md](realization/regular-faces.md#face-mean-2026-10-21)
- **2026-10-21.** Init buttons (As built, Random) apart from the optimizers; per-round adjustments (since replaced by Whiten). → [regular-faces.md](realization/regular-faces.md#whiten-and-the-old-adjustments-it-replaced)
- **2026-10-21.** Optimizers as buttons that chain from the current positions, stoppable, the chain in the URL; detached faces renamed regular faces, stiffness removed; affine faces added (`ozJ45`). → [regular-faces.md](realization/regular-faces.md)
- **2026-10-21.** Backlog audit: every item checked for a concrete observed problem. Dropped: readable for general graphs and its speed, target size, tangential/equiangular targets, solver variants for detached faces.
- **2026-10-21.** Soft convexity in Readable tried and rejected (it flattens kis pyramids); a vertex angle-sum test kept. → [readable.md](realization/readable.md#simplicial-graphs-a-rejected-fix-2026-10-21)
- **2026-10-21.** Readable (`js/readable.js`): convex, flat, readable realizations of simple and simplicial graphs (`tttttD` edge ratio 3.2 against canonical's 143); corner tie-breaker (`czD`); lower bound: `kkkkD` has no convex readable realization. → [readable.md](realization/readable.md)
- **2026-10-21.** Balance defined (every corner readable: edge ratio and turn within a face), calibrated against renders. → [realization/README.md](realization/README.md#balance)
- **2026-10-21.** Test harness; automorphisms, point groups, orbit colouring, keep the symmetry; GTAO; physical materials; palettes; edges painted in the shader; detached-faces realization.
- **2026-10-21 v1.** Seeds (Platonic, P/A/Y/U, 35 Johnson solids via hull); half-edge operators `d a t k j g p c r` with composites and `tₙ kₙ`; notation parser; canonical, planar and raw realizations in a worker; three.js viewer; PNG, OBJ, STL export; URL state; Info dialog; home-page link.
