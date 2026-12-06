# Hospital API. TypeScript runs directly on Node 24, so there is no build step.
#   docker build -t hospital-api backend
# Two targets: `runtime` (the API, production dependencies only) and `migrate` (also has the
# Prisma CLI, for db:deploy, db:app-role and db:seed). docker-compose.yml uses both.

FROM node:24-slim AS base
WORKDIR /app
ENV NODE_ENV=production
# Prisma's engines need OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

# Full install, then the Prisma client is generated into src/database/generated.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js
COPY prisma.config.ts ./
COPY src/database/schema ./src/database/schema
RUN npx prisma generate

FROM deps AS migrate
COPY . .
CMD ["sh", "-c", "npm run db:deploy && npm run db:app-role && npm run db:seed"]

FROM base AS runtime
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js && npm cache clean --force
COPY --from=deps /app/src/database/generated ./src/database/generated
COPY prisma.config.ts ./
COPY src ./src
COPY openapi.yaml ./
# Uploaded files live on a volume (STORAGE_LOCAL_DIR); never in the image.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 4100
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://localhost:' + (process.env.PORT || 4100) + '/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.ts"]
