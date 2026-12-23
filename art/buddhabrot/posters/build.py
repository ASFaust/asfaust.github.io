"""Histograms (histograms.sh) -> posters, 4961 x 7016 px PNG in out/.
usage: python build.py [name ...]   (all when no name is given)"""
import os, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
from poster import *

L1 = 'Pick a number c. Start with z = 0 and keep replacing z by z² + c.'
L2 = 'For some c, z grows without limit. This picture shows the paths z takes before that happens.'
A = dict(scale='log', lo=0.143, hi=0.778, mid=0.5)
RGB = dict(colour='length', bands=['2050ff', '20e060', 'ff3020'])
BLACK = (0, 0, 0)
# src: histogram; s: display settings (disp.py); fade: from, to (fractions of the height), colour; size: recommended print size
P = {
 'ghost': dict(src='F_ghost', s=dict(gradient='f4efe6@0,c9c2b8@0.3,5a5f78@0.65,14162b@1', lo=0.2, mid=0.75),
    fade=(0.885, 0.93, (0xf4, 0xef, 0xe6)), col=(40, 42, 66), sub_col=(95, 97, 115), size='A2',
    last='One billion values of c, 20 steps each.'),
 'nebula': dict(src='F_full2', s=dict(RGB, lo=0.04, mid=0.92), fade=(0.895, 0.93, BLACK), col=(232, 234, 245), size='A2',
    last='400 million values of c. Blue marks paths that escaped within 200 steps, the warmer colours paths that took up to 20,000.'),
 'embers': dict(src='F_embers', s=dict(A, gradient='hot', hi=0.68, mid=0.42), fade=(0.895, 0.93, BLACK), col=(255, 196, 120), size='A2',
    last='600 values of c at the edge of the Mandelbrot set, with 20 neighbours each, up to 100,000 steps.'),
 'amethyst': dict(src='F_ameth', s=dict(A, gradient='amethyst', blur=0.2), fade=(0.895, 0.93, BLACK), col=(214, 200, 255), size='A2',
    last='150 values of c at the edge of the Mandelbrot set, with 200 neighbours each, up to 200,000 steps.'),
 'lantern': dict(src='F_mini', s=dict(gradient='lapis'), fade=(0.895, 0.93, BLACK), col=(255, 232, 170), size='A3',
    last='This is a small copy of the whole figure, located near its top and enlarged 40 times.'),
 'ascent': dict(src='F_head', s=dict(gradient='night', lo=0.22, mid=0.8), fade=(0.84, 0.94, (4, 6, 11)), col=(226, 230, 240), size='A3',
    last='This is the top of the figure. The smaller shapes above it are copies of the whole.'),
 'totem': dict(src='F_heart', s=dict(RGB, lo=0.08, mid=0.9, blur=0.5), fade=(0.875, 0.93, BLACK), col=(240, 236, 226), size='A2',
    last='This is the centre of the figure. Blue marks paths that escaped within 100 steps, red those that took up to 5,000.'),
}

for k in sys.argv[1:] or P:
    q = P[k]; d, m = load('out/' + q['src'])
    rgb = render(crop(d), q['s'])
    y0, y1, bg = q['fade']; H0 = rgb.shape[0]
    t = np.clip((np.arange(H0) / H0 - y0) / (y1 - y0), 0, 1); t = (t * t * (3 - 2 * t))[:, None, None].astype(np.float32)
    rgb = rgb * (1 - t) + np.array(bg, np.float32) / 255 * t
    im = to_im(rgb); del rgb, d
    caption(im, 'Buddhabrot', [L1, L2, q['last']], q['col'], q.get('sub_col'))
    fn = f"out/buddhabrot_{k}_{q['size']}.png"
    im.save(fn, dpi=(300, 300)); print(fn, im.size, os.path.getsize(fn) >> 20, 'MB', flush=True)
