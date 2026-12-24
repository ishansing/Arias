import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  decodeLetter,
  encodeLetter,
  parseParagraphs,
  youtubeId,
  type Draft,
  type Letter,
} from "./lib";
import { BACKGROUNDS, LANDING_BACKGROUND, STAMPS } from "./catalog";
const backgroundThumbs = import.meta.glob<string>(
  "./assets/thumbs/backgrounds/*.webp",
  { eager: true, query: "?url", import: "default" },
);
const stampThumbs = import.meta.glob<string>("./assets/thumbs/stamps/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
const thumbFor = (thumbs: Record<string, string>, id: string) =>
  thumbs[
    Object.keys(thumbs).find((path) => path.endsWith(`/${id}.webp`)) ?? ""
  ] ?? "";

const DRAFT_KEY = "letter-draft-v1";

const SAMPLE = {
  title: "A letter, just because",
  author: "Your favorite person",
  music: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  body: `Dear you,

Some things are easier to say slowly, one paragraph at a time. This is one of them.

I've been thinking about how rarely we get stillness — so here is a small, quiet corner of the internet, made only for you.

Thank you for reading. Thank you for being you. More soon, I promise.`,
};

function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) return { ...SAMPLE, ...JSON.parse(raw) };
  } catch {
    /* fall through to the sample */
  }
  return SAMPLE;
}

function useHashRoute(): string {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => setHash(location.hash);
    addEventListener("hashchange", onChange);
    return () => removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      /* show the link instead */
    }
    ta.remove();
    return copied;
  }
}

const SAMPLE_LETTER: Letter = {
  title: SAMPLE.title,
  author: SAMPLE.author,
  music: SAMPLE.music,
  paragraphs: parseParagraphs(SAMPLE.body),
};

const LANDING_LEDE =
  "Slow letters and postcards for the people you still think about. Written with Arias, and sealed to stay.";

function Landing() {
  const [typed, setTyped] = useState("");
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<number>(undefined);
  const hasLetters = useMemo(() => Object.keys(loadMine()).length > 0, []);

  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  const openEditor = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    e.preventDefault();
    if (leaving) return;
    setLeaving(true);
    leaveTimer.current = window.setTimeout(() => {
      location.hash = "/write";
    }, 300);
  };

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTyped(LANDING_LEDE);
      return;
    }
    let index = 0;
    const timer = window.setInterval(() => {
      index++;
      setTyped(LANDING_LEDE.slice(0, index));
      if (index >= LANDING_LEDE.length) window.clearInterval(timer);
    }, 32);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <main
      className={leaving ? "landing leaving" : "landing"}
      style={
        {
          "--landing-bg": `url("${LANDING_BACKGROUND}")`,
        } as React.CSSProperties
      }
    >
      <header className="landing-header">
        <a className="landing-wordmark" href="#/">
          Arias
        </a>
        <a className="landing-nav-link" href="#/write" onClick={openEditor}>
          {hasLetters ? "Your letters" : "Open editor"}
        </a>
      </header>
      <section className="landing-hero" aria-label="Introduction">
        <div className="landing-inner fade">
          <h1 className="landing-title">Postcards from the quiet hours.</h1>
          <p className="landing-lede">
            <span className="landing-lede-copy">{LANDING_LEDE}</span>
            <span className="landing-lede-reveal" aria-hidden="true">
              {typed}
              {typed.length < LANDING_LEDE.length && (
                <span className="typing-caret" />
              )}
            </span>
          </p>
          <div className="landing-actions">
            <a className="btn primary" href="#/write" onClick={openEditor}>
              Write with Arias
            </a>
            <a
              className="landing-sample"
              href={`#/l/${encodeLetter(SAMPLE_LETTER)}`}
            >
              Read a sample letter
            </a>
          </div>
          <p className="landing-note">
            No spam. No algorithms. Just good mail.
          </p>
        </div>
      </section>
      <footer className="landing-footer">
        <p>Arias — Crafted for unhurried words.</p>
        <p>© 2026 Arias.</p>
      </footer>
    </main>
  );
}

