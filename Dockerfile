# Build the complete PWA and Express relay in a reproducible Node 24 image.
FROM node:24-alpine AS build
WORKDIR /app
ARG VITE_SHARED_API_URL=
ARG VITE_SHARED_PUBLISHABLE_KEY=
ARG VITE_LAN_MODE=false
ENV VITE_SHARED_API_URL=$VITE_SHARED_API_URL
ENV VITE_SHARED_PUBLISHABLE_KEY=$VITE_SHARED_PUBLISHABLE_KEY
ENV VITE_LAN_MODE=$VITE_LAN_MODE
COPY package*.json ./
RUN npm ci --legacy-peer-deps
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /data && chown -R node:node /data
ENV HESAB_MESH_SPOOL_FILE=/data/mesh-spool.json
VOLUME ["/data"]
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm","start"]
