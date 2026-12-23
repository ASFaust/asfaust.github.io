from disp import *
from PIL import ImageDraw, ImageFont
W, H = 4961, 7016
def caption(im, title, lines, col=(235, 235, 235), sub_col=None):
    d = ImageDraw.Draw(im); s = im.height / 7016
    f1 = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Light.otf', round(58 * s))
    f2 = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Light.otf', round(40 * s))
    def spaced(y, text, f, track, c):
        ws = [d.textlength(ch, font=f) for ch in text]; tot = sum(ws) + track * (len(text) - 1); x = (im.width - tot) / 2
        for ch, w in zip(text, ws): d.text((x, y), ch, font=f, fill=c); x += w + track
    spaced(im.height - round(455 * s), title.upper(), f1, 26 * s, col)
    sc = sub_col or tuple(int(c * 0.7) for c in col)
    for k, t in enumerate(lines): spaced(im.height - round((330 - 62 * k) * s), t, f2, 2.5 * s, sc)
    return im
def to_im(rgb):
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8))
    return im if im.size == (W, H) else im.resize((W, H), Image.LANCZOS)
def preview(im, path, h=1500): im.resize((round(im.width * h / im.height), h), Image.LANCZOS).save(path, quality=90)
def detail(im, path, box=(1800, 2800), size=1100): im.crop((box[0], box[1], box[0] + size, box[1] + size)).save(path, quality=90)
