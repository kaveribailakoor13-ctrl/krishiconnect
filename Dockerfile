FROM node:22-slim

WORKDIR /app

# Install dependencies (including build tooling required for Vite build)
COPY package.json ./
RUN npm install --no-audit --no-fund

# Copy application source (secrets and local data are excluded by .dockerignore)
COPY . .

# Build production frontend bundle and copy src/assets into dist/
RUN npm run build

# Ensure runtime data directory exists and run as non-root user
RUN mkdir -p /app/data && chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["npm", "start"]
