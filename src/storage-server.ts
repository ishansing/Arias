import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Plugin } from "vite";
import { prepareAudio } from "./audio-server";
import { client, database } from "./database";
import { rateLimited } from "./rate-limit";
import { youtubeId, type Draft, type Letter } from "./lib";

type StoredLetter = Letter & {
  _id: string;
  tokenHash?: string;
  views?: number;
};

const catalogId = (value: unknown) =>
  typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,39}$/.test(value);
const letters = database.collection<StoredLetter>("letters");
const drafts = database.collection<Draft & { _id: string }>("drafts");
const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

async function readJson(
  req: IncomingMessage,
  limit = 128 * 1024,
): Promise<Record<string, unknown> | null> {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    return null;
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
    return value && typeof value === "object" && !Array.isArray(value)
      ? value
      : null;
  } catch {
    return null;
  }
}

function parseLetterInput(value: Record<string, unknown>) {
  const { title, author, music, paragraphs, background, stamp, expiresAt } =
    value;
  const videoId = typeof music === "string" ? youtubeId(music) : null;
  const validBackground =
    background === undefined ||
    catalogId(background) ||
    (typeof background === "string" &&
      background.length <= 8_000_000 &&
      /^data:image\/(?:png|jpe?g|webp);base64,/.test(background));
  const expiry =
    typeof expiresAt === "string" && !Number.isNaN(Date.parse(expiresAt))
      ? new Date(expiresAt).toISOString()
      : null;
  if (
    typeof title !== "string" ||
    title.length > 200 ||
    typeof author !== "string" ||
    author.length > 100 ||
    typeof music !== "string" ||
    !validBackground ||
    (stamp !== undefined && !catalogId(stamp)) ||
    (expiresAt !== undefined && expiresAt !== null && !expiry) ||
    (expiry && new Date(expiry).getTime() > Date.now() + 366 * 86_400_000) ||
    (music && !videoId) ||
    !Array.isArray(paragraphs) ||
    paragraphs.length > 200 ||
    !paragraphs.length ||
    !paragraphs.every(
      (p) => typeof p === "string" && p.trim() && p.length <= 10_000,
    )
  )
    return null;
  return {
    videoId,
    letter: {
      title,
      author,
      music,
      paragraphs: paragraphs as string[],
      background:
        background === "none" ||
        catalogId(background) ||
        (typeof background === "string" && background.startsWith("data:"))
          ? (background as string)
          : "alpine-lake",
      stamp: catalogId(stamp) ? (stamp as string) : "bear-stamp",
      ...(expiry ? { expiresAt: expiry } : {}),
    } satisfies Omit<Letter, "tokenHash">,
  };
}

async function findAuthorized(
  id: string,
  req: IncomingMessage,
): Promise<{ ok: true; doc: StoredLetter } | { ok: false; status: 404 | 401 }> {
  const doc = await letters.findOne({ _id: id });
  if (!doc) return { ok: false, status: 404 as const };
  const token =
    /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1] ?? "";
  const given = Buffer.from(hashToken(token));
  const stored = Buffer.from(doc.tokenHash ?? "");
  if (given.length !== stored.length || !timingSafeEqual(given, stored))
    return { ok: false, status: 401 as const };
  return { ok: true, doc };
}

