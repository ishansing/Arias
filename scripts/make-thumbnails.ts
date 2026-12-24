import { execFile } from "node:child_process";
import { mkdir, readdir, stat } from "node:fs/promises";
import { join, parse } from "node:path";
import { promisify } from "node:util";
import ffmpeg from "ffmpeg-static";

const run = promisify(execFile);
if (!ffmpeg) throw new Error("Bundled FFmpeg is unavailable.");

for (const kind of ["backgrounds", "stamps"]) {
  const sourceDir = join("src/assets", kind);
  const thumbDir = join("src/assets/thumbs", kind);
  await mkdir(thumbDir, { recursive: true });
  for (const file of await readdir(sourceDir)) {
    if (!/\.(jpe?g|png|webp)$/i.test(file)) continue;
    const source = join(sourceDir, file);
    const thumb = join(thumbDir, `${parse(file).name}.webp`);
    const [sourceInfo, thumbInfo] = await Promise.all([
      stat(source),
      stat(thumb).catch(() => null),
    ]);
    if (thumbInfo && thumbInfo.mtime >= sourceInfo.mtime) continue;
    await run(ffmpeg, [
      "-y",
      "-v",
      "error",
      "-i",
      source,
      "-vf",
      "scale=480:-1",
      "-q:v",
      "78",
      thumb,
    ]);
  }
}
