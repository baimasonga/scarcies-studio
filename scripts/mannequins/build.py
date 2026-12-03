"""Builds the realistic fitting mannequins (src/assets/mannequins/mannequins.json).

Run:  MPFB_DATA=/path/to/mpfb2/src/mpfb/data python3 scripts/mannequins/build.py

Source: MakeHuman's base mesh, morph targets and default rig weights, which
the MPFB 2 add-on for Blender ships under CC0 1.0 (public domain). Every
figure uses the "african" ethnic targets. Nothing else is taken from
MakeHuman: hair, eyes, underwear and colours are generated here.

What the app gets, per figure: vertex positions (mm, feet on the floor, Y up,
+Z front) and landmarks; shared by all figures: triangles, which body part
moves each vertex (from the rig weights), and colour masks (scalp, brows,
lips, underwear). The app bends and sizes the figure to the client's
measurements at run time (src/sim/mannequin.ts).
"""
import base64, json, math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from mh import load_obj, build, M, grp, joint, D  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'mannequins', 'mannequins.json')
NB = 13380  # body vertices come first in base.obj

# --- figures -------------------------------------------------------------
BI = lambda n: n  # bipolar target 'group/name-X|decr|incr', X replaced by the sign's side
FIGS = [
    ('f-slim', 'Slim', 'female', M(gender=0, weight=0.25, cupsize=0.4), {}),
    ('f-average', 'Average', 'female', M(gender=0, weight=0.5, cupsize=0.5), {}),
    ('f-curvy', 'Curvy (pear)', 'female', M(gender=0, weight=0.6, cupsize=0.6),
     {'buttocks/buttocks-volume-X|decr|incr': 0.9, 'hip/hip-scale-horiz-X|decr|incr': 0.4, 'torso/measure-waist-circ-X|decr|incr': -0.5}),
    ('f-full', 'Full figure', 'female', M(gender=0, weight=1.0, cupsize=0.8, muscle=0.4),
     {'buttocks/buttocks-volume-X|decr|incr': 0.5, 'stomach/stomach-pregnant-X|decr|incr': 0.25}),
    ('f-mature', 'Mature (apple)', 'female', M(gender=0, age=0.75, weight=0.85, cupsize=0.7, firmness=0.3),
     {'stomach/stomach-pregnant-X|decr|incr': 0.45, 'torso/measure-waist-circ-X|decr|incr': 0.4}),
    ('m-slim', 'Slim', 'male', M(gender=1, weight=0.3), {}),
    ('m-athletic', 'Athletic', 'male', M(gender=1, weight=0.55, muscle=0.85), {}),
    ('m-average', 'Average', 'male', M(gender=1, weight=0.6, muscle=0.5), {}),
    ('m-big', 'Big man', 'male', M(gender=1, age=0.7, weight=1.0, muscle=0.45), {'stomach/stomach-pregnant-X|decr|incr': 0.6}),
]

# --- body parts (segments) ----------------------------------------------
# 0 column (torso and neck), 1 head, then +X side / -X side pairs
SEGS = ['column', 'head', 'upperArm+', 'upperArm-', 'forearm+', 'forearm-', 'hand+', 'hand-',
        'thigh+', 'thigh-', 'shin+', 'shin-', 'foot+', 'foot-']


def bone_seg(b):
    side = '+' if b.endswith('.L') else '-' if b.endswith('.R') else ''
    n = b.split('.')[0]
    if n.startswith(('upperarm', 'shoulder01')): return 'upperArm' + side
    if n.startswith('lowerarm'): return 'forearm' + side
    if n.startswith(('wrist', 'metacarpal', 'finger')): return 'hand' + side
    if n.startswith('upperleg'): return 'thigh' + side
    if n.startswith('lowerleg'): return 'shin' + side
    if n.startswith(('foot', 'toe')): return 'foot' + side
    if n.startswith(('spine', 'pelvis', 'clavicle', 'breast', 'root', 'neck')): return 'column'
    return 'head'


