# Buddhabrot posters

Runs the page's own code (`../js`) in Node at print size, then grades and captions the result in Python.

    ./histograms.sh            # all histograms into out/ (about 40 min, 20 workers, up to 40 GB of memory)
    ./histograms.sh F_embers   # or just one (F_embers and F_ameth take seconds)
    python build.py embers     # the poster, out/buddhabrot_embers_A2.png

Recipes: `histograms.sh` (views, samples) and `P` in `build.py` (colours, texts, which histogram each uses).
Needs Node 22, numpy, scipy, Pillow and the Inter font (path in `poster.py`; Debian/Ubuntu: `fonts-inter`).
