"""Şirket logolarını hazırlar: saydam boşluğu kırpar, kareye ortalar, 224 px WebP yazar.
Kullanım: python3 -I tools/logos.py <PNG klasörü> <çıktı klasörü>"""
import sys, glob, cv2, numpy as np
src, out = sys.argv[1], sys.argv[2]
for i, f in enumerate(sorted(glob.glob(f'{src}/logo_*.png')), 1):
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED)
    ys, xs = np.where(im[..., 3] > 16)
    im = im[ys.min():ys.max()+1, xs.min():xs.max()+1]
    h, w = im.shape[:2]; n = int(max(h, w) * 1.04)
    sq = np.zeros((n, n, 4), np.uint8); y, x = (n-h)//2, (n-w)//2
    sq[y:y+h, x:x+w] = im
    a = sq[..., 3:].astype(np.float32) / 255  # önçarpım: kenarda renk sızmasın
    pm = cv2.resize(np.dstack([sq[..., :3] * a, a]).astype(np.float32), (224, 224), interpolation=cv2.INTER_AREA)
    rgb = pm[..., :3] / np.maximum(pm[..., 3:], 1e-4)
    cv2.imwrite(f'{out}/l{i:02d}.webp', np.dstack([rgb.clip(0, 255), pm[..., 3:] * 255]).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90])
