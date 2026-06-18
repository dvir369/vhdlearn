# Single image: Node backend + native GHDL (mcode) + bundled frontend.
FROM node:20-bookworm-slim

# GHDL (mcode backend) from Debian. No LLVM/GCC backend needed for simulation.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ghdl \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install deps first for layer caching.
COPY backend/package.json ./
RUN npm install --omit=dev

# App + lessons + frontend.
COPY backend/ ./
COPY frontend/ /frontend/

ENV NODE_ENV=production \
    PORT=8080 \
    FRONTEND_DIR=/frontend \
    MAX_CONCURRENT=4 \
    STEP_TIMEOUT_MS=12000

# Writable, node-owned data dir for telemetry (a named volume mounts over it at
# runtime and inherits this ownership, so the unprivileged process can append).
RUN mkdir -p /data && chown node:node /data

# Drop privileges (node image ships an unprivileged `node` user, uid 1000).
USER node

EXPOSE 8080
CMD ["node", "server.js"]
