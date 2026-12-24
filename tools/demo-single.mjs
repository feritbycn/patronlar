// client/dist-demo klasörünü tek HTML dosyasına gömer. Kullanım: node tools/demo-single.mjs cikti.html
import { readFileSync as r, readdirSync, writeFileSync } from 'node:fs';
const d = 'client/dist-demo/', a = d + 'assets/';
const src = readdirSync('client/src').map((f) => r('client/src/' + f, 'utf8')).join('');
const used = readdirSync(a).filter((f) => f.endsWith('.webp')).filter((f) => /^[bl]\d|^r(0[5-9]|1[01])/.test(f) || src.includes(`'${f.slice(0, 3)}'`) || src.includes(`"${f.slice(0, 3)}"`));
const imgs = Object.fromEntries(used.map((f) => [f.slice(0, -5), 'data:image/webp;base64,' + r(a + f).toString('base64')]));
let h = r(d + 'index.html', 'utf8');
const js = /src="\.\/(assets\/index-[^"]+)"/.exec(h)[1], css = /href="\.\/(assets\/index-[^"]+css)"/.exec(h)[1];
const style = r(d + css, 'utf8').replace(/url\(\.?\/?([^)]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${r(a + f.split('/').pop()).toString('base64')})`);
h = h.replace(/\s*<script type="module"[^>]*><\/script>/, '').replace(/\s*<link rel="stylesheet"[^>]*>/, () => `\n<style>${style}</style>`).replace(/<link rel="icon"[^>]*>\n?/, '')
  .replace('</body>', () => `<script>globalThis.__PS_ASSETS=${JSON.stringify(imgs)}</script>\n<script type="module">${r(d + js, 'utf8').replace(/<\/script/g, '<\\/script')}</script>\n</body>`);
writeFileSync(process.argv[2], h);
console.log(used.length, 'görsel,', Math.round(h.length / 1024), 'KB');
