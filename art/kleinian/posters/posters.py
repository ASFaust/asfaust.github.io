"""The six sheets: for each the picture (drawn with cairo from the web app's searches) and the text."""
import math, cairo, numpy as np
import klein as K
from sheet import PW, PH, M, cnum, eq, mobius, FAMILY

EPS = 0.09  # mm: the search stops where the two ends of a piece are closer than this

def place(g, s, W, H, x, y, fit=None, unit=None, centre=(0, 0), eps=EPS, **kw):
    """search the group g on the whole sheet; the picture is centred at (x, y) mm and either fitted into
    fit = (w, h) mm or drawn at unit mm per unit of the plane around the point centre."""
    spec = dict(g, w=W, h=H, center=[x * s, y * s], eps=max(0.5, eps * s), timeLimit=900, **kw)
    if fit: spec['fitBox'] = [fit[0] * s, fit[1] * s]
    else: spec.update(cx=centre[0], cy=centre[1], k=unit * s)
    return K.search(**spec)

def nlines(n): return f'{n:,}'.replace(',', '\u2009')

def drawing(n, extra=''):
    return ('<h3>Every order</h3><p>Apply the two maps and their inverses <i>A</i> and <i>B</i> again and again, in any order: '
            '<i>a</i>, <i>ab</i>, <i>abA</i>, <i>abAb</i>&nbsp;… Wherever you start, the points you reach crowd towards one and the same set, '
            'the <i>limit set</i> of the pair. Each of its points has an address, an endless word in the four letters. '
            'The computer walks through the words letter by letter. A word marks off the piece of the limit set whose addresses begin with it; '
            f'once the two ends of that piece are less than {EPS}&nbsp;mm apart on this sheet, it joins them with a line and turns back. '
            f'{extra}This sheet holds {nlines(n)} such lines.</p>')

MOBIUS = ('A Möbius map sends a point <i>z</i> of the complex plane to (<i>pz</i>&nbsp;+&nbsp;<i>q</i>)&thinsp;/&thinsp;(<i>rz</i>&nbsp;+&nbsp;<i>s</i>), '
          'with four complex numbers <i>p</i>, <i>q</i>, <i>r</i>, <i>s</i>. It moves circles to circles.')

# ------------------------------------------------------------------------------------------------ I
def art_gasket(s, W, H, st):
    surf, ctx = K.new(W, H, st['bg'])
    segs = []
    info, seg, code = place(dict(ta='2', tb='2'), s, W, H, 210, 204, unit=158)
    segs.append(seg); n = info['segments']
    ts = ['3', '2.5', '2.2', '2.08', '2.02', '2']
    for i, t in enumerate(ts):
        info, seg, code = place(dict(ta=t, tb=t), s, W, H, M + 31 + 62 * i, 411, unit=25)
        segs.append(seg); n += info['segments']
    m = cairo.ImageSurface(cairo.FORMAT_A8, W, H); c = cairo.Context(m); c.set_source_rgba(0, 0, 0, 1)
    K.stroke(c, segs[0], max(1.3, 0.24 * s))
    for sg in segs[1:]: K.stroke(c, sg, max(1.3, 0.16 * s))
    lab, area = K.regions(m)
    ins = cairo.ImageSurface(cairo.FORMAT_A8, W, H); c = cairo.Context(ins); c.set_source_rgba(0, 0, 0, 1); c.set_fill_rule(cairo.FILL_RULE_EVEN_ODD)
    for sg in segs: K.fill_path(c, sg); c.fill()
    nl = len(area)
    side = np.bincount(lab.ravel(), weights=(K.surf_array(ins).ravel() > 127), minlength=nl) / np.maximum(1, area)
    small = np.zeros(nl, bool); small[np.unique(lab[int(372 * s):])] = True  # regions of the strip
    ref = np.where(small, math.pi * (12.5 * s) ** 2, math.pi * (79 * s) ** 2); amin = (0.25 * s) ** 2
    t = np.clip(np.log(np.maximum(area, 1) / amin) / np.log(ref / amin), 0, 1) ** 1.6
    cool = K.lut(st['cool'], t); warm = K.lut(st['warm'], t)
    col = np.where((side > 0.5)[:, None], cool, warm)
    col[0] = K.rgb(st['ink']); col[lab[2, 2]] = K.rgb(st['bg'])
    surf2, _ = K.new(W, H, st['ink']); K.paint_regions(surf2, lab, col)
    return surf2, dict(n=n, ts=ts)

