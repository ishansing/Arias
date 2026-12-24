import { chmod, mkdir, rename, rm } from "node:fs/promises";

const assets: Record<string, [string, string]> = {
  "linux-x64": [
    "yt-dlp_linux",
    "babeaad74de6d6457ea026b3934fff8de57e0d65a353d93895957af07c427046",
  ],
};

// YTDLP_PATH points at an existing binary: skip the download entirely.
if (!process.env.YTDLP_PATH) {
  const asset = assets[`${process.platform}-${process.arch}`];
  if (!asset)
    throw new Error(
      "The bundled yt-dlp installer currently supports Linux x64.",
    );

  const [name, checksum] = asset;
  const output = ".media/yt-dlp";
  const hash = (bytes: ArrayBuffer) =>
    new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  const installed = Bun.file(output);
  const valid =
    (await installed.exists()) &&
    hash(await installed.arrayBuffer()) === checksum;
  if (!valid) {
    try {
      const response = await fetch(
        `https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.06/${name}`,
      );
      if (!response.ok)
        throw new Error(`yt-dlp download failed: ${response.status}`);
      const bytes = await response.arrayBuffer();
      if (hash(bytes) !== checksum)
        throw new Error("yt-dlp checksum mismatch.");
      await mkdir(".media", { recursive: true });
      const temporary = `${output}.${process.pid}`;
      try {
        await Bun.write(temporary, bytes);
        await chmod(temporary, 0o755);
        await rename(temporary, output);
      } finally {
        await rm(temporary, { force: true });
      }
    } catch (error) {
      // Non-fatal: an offline install should not block `bun install`.
      // Audio extraction will report the missing binary at runtime.
      console.warn(
        `warning: could not install bundled yt-dlp (${error instanceof Error ? error.message : error}). ` +
          "Set YTDLP_PATH to an existing yt-dlp binary to enable audio extraction.",
      );
    }
  }
  if (await Bun.file(output).exists()) await chmod(output, 0o755);
}