def segment_weights():
    w = json.load(open(D + '/rigs/standard/weights.default.json'))['weights']
    S = np.zeros((NB, len(SEGS)))
    for bone, lst in w.items():
        s = SEGS.index(bone_seg(bone))
        for i, x in lst:
            if i < NB: S[i, s] += x
    S[S.sum(1) == 0, 0] = 1
    S /= S.sum(1, keepdims=True)
    # neck bones blend the neck into the head; keep the head rigid above the jaw
    return S


def top2(S):
    o = np.argsort(-S, 1)[:, :2]
    w = np.take_along_axis(S, o, 1)
    w = w / w.sum(1, keepdims=True)
    return o, w


# --- geometry helpers ----------------------------------------------------
def hull_perimeter(pts):
    """perimeter of the convex hull of 2D points (a tape measure round them)"""
    p = sorted(set(map(tuple, np.round(pts, 3))))
    if len(p) < 3: return 0.0
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for q in p:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], q) <= 0: lo.pop()
        lo.append(q)
    for q in reversed(p):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], q) <= 0: hi.pop()
        hi.append(q)
    h = np.array(lo[:-1] + hi[:-1])
    return float(np.linalg.norm(h - np.roll(h, 1, 0), axis=1).sum())


def neighbours(faces, n):
    nb = [set() for _ in range(n)]
    for f in faces:
        for k in range(len(f)):
            a, b = f[k], f[(k + 1) % len(f)]
            if a < n and b < n: nb[a].add(b); nb[b].add(a)
    return [np.array(sorted(s)) for s in nb]


def smooth(P, nb, mask, iters):
    """Laplacian smoothing weighted by mask (0..1), Taubin-style to avoid shrinking"""
    P = P.copy()
    idx = np.where(mask > 0)[0]
    for it in range(iters):
        lam = 0.5 if it % 2 == 0 else -0.52
        avg = np.array([P[nb[i]].mean(0) for i in idx])
        P[idx] += lam * mask[idx, None] * (avg - P[idx])
    return P


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


# --- masks (on the neutral base mesh; same vertex order for every figure) --
def masks(V, S):
    P = V[:NB] * 100
    eye = (joint(V, 'l-eye') + joint(V, 'r-eye')) / 2 * 100
    mouth = joint(V, 'mouth') * 100
    head = joint(V, 'head') * 100
    headS = S[:, 1]
    # scalp: above a hairline that runs from the forehead, over the ears, to the nape
    c = np.array([0, eye[1] - 10, head[2]])
    d = P - c
    phi = np.arctan2(d[:, 0], d[:, 2])  # 0 = front
    a = np.abs(phi)
    front = eye[1] + 58
    side = eye[1] + 22
    back = mouth[1] - 25
    hl = np.where(a < math.pi / 2,
                  front + (side - front) * np.sin(a) ** 2,
                  side + (back - side) * np.clip(np.sin(a - math.pi / 2), 0, 1) ** 1.5)
    # sideburn notch over the ear stays bare: raise the line round the ear
    ear = np.exp(-((a - math.pi / 2 - 0.12) / 0.32) ** 2) * 30
    hl = hl + ear
    scalp = np.clip((P[:, 1] - hl) / 6 + 0.5, 0, 1) * (headS + S[:, 0] * (P[:, 1] > back - 40)).clip(0, 1)
    # brows: an arch above each eye
    brows = np.zeros(NB)
    for s in (1, -1):
        e = joint(V, ('l' if s > 0 else 'r') + '-eye') * 100
        u = (P[:, 0] - (e[0] + s * 4)) / 24
        v = (P[:, 1] - (e[1] + 15 + 4 * (1 - u ** 2))) / 3.6
        front_facing = P[:, 2] > e[2] - 6
        brows = np.maximum(brows, np.clip(1.6 - (u ** 4 + v ** 2), 0, 1) * front_facing)
    # lips
    u = (P[:, 0] - mouth[0]) / 26
    v = (P[:, 1] - mouth[1]) / 9.5
    lips = np.clip(1.5 - 1.6 * (u ** 2 + v ** 2) ** 1.2, 0, 1) * (P[:, 2] > mouth[2] - 10) * headS
    return scalp, brows, lips


