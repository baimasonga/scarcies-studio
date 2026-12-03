"""Hair styles for the mannequins, generated here (no third-party hair asset).

Each style is a thickness (and shade) for every direction from the head's
centre, on a latitude/longitude grid. The app builds a shell round each fitted
head from it (src/render/avatarMesh.ts): radius = the scalp's radius in that
direction - 3 mm + the thickness, so where there is no hair the shell is hidden
inside the skin. Low cut and shaved styles have no shell: the scalp is painted.
"""
import base64, math
import numpy as np

NB = 13380


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def head_frame(P, S):
    sel = (S[:, 1] > 0.5)
    Q = P[sel]
    eye = np.percentile(Q[:, 1], 55)
    top = Q[Q[:, 1] > eye]
    lo, hi = top.min(0), top.max(0)
    c = np.array([0.0, eye, (lo[2] + hi[2]) / 2])
    return dict(c=c.tolist(), half=((hi - lo) / 2).tolist(), top=float(hi[1]))


def radial(P, S, scalp, c, nlat, nlon):
    """scalp radius and 'hairiness' on a latitude/longitude grid round c (lat 0 = up)"""
    sel = (S[:, 1] + S[:, 0] * (P[:, 1] > c[1] - 120)) > 0.3
    Q = P[sel] - c
    sc = scalp[sel]
    r = np.linalg.norm(Q, axis=1)
    lat = np.arccos(np.clip(Q[:, 1] / r, -1, 1))
    lon = np.arctan2(Q[:, 0], Q[:, 2])  # 0 = front
    R = np.zeros((nlat, nlon)); Hm = np.zeros((nlat, nlon)); N = np.zeros((nlat, nlon))
    i = np.clip((lat / math.pi * nlat).astype(int), 0, nlat - 1)
    j = ((lon + math.pi) / (2 * math.pi) * nlon).astype(int) % nlon
    for a, b, rr, s in zip(i, j, r, sc):
        R[a, b] = max(R[a, b], rr); Hm[a, b] += s; N[a, b] += 1
    Hm = np.where(N > 0, Hm / np.maximum(N, 1), 0)
    # fill empty cells from neighbours
    for _ in range(40):
        empty = N == 0
        if not empty.any(): break
        Rn = np.zeros_like(R); Hn = np.zeros_like(R); Cn = np.zeros_like(R)
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            Rs = np.roll(np.roll(R, di, 0), dj, 1); Hs = np.roll(np.roll(Hm, di, 0), dj, 1); Ns = np.roll(np.roll(N > 0, di, 0), dj, 1)
            Rn += Rs * Ns; Hn += Hs * Ns; Cn += Ns
        fill = empty & (Cn > 0)
        R[fill] = Rn[fill] / Cn[fill]; Hm[fill] = Hn[fill] / Cn[fill]; N[fill] = 1
    # gentle blur so the shell is smooth
    def blur(A):
        return (A * 4 + np.roll(A, 1, 1) + np.roll(A, -1, 1) + np.vstack([A[:1], A[:-1]]) + np.vstack([A[1:], A[-1:]])) / 8
    # the hairline is drawn from per-cell averages: blur it well so the edge is a smooth curve
    for _ in range(int(nlat / 5)):
        Hm = blur(Hm)
    for _ in range(2):
        R = (R * 4 + np.roll(R, 1, 1) + np.roll(R, -1, 1) + np.vstack([R[:1], R[:-1]]) + np.vstack([R[1:], R[-1:]])) / 8
        Hm = (Hm * 4 + np.roll(Hm, 1, 1) + np.roll(Hm, -1, 1) + np.vstack([Hm[:1], Hm[:-1]]) + np.vstack([Hm[1:], Hm[-1:]])) / 8
    return R, Hm


