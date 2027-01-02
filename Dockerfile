# Digest pinned so builds are reproducible; Dependabot (docker ecosystem) bumps it.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder
WORKDIR /app
# The local hooks in .husky never run in a build.
ENV HUSKY=0
# .npmrc must be present before install so min-release-age/ignore-scripts/engine-strict apply to the build too.
COPY package*.json .npmrc ./
RUN npm ci
RUN npm run rebuild:approved
COPY . .
RUN npm run build

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
WORKDIR /app
ENV NODE_ENV=production
ENV HUSKY=0
# Puts the episodes downloaded from the dubbed sources in an MKV, without re-encoding.
RUN apk add --no-cache ffmpeg
COPY package*.json .npmrc ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
# Copy of the anime id list and the records of the scheduled check; mount a volume here to keep it across deploys.
ENV DATA_DIR=/app/data
# Turns on the 30-min rounds, which change Sonarr and Lingarr. Not NODE_ENV: it does not say which instance may do that.
ENV SCHEDULED_ROUNDS=on
RUN mkdir -p /app/data && chown node:node /app/data
EXPOSE 3002
USER node
# node fetch instead of curl/wget: no extra binary in the image. Coolify gates deploys on this.
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3002)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--import", "./dist-server/telemetry.js", "dist-server/index.js"]
