# syntax=docker/dockerfile:1
# Se construye desde la RAÍZ del monorepo:  docker build -f apps/api/Dockerfile -t storefront-api .

ARG NODE_VERSION=22-alpine

# ---- dependencias de desarrollo (para compilar) ----
FROM node:${NODE_VERSION} AS deps
RUN apk add --no-cache openssl
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
# El workspace web solo aporta su package.json para que el lockfile resuelva.
COPY apps/web/package.json apps/web/
RUN npm ci -w apps/api --include-workspace-root --ignore-scripts

# ---- compilación ----
FROM deps AS build
COPY apps/api apps/api
RUN npx -w apps/api prisma generate && npm run build -w apps/api

# ---- herramientas: migraciones y seed (tarea puntual, NO es la imagen de la API) ----
FROM build AS tools
WORKDIR /repo/apps/api
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- dependencias de producción ----
FROM node:${NODE_VERSION} AS prod-deps
RUN apk add --no-cache openssl
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w apps/api --include-workspace-root --omit=dev --ignore-scripts

# ---- runtime mínimo, sin root ----
FROM node:${NODE_VERSION} AS runtime
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /repo/apps/api
COPY --from=prod-deps --chown=node:node /repo/node_modules /repo/node_modules
# Cliente Prisma generado para este sistema (alpine/musl).
COPY --from=build --chown=node:node /repo/node_modules/.prisma /repo/node_modules/.prisma
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
COPY --chown=node:node apps/api/package.json ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/v1/health >/dev/null || exit 1
# Node como PID 1 con `--init` (ECS: initProcessEnabled) para manejar SIGTERM; la app tiene shutdown hooks.
CMD ["node", "dist/main"]
