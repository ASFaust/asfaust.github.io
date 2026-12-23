# Kleinian posters

Runs the search of the page (`../js`) and the polyhedra page's solver in Node, draws with cairo, sets the text in HTML and prints it to PDF with Chrome. Everything goes to `out/`.

    python build.py [--dpi 400] [--only 1,3]                     # the numbered limit set posters
    python hybrid/hposter.py --dpi 400 family form:T form:aC form:tI   # polyhedra and limit sets (h1, h2)

Below 300 dpi the PDFs are drafts and go to `out/work/`.
Needs Node 22, google-chrome, pdftoppm (poppler-utils), numpy, scipy and pycairo. Texts and colours: `posters.py`, `hybrid/hposter.py`.
