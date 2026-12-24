"""Karakter modeli ve yürüyüş, durma, çalışma, taşıma, oturma pozları."""
import math
from kit import *

LOOKS = {  # ten, saç, saç biçimi, üst, alt, ayakkabı, ekler
  'c0': ('#e8b48e', '#3a2418', 'kisa', '#d8524a', '#2f4460', '#f2f2f2', ''),
  'c1': ('#f0c6a4', '#c98a3c', 'uzun', '#2f9e8f', '#efe6d6', '#c9584a', 'canta'),
  'c2': ('#8d5a3b', '#17110e', 'kivircik', '#f0b23a', '#37506e', '#ffffff', ''),
  'c3': ('#d9a27c', '#1d1613', 'topuz', '#8a5bb5', '#2a2f3a', '#e8c15a', ''),
  'c4': ('#f0c6a4', '#b9bcc2', 'kisa', '#5f7f5a', '#7a6248', '#3a2a20', 'gozluk'),
  'c5': ('#6e4430', '#120d0b', 'kisa', '#e9edf2', '#c46a35', '#23262d', 'sirt'),
  'c6': ('#e3ab86', '#5a2f1c', 'basortu', '#3f6fb0', '#26405f', '#20232a', ''),
  'c7': ('#efc09c', '#7a3b1e', 'at', '#ee8fa6', '#466a94', '#ffffff', ''),
  'patron': ('#e6b18b', '#2a1a12', 'kisa', '#14263d', '#14263d', '#20140d', 'takim'),
  'kasa': ('#edbd98', '#4a2a1a', 'at', '#ffffff', '#1c2b40', '#1a1a1a', 'onluk:#1f7a4d'),
  'reyon': ('#c98f68', '#1a1310', 'kisa', '#ddb045', '#24405e', '#5a3a22', 'onluk:#24405e,sapka:#24405e'),
  'temizlik': ('#d9a27c', '#30201a', 'topuz', '#54a8c7', '#2c5870', '#f4f4f4', 'eldiven:#f0c33c'),
  'satinalma': ('#8d5a3b', '#17110e', 'kisa', '#e07a2f', '#2b3648', '#4a3020', 'yelek:#f4c430'),
  'mudur': ('#f0c6a4', '#6d6f75', 'kisa', '#5b2740', '#2a2430', '#191512', 'takim,gozluk'),
  'firinci': ('#e8b48e', '#3a2418', 'kisa', '#ffffff', '#d9dde3', '#3b3b3b', 'onluk:#b5713a,asci'),
  'barista': ('#b97f58', '#241510', 'topuz', '#2b2b30', '#3a4658', '#7a4a2a', 'onluk:#6b3f24'),
  'asci': ('#edbd98', '#5a2f1c', 'kisa', '#ffffff', '#2f3440', '#23262d', 'onluk:#c23b32,sapka:#c23b32'),
  'teslimat': ('#c98f68', '#1a1310', 'kisa', '#2f6fc0', '#1f3350', '#3b2a1e', 'sapka:#2f6fc0'),
}
class Person:
    def __init__(s, key):
        skin, hair, hs, top, bot, shoe, ex = LOOKS[key]; X = dict((e.split(':') + [''])[:2] for e in ex.split(',') if e)
        s.key = key; K, H, T, B, F = mat(skin, .5), mat(hair, .6), mat(top, .7), mat(bot, .75), mat(shoe, .45); dark = mat('#1b1714', .3)
        # Yüzü +x yönüne bakar.
        s.root = joint(0, 0, 0); s.body = joint(0, 0, .62, s.root); b = s.body
        cyl(0, 0, .26, .2, .165, .46, T, b, bev=.07); ball(0, 0, .03, .4, .42, .26, B, b); ball(0, 0, .46, .33, .37, .16, T, b)
        s.head = joint(0, 0, .56, b); h = s.head
        cyl(0, 0, 0, .07, .07, .1, K, h); ball(.01, 0, .25, .5, .5, .5, K, h, sub=4)
        for y in (-.1, .1):
            ball(.237, y, .255, .05, .062, .085, dark, h); ball(.258, y + .012, .275, .02, .02, .025, mat('#ffffff', .2), h); box(.226, y, .352, .03, .08, .016, H, .007, h)
        ball(.262, 0, .195, .06, .055, .05, K, h); box(.226, 0, .125, .03, .1, .022, mat('#9c4a3c', .5), .01, h)
        for y in (-.25, .25): ball(0, y, .23, .1, .06, .12, K, h)
        for y in (-.17, .17): ball(.185, y, .165, .07, .09, .06, mat('#ec9a86', .6), h)
        if hs == 'basortu':
            C = mat(hair if hair != '#5a2f1c' else '#c7455c', .8); ball(-.05, 0, .28, .58, .58, .56, C, h, sub=4); cyl(-.02, 0, .0, .24, .17, .2, C, h, bev=.05)
            # Yüz açıklığı: başörtüsünün önünde ten.
            ball(.09, 0, .24, .43, .42, .43, K, h, sub=4)
            for y in (-.1, .1): ball(.3, y, .255, .05, .062, .085, dark, h); box(.283, y, .35, .03, .08, .015, dark, .007, h)
            ball(.315, 0, .195, .05, .05, .045, K, h); box(.287, 0, .13, .03, .1, .022, mat('#9c4a3c', .5), .01, h)
        else:
            ball(-.045, 0, .32, .53, .55, .46, H, h, sub=4)
            if 'sapka' not in X and 'asci' not in X: ball(.13, .06, .455, .28, .36, .13, H, h, rot=(0, .35, .3))
            if hs == 'uzun': box(-.17, 0, .1, .18, .46, .42, H, .08, h)
            if hs == 'topuz': ball(-.12, 0, .61, .24, .24, .22, H, h)
            if hs == 'at': ball(-.3, 0, .33, .16, .18, .2, H, h); ball(-.36, 0, .12, .14, .16, .36, H, h)
            if hs == 'kivircik':
                for i in range(26):
                    a = i * 2.4; z = .28 + .3 * (i / 26); r = .29 * math.sqrt(max(.05, 1 - ((z - .3) / .32) ** 2)); x = math.cos(a) * r - .06
                    if x < .13 or z > .47: ball(x, math.sin(a) * r, z, .2, .2, .2, H, h, sub=2)
        if 'gozluk' in X:
            G = mat('#20242c', .3)
            for y in (-.1, .1): cyl(.268, y, .255, .06, .06, .018, G, h, rot=(0, math.pi / 2, 0), bev=0); cyl(.279, y, .255, .046, .046, .012, mat('#cfe4f2', .1), h, rot=(0, math.pi / 2, 0), bev=0)
        for n in ('sapka',):
            if n in X: C = mat(X[n], .7); ball(-.02, 0, .37, .56, .57, .42, C, h, sub=4); box(.27, 0, .37, .26, .38, .035, C, .015, h, rot=(0, .15, 0))
        if 'asci' in X: W = mat('#ffffff', .8); cyl(-.02, 0, .52, .25, .25, .14, W, h, bev=.02); ball(-.02, 0, .67, .62, .62, .32, W, h, sub=4)
        if 'onluk' in X: A = mat(X['onluk'], .75); box(.155, 0, .17, .1, .3, .46, A, .04, b); box(.17, 0, -.06, .1, .36, .22, A, .04, b)
        if 'yelek' in X: A = mat(X['yelek'], .6); cyl(0, 0, .28, .212, .185, .36, A, b, bev=.05); box(.0, 0, .2, .425, .3, .045, mat('#eef2f6', .3), .01, b)
        if 'takim' in X: box(.155, 0, .33, .06, .11, .28, mat('#ffffff', .6), .02, b); box(.186, 0, .31, .03, .045, .24, mat('#ddb045' if key == 'patron' else '#c04a5a', .5), .01, b)
        if 'canta' in X: box(-.02, .25, .08, .2, .1, .2, mat('#a8632f', .5), .04, b); box(.0, .1, .32, .03, .34, .03, mat('#a8632f', .5), .01, b, rot=(1.0, 0, 0))
        if 'sirt' in X: box(-.24, 0, .26, .18, .32, .38, mat('#c23b48', .6), .07, b); box(-.33, 0, .2, .06, .22, .16, mat('#93293a', .6), .03, b)
        s.arm = []; s.fore = []; s.leg = []; s.shin = []
        glove = mat(X['eldiven'], .4) if 'eldiven' in X else K
        for y in (-1, 1):
            a = joint(0, y * .2, .44, b); ball(0, 0, 0, .15, .15, .15, T, a); cyl(0, 0, -.1, .05, .064, .2, T, a, bev=.02)
            f = joint(0, 0, -.2, a); cyl(0, 0, -.09, .045, .052, .18, T if key in ('patron', 'mudur') else K, f, bev=.02); ball(0, 0, -.21, .12, .11, .12, glove, f); s.arm.append(a); s.fore.append(f)
            l = joint(0, y * .1, .62, s.root); cyl(0, 0, -.13, .075, .095, .28, B, l, bev=.02)
            k = joint(0, 0, -.27, l); cyl(0, 0, -.12, .066, .076, .26, B, k, bev=.02); box(.045, 0, -.3, .24, .135, .1, F, .045, k); s.leg.append(l); s.shin.append(k)
        s.props = joint(0, 0, 0, b); s.items = {}
    def item(s, name, on):
        if name not in s.items:
            j = joint(0, 0, 0, s.props); s.items[name] = j
            if name == 'torba':
                j.parent = s.fore[1]; j.location = (0, 0, -.21); box(0, 0, -.2, .24, .14, .28, mat('#f3ead6', .8), .02, j); box(.0, .072, -.2, .13, .006, .1, mat('#d9a93c', .5), .002, j); box(0, -.072, -.2, .13, .006, .1, mat('#d9a93c', .5), .002, j)
                for x in (-.05, .05): box(x, 0, -.03, .012, .012, .08, mat('#8c6a3a', .6), .004, j)
            if name == 'koli': C = mat('#c18a52', .8); box(.36, 0, .2, .32, .4, .3, C, .02, j); box(.36, 0, .355, .33, .07, .01, mat('#e6cf9f', .6), .002, j); box(.525, 0, .2, .005, .07, .3, mat('#e6cf9f', .6), .001, j)
            if name == 'paspas': j.location = (.42, -.05, -.62); cyl(0, 0, .62, .018, .018, 1.2, mat('#d9b25a', .5), j, rot=(0, .25, 0)); box(.15, 0, .035, .14, .42, .07, mat('#e9eef2', .9), .03, j)
            if name == 'tablet': box(.3, 0, .24, .03, .3, .22, mat('#10161f', .3), .02, j, rot=(0, .5, 0)); box(.29, 0, .25, .01, .25, .17, mat('#69b7e8', .3, emit=.6), .005, j, rot=(0, .5, 0))
            if name == 'dosya': box(.28, .02, .24, .03, .24, .32, mat('#7a4a2a', .5), .015, j, rot=(0, .6, 0)); box(.27, .02, .26, .012, .2, .26, mat('#ffffff', .6), .005, j, rot=(0, .6, 0))
            if name == 'tepsi': cyl(.36, 0, .3, .2, .2, .025, mat('#b9c3cc', .25, .7), j); cyl(.36, .06, .36, .05, .055, .1, mat('#ffffff', .3), j); ball(.36, -.08, .35, .14, .14, .09, mat('#d99a4a', .6), j)
        def vis(o, v):
            o.hide_render = not v
            for c in o.children: vis(c, v)
        vis(s.items[name], on)
    def pose(s, a, t=0):
        R = lambda o, v: setattr(o, 'rotation_euler', (0, v, 0))
        s.root.location = (0, 0, 0); s.body.location = (0, 0, .62); R(s.body, 0); s.head.rotation_euler = (0, 0, 0)
        for i in (0, 1): s.arm[i].rotation_euler = (0, 0, 0); R(s.fore[i], -.25); R(s.leg[i], 0); R(s.shin[i], 0); s.leg[i].location.z = .62
        w = 2 * math.pi * t
        if a in ('yuru', 'tasi'):
            for i in (0, 1):
                p = w + math.pi * i; R(s.leg[i], -.62 * math.sin(p)); R(s.shin[i], .75 * max(0, math.cos(p)) ** 1.2 + .06)
                if a == 'yuru': s.arm[i].rotation_euler = (0, .6 * math.sin(p), 0); R(s.fore[i], -.55)
            dz = .035 * abs(math.cos(w)) - .02; s.body.location.z = .62 + dz
            for i in (0, 1): s.leg[i].location.z = .62 + dz
            R(s.body, .06); s.body.rotation_euler.x = .035 * math.sin(w)
        if a == 'dur':
            s.body.location.z = .62
            for i in (0, 1): s.arm[i].rotation_euler = (.1 * (1 if i else -1), .05, 0)
        if a == 'tasi':
            for i in (0, 1): s.arm[i].rotation_euler = (0, -.75, 0); R(s.fore[i], -.75)
        if a == 'uzan':
            s.arm[0].rotation_euler = (0, -1.75, 0); R(s.fore[0], -.15); R(s.arm[1], .1); R(s.body, .1); s.head.rotation_euler = (0, -.12, 0)
        if a == 'calis':
            for i in (0, 1): s.arm[i].rotation_euler = (0, -.95 - .22 * math.sin(w + math.pi * i), 0); R(s.fore[i], -.5 - .18 * math.cos(w + math.pi * i))
            R(s.body, .07); s.head.rotation_euler = (0, .14, .06 * math.sin(w))
        if a == 'paspas':
            q = math.sin(w); s.body.rotation_euler = (0, .16, .22 * q); s.head.rotation_euler = (0, .15, 0)
            for i in (0, 1): s.arm[i].rotation_euler = (0, -.95 + .12 * i, (.3 if i == 0 else -.3)); R(s.fore[i], -.45)
        if a == 'otur':
            s.body.location = (0, 0, .47); 
            for i in (0, 1): s.leg[i].location.z = .47; R(s.leg[i], -1.5); R(s.shin[i], 1.45); s.arm[i].rotation_euler = (0, -.8 - (.45 if i == 0 and t > .4 else 0), 0); R(s.fore[i], -.7 - (.7 if i == 0 and t > .4 else 0))
