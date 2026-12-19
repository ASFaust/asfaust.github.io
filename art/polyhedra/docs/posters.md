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
| C4 | **Operator graph** | A seed, the shapes one and two operators away, arrows labelled with the operator; equal shapes merged (td = dk, da = j, ad = a, aa = e …). Layouts: radial round the seed, a tree from the top, rows by number of faces. | Planned. |
| C5 | **Dual pairs** | Each shape beside its dual, mirrored round a vertical "d" axis. | Planned. |
| C6 | **Periodic table** | Rows the seeds (T, C, D, I…), columns operators; each cell the operator applied to the seed. | Planned. |
| C7 | **Same graph, other shapes** | One graph's spectral starts 1–16 in a 4 × 4 grid: identical combinatorics, different geometry. | Planned. |
| C8 | **Morph strip** | Truncation depth from cube through truncated cube and cuboctahedron to truncated octahedron and octahedron, as one row. | Planned. |

### Echo (C2, C3): design

Frames are rendered by the viewer as usual (fast view, with lines, depth of field), on a transparent background, and accumulated on the GPU in a floating-point target; the stage colour, the grain and the masks are applied once at the end. Values are display (sRGB) values, as the page shows them.

- **Source.** *Run*: the page keeps the positions of the last optimizer step (every update the worker sends, from the step's start). *Turn*: the shape as it is, turned through an angle round the camera's vertical (in a symmetric view: the camera goes round).
- **Frames**: how many (2–400), spaced evenly in time, or evenly by how much the shape changed (optimizers move fast at first, so even in time bunches the end).
- **Blend.** *Over*: each frame laid over the ones before at an opacity (onion skin). *Add*: light adds up, for dark backgrounds (light painting). *Lighten*, *Darken*: the brightest or darkest seen at each pixel. *Average*. *Difference*: how much changed between consecutive frames, so the motion's edges.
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

To be written as the tools are built.
