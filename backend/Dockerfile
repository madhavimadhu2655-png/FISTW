# --- Build stage ---
FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# --- Production stage ---
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

# Non-root user — never run the server as root in a container
RUN addgroup -g 1001 nodejs && adduser -u 1001 -G nodejs -s /bin/sh -D nodeuser

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY prisma ./prisma

RUN mkdir -p uploads && chown -R nodeuser:nodejs /app

USER nodeuser
EXPOSE 4000

# Run pending migrations, then start the server. For a real deployment
# you'd typically run migrations as a separate release step (e.g. a
# one-off ECS task or a CI job) rather than on every container boot, to
# avoid multiple replicas racing to migrate simultaneously — fine for a
# single-instance deployment, worth revisiting once you scale to >1 task.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
