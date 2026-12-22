import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import ffmpeg from "ffmpeg-static";
import { Binary } from "mongodb";
import type { Plugin } from "vite";
import { watchUrl } from "./lib";
import { database } from "./database";

const run = promisify(execFile);
const tracks = database.collection<{ _id: string; audio: Binary }>("tracks");
const pending = new Map<string, Promise<void>>();

async function extractAudio(id: string) {
  if (!ffmpeg) throw new Error("Bundled FFmpeg is unavailable.");
  const directory = await mkdtemp(join(tmpdir(), "letter-audio-"));
  try {
    await run(resolve(".media/yt-dlp"), [
      "--ignore-config", "--no-playlist", "--no-cache-dir",
      "--js-runtimes", "bun", "--socket-timeout", "10", "--retries", "1",
      "--match-filters", "!is_live & duration <= 600",
      "--max-filesize", "20M", "-f", "bestaudio",
      "--ffmpeg-location", ffmpeg, "-x", "--audio-format", "mp3", "--audio-quality", "128K",
      "-o", join(directory, "track.%(ext)s"), "--", watchUrl(id),
    ], { timeout: 60000 });
    const audio = await readFile(join(directory, "track.mp3"));
    if (!audio.length || audio.length > 12 * 1024 * 1024) throw new Error("Invalid audio size.");
    await tracks.updateOne({ _id: id }, { $setOnInsert: { audio: new Binary(audio) } }, { upsert: true });
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(console.error);
  }
}

export async function prepareAudio(id: string) {
  if (await tracks.findOne({ _id: id }, { projection: { _id: 1 } })) return;
  const existing = pending.get(id);
  if (existing) return existing;
  if (pending.size >= 2) throw new Error("Audio preparation is busy.");
  const job = extractAudio(id).finally(() => pending.delete(id));
  pending.set(id, job);
  await job;
}

export function letterAudio(): Plugin {
  const install = (server: { middlewares: import("vite").Connect.Server }) => {
    server.middlewares.use(async (req, res, next) => {
      const path = req.url?.split("?")[0] ?? "";
      if (!path.startsWith("/api/audio/")) return next();
      const id = /^\/api\/audio\/([A-Za-z0-9_-]{11})$/.exec(path)?.[1];
      if (req.method !== "GET" || !id) {
        res.statusCode = req.method !== "GET" ? 405 : 400;
        res.end();
        return;
      }

      try {
        const stored = await tracks.findOne({ _id: id });
        if (!stored) {
          res.statusCode = 404;
          res.end("Audio has not been prepared.");
          return;
        }
        const audio = Buffer.from(stored.audio.value());
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
        let body = audio;
        if (range && (range[1] || range[2])) {
          const start = range[1] ? Number(range[1]) : Math.max(0, audio.length - Number(range[2]));
          const end = range[1] && range[2] ? Math.min(Number(range[2]), audio.length - 1) : audio.length - 1;
          if (start > end) {
            res.statusCode = 416;
            res.setHeader("Content-Range", `bytes */${audio.length}`);
            res.end();
            return;
          }
          res.statusCode = 206;
          res.setHeader("Content-Range", `bytes ${start}-${end}/${audio.length}`);
          body = audio.subarray(start, end + 1);
        }
        res.setHeader("Content-Type", "audio/mpeg");
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Length", body.length);
        res.setHeader("Cache-Control", "public, max-age=3600");
        res.end(body);
      } catch {
        res.statusCode = 503;
        res.end("Audio storage is unavailable.");
      }
    });
  };
  return { name: "letter-audio", configureServer: install, configurePreviewServer: install };
}
