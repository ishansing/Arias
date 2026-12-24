FROM oven/bun:1

WORKDIR /app
COPY . .
RUN bun install && bun run build

ENV HOST=0.0.0.0 PORT=5173
EXPOSE 5173
CMD ["bun", "server.ts"]
