"""Mobilya, ürün ve mekân modelleri. Birim metre; +x ekranda sol-aşağı, +y sağ-aşağı."""
import math, random
from kit import *
NAVY, GOLD, WOOD, STEEL, CREAM = '#17304d', '#d9a93c', '#a8703e', '#aab4be', '#efe6d4'
ACC = {'market': '#1f7a4d', 'firin': '#b5713a', 'kafe': '#5b7f63', 'fastfood': '#c23b32'}

def goods(kind, x, y, z, i, p):
    """Rafta tek ürün; (x,y,z) alt orta nokta."""
    r = random.Random(kind + str(i)); pick = lambda *a: mat(a[r.randrange(len(a))], .4)
    if kind == 'gida':
        if i % 3 == 0: cyl(x, y, z + .11, .07, .07, .2, pick('#d8524a', '#3f8f5b', '#e0a030'), p, bev=.01); cyl(x, y, z + .215, .068, .068, .02, mat('#d5dbe0', .25, .8), p, bev=0)
        else: box(x, y, z + .14, .15, .1, .27, pick('#e2b13c', '#3f6fb0', '#c94f43', '#4f9a68', '#efe6d4'), .012, p); box(x, y + .051, z + .15, .1, .004, .1, mat('#ffffff', .6), .001, p)
    elif kind == 'icecek':
        c = pick('#d8433c', '#2f9e5f', '#f0922b', '#3f8fd6'); cyl(x, y, z + .11, .055, .055, .21, c, p, bev=.02); cyl(x, y, z + .245, .05, .02, .07, c, p, bev=.004); cyl(x, y, z + .295, .024, .024, .035, mat('#ffffff', .4), p, bev=.004); cyl(x, y, z + .12, .057, .057, .07, mat('#f7f3e8', .5), p, bev=0)
    elif kind == 'atistirma': box(x, y, z + .13, .17, .08, .25, pick('#f0b429', '#e2553d', '#7a4fb0', '#2fa58f'), .038, p); box(x, y + .041, z + .14, .1, .006, .09, mat('#fff4d6', .5), .003, p)
    elif kind == 'ekmek': ball(x, y, z + .075, .2, .34, .16, pick('#c9853f', '#d79a52', '#b9722f'), p); [box(x, y + d, z + .15, .1, .022, .012, mat('#f0cf96', .8), .005, p, rot=(0, 0, .5)) for d in (-.07, 0, .07)]
    elif kind == 'corek':
        for q in range(9): a = q * math.tau / 9; ball(x + math.cos(a) * .075, y + math.sin(a) * .075, z + .045, .075, .075, .07, pick('#c67a35', '#cf8a42'), p, sub=2)
        ball(x + .03, y + .07, z + .083, .02, .02, .015, mat('#fbeccb', .8), p, sub=1)
    elif kind == 'pasta': c = pick('#f3b7c6', '#fff3df', '#7b4a2e'); cyl(x, y, z + .075, .12, .12, .13, c, p, bev=.02); cyl(x, y, z + .02, .15, .15, .02, mat('#ffffff', .3), p, bev=.004); [ball(x + math.cos(a) * .08, y + math.sin(a) * .08, z + .155, .05, .05, .05, mat('#c8283c', .3), p, sub=2) for a in (0, 1.57, 3.14, 4.71)]
    elif kind == 'kahve': cyl(x, y, z + .1, .055, .078, .19, mat('#f6f1e6', .5), p, bev=.006); cyl(x, y, z + .1, .067, .076, .08, mat('#7a4a2a', .7), p, bev=0); cyl(x, y, z + .205, .084, .08, .03, mat('#2b2b30', .4), p, bev=.006)
    elif kind == 'tatli': cyl(x, y, z + .05, .065, .085, .1, pick('#8a5533', '#c97b96', '#5f8f6b'), p, bev=.006); ball(x, y, z + .13, .17, .17, .12, pick('#fbe3e8', '#fff3df', '#6b3f28'), p); ball(x, y, z + .2, .05, .05, .05, mat('#c8283c', .3), p, sub=2)
    elif kind == 'sandvic': box(x, y, z + .045, .2, .13, .05, mat('#e0ab63', .7), .02, p); box(x, y, z + .08, .22, .15, .02, mat('#63a84d', .6), .008, p); box(x, y, z + .1, .2, .14, .025, mat('#e9c24c', .5), .008, p); box(x, y, z + .14, .2, .13, .06, mat('#d79a52', .7), .025, p)
    elif kind == 'burger': cyl(x, y, z + .035, .1, .1, .06, mat('#d8953f', .6), p, bev=.02); cyl(x, y, z + .075, .115, .115, .025, mat('#5fae48', .6), p, bev=.01); cyl(x, y, z + .1, .105, .105, .04, mat('#6b3a22', .7), p, bev=.012); ball(x, y, z + .14, .22, .22, .15, mat('#dc9a45', .5), p)
    elif kind == 'durum': cyl(x, y, z + .11, .055, .07, .22, mat('#f4f0e6', .7), p, bev=.01); cyl(x, y, z + .235, .06, .055, .05, mat('#e3b877', .7), p, bev=.01); ball(x, y, z + .265, .08, .08, .04, mat('#6bb04a', .6), p, sub=2)
    elif kind == 'patates':
        box(x, y, z + .08, .13, .09, .16, mat('#d0362e', .5), .012, p)
        for q in range(6): box(x - .045 + (q % 3) * .045, y - .018 + (q // 3) * .036, z + .2, .024, .024, .13, mat('#f4c74a', .6), .004, p, rot=(r.uniform(-.15, .15), r.uniform(-.2, .2), 0))
    else: box(x, y, z + .12, .17, .13, .22, pick('#3f6fb0', '#e2b13c', '#c94f43', '#4f9a68'), .015, p)

def shelf(sector, kind, lvl):
    """Market reyonu 2.0 m, diğer sektörlerde vitrin 1.3 m; ürünler +y yüzünde. lvl 0..4 doluluk."""
    g = joint(0, 0, 0); r = random.Random(kind)
    if sector == 'market':
        fr = mat(NAVY, .4); sh = mat('#e9edf0', .4); box(0, -.27, .82, 2, .08, 1.64, fr, .02, g); box(0, 0, .1, 2, .64, .2, fr, .02, g); box(0, -.05, 1.64, 2, .52, .05, mat(GOLD, .3, .6), .015, g)
        for x in (-.98, .98): box(x, -.02, .82, .05, .58, 1.6, fr, .015, g)
        lv = [(.2, .05), (.66, 0), (1.12, -.04)]
        for z, y in lv[1:]: box(0, y, z - .02, 1.92, .5, .035, sh, .008, g); box(0, y + .25, z - .02, 1.92, .012, .05, mat(GOLD, .4), .003, g)
        cells = [(x * .235 - .82, y + (.12 if c == 0 else -.08), z) for z, y in lv for x in range(8) for c in (0, 1)]
    else:
        W = 1.3; wood = mat({'firin': '#a9713f', 'kafe': '#6d4b33', 'fastfood': '#2b3340'}[sector], .55); box(0, 0, .4, W, .66, .8, wood, .03, g); box(0, .335, .4, W - .2, .012, .56, mat(ACC[sector], .5), .02, g); box(0, 0, .82, W + .04, .72, .05, mat(CREAM if sector != 'fastfood' else '#d5dbe0', .3), .02, g)
        box(0, -.3, 1.12, W, .04, .56, wood, .01, g)
        for x in (-W / 2 + .02, W / 2 - .02): box(x, -.02, 1.12, .03, .56, .56, mat('#cfe6f2', .05, 0, 0, .35), .005, g)
        box(0, 0, 1.41, W, .66, .04, mat(GOLD, .3, .6), .012, g); box(0, -.05, 1.12, W - .06, .4, .025, mat('#e8eef2', .2, 0, 0, .8), .005, g)
        w = .3 if kind in ('ekmek', 'pasta') else .24; n = int((W - .1) / w); cells = [(x * w - (n - 1) * w / 2, y, z) for z, ys in ((.845, (.18, -.08)), (1.135, (-.03,))) for x in range(n) for y in ys]
    order = sorted(range(len(cells)), key=lambda i: (cells[i][2], r.random())); show = order[:round(len(cells) * [0, .22, .5, .78, 1][lvl])]
    for i in show: goods(kind, *cells[i], i, g)
    return g

def register(sector):
    """Kasiyer -x tarafında, müşteri +x tarafında durur. 0.75 x 1.25 m."""
    g = joint(0, 0, 0); box(0, 0, .44, .62, 1.2, .88, mat(NAVY, .4), .04, g); box(.316, 0, .46, .012, 1.0, .5, mat(ACC[sector], .5), .02, g); box(.325, 0, .74, .012, 1.02, .03, mat(GOLD, .3, .6), .004, g); box(0, 0, .9, .74, 1.3, .06, mat('#efe9dd' if sector != 'fastfood' else '#d5dbe0', .3), .02, g)
    box(-.12, .28, 1.0, .3, .34, .14, mat('#20262e', .4), .03, g); box(-.1, .28, 1.2, .05, .34, .26, mat('#20262e', .4), .02, g, rot=(0, .25, 0)); box(-.135, .28, 1.205, .012, .28, .2, mat('#7fd0ee', .3, emit=.8), .008, g, rot=(0, .25, 0)); box(-.066, .28, 1.2, .012, .24, .1, mat('#ffd98a', .3, emit=.5), .006, g, rot=(0, .25, 0))
    box(.14, .3, .96, .13, .09, .07, mat('#39424d', .4), .015, g, rot=(0, .3, 0)); box(0, -.3, .945, .4, .5, .02, mat('#3a4450', .6), .006, g); return g
def depot(lvl):
    """0.8 x 2.0 m depo rafı, x=0 duvarına yaslı, kutular +x yüzünde."""
    g = joint(0, 0, 0); r = random.Random(4); m = mat('#c4692e', .4); p = mat('#2f4a68', .4)
    for y in (-.97, .97):
        for x in (-.33, .33): box(x, y, 1, .06, .06, 2, p, .01, g)
    cells = []
    for z in (.12, .75, 1.38):
        for x in (-.3, .3): box(x, 0, z, .05, 1.94, .07, m, .01, g)
        box(0, 0, z + .03, .66, 1.9, .03, mat('#8d99a5', .5), .005, g); cells += [(0, y, z + .045) for y in (-.62, 0, .62)]
    for i in range(round(9 * lvl / 4)):
        x, y, z = cells[i]; h = r.uniform(.36, .46); c = mat(['#c18a52', '#b67c45', '#cc9a63'][i % 3], .8); box(x, y, z + h / 2, .52, .52, h, c, .015, g); box(x, y, z + h + .001, .53, .08, .008, mat('#e6cf9f', .6), .002, g); box(x + .262, y, z + h / 2, .006, .08, h, mat('#e6cf9f', .6), .001, g); box(x + .264, y - .15, z + h * .35, .006, .12, .1, mat('#ffffff', .6), .001, g)
    return g
def oven():
    g = joint(0, 0, 0); box(0, 0, .95, 1.5, .8, 1.9, mat('#b9583c', .8), .04, g); r = random.Random(1)
    for z in range(9):
        for x in range(5): box(-.6 + x * .3 + (.15 if z % 2 else 0) * (1 if x < 4 else 0), .402, .12 + z * .2, .27, .02, .17, mat(['#c5664a', '#b1523a', '#cf7656'][r.randrange(3)], .85), .01, g)
    box(0, .41, .95, 1.0, .06, .62, mat('#2a2320', .7), .06, g); box(0, .43, .93, .86, .05, .46, mat('#ff9a3c', .5, emit=2.4), .05, g); box(0, .47, 1.29, 1.1, .1, .08, mat(GOLD, .3, .6), .02, g); box(0, .44, .56, 1.1, .16, .06, mat(STEEL, .3, .8), .015, g)
    for x in (-.22, .06, .3): ball(x, .45, .78, .2, .1, .11, mat('#d79a52', .7), g)
    cyl(0, 0, 2.05, .2, .16, .35, mat('#8f8f94', .3, .8), g); return g
def bench():
    """Hamur tezgâhı ve mikser."""
    g = joint(0, 0, 0); box(0, 0, .8, 1.5, .7, .08, mat('#d8b07a', .6), .02, g); [box(x, y, .38, .08, .08, .76, mat('#8c5d36', .6), .01, g) for x in (-.66, .66) for y in (-.26, .26)]; box(0, 0, .25, 1.36, .56, .04, mat('#8c5d36', .6), .01, g)
    ball(-.1, .05, .88, .34, .28, .14, mat('#f4e6c8', .8), g); ball(.2, -.1, .87, .18, .18, .1, mat('#f4e6c8', .8), g); cyl(-.1, .28, .87, .035, .035, .42, mat('#b57a45', .6), g, rot=(0, math.pi / 2, 0)); box(.52, -.05, 1.02, .16, .2, .36, mat('#c23b48', .35), .05, g); box(.4, -.05, 1.24, .42, .18, .14, mat('#c23b48', .35), .06, g); cyl(.3, -.05, .95, .1, .15, .2, mat('#d5dbe0', .2, .9), g)
    for x in (-.45, .05): cyl(x, 0, .42, .14, .16, .3, mat('#e9dfc8', .9), g, bev=.05)
    return g
def coffee():
    g = joint(0, 0, 0); box(0, 0, .44, 1.6, .7, .88, mat('#6d4b33', .55), .03, g); box(0, 0, .9, 1.66, .76, .05, mat('#efe9dd', .3), .015, g); box(-.25, -.05, 1.2, .8, .5, .5, mat('#c9d0d6', .2, .85), .06, g); box(-.25, .2, 1.32, .7, .04, .16, mat('#1c222a', .3), .02, g); box(-.25, .14, .97, .7, .2, .06, mat('#39424d', .4), .015, g)
    for x in (-.45, -.05): cyl(x, .2, 1.17, .045, .045, .08, mat('#1c222a', .4), g); cyl(x, .2, 1.02, .04, .055, .08, mat('#ffffff', .3), g, bev=.005)
    for i in range(3): cyl(-.45 + i * .2, -.05, 1.49, .045, .06, .08, mat('#ffffff', .3), g, bev=.005)
    cyl(.45, 0, 1.02, .1, .1, .2, mat('#2b2b30', .4), g); cyl(.45, 0, 1.24, .1, .14, .24, mat('#7a4a2a', .3, 0, 0, .85), g); ball(-.55, .22, 1.41, .04, .02, .04, mat('#ff5a3c', .3, emit=2), g); return g
def grill():
    g = joint(0, 0, 0); box(0, 0, .44, 1.7, .74, .88, mat(STEEL, .25, .8), .03, g); box(-.35, .02, .9, .86, .6, .05, mat('#23262b', .5), .015, g)
    for i in range(5): cyl(-.65 + (i % 3) * .28, -.1 + (i // 3) * .26, .94, .1, .1, .035, mat('#7a3f22', .7), g, bev=.01)
    box(.48, 0, .95, .56, .6, .1, mat('#8d99a5', .25, .8), .02, g); box(.48, 0, .99, .46, .5, .04, mat('#e8b43c', .3), .01, g)
    for i in range(10): box(.3 + (i % 5) * .09, -.12 + (i // 5) * .22, 1.02, .03, .14, .03, mat('#f4c74a', .6), .004, g, rot=(0, 0, i * .7))
    box(0, -.3, 1.75, 1.7, .5, .3, mat('#c23b32', .4), .06, g); box(0, -.3, 1.58, 1.76, .56, .06, mat(GOLD, .3, .6), .015, g); return g
def table(sector):
    g = joint(0, 0, 0); c = mat('#c98f55' if sector == 'kafe' else '#d0362e', .45); cyl(0, 0, .72, .4, .4, .05, c, g); cyl(0, 0, .755, .37, .37, .012, mat('#e6bd86' if sector == 'kafe' else '#f3f0ea', .4), g, bev=0); cyl(0, 0, .36, .045, .045, .7, mat('#2b3340', .4), g); cyl(0, 0, .03, .24, .2, .05, mat('#2b3340', .4), g); return g
def chair(sector):
    """Oturan +x yönüne bakar; sırtlık -x'te."""
    g = joint(0, 0, 0); c = mat('#5b7f63' if sector == 'kafe' else '#efc13f', .5); box(0, 0, .43, .4, .42, .07, c, .03, g); box(-.19, 0, .7, .06, .4, .46, c, .03, g); [box(x, y, .2, .045, .045, .4, mat('#6d4b33' if sector == 'kafe' else '#39424d', .5), .01, g) for x in (-.15, .15) for y in (-.15, .15)]; return g
def plant():
    g = joint(0, 0, 0); r = random.Random(2); box(0, 0, .2, .4, .4, .4, mat(NAVY, .4), .04, g); box(0, 0, .38, .43, .43, .05, mat(GOLD, .3, .6), .012, g)
    for i in range(22): a = i * 2.4; q = .06 + .012 * i; ball(math.cos(a) * q * .8, math.sin(a) * q * .8, .95 - i * .021 + r.uniform(-.03, .03), .2, .2, .17, mat(['#3f8f4f', '#4fa35c', '#2f7a45'][i % 3], .7), g, sub=2)
    return g
def promo(): # indirim standı: gelişim adımı süsü
    g = joint(0, 0, 0); box(0, 0, .3, .7, .7, .6, mat('#8c5d36', .6), .02, g); r = random.Random(7)
    for i in range(26): ball(r.uniform(-.24, .24), r.uniform(-.24, .24), .62 + r.uniform(0, .16), .15, .15, .15, mat(['#d8433c', '#f0922b', '#7bb23f'][i % 3], .35), g, sub=2)
    return g
def cooler():
    g = joint(0, 0, 0); box(0, 0, .95, .8, .66, 1.9, mat('#e9edf0', .35), .04, g); box(0, .33, 1.0, .68, .02, 1.5, mat('#a9dcf2', .1, emit=.35), .01, g); box(0, .31, 1.84, .72, .05, .1, mat(NAVY, .4), .01, g)
    for z in (.32, .7, 1.08, 1.46):
        for i in range(5): cyl(-.26 + i * .13, .36, z + .09, .042, .042, .2, mat(['#d8433c', '#2f9e5f', '#f0922b', '#3f8fd6', '#f3d04a'][(i + int(z * 10)) % 5], .35), g, bev=.01)
        box(0, .36, z - .025, .66, .08, .02, mat('#ffffff', .4), .004, g)
    return g
def dirt(k):
    g = joint(0, 0, 0); r = random.Random(k); c = mat(['#6d5136', '#7a6a52', '#5f6b74'][k], .9)
    for i in range(7): a = r.uniform(0, 6.28); q = r.uniform(0, .2); s = r.uniform(.08, .26); ball(math.cos(a) * q, math.sin(a) * q, .004, s, s * .8, .012, c, g, sub=2)
    for i in range(4): box(r.uniform(-.22, .22), r.uniform(-.22, .22), .02, .06, .05, .03, mat(['#f3f0ea', '#d8524a', '#e2b13c'][i % 3], .7), .01, g, rot=(r.random(), r.random(), r.random() * 3))
    return g
def cone():
    g = joint(0, 0, 0); box(0, 0, .02, .34, .34, .04, mat('#2b3340', .5), .01, g); cyl(0, 0, .28, .13, .03, .5, mat('#f07a26', .5), g); cyl(0, 0, .3, .1, .072, .1, mat('#ffffff', .5), g, bev=0); return g
def bag(): g = joint(0, 0, 0); box(0, 0, .13, .13, .2, .26, mat('#efe2c6', .8), .015, g); box(.066, 0, .13, .004, .1, .1, mat(GOLD, .5), .002, g); ball(0, .04, .28, .08, .08, .1, mat('#4f9a5a', .7), g, sub=2); return g
def boxes():
    g = joint(0, 0, 0)
    for x, y, z, k in ((0, 0, 0, .5), (.05, .5, 0, .42), (0, .1, .5, .38)): box(x, y, z + k / 2, k, k, k, mat('#c18a52', .8), .015, g); box(x, y, z + k, k + .005, .07, .008, mat('#e6cf9f', .6), .002, g)
    return g

def board():
    """Duvar panosu, x=0 duvarına asılır; yüzü +x. İçerik istemcide çizilir."""
    g = joint(0, 0, 0); box(.03, 0, 0, .06, 1.7, .86, mat(GOLD, .3, .6), .02, g); box(.065, 0, 0, .012, 1.56, .72, mat('#10233a', .5), .004, g); return g

ROOM = {'market': ('#dfe5ea', '#cfd8e0', '#22456a', '#efe6d4'), 'firin': ('#c98f58', '#b97f4a', '#8a4f33', '#f3e3c8'), 'kafe': ('#a87448', '#98683e', '#2f5548', '#e9dcc4'), 'fastfood': ('#f2f0ec', '#c9443a', '#2b3340', '#f4ead8')}
def room(sector, n):
    """n x n metre salon: iki arka duvar, önde alçak kenar, dışarıda kaldırım. Kapı x=n kenarında."""
    a, b, wall, up = ROOM[sector]; g = joint(0, 0, 0); H = 2.5; o = 1.0
    box(n / 2 + o / 2 - .1, n / 2 + o / 2 - .1, -.19, n + o + .6, n + o + .6, .2, mat('#6f7a86', .8), .05, g)
    wood = sector in ('firin', 'kafe')
    if wood:
        for i in range(n * 3):
            y = (i + .5) / 3; k = random.Random(i); x0 = 0; cut = k.uniform(1, n - 1)
            for p, q in ((0, cut), (cut, n)): box((p + q) / 2, y, -.045, q - p - .015, .318, .09, mat([a, b][k.randrange(2)], .5), .008, g, seg=1)
    else:
        for i in range(n):
            for j in range(n): box(i + .5, j + .5, -.045, .985, .985, .09, mat(a if (i + j) % 2 == 0 else b, .28), .012, g, seg=1)
    for i in range(n + 1): # kaldırım taşları
        for q in (0, 1): c = mat(['#8f9aa5', '#858f9a'][(i + q) % 2], .8); (box(n + .62, i + .5, -.1, .96, .97, .1, c, .02, g, seg=1) if q == 0 else (box(i + .5, n + .62, -.1, .97, .96, .1, c, .02, g, seg=1) if i < n else None))
    door = door_y(n)
    for ax in (0, 1): # duvarlar: lambri, sıva, altın çıta, pencere
        P = lambda u, d, z, su, sd, sz, m, r=.01: box(*((d, u, z, sd, su, sz) if ax == 0 else (u, d, z, su, sd, sz)), m, r, g)
        P(n / 2, -.08, H / 2, n + .3, .16, H, mat(up, .8), .02); P(n / 2, .012, .5, n, .03, 1.0, mat(wall, .5)); P(n / 2, .025, 1.02, n, .05, .06, mat(GOLD, .3, .6)); P(n / 2, .02, .06, n, .05, .12, mat('#1a2430', .5)); P(n / 2, -.08, H + .03 + ax * .006, n + .36, .24, .08, mat(wall, .4), .02); P(n / 2, .03, H - .16, n, .03, .05, mat(GOLD, .3, .6))
        for i in range(n):
            if ax == 1 or i >= 3: # x=0 duvarının arkası depo ve kasa; pencereler y=0 duvarında ve boş yerde
                if (i % 3 == 1 and ax == 1): P(i + .5, .02, 1.72, 1.5, .05, .82, mat(wall, .4), .02); P(i + .5, .035, 1.72, 1.36, .04, .68, mat('#bfe3f4', .15, emit=.55), .01); P(i + .5, .05, 1.72, .04, .04, .68, mat(wall, .4), .005)
    for x, y, sx, sy in ((n + .06, (door - .7) / 2, .12, door - .7), (n + .06, (door + .7 + n) / 2, .12, n - door - .7), (n / 2, n + .06, n + .24, .12)):
        if sx > .05 and sy > .05: box(x, y, .11, sx, sy, .34, mat(wall, .45), .03, g); box(x, y, .29, sx + .02, sy + .02, .03, mat(GOLD, .3, .6), .01, g)
    box(n + .1, door, .005, 1.0, 1.3, .03, mat('#37506e' if sector != 'fastfood' else '#8c2a24', .95), .012, g); box(n + .1, door, .012, .8, 1.1, .03, mat('#46658a' if sector != 'fastfood' else '#a83a32', .95), .012, g)
    for s in (-1, 1): cyl(n + .06, door + s * .76, .5, .05, .05, 1.0, mat(GOLD, .3, .7), g); ball(n + .06, door + s * .76, 1.04, .14, .14, .14, mat('#ffe2a0', .3, emit=1.5), g)
    return g
REGS = [1, 1, 2, 3, 4, 5]
def door_y(n): return n - REGS[n - 6] * 1.15 - .85
