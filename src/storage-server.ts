import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Plugin } from "vite";
import { prepareAudio } from "./audio-server";
import { database } from "./database";
import { youtubeId, type Draft, type Letter } from "./lib";

const letters = database.collection<Letter & { _id: string }>("letters");
const drafts = database.collection<Draft & { _id: string }>("drafts");
const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";

async function readJson(req: IncomingMessage, limit = 128 * 1024): Promise<Record<string, unknown> | null> {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function letterStorage(): Plugin {
  const install = (server: { middlewares: import("vite").Connect.Server }) => {
    server.middlewares.use(async (req, res, next) => {
      const path = req.url?.split("?")[0] ?? "";
      const id = new RegExp(`^/api/letters/(${uuid})$`).exec(path)?.[1];
      if (path !== "/api/draft" && path !== "/api/letters" && !id) return next();
      const send = (status: number, value: unknown) => {
        res.statusCode = status;
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(value));
      };
      try {
        if (id && req.method === "GET") {
          const letter = await letters.findOne({ _id: id }, { projection: { _id: 0 } });
          return send(letter ? 200 : 404, letter);
        }
        if (path === "/api/letters" && req.method === "POST") {
          const value = await readJson(req, 8_500_000);
          if (!value) return send(400, null);
          const { title, author, music, paragraphs } = value;
          const { background, stamp } = value;
          const videoId = typeof music === "string" ? youtubeId(music) : null;
          const validBackground = background === undefined || background === "photo" || background === "none" ||
            (typeof background === "string" && background.length <= 8_000_000 &&
              /^data:image\/(?:png|jpe?g|webp);base64,/.test(background));
          if (typeof title !== "string" || typeof author !== "string" || typeof music !== "string" ||
              !validBackground || (stamp !== undefined && stamp !== "bear" && stamp !== "none") ||
              (music && !videoId) || !Array.isArray(paragraphs) ||
              !paragraphs.length || !paragraphs.every(p => typeof p === "string" && p.trim())) {
            return send(400, null);
          }
          if (videoId) {
            try {
              await prepareAudio(videoId);
            } catch {
              return send(502, { error: "Couldn't prepare the audio. Try again, choose another YouTube video, or remove the music." });
            }
          }
          const _id = randomUUID();
          await letters.insertOne({
            _id, title, author, music, paragraphs,
            background: background === "none" || typeof background === "string" && background.startsWith("data:") ? background : "photo",
            stamp: stamp === "none" ? "none" : "bear",
          });
          return send(201, { id: _id });
        }
        if (path === "/api/draft") {
          const token = new RegExp(`(?:^|;\\s*)letter_draft=(${uuid})(?:;|$)`).exec(req.headers.cookie ?? "")?.[1];
          if (req.method === "GET") {
            if (!token) {
              const secure = "encrypted" in req.socket && req.socket.encrypted ? "; Secure" : "";
              res.setHeader("Set-Cookie", `letter_draft=${randomUUID()}; Path=/api/draft; HttpOnly; SameSite=Strict; Max-Age=31536000${secure}`);
              return send(200, null);
            }
            return send(200, await drafts.findOne({ _id: token }, { projection: { _id: 0 } }));
          }
          if (req.method === "PUT" && token) {
            const value = await readJson(req);
            if (!value) return send(400, null);
            const { title, author, music, body, background, stamp } = value;
            if (typeof title !== "string" || typeof author !== "string" ||
                typeof music !== "string" || typeof body !== "string" ||
                !["photo", "none", undefined].includes(background as string) ||
                !["bear", "none", undefined].includes(stamp as string)) return send(400, null);
            await drafts.replaceOne({ _id: token }, { title, author, music, body, background: background === "none" ? "none" : "photo", stamp: stamp === "none" ? "none" : "bear" }, { upsert: true });
            return send(200, null);
          }
        }
        send(405, null);
      } catch {
        send(503, { error: "Storage unavailable" });
      }
    });
  };
  return { name: "letter-storage", configureServer: install, configurePreviewServer: install };
}
