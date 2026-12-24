#!/usr/bin/env bash
# cPanel kurulum paketi. Önce: npm run build. Kullanım: tools/cpanel.sh cikti.zip
set -euo pipefail
cd "$(dirname "$0")/.."
O="$(realpath -m "$1")"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$T"/{server/dist,client,admin}
# Bağımlılıklar tek dosyaya gömülür; hostingde npm install gerekmez.
for x in main:src/main.ts admin-cli:src/admin/cli.ts; do
  npx esbuild "server/${x#*:}" --bundle --platform=node --format=esm --target=node20 --alias:@ps/game=./game/index.ts --external:pg-native \
    --banner:js="import { createRequire as __cr } from 'node:module'; import { fileURLToPath as __fu } from 'node:url'; import { dirname as __dn } from 'node:path'; const require = __cr(import.meta.url); const __filename = __fu(import.meta.url); const __dirname = __dn(__filename);" \
    --outfile="$T/server/dist/${x%%:*}.mjs" --log-level=error
done
cp -r server/migrations "$T/server/"; cp -r client/dist "$T/client/"; cp -r admin/dist "$T/admin/"; cp cpanel/app.js "$T/"
cp cpanel/ayar.env "$T/ayar.ornek.env"
node -e 'const v=require("./package.json").version;process.stdout.write(JSON.stringify({name:"patronlar-savasi",version:v,private:true,main:"app.js"},null,2)+"\n")' > "$T/package.json"
rm -f "$O"; (cd "$T" && zip -qr "$O" .)
