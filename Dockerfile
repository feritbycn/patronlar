# alpine3.22: PostgreSQL 16 istemcisini içerir; veritabanı imajıyla aynı ana sürüm olmalı
FROM node:22-alpine3.22 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY game/package.json game/
COPY server/package.json server/
COPY client/package.json client/
COPY admin/package.json admin/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine3.22
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY package.json package-lock.json ./
COPY game/package.json game/
COPY server/package.json server/
COPY client/package.json client/
COPY admin/package.json admin/
# pg_dump: paneldeki yedekleme düğmesi için
RUN apk add --no-cache postgresql16-client && npm ci --omit=dev -w server && npm cache clean --force && mkdir /backups && chown node:node /backups
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/migrations server/migrations
COPY --from=build /app/client/dist client/dist
COPY --from=build /app/admin/dist admin/dist
USER node
WORKDIR /app/server
HEALTHCHECK --interval=30s --timeout=4s CMD wget -qO- http://127.0.0.1:3000/ready || exit 1
CMD ["node", "dist/main.js"]
