# QuoteDesk — zero-dependency Node app (static + REST + remote MCP).
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=3000

WORKDIR /app

# No dependencies to install; copy only what the server needs.
COPY package.json server.js ./
COPY lib ./lib
COPY public ./public
COPY mcp-server ./mcp-server
COPY api ./api

# Run as the unprivileged node user shipped with the image.
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