def underwear(Pm, S, sex, land):
    """Plain fitting-room underwear, as on a shop mannequin: a brief, and a
    bandeau top for women. Returned as a signed distance (mm, positive inside the
    garment), stored as 128 + 4 * mm so the app can draw a crisp, smooth edge."""
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    arms = S[:, 2:8].sum(1)
    band = land['hip'] + 0.45 * (land['waist'] - land['hip'])
    near = np.abs(y - land['hip']) < 10
    side = float(np.abs(x[near & (arms < 0.3)]).max())
    # leg openings: a line from the crotch up to the side of the hip
    A = np.array([12.0, land['crotch'] - 6])
    B = np.array([side, land['hip'] + 0.35 * (band - land['hip'])])
    d = (B - A) / np.linalg.norm(B - A)
    n = np.array([-d[1], d[0]])  # points up and inward
    leg = lambda sx: (np.abs(x) * 0 + (sx * x - A[0]) * n[0] + (y - A[1]) * n[1])
    fr = np.minimum(leg(1), leg(-1))
    v = np.minimum(band - y, np.maximum(fr, np.minimum(y - land['crotch'] + 40, 12 - np.abs(x))))
    v = np.minimum(v, (land['crotch'] - 150) * 0 + y - land['crotch'] + 60)
    if sex == 'female':
        lo = land['underbust'] - 22
        hi_back = land['armpit'] - 8
        hi_front = land['chest'] + 0.55 * (land['armpit'] - land['chest'])
        hi = hi_back - np.clip(z / 40, 0, 1) * (hi_back - hi_front)
        v = np.maximum(v, np.minimum(y - lo, hi - y))
    v = np.where(arms > 0.3, -40, v)
    return np.clip(np.round(128 + 4 * v), 0, 255).astype(np.uint8)


# --- landmarks ---------------------------------------------------------------
TRIS = None


def slice_hull(Pm, S, y):
    """tape round the body at height y: hull of where the plane cuts the surface (arms left out)"""
    T = TRIS
    arms = S[:, 2:8].sum(1)
    keep = arms[T].sum(1) < 1.5
    T = T[keep]
    Y = Pm[T, 1]
    hit = (Y.min(1) <= y) & (Y.max(1) >= y)
    T = T[hit]
    pts = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        ya, yb = Pm[T[:, a], 1], Pm[T[:, b], 1]
        m = ((ya - y) * (yb - y) <= 0) & (ya != yb)
        f = ((y - ya[m]) / (yb[m] - ya[m]))[:, None]
        p = Pm[T[m, a]] + f * (Pm[T[m, b]] - Pm[T[m, a]])
        pts.append(p[:, [0, 2]])
    P = np.concatenate(pts)
    if len(P) < 3: return 0.0, 0.0
    return hull_perimeter(P), float((P[:, 1].min() + P[:, 1].max()) / 2)


def profile(Pm, S, y0, y1, step=5.0):
    """torso girth and centre depth by height"""
    ys = np.arange(y0, y1 + 1e-6, step)
    G = []; Z = []
    for y in ys:
        g, z = slice_hull(Pm, S, y)
        G.append(g); Z.append(z)
    return ys, np.array(G), np.array(Z)