def noise(lat, lon, seed, freq):
    rng = np.random.default_rng(seed)
    out = np.zeros_like(lat)
    for k in range(6):
        a = rng.normal(size=3); a /= np.linalg.norm(a)
        f = freq * (1 + k * 0.7)
        d = np.stack([np.sin(lat) * np.sin(lon), np.cos(lat), np.sin(lat) * np.cos(lon)], -1) @ a
        out += np.sin(d * f + rng.uniform(0, 6.28)) / (1 + k * 0.6)
    return out / 3


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hair_styles(base, S, scalp):
    P = base[:NB] * 100
    P[:, 1] -= base[:NB, 1].min() * 100
    fr = head_frame(P, S)
    c = np.array(fr['c'])
    styles = [dict(id='shaved', label='Shaved', paint=0.0), dict(id='lowcut', label='Low cut', paint=1.0)]

    def add(id, label, nlat, nlon, fn, paint, edge=(0.5, 1.0)):
        R, Hm = radial(P, S, scalp, c, nlat, nlon)
        lat = (np.arange(nlat) + 0.5) / nlat * math.pi
        lon = (np.arange(nlon) + 0.5) / nlon * 2 * math.pi - math.pi
        LA, LO = np.meshgrid(lat, lon, indexing='ij')
        # the shell rises out of the skin inside the painted hairline, so the line itself is the paint's soft edge
        hair = smoothstep(edge[0], edge[1], Hm)
        thick, shade = fn(LA, LO, hair)
        # the app builds the shell on each fitted head: it needs only the hair's
        # thickness and shade in each direction (quantised: thickness in 1/3 mm)
        styles.append(dict(id=id, label=label, paint=paint, nlat=nlat, nlon=nlon,
                           thick=b64(np.clip(np.round(thick * 3), 0, 255).astype(np.uint8)),
                           shade=b64(np.round(np.clip(shade, 0, 1) * 255).astype(np.uint8))))

    def afro(LA, LO, hair):
        n = noise(LA, LO, 1, 9)
        fine = noise(LA, LO, 2, 40)
        # fuller at the top and back, a rounded silhouette
        up = 0.75 + 0.25 * np.cos(LA)
        t = hair * (48 * up + 6 * n + 2 * fine)
        return t, 0.75 + 0.25 * (0.5 + 0.5 * fine)

    def puff(LA, LO, hair):
        d = np.stack([np.sin(LA) * np.sin(LO), np.cos(LA), np.sin(LA) * np.cos(LO)], -1)
        k = d @ np.array([0, 0.8, -0.6])
        n = noise(LA, LO, 3, 30)
        ball = 70 * np.clip((k - 0.72) / 0.28, 0, 1) ** 0.5 * (1 + 0.08 * n)
        t = hair * (4 + 0.6 * noise(LA, LO, 4, 60)) + ball
        return t, np.where(ball > 3, 0.75 + 0.25 * (0.5 + 0.5 * n), 0.55 + 0.15 * (LA / math.pi))

    def bun(LA, LO, hair):
        d = np.stack([np.sin(LA) * np.sin(LO), np.cos(LA), np.sin(LA) * np.cos(LO)], -1)
        k = d @ np.array([0, -0.05, -1.0]) / np.linalg.norm([0, -0.05, -1])
        ring = noise(LA, LO, 5, 50)
        ball = 46 * np.clip((k - 0.8) / 0.2, 0, 1) ** 0.5
        # sleek hair brushed back: faint grooves running front to back
        groove = 0.5 + 0.5 * np.cos(np.arctan2(np.sin(LA) * np.sin(LO), np.cos(LA)) * 60)
        t = hair * (4 + 0.8 * groove) + ball
        return t, np.where(ball > 3, 0.7 + 0.3 * (0.5 + 0.5 * ring), 0.6 + 0.25 * groove)

    def cornrows(LA, LO, hair):
        # rows run from the forehead to the nape: ridges across the head's width
        x = np.sin(LA) * np.sin(LO); y = np.cos(LA); z = np.sin(LA) * np.cos(LO)
        psi = np.arctan2(x, y + 0.35)  # angle across the rows
        along = np.arctan2(-z, y)
        rows = 0.5 + 0.5 * np.cos(psi * 11)
        plait = 0.5 + 0.5 * np.cos(along * 70 + psi * 3)
        ridge = rows ** 0.7
        t = hair * (2.5 + 5.5 * ridge * (0.85 + 0.15 * plait))
        return t, 0.45 + 0.5 * ridge * (0.8 + 0.2 * plait)

    add('cornrows', 'Cornrows', 96, 220, cornrows, 0.6)
    add('afro', 'Afro', 48, 96, afro, 1.0, (0.35, 0.85))
    add('puff', 'Puff', 64, 128, puff, 1.0)
    add('bun', 'Sleek bun', 64, 160, bun, 1.0)
    return dict(frame=fr, styles=styles)
