FROM node:22-alpine

RUN npm install -g pnpm

WORKDIR /app

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/backend/package.json ./packages/backend/package.json

RUN pnpm install --filter @tessera/backend...

COPY packages/shared ./packages/shared
COPY packages/backend ./packages/backend

RUN chown -R 1000:1000 /app

USER 1000:1000

EXPOSE 4000

CMD ["pnpm", "--filter", "@tessera/backend", "dev"]