P1 = dict(slug='apollonian-gasket',
    style=dict(bg='#efe9dc', fg='#1b1a18', fg2='#7a7263', rule='#cbc2ae', ink='#161514',
               cool=['#0f2a43', '#17506f', '#2f8ba6', '#8fcbc9'], warm=['#5c1a2a', '#b93a25', '#ea8f33', '#f6d88c']),
    art=art_gasket)
def text_gasket(r):
    P1['captions'] = [(M + 31 + 62 * i, 440.5, 56, f'<span class="m"><i>t</i> = {t}</span>') for i, t in enumerate(r['ts'])]
    return dict(title='Apollonian<br>Gasket', lead='A circle, crumpled until its inside and its outside have pinched each other off into disks.', cols=[
        '<h3>Two maps</h3><p>' + MOBIUS + ' The large picture is made by just two of them:</p>'
        + eq('<i>a</i>(<i>z</i>) =', '<i>z</i>', '−2<i>i</i><i>z</i> + 1') + eq('<i>b</i>(<i>z</i>) =', '(1 − <i>i</i>)<i>z</i> + 1', '<i>z</i> + 1 + <i>i</i>')
        + '<h3>From circle to gasket</h3><p>The row of small pictures changes one number. Scale a map so that <i>ps</i>&nbsp;−&nbsp;<i>qr</i>&nbsp;=&nbsp;1; then <i>p</i>&nbsp;+&nbsp;<i>s</i> is its <i>trace</i>. '
        'Both maps of each small picture have trace <i>t</i>. At <i>t</i>&nbsp;=&nbsp;3 the limit set is a round circle. As <i>t</i> falls the circle crinkles, and at <i>t</i>&nbsp;=&nbsp;2, the pair above, it touches itself everywhere.</p>',
        drawing(r['n'])
        + '<h3>Colours</h3><p>The limit set is the dark line, and only that. The colours fill what it leaves over: blue for the pieces that were inside the circle, red and gold for those that were outside, lighter the larger. '
        'In the gasket every piece is a round disk, and around any three that touch, the next ones nestle in without end.</p>'])
P1['text'] = text_gasket

# ----------------------------------------------------------------------------------------------- II
G2 = dict(ta='1.91+0.05i', tb='1.91+0.05i')
def art_fronds(s, W, H, st):
    surf, ctx = K.new(W, H, st['bg'])
    info, seg, code = place(G2, s, W, H, 210, 236, fit=(356, 392))
    g = cairo.LinearGradient(330 * s, 60 * s, 90 * s, 420 * s)
    for o, c in zip((0, 0.5, 1), st['fill']): g.add_color_stop_rgb(o, *K.rgb(c))
    K.fill_path(ctx, seg); ctx.set_fill_rule(cairo.FILL_RULE_EVEN_ODD); ctx.set_source(g); ctx.fill()
    if st.get('line'): ctx.set_source_rgb(*K.rgb(st['line'])); K.stroke(ctx, seg, 0.2 * s)
    return surf, dict(n=info['segments'], gens=info['gens'])

P2 = dict(slug='fronds', art=art_fronds,
    style=dict(bg='#101930', fg='#ece3cf', fg2='#8c94ad', rule='#2c3854', line=None, fill=['#f2b84b', '#e8873a', '#d9523a']))
