import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { ViteDevServer } from "vite";

process.env.MONGODB_DATABASE = "letter_test";

let server: ViteDevServer;
let base = "";
let database: typeof import("../src/database").database;
let client: typeof import("../src/database").client;

async function request(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(`${base}${path}`, init);
  } catch {
    return fetch(`${base.replace(/^http:/, "https:")}${path}`, {
      ...init,
      tls: { rejectUnauthorized: false },
    } as RequestInit);
  }
}

const json = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

beforeAll(async () => {
  ({ client, database } = await import("../src/database"));
  await database.dropDatabase();
  const { createServer } = await import("vite");
  server = await createServer({
    server: { port: 0, host: "127.0.0.1" },
    logLevel: "silent",
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string")
    throw new Error("Test server has no address.");
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await server?.close();
  await database?.dropDatabase().catch(() => {});
  await client?.close(true).catch(() => {});
});

describe("letters", () => {
  test("publishes and fetches a letter with catalog defaults", async () => {
    const created = await request(
      "/api/letters",
      json({
        title: "Integration",
        author: "Tester",
        music: "",
        paragraphs: ["One.", "Two."],
      }),
    );
    expect(created.status).toBe(201);
    const { id } = await created.json();
    const fetched = await request(`/api/letters/${id}`);
    expect(fetched.status).toBe(200);
    const letter = await fetched.json();
    expect(letter.paragraphs).toEqual(["One.", "Two."]);
    expect(letter.background).toBe("alpine-lake");
    expect(letter.stamp).toBe("bear-stamp");
  });

  test("keeps explicit catalog choices", async () => {
    const created = await request(
      "/api/letters",
      json({
        title: "Catalog",
        author: "",
        music: "",
        paragraphs: ["Hi."],
        background: "turquoise-lake",
        stamp: "tiger-cub",
      }),
    );
    const { id } = await created.json();
    const letter = await (await request(`/api/letters/${id}`)).json();
    expect(letter.background).toBe("turquoise-lake");
    expect(letter.stamp).toBe("tiger-cub");
  });

  test("rejects oversized title", async () => {
    const response = await request(
      "/api/letters",
      json({
        title: "a".repeat(201),
        author: "",
        music: "",
        paragraphs: ["Hi."],
      }),
    );
    expect(response.status).toBe(400);
  });

  test("rejects too many paragraphs", async () => {
    const response = await request(
      "/api/letters",
      json({
        title: "x",
        author: "",
        music: "",
        paragraphs: Array.from({ length: 201 }, () => "p"),
      }),
    );
    expect(response.status).toBe(400);
  });

  test("rejects a non-catalog background URL", async () => {
    const response = await request(
      "/api/letters",
      json({
        title: "x",
        author: "",
        music: "",
        paragraphs: ["Hi."],
        background: "https://example.com/x.jpg",
      }),
    );
    expect(response.status).toBe(400);
  });

  test("unknown letter is 404", async () => {
    const response = await request(
      "/api/letters/00000000-0000-4000-8000-000000000000",
    );
    expect(response.status).toBe(404);
  });
});

describe("drafts", () => {
  test("round-trips a draft via its cookie", async () => {
    const first = await request("/api/draft");
    const cookie = first.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect(first.status).toBe(200);
    expect(cookie).toStartWith("letter_draft=");

    const saved = await request("/api/draft", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        title: "Draft",
        author: "",
        music: "",
        body: "Hello\n\nWorld",
      }),
    });
    expect(saved.status).toBe(200);

    const loaded = await (
      await request("/api/draft", { headers: { Cookie: cookie } })
    ).json();
    expect(loaded.body).toBe("Hello\n\nWorld");
    expect(loaded.background).toBe("alpine-lake");

    // Regression: reloading a saved draft sends expiresDays: "" ("never"),
    // which must not be rejected.
    const resaved = await request("/api/draft", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ ...loaded, expiresDays: "" }),
    });
    expect(resaved.status).toBe(200);
  });
});

describe("management tokens and expiry", () => {
  test("publish returns a token; edit and delete require it", async () => {
    const created = await request(
      "/api/letters",
      json({
        title: "Manageable",
        author: "",
        music: "",
        paragraphs: ["Original."],
      }),
    );
    expect(created.status).toBe(201);
    const { id, token } = await created.json();
    expect(token).toBeTruthy();

    const letter = await (await request(`/api/letters/${id}`)).json();
    expect(letter.tokenHash).toBeUndefined();
    expect(letter.views).toBe(1);

    const noAuth = await request(`/api/letters/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Edited",
        author: "",
        music: "",
        paragraphs: ["Edited."],
      }),
    });
    expect(noAuth.status).toBe(401);

    const edited = await request(`/api/letters/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: "Edited",
        author: "",
        music: "",
        paragraphs: ["Edited."],
      }),
    });
    expect(edited.status).toBe(200);
    const after = await (await request(`/api/letters/${id}`)).json();
    expect(after.title).toBe("Edited");

    const deleted = await request(`/api/letters/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleted.status).toBe(200);
    expect((await request(`/api/letters/${id}`)).status).toBe(404);
  });

  test("expired letter returns 410", async () => {
    const created = await request(
      "/api/letters",
      json({
        title: "Short lived",
        author: "",
        music: "",
        paragraphs: ["Hi."],
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    );
    const { id } = await created.json();
    expect((await request(`/api/letters/${id}`)).status).toBe(410);
  });
});

describe("audio", () => {
  test("unprepared audio is 404, not extraction", async () => {
    const response = await request("/api/audio/dQw4w9WgXcQ");
    expect(response.status).toBe(404);
  });
});
