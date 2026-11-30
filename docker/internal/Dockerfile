FROM node:22-alpine

RUN npm install -g pnpm

WORKDIR /app

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/internal/package.json ./packages/internal/package.json

RUN pnpm install --filter @tessera/internal...

COPY packages/internal ./packages/internal

RUN chown -R 1000:1000 /app

USER 1000:1000

EXPOSE 9000

CMD ["pnpm", "--filter", "@tessera/internal", "exec", "tsx", "src/index.ts"]
