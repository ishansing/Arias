import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import ffmpeg from "ffmpeg-static";
import { Binary, GridFSBucket } from "mongodb";
import type { Plugin } from "vite";
import { watchUrl } from "./lib";
import { rateLimited } from "./rate-limit";
import { database } from "./database";

const run = promisify(execFile);
const bucket = new GridFSBucket(database, { bucketName: "audioFiles" });
const legacyTracks = database.collection<{ _id: string; audio: Binary }>(
  "tracks",
);
const pending = new Map<string, Promise<void>>();

async function gridFile(id: string) {
  const [file] = await bucket.find({ filename: id }).limit(1).toArray();
  return file ?? null;
}

async function storeAudio(id: string, audio: Buffer) {
  await new Promise<void>((resolvePromise, reject) => {
    const stream = bucket.openUploadStream(id);
    stream.on("error", reject);
    stream.on("finish", resolvePromise);
    stream.end(audio);
  });
  await legacyTracks.deleteOne({ _id: id }).catch(() => {});
}

async function extractAudio(id: string) {
  if (!ffmpeg) throw new Error("Bundled FFmpeg is unavailable.");
  const directory = await mkdtemp(join(tmpdir(), "letter-audio-"));
  try {
    await run(
      resolve(process.env.YTDLP_PATH ?? ".media/yt-dlp"),
      [
        "--ignore-config",
        "--no-playlist",
        "--no-cache-dir",
        "--js-runtimes",
        "bun",
        "--socket-timeout",
        "10",
        "--retries",
        "1",
        "--match-filters",
        "!is_live & duration <= 600",
        "--max-filesize",
        "20M",
        "-f",
        "bestaudio",
        "--ffmpeg-location",
        ffmpeg,
        "-x",
        "--audio-format",
        "mp3",
        "--audio-quality",
        "128K",
        "-o",
        join(directory, "track.%(ext)s"),
        "--",
        watchUrl(id),
      ],
      { timeout: 60000, maxBuffer: 16 * 1024 * 1024 },
    );
    const audio = await readFile(join(directory, "track.mp3"));
    if (!audio.length || audio.length > 12 * 1024 * 1024)
      throw new Error("Invalid audio size.");
    await storeAudio(id, audio);
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(console.error);
  }
}

export async function prepareAudio(id: string) {
  if (await gridFile(id)) return;
  const existing = pending.get(id);
  if (existing) return existing;
  if (pending.size >= 2) throw new Error("Audio preparation is busy.");
  const job = (async () => {
    const legacy = await legacyTracks.findOne({ _id: id });
    if (legacy) {
      await storeAudio(id, Buffer.from(legacy.audio.value()));
      return;
    }
    await extractAudio(id);
  })().finally(() => pending.delete(id));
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
      if (rateLimited(`${req.socket.remoteAddress}:audio`, 120)) {
        res.statusCode = 429;
        res.end("Too many requests.");
        return;
      }

      try {
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
        const file = await gridFile(id);
        if (file) {
          let start = 0;
          let end = file.length - 1;
          if (range && (range[1] || range[2])) {
            start = range[1]
              ? Number(range[1])
              : Math.max(0, file.length - Number(range[2]));
            end =
              range[1] && range[2]
                ? Math.min(Number(range[2]), file.length - 1)
                : file.length - 1;
            if (start > end) {
              res.statusCode = 416;
              res.setHeader("Content-Range", `bytes */${file.length}`);
              res.end();
              return;
            }
            res.statusCode = 206;
            res.setHeader(
              "Content-Range",
              `bytes ${start}-${end}/${file.length}`,
            );
          }
          res.setHeader("Content-Type", "audio/mpeg");
          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Content-Length", end - start + 1);
          res.setHeader("Cache-Control", "public, max-age=3600");
          bucket
            .openDownloadStream(file._id, { start, end: end + 1 })
            .pipe(res);
          return;
        }

        // shortcut: pre-GridFS tracks are served from memory; they migrate to GridFS on next publish.
        const stored = await legacyTracks.findOne({ _id: id });
        if (!stored) {
          res.statusCode = 404;
          res.end("Audio has not been prepared.");
          return;
        }
        const audio = Buffer.from(stored.audio.value());
        let body = audio;
        if (range && (range[1] || range[2])) {
          const start = range[1]
            ? Number(range[1])
            : Math.max(0, audio.length - Number(range[2]));
          const end =
            range[1] && range[2]
              ? Math.min(Number(range[2]), audio.length - 1)
              : audio.length - 1;
          if (start > end) {
            res.statusCode = 416;
            res.setHeader("Content-Range", `bytes */${audio.length}`);
            res.end();
            return;
          }
          res.statusCode = 206;
          res.setHeader(
            "Content-Range",
            `bytes ${start}-${end}/${audio.length}`,
          );
          body = audio.subarray(start, end + 1);
        }
        res.setHeader("Content-Type", "audio/mpeg");
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Length", body.length);
        res.setHeader("Cache-Control", "public, max-age=3600");
        Readable.from(body).pipe(res);
      } catch {
        if (!res.headersSent) {
          res.statusCode = 503;
          res.end("Audio storage is unavailable.");
        } else {
          res.destroy();
        }
      }
    });
  };
  return {
    name: "letter-audio",
    configureServer: install,
    configurePreviewServer: install,
  };
}
