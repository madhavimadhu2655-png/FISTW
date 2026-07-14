# --- Dependencies stage ---
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

# --- Build stage ---
FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* vars are baked in at build time, not read at runtime —
# pass the real API URL as a build arg in CI/deploy, not just in .env.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN npm run build

# --- Production stage ---
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -g 1001 nodejs && adduser -u 1001 -G nodejs -s /bin/sh -D nextuser

COPY --from=build /app/public ./public
COPY --from=build --chown=nextuser:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextuser:nodejs /app/.next/static ./.next/static

USER nextuser
EXPOSE 3000
ENV PORT=3000

CMD ["node", "server.js"]
