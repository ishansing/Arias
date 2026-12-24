import { preview } from "vite";
import { client } from "./src/database";

try {
  await client.db().command({ ping: 1 });
} catch (error) {
  console.error(
    "Cannot reach MongoDB. Check MONGODB_URI and that mongod is running.",
    error,
  );
  process.exit(1);
}

const port = Number(process.env.PORT ?? 5173);
const host = process.env.HOST ?? "127.0.0.1";
const allowedHosts = process.env.ALLOWED_HOSTS?.split(",")
  .map((entry) => entry.trim())
  .filter(Boolean);
const server = await preview({
  preview: {
    port,
    host,
    strictPort: true,
    ...(allowedHosts?.length ? { allowedHosts } : {}),
  },
});
server.printUrls();