export default function App() {
  const hash = useHashRoute();
  const id = hash.match(/^#\/letter\/([0-9a-f-]{36})$/)?.[1];
  if (id) return <StoredLetter key={id} id={id} />;
  if (hash === "#/write") return <Builder />;
  if (hash.startsWith("#/l/")) return <LegacyRoute hash={hash} />;
  return <Landing />;
}

function StoredLetter({ id }: { id: string }) {
  const [letter, setLetter] = useState<Letter | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/letters/${id}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then(setLetter)
      .catch(() => {
        if (!controller.signal.aborted) setLetter(null);
      });
    return () => controller.abort();
  }, [id]);
  if (letter === undefined)
    return (
      <main className="error-page" role="status">
        Opening letter…
      </main>
    );
  if (letter) return <Present letter={letter} />;
  return (
    <main className="error-page">
      <h1>This letter couldn't be opened.</h1>
      <a href="#/write">Write your own letter</a>
    </main>
  );
}

function LegacyRoute({ hash }: { hash: string }) {
  const shared = useMemo(() => {
    const m = hash.match(/^#\/l\/(.+)$/);
    return m ? decodeLetter(m[1]) : null;
  }, [hash]);

  // A malformed shared link shouldn't trap anyone on a dead page.
  if (hash.startsWith("#/l/") && !shared) {
    return (
      <main className="error-page">
        <h1>This letter couldn't be opened.</h1>
        <p>The link may be incomplete or damaged.</p>
        <a className="btn" href="#/write">
          Write your own letter
        </a>
      </main>
    );
  }
  return shared ? <Present key={hash} letter={shared} /> : <Builder />;
}

/* ------------------------------- Builder ------------------------------- */

const jsonHeaders = { "Content-Type": "application/json" };
let draftWrites = Promise.resolve();
function saveDraft(draft: Draft) {
  const attempt = async (): Promise<void> => {
    const body = JSON.stringify(draft);
    const response = await fetch("/api/draft", {
      method: "PUT",
      headers: jsonHeaders,
      body,
      keepalive: new Blob([body]).size < 60_000,
    });
    if (!response.ok)
      throw new Error(`Draft save failed (${response.status}).`);
  };
  const write = draftWrites.then(async () => {
    try {
      await attempt();
    } catch {
      // One retry after a short pause: dev-server restarts are transient.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await attempt();
    }
  });
  draftWrites = write.catch(() => {});
  return write;
}

type Mine = { token: string; title: string; createdAt: string };
const TOKENS_KEY = "letter-tokens-v1";

function loadMine(): Record<string, Mine> {
  try {
    const raw = JSON.parse(localStorage.getItem(TOKENS_KEY) ?? "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function Builder() {
  const [draft, setDraft] = useState(loadDraft);
  const [loaded, setLoaded] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [mine, setMine] = useState<Record<string, Mine>>(loadMine);
  const [editingId, setEditingId] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [customBg, setCustomBg] = useState("");
  const [openPicker, setOpenPicker] = useState<"background" | "stamp" | null>(
    null,
  );
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (openPicker) dialogRef.current?.showModal();
  }, [openPicker]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/draft")
      .then(async (response) => {
        if (!response.ok) throw new Error("Draft load failed.");
        const stored: Draft | null = await response.json();
        if (cancelled) return;
        if (stored) setDraft(stored);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setDraftError("Draft storage is unavailable. Reload to retry.");
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const timeout = window.setTimeout(() => {
      setSaving(true);
      saveDraft(draft)
        .then(() => {
          setSaving(false);
          setDraftError("");
          try {
            localStorage.removeItem(DRAFT_KEY);
          } catch {
            /* storage may be disabled */
          }
        })
        .catch((error: unknown) => {
          setSaving(false);
          const reason =
            error instanceof TypeError
              ? "network error — is the app server running on this origin?"
              : error instanceof Error
                ? error.message
                : "unknown error";
          setDraftError(`Draft couldn't be saved (${reason})`);
        });
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [draft, loaded]);

  const videoId = youtubeId(draft.music);
  const paragraphs = useMemo(() => parseParagraphs(draft.body), [draft.body]);

  const set =
    (key: keyof typeof draft) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft((d) => ({ ...d, [key]: e.target.value }));

  const uploadBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (
      !/^image\/(png|jpe?g|webp)$/.test(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setError("Background must be a PNG, JPEG, or WebP under 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCustomBg(String(reader.result));
      setError("");
      setOpenPicker(null);
    };
    reader.onerror = () => setError("Couldn't read that background image.");
    reader.readAsDataURL(file);
  };

  const backgroundId =
    !draft.background || draft.background === "photo"
      ? "alpine-lake"
      : draft.background;
  const stampId =
    !draft.stamp || draft.stamp === "bear" ? "bear-stamp" : draft.stamp;

  const build = (): Letter | null => {
    if (paragraphs.length === 0) {
      setError(
        "Write at least one paragraph first — separate paragraphs with a blank line.",
      );
      return null;
    }
    if (draft.music.trim() && !videoId) {
      setError(
        "That doesn't look like a YouTube link. Paste a watch, youtu.be, or Shorts URL.",
      );
      return null;
    }
    setError("");
    const days = Number(draft.expiresDays ?? 0);
    return {
      title: draft.title.trim(),
      author: draft.author.trim(),
      music: draft.music.trim(),
      paragraphs,
      background: customBg || backgroundId,
      stamp: stampId,
      ...(days > 0
        ? { expiresAt: new Date(Date.now() + days * 86_400_000).toISOString() }
        : {}),
    };
  };

  const remember = (id: string, token: string, title: string) => {
    setMine((current) => {
      const next = {
        ...current,
        [id]: {
          token,
          title,
          createdAt: current[id]?.createdAt ?? new Date().toISOString(),
        },
      };
      try {
        localStorage.setItem(TOKENS_KEY, JSON.stringify(next));
      } catch {
        /* storage may be disabled */
      }
      return next;
    });
  };

  const loadIntoEditor = async (id: string) => {
    const response = await fetch(`/api/letters/${id}`);
    if (!response.ok) {
      setError("Couldn't open that letter for editing.");
      return;
    }
    const letter: Letter = await response.json();
    const days = letter.expiresAt
      ? Math.max(
          0,
          Math.ceil(
            (new Date(letter.expiresAt).getTime() - Date.now()) / 86_400_000,
          ),
        )
      : 0;
    setCustomBg(
      letter.background?.startsWith("data:") ? letter.background : "",
    );
    setDraft({
      title: letter.title,
      author: letter.author,
      music: letter.music,
      background: letter.background?.startsWith("data:")
        ? "alpine-lake"
        : letter.background,
      stamp: letter.stamp,
      expiresDays: days ? String(Math.min(days, 365)) : "",
      body: letter.paragraphs.join("\n\n"),
    });
    setEditingId(id);
    setError("");
    window.scrollTo({ top: 0 });
  };

  const deleteMine = async (id: string) => {
    if (!window.confirm("Delete this letter permanently?")) return;
    const response = await fetch(`/api/letters/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${mine[id]?.token ?? ""}` },
    }).catch(() => null);
    if (!response?.ok) {
      setError("Couldn't delete that letter.");
      return;
    }
    setMine((current) => {
      const next = { ...current };
      delete next[id];
      try {
        localStorage.setItem(TOKENS_KEY, JSON.stringify(next));
      } catch {
        /* storage may be disabled */
      }
      return next;
    });
    if (editingId === id) setEditingId("");
  };

  const publish = async (open: boolean) => {
    const letter = build();
    if (!letter || busy) return;
    setBusy(true);
    try {
      await saveDraft(draft);
      const editedToken = editingId ? mine[editingId]?.token : undefined;
      const response = await fetch(
        editingId ? `/api/letters/${editingId}` : "/api/letters",
        {
          method: editingId ? "PUT" : "POST",
          headers: editedToken
            ? { ...jsonHeaders, Authorization: `Bearer ${editedToken}` }
            : jsonHeaders,
          body: JSON.stringify(letter),
        },
      );
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(result?.error ?? "Couldn't save the letter. Try again.");
        return;
      }
      const result = await response.json();
      const id = editingId || result.id;
      if (!editingId && result.token) remember(id, result.token, letter.title);
      if (editingId) remember(id, editedToken ?? "", letter.title);
      const url = `${location.origin}${location.pathname}#/letter/${id}`;
      if (open) location.hash = `/letter/${id}`;
      else {
        setLink(url);
        setCopied(await copyText(url));
      }
    } catch {
      setError(
        "Couldn't save the letter. Check that MongoDB is running and try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="builder fade">
      <a className="builder-back" href="#/">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19 12H5" />
          <path d="m12 19-7-7 7-7" />
        </svg>
        Home
      </a>
      <header className="builder-head">
        <p className="eyebrow">Letter</p>
        <h1>Write a letter worth opening slowly.</h1>
        <p className="lede">
          One paragraph at a time, with music. <strong>Create letter</strong>{" "}
          opens the presentation;
          <strong> Share</strong> copies a public link anyone can open — no
          account needed.
        </p>
      </header>

      {draftError && (
        <p className="error" role="alert">
          {draftError}
        </p>
      )}
      {!loaded ? (
        <p role="status">{draftError ? "" : "Loading draft…"}</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void publish(true);
          }}
        >
          <label>
            Title
            <input
              value={draft.title}
              onChange={set("title")}
              placeholder="A letter, just because"
            />
          </label>
          <label>
            <span>
              From <span className="optional">(optional)</span>
            </span>
            <input
              value={draft.author}
              onChange={set("author")}
              placeholder="Your name"
            />
          </label>
          <label>
            <span>
              Music — YouTube link <span className="optional">(optional)</span>
            </span>
            <input
              value={draft.music}
              onChange={set("music")}
              placeholder="https://youtube.com/watch?v=…"
              inputMode="url"
            />
          </label>
          {draft.music.trim() && (
            <p className={videoId ? "music-ok" : "music-bad"}>
              {videoId
                ? "✓ YouTube link recognized. Audio is prepared before the letter is shared."
                : "⚠ That doesn't look like a YouTube link yet."}
            </p>
          )}
          <div className="catalog-triggers">
            <button
              type="button"
              className="catalog-trigger"
              onClick={() => setOpenPicker("background")}
            >
              {customBg ? (
                <img src={customBg} alt="" />
              ) : !customBg && draft.background === "none" ? (
                <span className="picker-none" aria-hidden="true" />
              ) : (
                <img src={thumbFor(backgroundThumbs, backgroundId)} alt="" />
              )}
              <span>
                Background:{" "}
                <strong>
                  {customBg
                    ? "Uploaded"
                    : draft.background === "none"
                      ? "None"
                      : BACKGROUNDS.find((bg) => bg.id === backgroundId)?.label}
                </strong>
              </span>
              <span className="catalog-change">Browse</span>
            </button>
            <button
              type="button"
              className="catalog-trigger stamp-trigger"
              onClick={() => setOpenPicker("stamp")}
            >
              {draft.stamp === "none" ? (
                <span className="picker-none" aria-hidden="true" />
              ) : (
                <img src={thumbFor(stampThumbs, stampId)} alt="" />
              )}
              <span>
                Stamp:{" "}
                <strong>
                  {draft.stamp === "none"
                    ? "None"
                    : STAMPS.find((stamp) => stamp.id === stampId)?.label}
                </strong>
              </span>
              <span className="catalog-change">Browse</span>
            </button>
          </div>
          <p className="hint">
            Uploads are PNG, JPEG, or WebP up to 5 MB, saved with the published
            letter but not kept in your draft.
          </p>

          {openPicker && (
            <dialog
              ref={dialogRef}
              className={`catalog-dialog ${openPicker}`}
              aria-label={
                openPicker === "background"
                  ? "Choose a background"
                  : "Choose a stamp"
              }
              onCancel={() => setOpenPicker(null)}
              onClick={(event) => {
                if (event.target === event.currentTarget) setOpenPicker(null);
              }}
            >
              <div className="catalog-head">
                <h2>{openPicker === "background" ? "Background" : "Stamp"}</h2>
                <button
                  type="button"
                  onClick={() => setOpenPicker(null)}
                  aria-label="Close catalog"
                >
                  ×
                </button>
              </div>
              <div className="catalog-grid">
                {openPicker === "background" ? (
                  <>
                    {BACKGROUNDS.map((bg) => (
                      <button
                        type="button"
                        key={bg.id}
                        className="catalog-tile"
                        aria-pressed={!customBg && backgroundId === bg.id}
                        onClick={() => {
                          setCustomBg("");
                          setDraft((d) => ({ ...d, background: bg.id }));
                          setOpenPicker(null);
                        }}
                      >
                        <img
                          src={thumbFor(backgroundThumbs, bg.id)}
                          alt=""
                          loading="lazy"
                        />
                        {bg.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="catalog-tile"
                      aria-pressed={!customBg && draft.background === "none"}
                      onClick={() => {
                        setCustomBg("");
                        setDraft((d) => ({ ...d, background: "none" }));
                        setOpenPicker(null);
                      }}
                    >
                      <span className="picker-none" aria-hidden="true" />
                      None
                    </button>
                    <label className="catalog-tile picker-upload">
                      {customBg ? (
                        <img src={customBg} alt="" />
                      ) : (
                        <span className="picker-none" aria-hidden="true">
                          ↑
                        </span>
                      )}
                      Upload background
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={uploadBg}
                        aria-label="Upload background image"
                      />
                    </label>
                  </>
                ) : (
                  <>
                    {STAMPS.map((stamp) => (
                      <button
                        type="button"
                        key={stamp.id}
                        className="catalog-tile"
                        aria-pressed={stampId === stamp.id}
                        onClick={() => {
                          setDraft((d) => ({ ...d, stamp: stamp.id }));
                          setOpenPicker(null);
                        }}
                      >
                        <img
                          src={thumbFor(stampThumbs, stamp.id)}
                          alt=""
                          loading="lazy"
                        />
                        {stamp.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="catalog-tile"
                      aria-pressed={draft.stamp === "none"}
                      onClick={() => {
                        setDraft((d) => ({ ...d, stamp: "none" }));
                        setOpenPicker(null);
                      }}
                    >
                      <span className="picker-none" aria-hidden="true" />
                      None
                    </button>
                  </>
                )}
              </div>
            </dialog>
          )}

          <label>
            Your letter
            <textarea
              value={draft.body}
              onChange={set("body")}
              rows={12}
              placeholder={
                "Dear you,\n\nWrite a paragraph…\n\nSeparate paragraphs with a blank line."
              }
            />
          </label>
          <p className="hint">
            {paragraphs.length} paragraph{paragraphs.length === 1 ? "" : "s"} ·
            separated by a blank line
            {saving
              ? " · Saving draft…"
              : loaded && !draftError
                ? " · Draft saved"
                : ""}
          </p>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {busy && (
            <p role="status">
              {videoId
                ? "Preparing audio and saving your letter…"
                : "Saving your letter…"}
            </p>
          )}

          <label>
            Link expires
            <select
              value={draft.expiresDays ?? ""}
              onChange={(e) =>
                setDraft((d) => ({ ...d, expiresDays: e.target.value }))
              }
            >
              <option value="">Never</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="365">1 year</option>
            </select>
          </label>

          <div className="actions">
            <button type="submit" className="btn primary" disabled={busy}>
              {editingId ? "Save changes →" : "Create letter →"}
            </button>
            {editingId && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => setEditingId("")}
              >
                Cancel edit
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void publish(false)}
            >
              {copied ? "Link copied!" : "Share letter"}
            </button>
          </div>
          {link && (
            <label>
              Public link
              <input
                readOnly
                value={link}
                onFocus={(e) => e.currentTarget.select()}
              />
            </label>
          )}
          <p className="hint">
            Your draft is saved for this browser. Anyone with the public link
            can read the published letter.
          </p>
        </form>
      )}

      {Object.keys(mine).length > 0 && (
        <section className="my-letters" aria-label="Your letters">
          <h2>Your letters</h2>
          <ul>
            {Object.entries(mine).map(([id, entry]) => (
              <li key={id}>
                <span className="my-letter-title">
                  {entry.title || "Untitled letter"}
                  <span className="hint">
                    {" "}
                    · {new Date(entry.createdAt).toLocaleDateString()}
                  </span>
                </span>
                <span className="my-letter-actions">
                  <a href={`#/letter/${id}`}>Open</a>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        `${location.origin}${location.pathname}#/letter/${id}`,
                      )
                    }
                  >
                    Copy link
                  </button>
                  <button type="button" onClick={() => void loadIntoEditor(id)}>
                    Edit
                  </button>
                  <button type="button" onClick={() => void deleteMine(id)}>
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

/* ------------------------------ Present ------------------------------ */

function Present({ letter }: { letter: Letter }) {
  // stage: -1 = cover, 0..n-1 = paragraphs, n = closing screen
  const [stage, setStage] = useState(-1);
  const presentationRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const previousCard = useRef<DOMRect | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [musicStarted, setMusicStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const videoId = youtubeId(letter.music);
  const backgroundEntry =
    BACKGROUNDS.find((bg) => bg.id === letter.background) ?? BACKGROUNDS[0];
  const letterBackground =
    letter.background === "none"
      ? "none"
      : letter.background?.startsWith("data:")
        ? `url("${letter.background}")`
        : `url("${backgroundEntry.src}")`;
  const stampEntry =
    STAMPS.find((stamp) => stamp.id === letter.stamp) ?? STAMPS[0];
  const n = letter.paragraphs.length;

  useEffect(() => {
    const sync = () =>
      setFullscreen(document.fullscreenElement === presentationRef.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = async () => {
    const presentation = presentationRef.current;
    if (!presentation) return;
    setFullscreenError(false);
    try {
      if (document.fullscreenElement === presentation)
        await document.exitFullscreen();
      else await presentation.requestFullscreen();
    } catch {
      setFullscreenError(true);
    }
  };

  const captureCard = useCallback(() => {
    const card =
      sheetRef.current?.querySelector<HTMLElement>(".cover, .reading");
    if (card) previousCard.current = card.getBoundingClientRect();
  }, []);
  const go = useCallback(
    (target: number) => {
      captureCard();
      setStage(target);
    },
    [captureCard],
  );
  const next = useCallback(() => {
    captureCard();
    setStage((s) => Math.min(s + 1, n));
  }, [captureCard, n]);
  const prev = useCallback(() => {
    captureCard();
    setStage((s) => Math.max(s - 1, -1));
  }, [captureCard]);

  // Morph the new card from the old card's size/position instead of jumping.
  useLayoutEffect(() => {
    const previous = previousCard.current;
    previousCard.current = null;
    const card =
      sheetRef.current?.querySelector<HTMLElement>(".cover, .reading");
    if (
      !previous ||
      !card ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx =
      previous.left + previous.width / 2 - (rect.left + rect.width / 2);
    const dy =
      previous.top + previous.height / 2 - (rect.top + rect.height / 2);
    card.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${previous.width / rect.width}, ${previous.height / rect.height})`,
        },
        { transform: "none" },
      ],
      { duration: 550, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [stage]);

  const playMusic = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.paused) return;
    void audio.play().catch((error: DOMException) => {
      if (error.name === "NotAllowedError") {
        audio.muted = true;
        setMuted(true);
      } else if (error.name !== "AbortError") {
        setAudioFailed(true);
      }
    });
  }, []);

  const open = useCallback(() => {
    go(0);
    setMusicStarted(true);
    playMusic();
  }, [go, playMusic]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.key === " " || e.key === "Enter") &&
        e.target instanceof Element &&
        e.target.closest("button, a")
      )
        return;
      if (e.key === "ArrowRight" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (stage === -1) open();
        else next();
      }
      if (e.key === "ArrowLeft" || e.key === "Backspace") prev();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [next, open, prev, stage]);

  const toggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !audio.muted;
    setMuted(audio.muted);
    if (!audio.muted) playMusic();
  };

  const share = async () => {
    if (await copyText(location.href)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <main
      className={`present${letter.background === "none" ? " no-bg" : ""}`}
      ref={presentationRef}
      style={{ "--letter-bg": letterBackground } as React.CSSProperties}
    >
      <span className="sr-only" aria-live="polite">
        {stage === -1
          ? `${letter.title || "Untitled letter"}${letter.author ? `, from ${letter.author}` : ""}`
          : stage < n
            ? `Paragraph ${stage + 1} of ${n}`
            : "End of letter"}
      </span>
      <div className="present-bar">
        <a href="#/write" className="bar-link">
          <ToolbarIcon name="edit" label="Write your own" />
        </a>
        {videoId && musicStarted && !audioFailed && (
          <button type="button" className="bar-link" onClick={toggleMute}>
            <ToolbarIcon
              name={muted ? "volumeOff" : "volumeUp"}
              label={muted ? "Unmute music" : "Mute music"}
            />
          </button>
        )}
        {document.fullscreenEnabled && (
          <button type="button" className="bar-link" onClick={toggleFullscreen}>
            <ToolbarIcon
              name={fullscreen ? "fullscreenExit" : "fullscreen"}
              label={fullscreen ? "Exit full screen" : "Full screen"}
            />
          </button>
        )}
        <button type="button" className="bar-link" onClick={share}>
          <ToolbarIcon
            name={copied ? "check" : "share"}
            label={copied ? "Link copied" : "Share"}
          />
        </button>
      </div>

      <section
        className="sheet"
        ref={sheetRef}
        key={stage}
        onClick={
          stage >= 0
            ? (event) => {
                if (
                  event.target instanceof Element &&
                  event.target.closest("button, a")
                )
                  return;
                const { left, width } =
                  event.currentTarget.getBoundingClientRect();
                const position = (event.clientX - left) / width;
                if (position < 1 / 3) prev();
                if (position > 2 / 3) next();
              }
            : undefined
        }
      >
        {stage === -1 ? (
          <button type="button" className="cover fade" onClick={open}>
            <span className="cover-title">
              {letter.title || "Untitled letter"}
            </span>
            {letter.stamp !== "none" && (
              <img
                className="cover-stamp"
                src={stampEntry.src}
                alt=""
                width="736"
                height="1104"
              />
            )}
            <span className="cover-kicker">A letter for you</span>
            {letter.author && (
              <span className="cover-sender">from {letter.author}</span>
            )}
            <span className="cover-hint">
              Tap to open{videoId ? " · with music" : ""}
            </span>
          </button>
        ) : stage < n ? (
          <div className="reading fade">
            <p className="paragraph">{letter.paragraphs[stage]}</p>
          </div>
        ) : (
          <div className="cover closing fade">
            <div className="closing-signature">
              {letter.author && <span className="signature-prefix">from</span>}
              <p className="cover-title">{letter.author || "— fin —"}</p>
            </div>
            <span className="cover-kicker">End of letter</span>
            <div className="closing-actions">
              <button type="button" onClick={() => go(-1)}>
                Read again
              </button>
              <a href="#/write">Create your own letter</a>
            </div>
          </div>
        )}
      </section>

      {stage >= 0 && (
        <div
          className="progress"
          role="progressbar"
          aria-label="Reading progress"
          aria-valuemin={0}
          aria-valuemax={n + 1}
          aria-valuenow={stage + 1}
        >
          <span style={{ width: `${((stage + 1) / (n + 1)) * 100}%` }} />
        </div>
      )}

      {videoId && (
        <audio
          ref={audioRef}
          src={`/api/audio/${videoId}`}
          preload="none"
          loop
          hidden
          onError={() => setAudioFailed(true)}
        />
      )}
      {musicStarted && audioFailed && (
        <p className="hint music-status" role="status">
          Music unavailable.
        </p>
      )}
      {fullscreenError && (
        <p className="hint music-status" role="status">
          Couldn’t switch full screen mode.
        </p>
      )}
    </main>
  );
}

// Google Material Icons, rendered as SVG so they don't require an icon font.
const toolbarIcons = {
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.04a.996.996 0 000-1.41l-2.5-2.5a.996.996 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.99-1.67z",
  volumeUp:
    "M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 8v8a4.5 4.5 0 002.5-4zM14 3.23v2.06a7 7 0 010 13.42v2.06a9 9 0 000-17.54z",
  volumeOff:
    "M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12a9 9 0 00-7-8.77v2.06A7 7 0 0119 12zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.43.93-2.25 1.19v2.06c1.37-.31 2.62-.95 3.67-1.83L19.73 21 21 19.73 4.27 3zM12 4 9.91 6.09 12 8.18V4z",
  fullscreen:
    "M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z",
  fullscreenExit:
    "M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z",
  share:
    "M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7a3.3 3.3 0 000-1.4l7.05-4.11A3 3 0 1015 5c0 .24.03.47.09.7L8.04 9.81a3 3 0 100 4.38l7.12 4.16c-.05.21-.08.43-.08.65A2.92 2.92 0 1018 16.08z",
  check: "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
};

function ToolbarIcon({
  name,
  label,
}: {
  name: keyof typeof toolbarIcons;
  label: string;
}) {
  return (
    <>
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d={toolbarIcons[name]} />
      </svg>
      <span className="bar-label">{label}</span>
    </>
  );
}
