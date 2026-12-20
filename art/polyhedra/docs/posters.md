# Posters

> **Status:** started 2026-12-19, for prints the owner wants to give for Christmas 2026. **Backlog:** C1–C8 in [backlog.md](backlog.md#posters-for-christmas-c-from-2026-12-19). **Code:** `js/ui/variations.js` (C1), `js/render/echo.js` and `js/ui/echo.js` (C2, C3), `poster.html` and `js/poster/` (C4–C8).

## Why

The owner, 2026-12-19: "i am planning to gift some prints of those, maybe as posters in a collage or arrangement, for Christmas. i need to refine the iridescent shader, mostly just playing with the sliders, it has a lot of those. do you have some ideas for collages? a few years ago i made a 3x3 collage which showed how a cube got several operators applied and changed over time. i made it a poster. "conway polyhedron operators" on top and the operator under each evolution of the cube. maybe a star or a tree instead of a sequence? arrows from an initial shape either in the middle or from the top or bottom to derived shapes. sometimes even merging when dual-op is the same as op-dual", and: "an artsy one could also be an echo of an optimization run. meaning: a transparent overlay of how the shape evolves under a shape optimizer over time. different temporal accumulations such as transparency, add, diff, mask, etc, maybe with color changing over time as an option, could look nice. or instead of an optimization, maybe just how a shape is turning."

Then, after the session suggested the list below: "yeah actually build all of those operator and echo posters you suggested. put that in a backlog or other document so that you dont forget the overview".

## Print

A2 at 300 dpi is 4961 × 7016 px (A3 3508 × 4961, A1 7016 × 9933). Posters are SVG: the title, labels and arrows stay vector, and the pictures are embedded PNGs, rendered at the size they will be printed. The fast view renders any size the graphics card allows (8192² on most); for the final print the cells can be re-rendered with RT in the page or in Blender (Save Blender scene per cell).

## The posters

| ID | poster | what it shows | status |
|---|---|---|---|
| C1 | Iridescent variations (a tool, not a poster) | Sixteen versions of the film side by side; pick one, the next sheet varies round it. | Built 2026-12-19. |
| C2 | **Echo of a run** | One optimizer run as a long exposure: the frames of the run accumulated into one picture. | Built 2026-12-19: the Echo panel. |
| C3 | **Echo of a turn** | The same, the shape turning instead (round the vertical, or round a symmetry axis so the pattern repeats). | Built 2026-12-19: the Echo panel. |
| C4 | **Operator graph** | A seed, the shapes one and two operators away, arrows labelled with the operator; equal shapes merged (td = dk, da = j, ad = a, aa = e …). Layouts: radial round the seed, a tree from the top, rows by number of faces. | Built 2026-12-20: `poster.html`, tree (a column under each shape of the first row) and radial; rows by faces was tried and dropped (the arrows tangle). |
| C5 | **Dual pairs** | Each shape beside its dual, mirrored round a vertical "d" axis. | Built 2026-12-20: pairs joined by a dashed *d*; a self-dual shape once. |
| C6 | **Periodic table** | Rows the seeds (T, C, D, I…), columns operators; each cell the operator applied to the seed. | Built 2026-12-20. |
| C7 | **Same graph, other shapes** | One graph's spectral starts 1–16 in a 4 × 4 grid: identical combinatorics, different geometry. | Built 2026-12-20 (any count, any matrix, steps after each start). |
| C9 | **Knot** | One shape round a knot (the classic trefoil, or any (p, q) torus knot), cut to its dual and back, turning, as an echo; frames evenly spaced by length, laid farthest first so the crossings are right, a lobe up. | Built 2026-12-20: `js/poster/knot.js`. |
| C8 | **Morph strip** | Truncation depth from cube through truncated cube and cuboctahedron to truncated octahedron and octahedron, as one row. | Built 2026-12-20: the shape cut by its dual's planes (`js/poster/morph.js`); 9 frames land exactly on X, tX, aX, tdX, dX. |

### Echo (C2, C3): design

Frames are rendered by the viewer as usual (fast view, with lines, depth of field), on a transparent background, and accumulated on the GPU in a floating-point target; the stage colour, the grain and the masks are applied once at the end. Values are display (sRGB) values, as the page shows them.

- **Source.** *Run*: the page keeps the positions of the last optimizer step, from the step's start: while the Echo panel is open every round of it (the worker's fine mode, `{type: 'fine'}`), else every update it draws; past 4000 frames every other one is dropped. *Run the last step again* goes back to the shape before the chain's last step and runs it live (for a loaded link). *Turn*: the shape turned through an angle round the camera's vertical (in a symmetric view: the camera goes round). *Moving*: the shape moved across the picture (distance in radii, direction in the picture), the camera backed off to fit. *Scaling*: from its size to a factor (0.02–5), the same factor each frame (even in the logarithm).
- **Frames**: how many (2–2000, on a log slider; at print sizes a few hundred, or the single frames' lines show as a net), spaced evenly in time, or evenly by how much the shape changed (optimizers move fast at first, so even in time bunches the end). By change, a frame between two recorded rounds is interpolated, so a run that jumps in its first rounds still gets evenly spread frames (the owner's request, 2026-12-19: "remap time to normalize movement").
- **Blend.** *Over*: each frame laid over the ones before at an opacity (onion skin). *Add*: light adds up, for dark backgrounds (light painting). *Lighten*, *Darken*: the brightest or darkest seen at each pixel. *Average*. *Difference*: how much changed between consecutive frames, so the motion's edges. *Ink* (2026-12-20): each frame's dark lays down ink, the paper dimmed by exp(−density), so dark lines on paper build up like layers of ink without going black (Darken saturates with hundreds of frames); with colour over time the ink takes the tint. Add, difference and ink expose themselves: the brightest 0.5 % of the trail is full strength, times *Brightness* (1 by default), whatever the number of frames.
- **Colour over time**: off, or a hue ramp from the first frame to the last (start hue and how far round), mixed in at a strength.
- **Mask**: none, inside the last frame's shape, or outside it. **Last on top**: the final shape drawn solid over the trail.
- Out: a PNG at the export size.
- **Built** (`js/render/echo.js`, `js/ui/echo.js`). Notes: replaying a chain on loading a link sends no intermediate positions, so the page records only a step run live (click the optimizer; to echo a step from the start, click the init first, e.g. Random, then the optimizer). In a symmetric view, a turn through a multiple of the axis's angle (72° round a 5-fold axis) puts every frame on the last and shows nothing. The picture is rendered off screen and read back in strips (`readBack`): reading the canvas with `toBlob` after the GPU work sometimes gave an empty picture. 30 frames at 720² take about 0.3 s on the test machine's GPU.

