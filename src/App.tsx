import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { decodeLetter, parseParagraphs, youtubeId, type Draft, type Letter } from "./lib";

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
  } catch { /* fall through to the sample */ }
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
    try { copied = document.execCommand("copy"); } catch { /* show the link instead */ }
    ta.remove();
    return copied;
  }
}

export default function App() {
  const hash = useHashRoute();
  const id = hash.match(/^#\/letter\/([0-9a-f-]{36})$/)?.[1];
  if (id) return <StoredLetter key={id} id={id} />;
  return <LegacyRoute hash={hash} />;
}

function StoredLetter({ id }: { id: string }) {
  const [letter, setLetter] = useState<Letter | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/letters/${id}`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(setLetter)
      .catch(() => { if (!controller.signal.aborted) setLetter(null); });
    return () => controller.abort();
  }, [id]);
  if (letter === undefined) return <main className="error-page" role="status">Opening letter…</main>;
  if (letter) return <Present letter={letter} />;
  return <main className="error-page"><h1>This letter couldn't be opened.</h1><a href="#/">Write your own letter</a></main>;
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
        <a className="btn" href="#/">Write your own letter</a>
      </main>
    );
  }
  return shared ? <Present key={hash} letter={shared} /> : <Builder />;
}

/* ------------------------------- Builder ------------------------------- */

const jsonHeaders = { "Content-Type": "application/json" };
let draftWrites = Promise.resolve();
function saveDraft(draft: Draft) {
  const write = draftWrites.then(async () => {
    const body = JSON.stringify(draft);
    const response = await fetch("/api/draft", { method: "PUT", headers: jsonHeaders, body, keepalive: new Blob([body]).size < 60_000 });
    if (!response.ok) throw new Error("Draft save failed.");
  });
  draftWrites = write.catch(() => {});
  return write;
}

function Builder() {
  const [draft, setDraft] = useState(loadDraft);
  const [loaded, setLoaded] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/draft")
      .then(async response => {
        if (!response.ok) throw new Error("Draft load failed.");
        const stored: Draft | null = await response.json();
        if (cancelled) return;
        if (stored) setDraft(stored);
        setLoaded(true);
      })
      .catch(() => { if (!cancelled) setDraftError("Draft storage is unavailable. Reload to retry."); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const timeout = window.setTimeout(() => {
      saveDraft(draft).then(() => {
        setDraftError("");
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage may be disabled */ }
      }).catch(() => setDraftError("Draft couldn't be saved."));
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [draft, loaded]);

  const videoId = youtubeId(draft.music);
  const paragraphs = useMemo(() => parseParagraphs(draft.body), [draft.body]);

  const set = (key: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  const build = (): Letter | null => {
    if (paragraphs.length === 0) {
      setError("Write at least one paragraph first — separate paragraphs with a blank line.");
      return null;
    }
    if (draft.music.trim() && !videoId) {
      setError("That doesn't look like a YouTube link. Paste a watch, youtu.be, or Shorts URL.");
      return null;
    }
    setError("");
    return { title: draft.title.trim(), author: draft.author.trim(), music: draft.music.trim(), paragraphs };
  };

  const publish = async (open: boolean) => {
    const letter = build();
    if (!letter || busy) return;
    setBusy(true);
    try {
      await saveDraft(draft);
      const response = await fetch("/api/letters", { method: "POST", headers: jsonHeaders, body: JSON.stringify(letter) });
      if (!response.ok) {
        const result = await response.json();
        setError(result?.error ?? "Couldn't save the letter. Try again.");
        return;
      }
      const { id } = await response.json();
      const url = `${location.origin}${location.pathname}#/letter/${id}`;
      if (open) location.hash = `/letter/${id}`;
      else {
        setLink(url);
        setCopied(await copyText(url));
      }
    } catch {
      setError("Couldn't save the letter. Check that MongoDB is running and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="builder">
      <header className="builder-head">
        <p className="eyebrow">Letter</p>
        <h1>Write a letter worth opening slowly.</h1>
        <p className="lede">
          One paragraph at a time, with music. <strong>Create letter</strong> opens the presentation;
          <strong> Share</strong> copies a public link anyone can open — no account needed.
        </p>
      </header>

      {draftError && <p className="error" role="alert">{draftError}</p>}
      {!loaded ? <p role="status">{draftError ? "" : "Loading draft…"}</p> : (
      <form onSubmit={(e) => { e.preventDefault(); void publish(true); }}>
        <label>
          Title
          <input value={draft.title} onChange={set("title")} placeholder="A letter, just because" />
        </label>
        <label>
          <span>From <span className="optional">(optional)</span></span>
          <input value={draft.author} onChange={set("author")} placeholder="Your name" />
        </label>
        <label>
          <span>Music — YouTube link <span className="optional">(optional)</span></span>
          <input value={draft.music} onChange={set("music")} placeholder="https://youtube.com/watch?v=…" inputMode="url" />
        </label>
        {draft.music.trim() && (
          <p className={videoId ? "music-ok" : "music-bad"}>
            {videoId ? "✓ YouTube link recognized. Audio is prepared before the letter is shared." : "⚠ That doesn't look like a YouTube link yet."}
          </p>
        )}
        <label>
          Your letter
          <textarea
            value={draft.body}
            onChange={set("body")}
            rows={12}
            placeholder={"Dear you,\n\nWrite a paragraph…\n\nSeparate paragraphs with a blank line."}
          />
        </label>
        <p className="hint">{paragraphs.length} paragraph{paragraphs.length === 1 ? "" : "s"} · separated by a blank line</p>

        {error && <p className="error" role="alert">{error}</p>}
        {busy && <p role="status">{videoId ? "Preparing audio and saving your letter…" : "Saving your letter…"}</p>}

        <div className="actions">
          <button type="submit" className="btn primary" disabled={busy}>Create letter →</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void publish(false)}>🔗 {copied ? "Link copied!" : "Share letter"}</button>
        </div>
        {link && <label>Public link<input readOnly value={link} onFocus={e => e.currentTarget.select()} /></label>}
        <p className="hint">Your draft is saved for this browser. Anyone with the public link can read the published letter.</p>
      </form>
      )}
    </main>
  );
}

