FROM node:24-bookworm-slim
WORKDIR /app

COPY --chown=node:node --chmod=644 package.json package-lock.json ./
RUN npm ci --include=dev

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

USER node
CMD ["node", "dist/src/server.js"]