### Poster page (C4–C8): design

`poster.html`, a page of its own beside the viewer, sharing its modules: shapes are built and realized with `realize/pipeline.js` (canonical by default, a chain per poster if wanted), each cell rendered by a `Viewer` on an off-screen canvas with the look of a link (the page's appearance keys), and the whole laid out as SVG: title, subtitle, cells, labels, arrows. Download as SVG (pictures embedded) and as PNG.

- **Equal shapes** (C4): two strings give the same polyhedron when their face graphs are isomorphic; a canonical form of the graph (from the census, then a refinement by neighbourhoods) finds them. Merged nodes take every arrow.
- **Layouts** (C4): radial (seed in the middle, one ring per operator), tree (seed at the top, a row per number of operators), rows by number of faces.
- **Arrows**: curved, with the operator letter on them; a merged node shows both names (td = dk).

## How to make a print

**An echo (C2, C3).** On the main page: the shape and look (a dark background and *Add* for light painting; lines only show the motion best), then open *Echo*. For a run: click an init (Random), then the optimizer, with the panel open, or load a link and click *Run the last step again*. Preview at 720², then *Save* at the export size (4096² for A2 at about 170 dpi; the GPU takes it). `tests/echo.mjs` renders a list of links (`tests/echoes.txt` is a gallery of 26).

**A poster (C4–C8).** `poster.html` (the link *Posters* is not on the main page yet): pick the kind, its shapes, paste a main-page link for the look (its body, material, colours, lines and view; ground and grain are left out, the paper is the ground), the paper colour, the size and the title (`{seed}`, `{dual}`, `{shape}`, `{ops}` are filled in). *Make the poster*, then *Save SVG* (pictures embedded, sized in millimetres) or *Save PNG* (300 dpi: 4961 × 7016 for A2). The picture size sets each shape's pixels: 768 is enough for a shape 6 cm wide at 300 dpi; 1536 for a big one. *Path-traced* uses the RT renderer for every shape (seconds each).

**Fonts.** The SVG names Source Serif and Source Sans, then Georgia and Helvetica. A PNG drawn from it in the browser gets only the fonts installed on the computer; for exact fonts open the SVG in Inkscape or Illustrator (with the fonts installed) and export there, or convert the text to paths.

**Printing.** Ask the print shop for the PNG at its size, no scaling, matte paper for the paper and white backgrounds; dark backgrounds print lighter than on screen, so a dark poster may want *Brightness* or the stage a touch darker. `tests/poster.mjs` makes a list of posters headless (SVG and PNG each).

### Later additions (2026-12-20)

- **Knot**: Path classic / torus / none. None lays every frame in the middle in time order, which with
  Frames laid = Ink gives the ink of the morph (the cube cut down to the octahedron as one drawing).
  The Colour ring tints the shapes going round (Hue, Hue range: 360° once round the wheel, less there and back).
- **Echo, Shrink** (`xshr`): the last frame drawn this much smaller than the first, so with few opaque frames
  the ones behind stick out round the ones in front, like stickers. Works best reversed (start on top),
  5–12 frames, 0.55–0.75.