export function letterStorage(): Plugin {
  const install = (server: { middlewares: import("vite").Connect.Server }) => {
    server.middlewares.use(async (req, res, next) => {
      const path = req.url?.split("?")[0] ?? "";
      const id = new RegExp(`^/api/letters/(${uuid})$`).exec(path)?.[1];
      if (path === "/api/health" && req.method === "GET") {
        try {
          await client.db().command({ ping: 1 });
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.statusCode = 503;
          res.end(JSON.stringify({ ok: false }));
        }
        return;
      }
      if (path !== "/api/draft" && path !== "/api/letters" && !id)
        return next();
      const send = (status: number, value: unknown) => {
        res.statusCode = status;
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(value));
      };
      const prepare = async (videoId: string | null) => {
        if (!videoId) return true;
        try {
          await prepareAudio(videoId);
          return true;
        } catch {
          return false;
        }
      };
      const audioError = {
        error:
          "Couldn't prepare the audio. Try again, choose another YouTube video, or remove the music.",
      };
      try {
        if (id && req.method === "GET") {
          const existing = await letters.findOne({ _id: id });
          if (!existing) return send(404, null);
          if (
            existing.expiresAt &&
            new Date(existing.expiresAt).getTime() <= Date.now()
          )
            return send(410, { error: "This letter link has expired." });
          const letter = await letters.findOneAndUpdate(
            { _id: id },
            { $inc: { views: 1 } },
            {
              returnDocument: "after",
              projection: { _id: 0, tokenHash: 0 },
            },
          );
          return send(letter ? 200 : 404, letter);
        }
        if (id && (req.method === "PUT" || req.method === "DELETE")) {
          const auth = await findAuthorized(id, req);
          if (!auth.ok)
            return send(
              auth.status,
              auth.status === 401
                ? { error: "Invalid management token." }
                : null,
            );
          if (req.method === "DELETE") {
            await letters.deleteOne({ _id: id });
            return send(200, { ok: true });
          }
          if (rateLimited(`${req.socket.remoteAddress}:letters`, 10))
            return send(429, {
              error: "Too many letters. Try again in a minute.",
            });
          const value = await readJson(req, 8_500_000);
          if (!value) return send(400, null);
          const parsed = parseLetterInput(value);
          if (!parsed) return send(400, null);
          if (
            parsed.videoId &&
            parsed.videoId !== youtubeId(auth.doc.music ?? "") &&
            !(await prepare(parsed.videoId))
          )
            return send(502, audioError);
          await letters.updateOne(
            { _id: id },
            {
              $set: {
                title: parsed.letter.title,
                author: parsed.letter.author,
                music: parsed.letter.music,
                paragraphs: parsed.letter.paragraphs,
                background: parsed.letter.background,
                stamp: parsed.letter.stamp,
                ...(parsed.letter.expiresAt
                  ? { expiresAt: parsed.letter.expiresAt }
                  : {}),
              },
            },
          );
          return send(200, { ok: true });
        }
        if (path === "/api/letters" && req.method === "POST") {
          if (rateLimited(`${req.socket.remoteAddress}:letters`, 10))
            return send(429, {
              error: "Too many letters. Try again in a minute.",
            });
          const value = await readJson(req, 8_500_000);
          if (!value) return send(400, null);
          const parsed = parseLetterInput(value);
          if (!parsed) return send(400, null);
          if (!(await prepare(parsed.videoId))) return send(502, audioError);
          const _id = randomUUID();
          const token = randomUUID();
          await letters.insertOne({
            _id,
            ...parsed.letter,
            tokenHash: hashToken(token),
            views: 0,
          });
          return send(201, { id: _id, token });
        }
        if (path === "/api/draft") {
          const token = new RegExp(
            `(?:^|;\\s*)letter_draft=(${uuid})(?:;|$)`,
          ).exec(req.headers.cookie ?? "")?.[1];
          if (req.method === "GET") {
            if (!token) {
              const secure =
                "encrypted" in req.socket && req.socket.encrypted
                  ? "; Secure"
                  : "";
              res.setHeader(
                "Set-Cookie",
                `letter_draft=${randomUUID()}; Path=/api/draft; HttpOnly; SameSite=Strict; Max-Age=31536000${secure}`,
              );
              return send(200, null);
            }
            return send(
              200,
              await drafts.findOne({ _id: token }, { projection: { _id: 0 } }),
            );
          }
          if (req.method === "PUT" && token) {
            if (rateLimited(`${req.socket.remoteAddress}:draft`, 120))
              return send(429, null);
            const value = await readJson(req);
            if (!value) return send(400, null);
            const {
              title,
              author,
              music,
              body,
              background,
              stamp,
              expiresDays,
            } = value;
            if (
              typeof title !== "string" ||
              title.length > 200 ||
              typeof author !== "string" ||
              author.length > 100 ||
              typeof music !== "string" ||
              typeof body !== "string" ||
              body.length > 100_000 ||
              (background !== undefined && !catalogId(background)) ||
              (stamp !== undefined && !catalogId(stamp)) ||
              (expiresDays !== undefined &&
                (typeof expiresDays !== "string" ||
                  (expiresDays !== "" &&
                    (!/^\d{1,3}$/.test(expiresDays) ||
                      Number(expiresDays) > 365))))
            )
              return send(400, null);
            await drafts.replaceOne(
              { _id: token },
              {
                title,
                author,
                music,
                body,
                background:
                  typeof background === "string" ? background : "alpine-lake",
                stamp: typeof stamp === "string" ? stamp : "bear-stamp",
                expiresDays: typeof expiresDays === "string" ? expiresDays : "",
              },
              { upsert: true },
            );
            return send(200, null);
          }
        }
        send(405, null);
      } catch {
        send(503, { error: "Storage unavailable" });
      }
    });
  };
  return {
    name: "letter-storage",
    configureServer: install,
    configurePreviewServer: install,
  };
}
