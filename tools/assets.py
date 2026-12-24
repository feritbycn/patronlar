"""Tekil PNG'lerden arayüz varlıkları üretir: hücre çizgisini kırpar, lacivert zemini kenardan başlayarak saydamlaştırır, WebP yazar.
Kullanım: python3 tools/assets.py <Tekil_PNG klasörü> <çıktı klasörü>"""
import sys, os, glob, cv2, numpy as np
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
SETS = {'01_isletme_bina': ('b', 256, True), '03_personel': ('s', 160, False), '04_modern_ikon': ('i', 128, True), '05_odul_rozet': ('r', 144, True), '06_prestij_mulk': ('m', 0, True)}
for folder, (pre, size, cut) in SETS.items():
    if not size: continue
    for f in sorted(glob.glob(f'{src}/{folder}/*.png')):
        im = cv2.imread(f); h, w = im.shape[:2]; m = 7
        im = im[m:h-m, m:w-m]; h, w = im.shape[:2]
        if cut:
            pad = cv2.copyMakeBorder(im, 1, 1, 1, 1, cv2.BORDER_REPLICATE)
            mask = np.zeros((h+4, w+4), np.uint8)
            for x, y in [(0,0),(w+1,0),(0,h+1),(w+1,h+1),(w//2,0),(0,h//2),(w+1,h//2),(w//2,h+1)]:
                if mask[y+1, x+1] == 0 and int(pad[y,x].max()) < 60:
                    cv2.floodFill(pad, mask, (x,y), 0, (3,3,3), (3,3,3), 4 | cv2.FLOODFILL_MASK_ONLY | (255 << 8))
            bg = mask[2:-2, 2:-2]
            bg = cv2.morphologyEx(bg, cv2.MORPH_OPEN, np.ones((3,3),np.uint8))
            alpha = cv2.GaussianBlur(cv2.erode(255-bg, np.ones((3,3),np.uint8)), (0,0), 0.9)
            im = cv2.merge([*cv2.split(im), alpha])
            # saydam piksellerin rengi yarı saydam kenara sızmasın
        s = size / max(h, w)
        im = cv2.resize(im, (round(w*s), round(h*s)), interpolation=cv2.INTER_AREA)
        cv2.imwrite(f"{out}/{pre}{os.path.basename(f)[:2]}.webp", im, [cv2.IMWRITE_WEBP_QUALITY, 86])
