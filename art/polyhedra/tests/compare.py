"""Compares two folders of renders from tests/shots.mjs, picture by picture.

    python3 tests/compare.py BEFORE_DIR AFTER_DIR [--sheet diff.png]

Prints, per picture, the largest difference of a channel (0-255), the mean, and how many pixels
differ by more than 8. Needs numpy and Pillow. --sheet writes before | after | difference x4 for
the pictures that differ.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    a_dir, b_dir = Path(argv[0]), Path(argv[1])
    sheet = argv[argv.index('--sheet') + 1] if '--sheet' in argv else None
    rows, worst = [], 0
    for a in sorted(a_dir.glob('*.png')):
        b = b_dir / a.name
        if not b.exists():
            print(f'{a.stem:14s} missing')
            continue
        A = np.asarray(Image.open(a).convert('RGBA'), dtype=np.int16)
        B = np.asarray(Image.open(b).convert('RGBA'), dtype=np.int16)
        if A.shape != B.shape:
            print(f'{a.stem:14s} sizes differ {A.shape} {B.shape}')
            continue
        d = np.abs(A - B)
        big = int((d.max(axis=2) > 8).sum())
        worst = max(worst, big)
        print(f'{a.stem:14s} max {d.max():3d}  mean {d.mean():6.3f}  px>8 {big}')
        if big and sheet:
            rows.append(np.concatenate([A, B, np.clip(np.dstack([d[..., :3] * 4, np.full(d.shape[:2], 255)]), 0, 255)], axis=1))
    if sheet and rows:
        w = max(r.shape[1] for r in rows)
        Image.fromarray(np.concatenate([np.pad(r, ((0, 0), (0, w - r.shape[1]), (0, 0))) for r in rows]).astype(np.uint8)).save(sheet)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
