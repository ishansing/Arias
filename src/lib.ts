export type Letter = {
  title: string;
  author: string;
  music: string; // YouTube URL or video id, "" for none
  paragraphs: string[];
  background?: string; // catalog id | "none" | uploaded image data URL
  stamp?: string; // catalog id | "none"
  expiresAt?: string;
  views?: number;
  tokenHash?: string; // server-side only; never sent to clients
};

export type Draft = Omit<Letter, "paragraphs" | "tokenHash" | "views"> & {
  body: string;
  expiresDays?: string;
};

export function parseParagraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(
    /(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  return m?.[1] ?? null;
}

// Legacy shared links carry the letter in the URL.

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function encodeLetter(letter: Letter): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(letter)));
}

export function decodeLetter(encoded: string): Letter | null {
  try {
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded)));
    if (!data || !Array.isArray(data.paragraphs)) return null;
    return {
      title: String(data.title ?? ""),
      author: String(data.author ?? ""),
      music: String(data.music ?? ""),
      paragraphs: data.paragraphs.map(String).filter((p: string) => p.trim()),
    };
  } catch {
    return null;
  }
}

export function watchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}