def landmarks(W, Pm, S):
    j = lambda n: joint(W, n) * 100
    H = float(Pm[:, 1].max())
    mid = (np.abs(Pm[:, 0]) < 6) & (S[:, 0] > 0.5) & (Pm[:, 1] < 0.6 * H)
    crotch = float(Pm[mid, 1].min())
    ys, G, Z = profile(Pm, S, crotch, H)
    at = lambda y: float(np.interp(y, ys, G))
    def arg(fn, lo, hi):
        sel = (ys >= lo) & (ys <= hi)
        return float(ys[sel][fn(G[sel])])
    hip = arg(np.argmax, crotch + 45, crotch + 0.14 * H)
    waist = arg(np.argmin, crotch + 0.09 * H, crotch + 0.2 * H)
    shoulderJ = (j('l-shoulder') + j('r-shoulder')) / 2
    upper = (S[:, 2] + S[:, 3]) > 0.4
    near = np.abs(Pm[:, 0]) < abs(j('l-shoulder')[0]) + 25
    armpit = float(Pm[upper & near, 1].min())
    # chest / bust line: the most forward point of the chest
    fwd = (S[:, 0] > 0.5) & (Pm[:, 1] > max(waist + 60, armpit - 0.05 * H)) & (Pm[:, 1] < armpit - 15) & (np.abs(Pm[:, 0]) > 20)
    chest = float(Pm[fwd][np.argmax(Pm[fwd, 2]), 1])
    underbust = arg(np.argmin, waist + 0.03 * H, chest - 10)
    headTop = H
    headJ = j('head')
    eyeY = float(j('l-eye')[1])
    # neck: narrowest between the shoulders and the head joint
    neck_y = arg(np.argmin, shoulderJ[1] + 20, headJ[1] - 25)
    neckG = at(neck_y)
    hps = float(ys[(ys < neck_y) & (G > 1.35 * neckG)].max()) + 5
    headG = slice_hull(Pm, S, eyeY + 25)[0]
    return dict(H=H, crotch=crotch, hip=hip, waist=waist, underbust=underbust, chest=chest, armpit=armpit,
                shoulder=float(shoulderJ[1]), hps=hps, neckY=neck_y, headJoint=headJ.tolist(), headTop=headTop,
                eyeY=eyeY, girth=dict(hip=at(hip), waist=at(waist), chest=at(chest), neck=neckG, head=headG),
                profile=dict(y0=float(ys[0]), step=5.0, girth=[round(float(g), 1) for g in G], z=[round(float(z), 1) for z in Z]),
                joints={k: [round(float(x), 2) for x in j(k)] for k in [
                    'l-shoulder', 'r-shoulder', 'l-elbow', 'r-elbow', 'l-hand', 'r-hand', 'l-finger-3-4', 'r-finger-3-4',
                    'l-upper-leg', 'r-upper-leg', 'l-knee', 'r-knee', 'l-ankle', 'r-ankle', 'l-eye', 'r-eye', 'head', 'neck']})


def limb_profiles(Pm, S, J):
    """mean radius of each limb part in 8 steps along it, for sizing to the client"""
    pairs = {'upperArm+': ('l-shoulder', 'l-elbow'), 'upperArm-': ('r-shoulder', 'r-elbow'),
             'forearm+': ('l-elbow', 'l-hand'), 'forearm-': ('r-elbow', 'r-hand'),
             'thigh+': ('l-upper-leg', 'l-knee'), 'thigh-': ('r-upper-leg', 'r-knee'),
             'shin+': ('l-knee', 'l-ankle'), 'shin-': ('r-knee', 'r-ankle')}
    out = {}
    for seg, (a, b) in pairs.items():
        A = np.array(J[a]); B = np.array(J[b]); u = B - A; L = np.linalg.norm(u); u /= L
        sel = S[:, SEGS.index(seg)] > 0.6
        d = Pm[sel] - A
        t = d @ u / L
        r = np.linalg.norm(d - np.outer(d @ u, u), axis=1)
        prof = []
        for k in range(8):
            m = (t >= k / 8) & (t < (k + 1) / 8)
            prof.append(round(float(r[m].mean()), 1) if m.sum() > 3 else None)
        # fill gaps from neighbours
        for k in range(8):
            if prof[k] is None:
                prof[k] = next(p for p in prof[k:] + prof[::-1] if p is not None)
        out[seg] = prof
    return out


def typical(land, J):
    """the figure's own measurements, scaled to a typical height for its sex"""
    sh = abs(J['l-shoulder'][0] - J['r-shoulder'][0]) + 60
    arm = np.linalg.norm(np.array(J['l-shoulder']) - J['l-elbow']) + np.linalg.norm(np.array(J['l-elbow']) - J['l-hand'])
    g = land['girth']
    return dict(height=land['H'], chest=g['chest'], waist=g['waist'], hip=g['hip'], neck=g['neck'] * 1.04,
                shoulderWidth=sh, armLength=arm + 70, head=g['head'])


