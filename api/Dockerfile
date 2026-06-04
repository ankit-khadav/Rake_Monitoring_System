# Rake API — PoC Docker image
# Runs TypeScript directly with tsx so no separate compile step is needed.
# For a production image, replace CMD with: tsc && node dist/index.js
#
# Build context: ./api  (from docker-compose.yml)

FROM node:20-slim

WORKDIR /app

# Install dependencies first (layer-cached unless package.json changes)
COPY package.json ./
RUN npm install --no-audit --no-fund

# Copy application source
COPY tsconfig.json ./
COPY src/           ./src/

EXPOSE 5000

# Env defaults are in config.ts; override via docker-compose environment:
# DB_HOST, DB_USER, DB_PASSWORD, DB_NAME, PORT, CORS_ORIGIN
CMD ["npx", "tsx", "src/index.ts"]
