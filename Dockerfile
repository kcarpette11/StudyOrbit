FROM node:24-slim AS build
RUN apt-get update && apt-get install -y openssl && corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm prisma:generate && pnpm --filter "./apps/web" build

FROM node:24-slim
RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
# standalone output leaves out public/ (sign-in styles and scripts, share image)
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]