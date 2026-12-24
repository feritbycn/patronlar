"""Sahne görsellerini üretir: python build.py ÇIKTI [kisi|esya|oda ...]. Gereken: bpy, pillow, numpy.
Her atlas iki boyda yazılır: ad.webp (yüksek) ve ad-s.webp (yarı boy). Konumlar atlas.json içindedir."""
import sys, os, json, math, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; from people import *; from furniture import *; import kit
from PIL import Image
import numpy as np
OUT = sys.argv[1]; WHAT = sys.argv[2:] or ['kisi', 'esya', 'oda']; os.makedirs(OUT, exist_ok=True); TMP = os.environ.get('TMPDIR', '/tmp') + '/kare.png'
META = OUT + '/atlas.json'; meta = json.load(open(META)) if os.path.exists(META) else {'olcek': S, 'atlas': {}, 'oda': {}}
KX, KY, KZ = S * math.sqrt(.5), S * math.sqrt(.5) / 2, S * math.cos(math.radians(30))

def sheet(name, items, cw, ch, up, cols, samples):
    """items: (ad, kurucu). Hepsi tek karede ızgaraya dizilir, sonra kırpılıp paketlenir. up: ayak noktasının altında kalan pay."""
    sc = reset(samples); clear_mats(); catcher(400); rows = math.ceil(len(items) / cols); W, H = cw * cols, ch * rows
    for i, (_, make) in enumerate(items):
        u = (i % cols + .5) * cw - W / 2; v = (i // cols + 1) * ch - up - H / 2 # ayak noktası, kare ortasına göre
        d = u / KX; q = v / KY; o = make(); o.location.x += (q - d) / 2; o.location.y += (q + d) / 2
    frame(sc, 0, 0, 0, W, H); shot(TMP); im = Image.open(TMP).convert('RGBA'); im = clean(im); cut = []
    for i, (n, _) in enumerate(items):
        x, y = (i % cols) * cw, (i // cols) * ch; c = im.crop((x, y, x + cw, y + ch)); bb = c.getbbox() or (0, 0, 2, 2); bb = (bb[0] // 2 * 2, bb[1] // 2 * 2, min(cw, (bb[2] + 1) // 2 * 2), min(ch, (bb[3] + 1) // 2 * 2))
        if bb[0] == 0 or bb[1] == 0 or bb[2] == cw or bb[3] == ch: print('TAŞMA', name, n, bb)
        cut.append((n, c.crop(bb), cw // 2 - bb[0], ch - up - bb[1]))
    cut.sort(key=lambda c: -c[1].height); area = sum((c[1].width + 4) * (c[1].height + 4) for c in cut); TW = max(max(c[1].width for c in cut) + 4, min(2048, int(math.sqrt(area) * 1.1) // 2 * 2)); x = y = h = 0; pos = {}
    for n, c, ox, oy in cut:
        if x + c.width + 4 > TW: x = 0; y += h; h = 0
        pos[n] = [x + 2, y + 2, c.width, c.height, ox, oy]; x += c.width + 4; h = max(h, c.height + 4)
    at = Image.new('RGBA', (TW, y + h)); [at.paste(c, tuple(pos[n][:2])) for n, c, _, _ in cut]; save(at, name); meta['atlas'][name] = pos
def clean(im):
    """Yaygın gökyüzü gölgesini atar, yalnız belirgin gölge kalır."""
    a = np.array(im); v = np.clip((a[..., 3].astype(np.float32) - 48) * (255 / 207), 0, 255); a[..., 3] = v; a[v < 4] = 0; return Image.fromarray(a)
def save(im, name):
    w, h = (im.width + 1) // 2 * 2, (im.height + 1) // 2 * 2; f = Image.new('RGBA', (w, h)); f.paste(im, (0, 0))
    f.save(f'{OUT}/{name}.webp', quality=84, method=6, alpha_quality=90); f.resize((w // 2, h // 2), Image.BOX).save(f'{OUT}/{name}-s.webp', quality=82, method=6, alpha_quality=88)
def done(t, n): json.dump(meta, open(META, 'w'), separators=(',', ':')); print(n, round(time.time() - t, 1), 'sn', os.path.getsize(f'{OUT}/{n}.webp') // 1024, 'KB', flush=True)

TRAY = ('firinci', 'barista', 'asci')
def moves(k):
    A = lambda a, n, it=None, tag=None: [(tag or a, a, i / n, it, i) for i in range(n)]
    if k[0] == 'c' and k[1:].isdigit(): return A('yuru', 8) + A('yuru', 8, 'torba', 'torba') + A('dur', 1) + A('uzan', 1) + [('otur', 'otur', .1, None, 0), ('otur', 'otur', .6, None, 1)]
    if k == 'patron': return A('yuru', 8) + A('tasi', 8, 'koli') + A('dur', 1) + A('calis', 4) + A('uzan', 1) + A('paspas', 4, 'paspas')
    if k == 'kasa': return A('yuru', 8) + A('dur', 1) + A('calis', 4)
    if k == 'temizlik': return A('yuru', 8) + A('dur', 1) + A('paspas', 4, 'paspas')
    if k == 'mudur': return A('yuru', 8, 'dosya') + A('dur', 1, 'dosya')
    if k == 'teslimat': return A('yuru', 8) + A('tasi', 8, 'koli')
    if k == 'satinalma': return A('yuru', 8) + A('dur', 1, 'tablet') + A('tasi', 8, 'koli')
    return A('yuru', 8) + A('tasi', 8, 'tepsi' if k in TRAY else 'koli') + A('dur', 1) + A('calis', 4) + A('uzan', 1)
def person(k, a, t, it, back):
    def f():
        p = Person(k); p.pose(a, t)
        if it: p.item(it, 1)
        g = joint(0, 0, 0); p.root.parent = g; g.rotation_euler.z = math.pi if back else 0; return g
    return f
def furn(f, *a): return lambda: f(*a)
if 'kisi' in WHAT:
    for k in LOOKS:
        if os.path.exists(f'{OUT}/k-{k}.webp') and 'k-' + k in meta['atlas']: continue # var olanı atla; yenilemek için dosyayı sil
        t = time.time(); sheet('k-' + k, [(f"{tag}{'a' if b else 'o'}{i}", person(k, a, q, it, b)) for tag, a, q, it, i in moves(k) for b in (0, 1)], 216, 300, 56, 10, 18); done(t, 'k-' + k)
if 'esya' in WHAT:
    t = time.time(); sheet('e-ortak', [(f'depo{l}', furn(depot, l)) for l in range(5)] + [('bitki', furn(plant)), ('dolap', furn(cooler)), ('stant', furn(promo)), ('koni', furn(cone)), ('koliler', furn(boxes))] + [(f'kir{i}', furn(dirt, i)) for i in range(3)], 400, 470, 160, 5, 20); done(t, 'e-ortak')
    for s, P in (('market', ('gida', 'icecek', 'atistirma')), ('firin', ('ekmek', 'corek', 'pasta')), ('kafe', ('kahve', 'tatli', 'sandvic')), ('fastfood', ('burger', 'durum', 'patates'))):
        t = time.time(); I = [(f'raf-{p}-{l}', furn(shelf, s, p, l)) for p in (*P, 'diger') for l in range(5)] + [('kasa', furn(register, s))]
        if s == 'firin': I += [('makine0', furn(oven)), ('makine1', furn(bench))]
        if s == 'kafe': I += [('makine0', furn(coffee))]
        if s == 'fastfood': I += [('makine0', furn(grill))]
        if s in ('kafe', 'fastfood'):
            def ch(b): return lambda: (lambda g: (setattr(g.rotation_euler, 'z', math.pi if b else 0), g)[1])(chair(s))
            I += [('masa', furn(table, s)), ('sandalyeo', ch(0)), ('sandalyea', ch(1))]
        sheet('e-' + s, I, 330, 440, 130, 6, 20); done(t, 'e-' + s)
if 'oda' in WHAT:
    for s in ROOM:
        for n in range(6, 12):
            if os.path.exists(f'{OUT}/o-{s}{n}.webp') and f'{s}{n}' in meta['oda']: continue
            t = time.time(); sc = reset(16); clear_mats(); room(s, n); x0, x1, y0, y1 = -(n + 1.4) * KX, (n + 1.4) * KX, -3.0 * KZ, (2 * n + 3.4) * KY
            W, H = math.ceil((x1 - x0) / 2) * 2, math.ceil((y1 - y0) / 2) * 2; q = (y0 + y1) / 2 / KY / 2; frame(sc, q, q, 0, W, H); shot(TMP); im = Image.open(TMP).convert('RGBA'); im = clean(im); bb = im.getbbox(); bb = (bb[0] // 2 * 2, bb[1] // 2 * 2, bb[2], bb[3]); name = f'o-{s}{n}'; c = im.crop(bb); save(c, name)
            meta['oda'][f'{s}{n}'] = [c.width, c.height, W // 2 - bb[0], round(-y0) - bb[1]]; done(t, name)
if 'portre' in WHAT: # temizlik görevlisi kartı
    sc = reset(64); clear_mats(); g = person('temizlik', 'dur', 0, None, 0)(); g.rotation_euler.z = .55; box(-3, -3, 1, 9, .1, 9, mat('#10233a', .9), 0, None, (0, 0, -math.pi / 4)); frame(sc, 0, 0, 1.3, 128, 128, 3); shot(TMP); Image.open(TMP).convert('RGB').save(OUT + '/s17.webp', quality=88)
print('BİTTİ')
