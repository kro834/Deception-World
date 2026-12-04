"""Kemonohen Brush with 犭 (U+72AD), which Yuji Syuku 3.002 lacks.

The radical is cut out of the same font's 狂 (U+72C2): its one unioned outline
is clipped left of 王, keeping the quadratic curves, then widened 1.25x and
centred in the em. Usage:
  python3 scripts/font-subsets/kemonohen-radical.py \\
    public/fonts/kemonohen-brush-20261018.woff2 public/fonts/kemonohen-brush-20261204.woff2
"""
import math
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen

def contours_of(font, gname):
    """Return each contour as a list of segments ('L',p0,p1) / ('Q',p0,c,p1)."""
    g = font['glyf'][gname]
    coords, ends, flags = g.getCoordinates(font['glyf'])
    out = []; s = 0
    for e in ends:
        pts = [(tuple(coords[i]), flags[i] & 1) for i in range(s, e + 1)]
        s = e + 1
        # expand implied on-curve points
        full = []
        n = len(pts)
        for i in range(n):
            p, on = pts[i]; q, qon = pts[(i + 1) % n]
            full.append((p, on))
            if not on and not qon:
                full.append((((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), 1))
        k = next(i for i, (p, on) in enumerate(full) if on)
        full = full[k:] + full[:k]
        segs = []; i = 0; n = len(full)
        while i < n:
            p0 = full[i][0]
            a, aon = full[(i + 1) % n]
            if aon:
                segs.append(('L', p0, a)); i += 1
            else:
                b = full[(i + 2) % n][0]
                segs.append(('Q', p0, a, b)); i += 2
        out.append(segs)
    return out

def ev(seg, t):
    if seg[0] == 'L':
        _, a, b = seg
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    _, a, c, b = seg
    u = 1 - t
    return (u*u*a[0] + 2*u*t*c[0] + t*t*b[0], u*u*a[1] + 2*u*t*c[1] + t*t*b[1])

def sub(seg, t0, t1):
    if seg[0] == 'L':
        return ('L', ev(seg, t0), ev(seg, t1))
    _, a, c, b = seg
    p0 = ev(seg, t0); p1 = ev(seg, t1)
    # control point of the sub-curve
    def d(t):
        return ((1-t)*(c[0]-a[0]) + t*(b[0]-c[0]), (1-t)*(c[1]-a[1]) + t*(b[1]-c[1]))
    d0 = d(t0)
    cx = (p0[0] + d0[0] * (t1 - t0), p0[1] + d0[1] * (t1 - t0))
    return ('Q', p0, cx, p1)

def roots(seg, axis, v):
    if seg[0] == 'L':
        _, a, b = seg
        den = b[axis] - a[axis]
        if den == 0: return []
        t = (v - a[axis]) / den
        return [t] if 0 < t < 1 else []
    _, a, c, b = seg
    A = a[axis] - 2*c[axis] + b[axis]; B = 2*(c[axis] - a[axis]); C = a[axis] - v
    if abs(A) < 1e-9:
        if B == 0: return []
        ts = [-C / B]
    else:
        D = B*B - 4*A*C
        if D < 0: return []
        r = math.sqrt(D); ts = [(-B - r) / (2*A), (-B + r) / (2*A)]
    return sorted(t for t in ts if 1e-9 < t < 1 - 1e-9)

def clip_half(segs, axis, v, keep_le):
    inside = (lambda p: p[axis] <= v + 1e-9) if keep_le else (lambda p: p[axis] >= v - 1e-9)
    pieces = []
    for seg in segs:
        ts = [0.0] + roots(seg, axis, v) + [1.0]
        for t0, t1 in zip(ts, ts[1:]):
            if inside(ev(seg, (t0 + t1) / 2)):
                pieces.append(sub(seg, t0, t1))
    if not pieces: return []
    out = []
    for i, p in enumerate(pieces):
        out.append(p)
        q = pieces[(i + 1) % len(pieces)]
        end, start = p[-1], q[1]
        if math.dist(end, start) > 1e-6:
            out.append(('L', end, start))
    return out

def clip_rect(segs, x0, x1, y0, y1):
    for axis, v, le in ((0, x1, True), (0, x0, False), (1, y1, True), (1, y0, False)):
        segs = clip_half(segs, axis, v, le)
        if not segs: return []
    return segs

def transform(segs, f):
    return [tuple([s[0]] + [f(p) for p in s[1:]]) for s in segs]

def _roots_n(seg, n, v):
    dot = lambda p: n[0]*p[0] + n[1]*p[1]
    if seg[0] == 'L':
        _, a, b = seg
        den = dot(b) - dot(a)
        if den == 0: return []
        t = (v - dot(a)) / den
        return [t] if 1e-9 < t < 1 - 1e-9 else []
    _, a, c, b = seg
    A = dot(a) - 2*dot(c) + dot(b); B = 2*(dot(c) - dot(a)); C = dot(a) - v
    if abs(A) < 1e-9:
        if B == 0: return []
        ts = [-C / B]
    else:
        D = B*B - 4*A*C
        if D < 0: return []
        r = math.sqrt(D); ts = [(-B - r) / (2*A), (-B + r) / (2*A)]
    return sorted(t for t in ts if 1e-9 < t < 1 - 1e-9)

def clip_plane(segs, n, v):
    """Keep the part of a closed outline where n·p <= v."""
    inside = lambda p: n[0]*p[0] + n[1]*p[1] <= v + 1e-9
    pieces = []
    for seg in segs:
        ts = [0.0] + _roots_n(seg, n, v) + [1.0]
        for t0, t1 in zip(ts, ts[1:]):
            if inside(ev(seg, (t0 + t1) / 2)):
                pieces.append(sub(seg, t0, t1))
    if not pieces: return []
    out = []
    for i, p in enumerate(pieces):
        out.append(p)
        q = pieces[(i + 1) % len(pieces)]
        if math.dist(p[-1], q[1]) > 1e-6:
            out.append(('L', p[-1], q[1]))
    return out

def plane_through(p, q, keep):
    """The half-plane bounded by the line p-q that holds the point keep."""
    n = (q[1] - p[1], -(q[0] - p[0]))
    v = n[0]*p[0] + n[1]*p[1]
    if n[0]*keep[0] + n[1]*keep[1] > v:
        n = (-n[0], -n[1]); v = -v
    return n, v

def build(src, dst, sx=1.25, sy=1.04, flavor='woff2'):
    f = TTFont(src)
    (segs,) = contours_of(f, 'uni72C2')            # 狂, one unioned outline
    # The radical: everything left of x=395, less the tip of 王's last stroke,
    # which joins the radical's foot at (380, 77)-(380, 84).
    main = clip_rect(segs, -200, 395, -300, 1100)
    main = clip_plane(main, *plane_through((380.5, 80), (390, 160), keep=(300, 100)))
    parts = [main,
             clip_rect(segs, 380, 470, 672, 1100)]    # the top stroke's right tip
    parts = [p for p in parts if p]
    xs = [pt[0] for p in parts for s in p for pt in s[1:]]
    ys = [pt[1] for p in parts for s in p for pt in s[1:]]
    cx = (min(xs) + max(xs)) / 2; cy = (min(ys) + max(ys)) / 2
    tcy = cy  # keep the radical's height position (its baseline relation)
    tf = lambda p: (round(500 + (p[0] - cx) * sx), round(tcy + (p[1] - cy) * sy))
    pen = TTGlyphPen(None)
    for p in parts:
        p = transform(p, tf)
        segs2 = [s for s in p if s[1] != s[-1]]
        pen.moveTo(segs2[0][1])
        for s in segs2:
            if s[0] == 'L': pen.lineTo(s[2])
            else: pen.qCurveTo(s[2], s[3])
        pen.closePath()
    g = pen.glyph()
    name = 'uni72AD'
    order = f.getGlyphOrder() + [name]
    f.setGlyphOrder(order)
    f['glyf'].glyphOrder = order
    f['glyf'][name] = g
    g.recalcBounds(f['glyf'])
    g.flags = [fl | 0x40 if i == 0 else fl for i, fl in enumerate(g.flags)]  # OVERLAP_SIMPLE
    f['hmtx'][name] = (1000, g.xMin)
    if 'vmtx' in f:
        # the source glyph's advance, and its top bearing moved with the outline
        top = f['vmtx']['uni72C2']
        src_g = f['glyf']['uni72C2']
        f['vmtx'][name] = (top[0], top[1] + (src_g.yMax - g.yMax))
    for t in f['cmap'].tables:
        t.cmap[0x72AD] = name
    for r in f['name'].names:
        if r.nameID == 5:
            r.string = r.toUnicode() + '; modified 2026-12-04: added U+72AD from the radical of U+72C2'
    f.flavor = flavor
    f.save(dst)
    return g

if __name__ == '__main__':
    sx = float(sys.argv[3]) if len(sys.argv) > 3 else 1.25
    sy = float(sys.argv[4]) if len(sys.argv) > 4 else 1.04
    g = build(sys.argv[1], sys.argv[2], sx, sy, None if sys.argv[2].endswith('.ttf') else 'woff2')
    print('bbox', g.xMin, g.yMin, g.xMax, g.yMax, 'points', len(g.coordinates))
