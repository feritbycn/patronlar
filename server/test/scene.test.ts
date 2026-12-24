import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as G from '@ps/game';
import { KNOWN, makeLayout, type Item } from '../../client/src/scene/layout.ts';
import atlas from '../../client/src/scene/atlas.json' with { type: 'json' };

test('Canlı sahne: 4 sektör x 30 adımda her yere yürünebilir, kimse eşyadan geçmez, bütün görseller vardır', () => {
  const A = atlas as unknown as { atlas: Record<string, Record<string, number[]>>; oda: Record<string, number[]> };
  for (const s of KNOWN) for (let level = 1; level <= G.MAX_BIZ_LEVEL; level++) {
    const L = makeLayout(s, level, G.sectorOf(s).products.map((p) => p.id)), at = `${s} ${level}`, out = { x: L.n + 0.65, y: L.n + 0.8 };
    assert.ok(A.oda[s + L.n], at); assert.equal(L.registers.length, G.registers(level), at);
    for (const p of G.sectorOf(s).products) assert.ok(L.shelves.some((x) => x.product === p.id), `${at}: ${p.id} rafı`);
    for (const i of L.items) assert.ok(A.atlas[i.sheet][i.kind === 'shelf' ? i.sprite + '-4' : i.kind === 'depot' ? 'depo4' : i.sprite], `${at}: ${i.sprite}`);
    const hit = (x: number, y: number) => L.items.find((i: Item) => i.solid && x > i.box[0] + 0.05 && x < i.box[2] - 0.05 && y > i.box[1] + 0.05 && y < i.box[3] - 0.05);
    for (const to of [...L.shelves.flatMap((x) => [x.front, x.back]), ...L.registers.map((r) => ({ x: 2.05, y: r.y })), ...L.seats.map((x) => ({ x: x.x, y: x.y - 0.7 })), ...L.dirt, ...L.free, ...L.machines, L.depot, out]) {
      let a = { x: L.n + 0.65, y: 0.5 };
      for (const b of L.walk(a, to)) {
        for (let k = 0; k <= 20; k++) { const x = a.x + ((b.x - a.x) * k) / 20, y = a.y + ((b.y - a.y) * k) / 20; assert.ok(!hit(x, y), `${at}: ${hit(x, y)?.sprite} içinden geçiyor`); assert.ok(!(Math.abs(x - L.n) < 0.2 && y < L.n && Math.abs(y - L.door) > 0.75) && !(x < L.n - 0.2 && y > L.n), `${at}: duvardan geçiyor`); }
        a = b;
      }
    }
  }
  for (const n of [...Object.keys(A.atlas), ...Object.keys(A.oda).map((o) => 'o-' + o)]) for (const x of ['', '-s']) assert.ok(existsSync(new URL(`../../client/public/assets/scene/${n}${x}.webp`, import.meta.url)), n + x);
});
