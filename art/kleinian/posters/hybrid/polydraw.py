"""A plain drawing of a convex polyhedron with cairo: orthographic, faces by their number of sides, lit from above left."""
import math, numpy as np, cairo
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import klein as K

def view(az=0.5, el=0.42):
    ca, sa, ce, se = math.cos(az), math.sin(az), math.cos(el), math.sin(el)
    Ry = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]]); Rx = np.array([[1, 0, 0], [0, ce, -se], [0, se, ce]])
    return Rx @ Ry

def draw(ctx, pos, faces, cx, cy, size, colors, ink='#161514', lw=1.0, R=None, shade=0.35, back=None, fill=True):
    """size: diameter in px of the polyhedron's circumscribed sphere. colors: {sides: colour} with a 'default'."""
    R = view() if R is None else R
    p = pos @ R.T; rad = np.linalg.norm(p, axis=1).max(); k = size / 2 / rad
    L = np.array([-0.45, 0.6, 0.66]); L /= np.linalg.norm(L)
    F = []
    for f in faces:
        q = p[f]; n = np.cross(q[1] - q[0], q[2] - q[0]); n /= np.linalg.norm(n)
        if n @ q.mean(0) < 0: n = -n
        F.append((n[2], q, n, len(f)))
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    if back:  # hidden edges, faint
        ctx.set_line_width(lw * 0.6); ctx.set_source_rgba(*K.rgb(back), 0.5)
        for nz, q, n, m in F:
            if nz < 0:
                ctx.move_to(cx + k * q[0][0], cy - k * q[0][1])
                for v in q[1:]: ctx.line_to(cx + k * v[0], cy - k * v[1])
                ctx.close_path(); ctx.stroke()
    for nz, q, n, m in sorted(F, key=lambda t: t[0]):
        if nz <= 1e-9: continue
        ctx.move_to(cx + k * q[0][0], cy - k * q[0][1])
        for v in q[1:]: ctx.line_to(cx + k * v[0], cy - k * v[1])
        ctx.close_path()
        if fill:
            c = np.array(K.rgb(colors.get(m, colors['default']))); l = max(0.0, n @ L)
            c = c * (1 - shade + shade * l) + shade * 0.25 * l
            ctx.set_source_rgb(*np.clip(c, 0, 1)); ctx.fill_preserve()
        ctx.set_source_rgb(*K.rgb(ink)); ctx.set_line_width(lw); ctx.stroke()
