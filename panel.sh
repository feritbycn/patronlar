#!/usr/bin/env bash
# GitHub Codespaces'te oyunu ve yönetim panelini açar.
#   ./panel.sh           başlatır, ilk seferde yönetici hesabı oluşturur
#   ./panel.sh sifirla   parolayı ve doğrulama uygulamasını sıfırlar
set -euo pipefail
cd "$(dirname "$0")/deploy"
U=yonetici
if [ ! -f .env ]; then
  umask 077
  printf 'DOMAIN=localhost\nDB_PASSWORD=%s\nADMIN_SECRET=%s\nAPP_ENV=test\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env
fi
if [ -n "${CODESPACE_NAME:-}" ]; then B="https://$CODESPACE_NAME-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"; else B=http://localhost:3000; fi
export ADMIN_ORIGINS="$B"
dc() { docker compose -f docker-compose.yml -f codespaces.yml "$@"; }
for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 2; done
echo "Hazırlanıyor. İlk sefer birkaç dakika sürebilir..."
dc up -d --build db app > /tmp/panel.log 2>&1 || { tail -30 /tmp/panel.log; exit 1; }
for i in $(seq 1 60); do dc exec -T app wget -qO- http://127.0.0.1:3000/ready >/dev/null 2>&1 && break; [ "$i" = 60 ] && { dc logs --tail 30 app; exit 1; }; sleep 2; done
echo
if [ "${1:-}" = sifirla ]; then dc exec -T app node dist/admin-cli.js sifirla $U
elif [ "$(dc exec -T db psql -U patronlar -Atc 'select count(*) from admin_user')" = 0 ]; then dc exec -T app node dist/admin-cli.js olustur $U
else echo "Yönetici hesabın hazır: $U (parolayı unuttuysan: ./panel.sh sifirla)"; fi
printf '\nPanel: %s/admin/\nOyun:  %s/\n' "$B" "$B"
