# syntax=docker/dockerfile:1.7
# coursefile.ai — multi-stage image for the Next.js app (target: web) and BullMQ worker (target: worker).
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-alpine AS base
RUN npm install -g pnpm@12.25.1
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public env is inlined at build time; pass it as build args.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:${NODE_VERSION}-alpine AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# LibreOffice for DOCX→PDF conversion
RUN apk add --no-cache libreoffice font-noto font-noto-cjk
RUN addgroup -S coursefile && adduser -S coursefile -G coursefile
COPY --from=build --chown=coursefile:coursefile /app/.next/standalone ./
COPY --from=build --chown=coursefile:coursefile /app/.next/static ./.next/static
COPY --from=build --chown=coursefile:coursefile /app/public ./public
# DOCX templates for document generation (not bundled by Next.js standalone)
COPY --from=build --chown=coursefile:coursefile /app/src/lib/whatsapp/templates ./src/lib/whatsapp/templates
USER coursefile
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]

FROM base AS worker
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src
USER node
CMD ["node_modules/.bin/tsx", "--tsconfig", "tsconfig.json", "src/worker/index.ts"]
# cache bust 1796371396
