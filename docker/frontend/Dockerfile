FROM node:22-alpine

RUN npm install -g pnpm

WORKDIR /app

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/frontend/package.json ./packages/frontend/package.json
COPY packages/telemetry-panel/package.json ./packages/telemetry-panel/package.json

RUN pnpm install --filter @tessera/frontend... --filter @tessera/telemetry-panel...

COPY packages/shared ./packages/shared
COPY packages/frontend ./packages/frontend
COPY packages/telemetry-panel ./packages/telemetry-panel

RUN chown -R 1000:1000 /app

USER 1000:1000

EXPOSE 5173 5174

CMD ["sh", "-c", "pnpm --filter @tessera/frontend dev & pnpm --filter @tessera/telemetry-panel dev & wait"]