P2['text'] = lambda r: dict(title='Fronds Inside<br>and Out', lead='One closed curve that never crosses itself. Everything coloured is its inside.', cols=[
    '<h3>Two maps</h3><p>' + MOBIUS + ' This picture is made by two of them:</p>' + mobius('a', r['gens'][0]) + mobius('b', r['gens'][1])
    + '<h3>Where the numbers come from</h3><p>Scale a map so that <i>ps</i>&nbsp;−&nbsp;<i>qr</i>&nbsp;=&nbsp;1; then <i>p</i>&nbsp;+&nbsp;<i>s</i> is its <i>trace</i>. '
    'Ask that <i>abAB</i>, the four maps one after another, leaves just one point fixed. Then the two traces decide the pair, up to a change of coordinates. '
    'Both traces here are 1.91&nbsp;+&nbsp;0.05<i>i</i>.</p>',
    drawing(r['n'])
    + '<h3>The twist</h3><p>With both traces equal to 2 the same recipe gives the Apollonian gasket of sheet&nbsp;I, a curve that touches itself everywhere. '
    'Slightly smaller traces pull it apart again, and their imaginary part 0.05<i>i</i> turns every circle of the gasket into a pair of spirals: '
    'the trace of <i>a</i> curls the inside of the curve, the trace of <i>b</i> the outside.</p>'])

# ---------------------------------------------------------------------------------------------- III
FIB = [('1/2', 1.7320508075688774, -1.0), ('2/3', 1.6938972023080991, -1.4187965253904409), ('3/5', 1.642138768653476, -1.2334115825345406),
       ('5/8', 1.6331702409152378, -1.3194484597356761), ('8/13', 1.6221790496140158, -1.2817082009126368), ('13/21', 1.6203102624072117, -1.299532480043441),
       ('21/34', 1.6179907967521008, -1.291700286642179), ('34/55', 1.617603022323699, -1.2954114158019527), ('55/89', 1.617117015194014, -1.2937788441712526)]
