#!/usr/bin/env python3
"""Convert a 3DGS .ply capture into the hero's .splat file.

    python3 tools/ply_to_splat.py capture.ply data/ayush.splat --voxel 0.004

The hero treats the capture as a portrait: front facing +z, y up, about
--height world units tall, centred where the old photo portrait sat, so
framing() in js/splats.js works unchanged. The output is the standard
32-byte .splat record (position f32x3, scale f32x3, rgba u8x4, rotation
u8x4 as w,x,y,z), already in world units.

--voxel merges every gaussian inside a voxel of that size into one,
moment-matched (mean, covariance, colour, coverage). A trained capture has
far more gaussians than the hero has pixels; merging at about two screen
pixels keeps the look and cuts the download several times over.
"""
import argparse
import sys

import numpy as np

C0 = 0.28209479177387814  # SH band-0 constant


def read_ply(path):
    raw = open(path, 'rb').read()
    end = raw.index(b'end_header\n') + len(b'end_header\n')
    header = raw[:end].decode('ascii').splitlines()
    if 'format binary_little_endian 1.0' not in header:
        sys.exit('expected a binary little-endian PLY')
    count, props, in_vertex = 0, [], False
    for line in header:
        p = line.split()
        if p[:2] == ['element', 'vertex']:
            count, in_vertex = int(p[2]), True
        elif p[:1] == ['element']:
            in_vertex = False
        elif p[:1] == ['property'] and in_vertex:
            if p[1] != 'float':
                sys.exit('unsupported property type: ' + line)
            props.append(p[2])
    a = np.frombuffer(raw, dtype='<f4', offset=end, count=count * len(props))
    a = a.reshape(count, len(props)).astype(np.float64)
    return {name: a[:, i] for i, name in enumerate(props)}


def quat_to_mat(q):
    q = q / np.linalg.norm(q, axis=1, keepdims=True)
    w, x, y, z = q.T
    return np.stack([
        np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], -1),
        np.stack([2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], -1),
        np.stack([2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], -1),
    ], 1)


def mat_to_quat(R):
    # Shepperd's method, vectorised; R must be a proper rotation
    t = np.trace(R, axis1=1, axis2=2)
    q = np.empty((len(R), 4))
    cases = np.stack([t, R[:, 0, 0], R[:, 1, 1], R[:, 2, 2]], 1).argmax(1)
    for c in range(4):
        m = cases == c
        r = R[m]
        if c == 0:
            s = np.sqrt(1 + t[m]) * 2
            q[m] = np.stack([s / 4, (r[:, 2, 1] - r[:, 1, 2]) / s,
                             (r[:, 0, 2] - r[:, 2, 0]) / s, (r[:, 1, 0] - r[:, 0, 1]) / s], 1)
        else:
            i = c - 1
            j, k = (i + 1) % 3, (i + 2) % 3
            s = np.sqrt(1 + r[:, i, i] - r[:, j, j] - r[:, k, k]) * 2
            v = np.empty((m.sum(), 4))
            v[:, 0] = (r[:, k, j] - r[:, j, k]) / s
            v[:, 1 + i] = s / 4
            v[:, 1 + j] = (r[:, j, i] + r[:, i, j]) / s
            v[:, 1 + k] = (r[:, k, i] + r[:, i, k]) / s
            q[m] = v
    q *= np.where(q[:, :1] < 0, -1, 1)
    return q / np.linalg.norm(q, axis=1, keepdims=True)