/* ------------------------------ Present ------------------------------ */

function Present({ letter }: { letter: Letter }) {
  // stage: -1 = cover, 0..n-1 = paragraphs, n = closing screen
  const [stage, setStage] = useState(-1);
  const presentationRef = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [musicStarted, setMusicStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const videoId = youtubeId(letter.music);
  const n = letter.paragraphs.length;

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === presentationRef.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = async () => {
    const presentation = presentationRef.current;
    if (!presentation) return;
    setFullscreenError(false);
    try {
      if (document.fullscreenElement === presentation) await document.exitFullscreen();
      else await presentation.requestFullscreen();
    } catch {
      setFullscreenError(true);
    }
  };

  const next = useCallback(() => setStage((s) => Math.min(s + 1, n)), [n]);
  const prev = useCallback(() => setStage((s) => Math.max(s - 1, -1)), []);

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
    setStage(0);
    setMusicStarted(true);
    playMusic();
  }, [playMusic]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === " " || e.key === "Enter") && e.target instanceof Element && e.target.closest("button, a")) return;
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
    <main className="present" ref={presentationRef}>
      <div className="present-bar">
        <a href="#/" className="bar-link">✎ Write your own</a>
        {videoId && musicStarted && !audioFailed && (
          <button type="button" className="bar-link" onClick={toggleMute}>
            {muted ? "Unmute music" : "Mute music"}
          </button>
        )}
        {document.fullscreenEnabled && (
          <button type="button" className="bar-link" onClick={toggleFullscreen}>
            {fullscreen ? "Exit full screen" : "Full screen"}
          </button>
        )}
        <button type="button" className="bar-link" onClick={share}>🔗 {copied ? "Copied!" : "Share"}</button>
      </div>

      <section
        className="sheet"
        key={stage}
        onClick={stage >= 0 ? (event) => {
          if (event.target instanceof Element && event.target.closest("button, a")) return;
          const { left, width } = event.currentTarget.getBoundingClientRect();
          const position = (event.clientX - left) / width;
          if (position < 1 / 3) prev();
          if (position > 2 / 3) next();
        } : undefined}
      >
        {stage === -1 ? (
          <button type="button" className="cover fade" onClick={open}>
            <span className="cover-kicker">A letter for you</span>
            <span className="cover-title">{letter.title || "Untitled letter"}</span>
            {letter.author && <span className="cover-sender">from {letter.author}</span>}
            <span className="cover-hint">Tap to open{videoId ? " · with music" : ""}</span>
          </button>
        ) : stage < n ? (
          <div className="reading fade">
            <p className="counter">{stage + 1} / {n}</p>
            <p className="paragraph">{letter.paragraphs[stage]}</p>
          </div>
        ) : (
          <div className="closing fade">
            <p className="fin">— fin —</p>
            {letter.author && <p className="byline">{letter.author}</p>}
            <div className="actions center">
              <button type="button" className="btn" onClick={() => setStage(-1)}>↺ Read again</button>
              <a className="btn primary" href="#/">Create your own letter</a>
            </div>
          </div>
        )}
      </section>

      {stage >= 0 && <nav className="pager" aria-label="Letter pages">
        <button type="button" className="btn" onClick={prev}>← Back</button>
        <div className="progress" aria-hidden="true">
          <span style={{ width: `${((stage + 1) / (n + 1)) * 100}%` }} />
        </div>
        <button type="button" className="btn primary" onClick={next} disabled={stage === n}>
          Next →
        </button>
      </nav>}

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
      {musicStarted && audioFailed && <p className="hint music-status" role="status">Music unavailable.</p>}
      {fullscreenError && <p className="hint music-status" role="status">Couldn’t switch full screen mode.</p>}
    </main>
  );
}
