FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-fund --no-audit
COPY web ./web
RUN npm run build
COPY db/seed.sql ./db/
COPY *.mjs ./
USER node
CMD ["node", "server.mjs"]