def merge(pos, cov, rgb, alpha, voxel):
    key = np.floor((pos - pos.min(0)) / voxel).astype(np.int64)
    dims = key.max(0) + 1
    flat = (key[:, 0] * dims[1] + key[:, 1]) * dims[2] + key[:, 2]
    _, inv = np.unique(flat, return_inverse=True)
    n = inv.max() + 1

    ev = np.linalg.eigvalsh(cov).clip(1e-14)
    area = np.sqrt(ev[:, 0] * ev[:, 1] + ev[:, 1] * ev[:, 2] + ev[:, 0] * ev[:, 2])
    w = alpha * area

    def wsum(x):
        x = x.reshape(len(w), -1)
        return np.stack([np.bincount(inv, w * x[:, c], n) for c in range(x.shape[1])], 1)

    W = np.bincount(inv, w, n)
    mu = wsum(pos) / W[:, None]
    second = cov + pos[:, :, None] * pos[:, None, :]
    S = wsum(second).reshape(n, 3, 3) / W[:, None, None] - mu[:, :, None] * mu[:, None, :]
    col = wsum(rgb) / W[:, None]

    mev = np.linalg.eigvalsh(S).clip(1e-14)
    marea = np.sqrt(mev[:, 0] * mev[:, 1] + mev[:, 1] * mev[:, 2] + mev[:, 0] * mev[:, 2])
    amax = np.zeros(n)
    np.maximum.at(amax, inv, alpha)
    a = np.minimum(np.bincount(inv, alpha * area, n) / marea, amax)
    return mu, S, col, a


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--voxel', type=float, default=0, help='merge size, world units (0 = keep all)')
    ap.add_argument('--height', type=float, default=1.6, help='world height of the figure')
    ap.add_argument('--center', type=float, nargs=2, default=[0.095, -0.012], help='x y of the figure centre')
    ap.add_argument('--min-alpha', type=float, default=0.02)
    args = ap.parse_args()

    v = read_ply(args.src)
    pos = np.stack([v['x'], v['y'], v['z']], 1)
    alpha = 1 / (1 + np.exp(-v['opacity']))
    rgb = (0.5 + C0 * np.stack([v['f_dc_0'], v['f_dc_1'], v['f_dc_2']], 1)).clip(0, 1)
    scale = np.exp(np.stack([v['scale_0'], v['scale_1'], v['scale_2']], 1))
    quat = np.stack([v['rot_0'], v['rot_1'], v['rot_2'], v['rot_3']], 1)
    keep = alpha >= args.min_alpha
    pos, alpha, rgb, scale, quat = pos[keep], alpha[keep], rgb[keep], scale[keep], quat[keep]
    print(f'read {len(keep)} gaussians, kept {keep.sum()} above alpha {args.min_alpha}')

    # normalise: robust bounds so a few stray gaussians do not set the size
    lo, hi = np.percentile(pos, 0.5, 0), np.percentile(pos, 99.5, 0)
    k = args.height / (hi[1] - lo[1])
    centre = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, np.median(pos[:, 2])])
    pos = (pos - centre) * k + np.array([args.center[0], args.center[1], 0])
    scale = scale * k

    R = quat_to_mat(quat)
    cov = np.einsum('nij,nj,nkj->nik', R, scale ** 2, R)

    if args.voxel > 0:
        pos, cov, rgb, alpha = merge(pos, cov, rgb, alpha, args.voxel)
        print(f'merged to {len(pos)} at voxel {args.voxel}')

    ev, vec = np.linalg.eigh(cov)
    ev = ev.clip(1e-14)
    vec[np.linalg.det(vec) < 0, :, 0] *= -1          # proper rotation
    q = mat_to_quat(vec)
    s = np.sqrt(ev)

    out = np.zeros(len(pos), dtype=[('p', '<f4', 3), ('s', '<f4', 3), ('c', 'u1', 4), ('r', 'u1', 4)])
    out['p'] = pos
    out['s'] = s
    out['c'][:, :3] = (rgb * 255 + 0.5).clip(0, 255)
    out['c'][:, 3] = (alpha * 255 + 0.5).clip(0, 255)
    out['r'] = (q * 128 + 128).round().clip(0, 255)
    # biggest, most opaque first: a partial download still reads as the figure
    imp = alpha * s.prod(1) ** (1 / 3)
    out = out[np.argsort(-imp)]
    out.tofile(args.dst)
    b = pos.min(0), pos.max(0)
    print(f'wrote {len(out)} gaussians, {out.nbytes / 1e6:.1f} MB -> {args.dst}')
    print('bounds', np.round(b[0], 3), np.round(b[1], 3))


if __name__ == '__main__':
    main()
