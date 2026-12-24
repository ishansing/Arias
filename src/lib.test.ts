import { describe, expect, test } from "bun:test";
import {
  decodeLetter,
  encodeLetter,
  parseParagraphs,
  watchUrl,
  youtubeId,
} from "./lib";

describe("parseParagraphs", () => {
  test("splits on blank lines, drops empties", () => {
    expect(parseParagraphs("One.\n\nTwo.\n\n\n  Three.  \n")).toEqual([
      "One.",
      "Two.",
      "Three.",
    ]);
  });
});

describe("youtubeId", () => {
  test("extracts from common URL shapes", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3")).toBe(
      "dQw4w9WgXcQ",
    );
    expect(youtubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ",
    );
    expect(youtubeId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://example.com/nope")).toBeNull();
    expect(watchUrl("dQw4w9WgXcQ")).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
  });
});

describe("encode/decode round-trip", () => {
  test("preserves unicode and paragraphs", () => {
    const letter = {
      title: "For you — café ☕",
      author: "Zoë",
      music: "https://youtu.be/dQw4w9WgXcQ",
      paragraphs: ["Dear you,", "Line one\nline two."],
    };
    expect(decodeLetter(encodeLetter(letter))).toEqual(letter);
  });
  test("rejects garbage", () => {
    expect(decodeLetter("!!!not-a-letter!!!")).toBeNull();
  });
});