def main():
    V, F, VT, FT, G = load_obj()
    body = [f for f, g in zip(F, G) if g == 'body']
    tris = []
    for a, b, c, d in body: tris += [a, b, c, a, c, d]
    tris = np.array(tris, np.uint16)
    global TRIS
    TRIS = tris.reshape(-1, 3).astype(int)
    S = segment_weights()
    o2, w2 = top2(S)
    nb = neighbours(body, NB)
    base = build(V, M(gender=0.5))
    scalp, brows, lips = masks(base, S)

    # areas to smooth into a shop-mannequin finish (no anatomical detail)
    def soft(P, centre, r):
        d = np.linalg.norm(P - centre, axis=1)
        return np.clip(1.3 - d / r, 0, 1)

    figures = []
    for fid, label, sex, m, extra in FIGS:
        W = build(V, m, extra)
        floor = W[:NB, 1].min()
        W = (W - [0, floor, 0]) * 100
        Pm = W[:NB].copy()
        # centre the torso over z = 0 (the app's avatar is centred there)
        land = landmarks(W / 100, Pm, S)
        zc = float(np.mean([z for y, z in zip(np.arange(len(land['profile']['z'])) * 5 + land['crotch'], land['profile']['z'])
                            if land['hip'] <= y <= land['chest']]))
        W[:, 2] -= zc
        Pm = W[:NB].copy()
        # smooth nipples and the groin
        mask = np.zeros(NB)
        lmk = landmarks(W / 100, Pm, S)
        for side in (1, -1):
            sel = np.where((S[:, 0] > 0.5) & (np.abs(Pm[:, 1] - lmk['chest']) < 60) & (side * Pm[:, 0] > 30))[0]
            tip = Pm[sel[np.argmax(Pm[sel, 2])]]
            mask = np.maximum(mask, soft(Pm, tip, 30 if sex == 'female' else 22))
        crotchC = np.array([0, lmk['crotch'] + 45, Pm[(np.abs(Pm[:, 0]) < 10) & (np.abs(Pm[:, 1] - lmk['crotch'] - 45) < 15), 2].max()])
        mask = np.maximum(mask, soft(Pm, crotchC, 70))
        Pm = smooth(Pm, nb, mask, 24)
        W[:NB] = Pm
        land = landmarks(W / 100, Pm, S)
        land['zShift'] = zc
        J = land['joints']
        uw = underwear(Pm, S, sex, land)
        eyeR = float(np.linalg.norm(W[grp('helper-l-eye')] - W[grp('helper-l-eye')].mean(0), axis=1).mean())
        figures.append(dict(
            id=fid, label=label, sex=sex, landmarks=land, limbs=limb_profiles(Pm, S, J), eyeRadius=round(eyeR, 2),
            typical={k: round(float(v)) for k, v in typical(land, J).items()},
            positions=b64(np.round(Pm * 4).astype(np.int16)), underwear=b64(uw)))
        print(fid, {k: round(v) for k, v in figures[-1]['typical'].items()}, file=sys.stderr)

    mk = np.stack([np.round(scalp * 255), np.round(brows * 255), np.round(lips * 255)], 1).astype(np.uint8)
    out = dict(
        about='Realistic fitting mannequins generated by scripts/mannequins/build.py from MakeHuman base mesh, targets and rig weights (CC0 1.0, via the MPFB 2 add-on). African ethnic targets. Positions are in quarter millimetres.',
        segments=SEGS, vertexCount=NB, triangles=b64(tris),
        segIndex=b64(o2.astype(np.uint8)), segWeight=b64(np.round(w2[:, 0] * 255).astype(np.uint8)),
        masks=b64(mk), figures=figures, hair=hair_styles(base, S, scalp))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, 'w'), separators=(',', ':'))
    print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB', file=sys.stderr)


from hair import hair_styles  # noqa: E402

if __name__ == '__main__':
    main()