WORDS = ['aaB', 'aaBaB', 'aaBaBaaB', 'aaBaBaaBaaBaB']
CELL = [(86 + 124 * (i % 3), 104 + 132 * (i // 3)) for i in range(9)]
def art_fib(s, W, H, st):
    surf, ctx = K.new(W, H, st['bg'])
    cols = K.ramp(st['ramp'], 9); n = 0
    for (f, re, im), (x, y), col in zip(FIB, CELL, cols):
        info, seg, code = place(dict(ta=f'{re}{im:+}i', tb='2', levmax=3000), s, W, H, x, y, unit=54)
        n += info['segments']
        K.fill_path(ctx, seg); ctx.set_fill_rule(cairo.FILL_RULE_EVEN_ODD); ctx.set_source_rgb(*col); ctx.fill()
        ctx.set_source_rgb(*col); K.stroke(ctx, seg, 0.13 * s)
    return surf, dict(n=n)

P3 = dict(slug='fibonacci-cusps', art=art_fib,
    style=dict(bg='#0c0c0d', fg='#ebe6dc', fg2='#8f897e', rule='#302f2c', ramp=['#f6ecd4', '#f5cf74', '#f0a044', '#e36a30', '#c9432b']))
def text_fib(r):
    caps = []
    for i, ((f, re, im), (x, y)) in enumerate(zip(FIB, CELL)):
        p, q = f.split('/')
        w = f'<i>{WORDS[i]}</i>' if i < len(WORDS) else f'a word of {int(p) + int(q)} letters'
        caps.append((x, y + 57, 120, f'<span class="f">{p}<span style="opacity:.55">/</span>{q}</span><span class="m"><i>t</i> = {cnum(re, im, 5)}</span><span class="m">{w}</span>'))
    P3['captions'] = caps
    return dict(title='The Fibonacci<br>Cusps', lead='Nine pairs of maps from one family, each a step further along a road that ends on the next sheet.', cols=[
        '<h3>Two maps and one number</h3><p>' + MOBIUS + ' All nine pictures use the same two, and only the complex number <i>t</i> changes:</p>' + FAMILY
        + '<h3>Choosing <i>t</i></h3><p>Write words in <i>a</i> and in <i>B</i>, the inverse of <i>b</i>, by Fibonacci’s rule: after <i>aB</i> and <i>aaB</i>, each word is the last one followed by the one before, '
        '<i>aaBaB</i>, <i>aaBaBaaB</i>&nbsp;… A word is a Möbius map itself, the letters applied one after another. '
        'Picture <i>p</i>/<i>q</i> uses the <i>t</i> at which the word with <i>q</i> letters <i>a</i> and <i>p</i> letters <i>B</i> leaves just one point of the plane fixed.</p>',
        drawing(r['n'])
        + '<h3>What happens</h3><p>At such a <i>t</i> the limit set touches itself everywhere and cuts the plane into two kinds of pieces, coloured and black. '
        'From picture to picture the black disks stay where they are, while the coloured side is cut into ever more and ever thinner pieces. '
        'The fractions run towards 0.618…, the golden ratio, and the values of <i>t</i> settle down.</p>'])
P3['text'] = text_fib

# ----------------------------------------------------------------------------------------------- IV
G4 = dict(ta='1.6168866453-1.29432650i', tb='2', levmax=3000)
def art_troels(s, W, H, st):
    surf, ctx = K.new(W, H, st['bg'])
    info, seg, code = place(G4, s, W, H, 210, 297, unit=420 / (2 * 0.349), centre=(0, -0.156))
    K.draw(ctx, seg, K.by_level(code, 40), K.ramp(st['ramp'], 40), 0.18 * s)
    return surf, dict(n=info['segments'], gens=info['gens'])

P4 = dict(slug='troels-point', art=art_troels,
    style=dict(bg='#0c0c0d', fg='#ebe6dc', fg2='#8a857b', rule='#2e2d2b', ramp=['#f4ead2', '#f0b44c', '#d9502e', '#7a2a4f', '#2b2a55']))
P4['text'] = lambda r: dict(title='Troels’ Point', lead='Where the Fibonacci cusps end: one side of the limit set has vanished.', grid='108mm 1fr 1fr', cols=[
    '<h3>Two maps</h3><p>' + MOBIUS + ' The family of sheet&nbsp;III,</p>' + FAMILY
    + '<p>with <i>t</i> = 1.6168866453&nbsp;−&nbsp;1.2943265<i>i</i>.</p>'
    '<h3>The series behind <i>t</i></h3><p>For the Fibonacci words <i>aB</i>, <i>aaB</i>, <i>aaBaB</i>, <i>aaBaBaaB</i>&nbsp;…, each the last one followed by the one before, find the <i>t</i> at which the word leaves just one point fixed: '
    '<span class="nw">2 − 2<i>i</i>,</span> <span class="nw">1.7321 − <i>i</i>,</span> <span class="nw">1.6939 − 1.4188<i>i</i>,</span> <span class="nw">1.6421 − 1.2334<i>i</i>,</span> <span class="nw">1.6332 − 1.3194<i>i</i>,</span> '
    '<span class="nw">1.6222 − 1.2817<i>i</i>,</span> <span class="nw">1.6203 − 1.2995<i>i</i>&nbsp;…</span> This <i>t</i> is their limit.</p>',
    drawing(r['n'], 'Pale lines belong to short words, dark red ones to words of thousands of letters. ')
    + '<h3>What is left</h3><p>At every step of the series the limit set divides the plane into two kinds of pieces. '
    'In the limit one kind has shrunk to nothing. The black disks are the other kind, and the curve crowds into all the room between them. This is a detail, about a third of the width of the whole.</p>'])

# ------------------------------------------------------------------------------------------------ V
G5 = dict(ta='1.91+0.05i', tb='1.89-0.1i', comm='order3', symm=True)
def art_hex(s, W, H, st):
    info, seg, code = place(G5, s, W, H, 210, 236, fit=(356, 392))
    m = K.mask(seg, W, H, max(1.3, 0.2 * s)); lab, area = K.regions(m)
    col = np.tile(np.array(K.rgb(st['fill'])), (len(area), 1)); col[0] = K.rgb(st['line']); col[lab[2, 2]] = K.rgb(st['bg'])
    surf, ctx = K.new(W, H, st['line']); K.paint_regions(surf, lab, col)
    return surf, dict(n=info['segments'], gens=info['gens'])

P5 = dict(slug='hexagonal-whorls', art=art_hex,
    style=dict(bg='#b4472f', fg='#f6ead7', fg2='#f0bfa4', rule='#cf6d55', fill='#f6ead7', line='#34160f'))
P5['text'] = lambda r: dict(title='Hexagonal<br>Whorls', lead='A pair of maps with a hidden rotation, and the six-fold figure it leaves behind.', cols=[
    '<h3>Two maps</h3><p>' + MOBIUS + ' This picture is made by two of them:</p>' + mobius('a', r['gens'][0]) + mobius('b', r['gens'][1])
    + '<h3>The relation</h3><p>These numbers are chosen so that <i>abAB</i>, the two maps and then their inverses, is a rotation of the sphere by a third of a turn: done three times, it puts every point back. '
    'Coordinates are placed so that this rotation turns the sheet about its centre.</p>',
    drawing(r['n'], 'Because of the rotation many different words are the same map; a small table tells the walk which ones to skip. ')
    + '<h3>The figure</h3><p>The limit set is the dark outline. It is a single closed curve, and the pale area is its inside. '
    'The rotation hidden in the two maps carries the curve onto itself, which gives the figure its six arms.</p>'])

# ----------------------------------------------------------------------------------------------- VI
G6 = dict(ta='1.958591030-0.011278560i', tb='2')
BOX6 = (M, 46, 372, 372)
def art_tiling(s, W, H, st):
    x0, y0, bw, bh = BOX6
    S = round(bw * s / 3)
    info, seg, code = K.search(**G6, w=S, h=S, quinc=True, ssize=-0.4, eps=max(0.5, EPS * s), timeLimit=900)
    tile = K.mask(seg, S, S, max(1.3, 0.2 * s))
    X0, Y0 = round(x0 * s), round(y0 * s)
    m = cairo.ImageSurface(cairo.FORMAT_A8, W, H); c = cairo.Context(m)
    c.set_source_rgba(0, 0, 0, 1); c.paint()
    c.set_operator(cairo.OPERATOR_CLEAR); c.rectangle(X0, Y0, 3 * S, 3 * S); c.fill(); c.set_operator(cairo.OPERATOR_OVER)
    for i in range(3):
        for j in range(3):
            c.save(); c.translate(X0 + i * S, Y0 + j * S)
            if (i + j) & 1: c.translate(S, S); c.rotate(math.pi)
            c.set_source_rgba(0, 0, 0, 1); c.mask_surface(tile, 0, 0); c.restore()
    lab, area = K.regions(m)
    amin = (0.25 * s) ** 2
    t = np.clip(np.log(np.maximum(area, 1) / amin) / np.log(area.max() / amin), 0, 1) ** 1.25
    col = K.lut(st['glass'], t); col[0] = K.rgb(st['ink'])
    surf, ctx = K.new(W, H, st['ink']); K.paint_regions(surf, lab, col)
    # the sheet outside the box
    ctx.set_source_rgb(*K.rgb(st['bg'])); ctx.set_fill_rule(cairo.FILL_RULE_EVEN_ODD)
    ctx.rectangle(0, 0, W, H); ctx.rectangle(X0, Y0, 3 * S, 3 * S); ctx.fill()
    return surf, dict(n=9 * info['segments'])

P6 = dict(slug='whole-sphere', art=art_tiling,
    style=dict(bg='#f1ead9', fg='#1b2038', fg2='#7c7a80', rule='#cfc6b3', ink='#1b2038', glass=['#1f3f5f', '#2c8590', '#d6806f', '#e7b95c', '#f3e3b6', '#f8f1e0']))
P6['text'] = lambda r: dict(title='The Whole<br>Sphere', lead='One limit set, seen on the entire sphere at once and laid out as a tiling of the plane.', cols=[
    '<h3>Two maps</h3><p>' + MOBIUS + ' The two used here:</p>' + FAMILY
    + '<p>with <i>t</i> = 1.958591030&nbsp;−&nbsp;0.011278560<i>i</i>. At this <i>t</i> the word <i>a</i><sup>15</sup><i>B</i>, fifteen times <i>a</i> after the inverse of <i>b</i>, leaves a single point fixed, '
    'and the limit set closes up into chains of fifteen circles around every spiral.</p>',
    '<h3>The sphere</h3><p>A Möbius map really acts on a sphere, the plane with one more point at infinity, and the plane shows only part of what happens there. '
    'Peirce’s quincuncial projection of 1879 lays the whole sphere onto a square and keeps every angle true, except at four points. '
    'The squares fit together into a tiling, each neighbour turned half way round. Each of the nine squares here is one complete sphere with one complete limit set.</p>',
    drawing(r['n'], 'Every point is projected before the distance is measured. ')
    + '<h3>Colours</h3><p>The limit set is the dark line. The colours fill the regions it leaves, by their size on the sheet.</p>'], grid='96mm 1fr 1fr 1fr', size=54)

# ---------------------------------------------------------------------------------------------- VII
NT = 32
TS = [2 + (1 - j / (NT - 1)) ** 1.5 for j in range(NT)]
BAR = (M, 398, 372, 9)  # the scale of t, mm
def art_nest(s, W, H, st):
    surf, ctx = K.new(W, H, st['bg'])
    cols = K.ramp(st['ramp'], NT); n = 0
    for t, col in zip(TS, cols):
        info, seg, code = place(dict(ta=repr(t), tb=repr(t)), s, W, H, 210, 212, unit=166)
        n += info['segments']
        K.fill_path(ctx, seg); ctx.set_fill_rule(cairo.FILL_RULE_WINDING); ctx.set_source_rgb(*col); ctx.fill()
    x, y, w, h = BAR
    for j, col in enumerate(cols):
        ctx.rectangle((x + j * w / NT) * s, y * s, w / NT * s + 1, h * s); ctx.set_source_rgb(*col); ctx.fill()
    return surf, dict(n=n)

P7 = dict(slug='circle-to-gasket', art=art_nest,
    style=dict(bg='#efe9dc', fg='#1b1a18', fg2='#7a7263', rule='#cbc2ae', ramp=['#f0f921', '#fcd225', '#fdae32', '#f68d45', '#e76f5a', '#d5546e', '#c03a83', '#a62098', '#8606a6', '#6300a7', '#3e049c', '#0d0887']))
def text_nest(r):
    x, y, w, h = BAR
    P7['captions'] = [(x + (j + 0.5) * w / NT, y + h + 2, 30, f'<span class="m"><i>t</i> = {TS[j]:.3f}'.rstrip('0').rstrip('.') + '</span>') for j in (0, 5, 10, 15, 20, 25, 28, 31)]
    return dict(title='From Circle<br>to Gasket', lead=f'{NT} limit sets painted over one another: a circle crumpling, one step at a time.', cols=[
        '<h3>Two maps and one number</h3><p>' + MOBIUS + ' Every layer of this picture is made by two of them, and both depend on a single number <i>t</i>. First</p>'
        + eq('<i>u</i> =', '<i>t</i><sup>2</sup> − √(<i>t</i><sup>4</sup> − 8<i>t</i><sup>2</sup>)', '2') + eq('<i>w</i> =', '(<i>u</i> − 2)<i>t</i>', '<i>tu</i> − 2<i>t</i> + 2<i>iu</i>')
        + '<p>then the maps <i>b</i> and <i>c</i>,</p>'
        + eq('<i>b</i>(<i>z</i>) =', '(<i>t</i> − 2<i>i</i>)<i>z</i> + <i>t</i>', '<i>tz</i> + <i>t</i> + 2<i>i</i>') + eq('<i>c</i>(<i>z</i>) =', '<i>uz</i> + (<i>u</i> − 2)/<i>w</i>', '(<i>u</i> + 2)<i>wz</i> + <i>u</i>')
        + '<p>and <i>a</i> is the inverse of <i>b</i> followed by <i>c</i>. This is “Grandma’s recipe” from the book <i>Indra’s Pearls</i>, with both traces equal to <i>t</i>.</p>',
        drawing(r['n'])
        + '<h3>The layers</h3><p>For every <i>t</i> from 3 down to 2 the limit set is one closed curve. Its inside is filled with one colour of the scale above, the palest first, and each later one is painted over those before. '
        'At <i>t</i>&nbsp;=&nbsp;3 the curve is a round circle. As <i>t</i> falls, bays open from above and below and the curve crinkles around them. '
        'At <i>t</i>&nbsp;=&nbsp;2, the last layer, the curve touches itself everywhere and its inside has come apart into the disks of the Apollonian gasket of sheet&nbsp;I.</p>'])
P7['text'] = text_nest

# ------------------------------------------------------------------- the words, for readers who are not mathematicians
IDEA = ('<h3>The idea</h3><p>Take a rule that moves every point of a sheet to a new place. It works a little like a curved lens: '
        'it stretches and turns the sheet, but every circle stays a circle. '
        'Take two such rules and their reverses, and apply them again and again in every possible order. '
        'Wherever a point starts, it ends up near the same shape. The picture shows that shape. Mathematicians call it a <i>limit set</i>.</p>')
def how(r, extra=''):
    return ('<h3>How it is drawn</h3><p>A computer follows the two rules through their combinations. '
            f'Once a piece of the shape is pinned down to less than {EPS}&nbsp;mm, it draws a short straight line there. {extra}This sheet holds {nlines(r["n"])} of them.</p>')
CUR = '<h3>For the curious</h3>'
def lay(P, lead, cols, **kw):
    old = P['text']
    def text(r):
        d = old(r); d.update(lead=lead, cols=[c(r) for c in cols], **kw); return d
    P['text'] = text

lay(P1, 'A circle, crumpled until it touches itself everywhere.', [
    lambda r: IDEA + how(r),
    lambda r: '<h3>This picture</h3><p>With these two rules the shape touches itself everywhere and cuts the sheet into round disks. '
    'Wherever three disks touch, a smaller one fits into the gap between them, and this repeats at every size. The figure is named after Apollonius of Perga, who studied touching circles about 2200 years ago. '
    'The dark line is the shape. The colours fill the areas between, lighter for larger disks. '
    'In the row of small pictures one number in the rules, <i>t</i>, goes from 3 down to 2, and a circle crinkles into the gasket.</p>'
    + CUR + '<p>The two rules, for a complex number <i>z</i>:</p>'
    + eq('<i>a</i>(<i>z</i>) =', '<i>z</i>', '−2<i>i</i><i>z</i> + 1') + eq('<i>b</i>(<i>z</i>) =', '(1 − <i>i</i>)<i>z</i> + 1', '<i>z</i> + 1 + <i>i</i>')])

lay(P2, 'One closed line that never crosses itself. The orange area is its inside.', [
    lambda r: IDEA + how(r),
    lambda r: '<h3>This picture</h3><p>The shape is a single closed loop, like a rubber band lying on a table. '
    'It never crosses itself, so the sheet has an inside, in orange, and an outside, in blue. With slightly different numbers in the rules the spirals would be rings of touching circles. '
    'A small change to the numbers makes them curl.</p>'
    + CUR + '<p>The two rules, for a complex number <i>z</i>:</p>' + mobius('a', r['gens'][0]) + mobius('b', r['gens'][1])])

lay(P3, 'Nine pictures from one pair of rules. One number changes from each to the next.', [
    lambda r: IDEA + how(r),
    lambda r: '<h3>These pictures</h3><p>All nine use the same two rules, each with a slightly different number <i>t</i>. '
    'The values come from the Fibonacci numbers 1, 2, 3, 5, 8, 13&nbsp;…, where each is the sum of the two before. The fractions under the pictures are made of them and approach the golden ratio, 0.618… '
    'At each of these values the shape touches itself everywhere. The black disks stay in place from picture to picture, and the coloured side is cut into more and thinner pieces.</p>'
    + CUR + '<p>The two rules, for a complex number <i>z</i>:</p>' + FAMILY
    + '<p>Under each picture are its <i>t</i> and the combination of rules used to find it.</p>'])

lay(P4, 'The end of a series of pictures. One of its two kinds of region has disappeared.', [
    lambda r: IDEA + how(r, 'Pale lines were found early, dark red ones last. '),
    lambda r: '<h3>This picture</h3><p>A shape like this usually divides the sheet into two kinds of regions. Here the rules use one special number. '
    'It is the end point of a series of pictures chosen by the Fibonacci numbers. At that point one kind of region has shrunk to nothing. '
    'The black disks are the other kind, and the line fills the room between them without crossing itself. '
    'The sheet shows a detail, about a third of the whole. The point is named after the Danish mathematician Troels Jørgensen.</p>'
    + CUR + FAMILY + '<p>with <i>t</i> = 1.6168866453&nbsp;−&nbsp;1.2943265<i>i</i>, the value approached by '
    '<span class="nw">2 − 2<i>i</i>,</span> <span class="nw">1.7321 − <i>i</i>,</span> <span class="nw">1.6939 − 1.4188<i>i</i>,</span> <span class="nw">1.6421 − 1.2334<i>i</i>,</span> <span class="nw">1.6332 − 1.3194<i>i</i>&nbsp;…</span></p>'])

lay(P5, 'Two rules with a built-in rotation, and the six-armed figure they produce.', [
    lambda r: IDEA + how(r),
    lambda r: '<h3>This picture</h3><p>The dark outline is the shape, a single closed loop. The pale area is its inside. '
    'The two rules were chosen so that one combination of them turns the sheet a third of the way round its centre. '
    'Because of that symmetry the figure has six arms.</p>'
    + CUR + '<p>The two rules, for a complex number <i>z</i>:</p>' + mobius('a', r['gens'][0]) + mobius('b', r['gens'][1])])

lay(P6, 'One shape on a whole globe, unfolded into a pattern that repeats.', [
    lambda r: IDEA,
    lambda r: '<h3>The globe</h3><p>These rules act on a globe, and a flat picture shows only part of it. '
    'Here the shape is drawn on the globe, and the globe is unfolded into a square. The map projection for this was invented by Charles Sanders Peirce in 1879 for maps of the Earth, and it keeps angles true. '
    'The squares fit together edge to edge like tiles. Each of the nine squares on this sheet is one complete globe.</p>' + how(r),
    lambda r: '<h3>This picture</h3><p>The dark line is the shape. Around every spiral it closes into a chain of fifteen circles. The colours fill the regions between, by size.</p>'
    + CUR + FAMILY + '<p>with <i>t</i> = 1.958591030&nbsp;−&nbsp;0.011278560<i>i</i>.</p>'])

lay(P7, f'{NT} shapes painted over one another, as a circle crumples step by step.', [
    lambda r: IDEA + how(r),
    lambda r: '<h3>This picture</h3><p>One number in the rules, <i>t</i>, goes from 3 down to 2 in ' + str(NT) + ' steps. At each step the inside of the shape is filled with one colour of the scale under the picture, '
    'starting with the palest, and painted over the earlier ones. At 3 the shape is a round circle. As <i>t</i> falls, bays open from above and below and the edge crinkles around them. '
    'At 2, the darkest layer, the shape touches itself everywhere and its inside has split into disks. This is the Apollonian gasket, known since antiquity.</p>'
    + CUR + '<p>One of the two rules, for a complex number <i>z</i>:</p>' + eq('<i>b</i>(<i>z</i>) =', '(<i>t</i> − 2<i>i</i>)<i>z</i> + <i>t</i>', '<i>tz</i> + <i>t</i> + 2<i>i</i>')
    + '<p>The other is built from <i>t</i> in a similar way, by a recipe from the book <i>Indra’s Pearls</i>.</p>'])

POSTERS = [P1, P2, P3, P4, P5, P6, P7]
