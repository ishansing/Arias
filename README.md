# Letter

A minimal letter presentation prototype: write a letter, present it one
paragraph at a time with music, share it as a public link.

See [Design evaluation](DESIGN-EVAL.md) for a review walkthrough and criteria.

## Run

```sh
bun install
docker compose up -d mongo
bun run dev      # http://localhost:5173, or https://localhost:5173 with a local cert
bun test         # unit tests for encoding / YouTube parsing
bun run build    # production build into dist/
bun run preview  # serve the build and API locally
bun run start    # production entry: serve dist/ + API (run bun run build first; PORT/HOST env supported, defaults 5173/127.0.0.1; fails fast if MongoDB is unreachable)

# or everything in Docker (app + MongoDB):
docker compose up --build   # app on http://127.0.0.1:5173
```

The included MongoDB service binds to loopback and saves data in a Docker
volume. To use an existing MongoDB server, set `MONGODB_URI` and optionally
`MONGODB_DATABASE` (defaults to `letter`) before starting the app.
`GET /api/health` pings MongoDB (200 `{ok:true}` or 503) for readiness checks.
Publishing is limited to 10 letters/minute per IP and draft saves to 120/minute.

## How it works

- **Create** — title, author, optional YouTube link, and the letter body.
  Paragraphs are separated by a blank line.
- **Present** — a cover screen, then one paragraph per screen (buttons,
  ←/→ arrows, space), a progress bar, and a closing screen. The player
  plays the MP3 prepared by `yt-dlp` and FFmpeg when the author creates
  or shares the letter. Music starts when the reader opens the cover,
  loops continuously, and can be muted or unmuted from the top bar.
- **Share** — published letters are stored in MongoDB and shared using a
  short `#/letter/…` link. Earlier `#/l/…` links still open. The builder
  saves drafts in MongoDB using a private browser cookie and migrates an
  existing local draft when opened on the same origin.

## Audio setup

`bun install` fetches the pinned, checksum-verified `yt-dlp` binary into
`.media/` and installs FFmpeg through `ffmpeg-static`. The bundled installer
currently targets Linux x64. Neither program needs to be installed globally.
If the download fails (e.g. offline), install still succeeds with a warning;
set `YTDLP_PATH` to an existing `yt-dlp` binary to enable audio extraction.

Extracted MP3s are stored in MongoDB and reused on subsequent plays. Preparation
is limited to non-live videos up to 10 minutes. Static hosting of `dist/`
doesn't provide the API required by new share links, drafts, or music.

## Local HTTPS

HTTPS is optional for local audio playback. To enable it, use a locally trusted certificate for
`localhost` or `127.0.0.1`. Save the certificate as `.cert/cert.pem` and the
key as `.cert/key.pem`, then restart Vite. The local certificate files are
ignored by Git. Drafts are stored separately for HTTP and HTTPS.

## Backups

Letters, drafts, and extracted audio all live in MongoDB. With the compose
setup, back up the volume's database with:

```sh
docker compose exec mongo mongodump --db letter --archive | gzip > letter-backup-$(date +%F).gz
```

Restore with `mongorestore --archive --drop` inside the mongo container,
feeding the decompressed archive on stdin.

## Structure

- `src/lib.ts` — letter model, paragraph splitting, YouTube id parsing,
  URL encode/decode (tested in `src/lib.test.ts`)
- `src/App.tsx` — builder + presentation screens
- `src/index.css` — all visual tokens (`:root`) and styles; the look is a
  placeholder pending design discussion
