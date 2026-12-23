import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import bearStamp from "./assets/bear_stamp.jpg";
import catalogBackground from "./bg.jpg";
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
  const [customBg, setCustomBg] = useState("");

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

  const uploadBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Background must be a PNG, JPEG, or WebP under 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { setCustomBg(String(reader.result)); setError(""); };
    reader.onerror = () => setError("Couldn't read that background image.");
    reader.readAsDataURL(file);
  };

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
    return {
      title: draft.title.trim(), author: draft.author.trim(), music: draft.music.trim(), paragraphs,
      background: customBg || draft.background || "photo", stamp: draft.stamp || "bear",
    };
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
        <fieldset className="picker">
          <legend>Background</legend>
          <div className="picker-options">
            <label className="picker-option">
              <input type="radio" name="background" checked={!customBg && (draft.background ?? "photo") === "photo"}
                onChange={() => { setCustomBg(""); setDraft((d) => ({ ...d, background: "photo" })); }} />
              <img src={catalogBackground} alt="" /> Catalog photo
            </label>
            <label className="picker-option">
              <input type="radio" name="background" checked={!customBg && draft.background === "none"}
                onChange={() => { setCustomBg(""); setDraft((d) => ({ ...d, background: "none" })); }} />
              <span className="picker-none" aria-hidden="true" /> None
            </label>
            <label className="picker-option picker-upload">
              <input type="radio" name="background" checked={!!customBg} readOnly />
               {customBg
                ? <img src={customBg} alt="" />
                : <span className="picker-none" aria-hidden="true">↑</span>}
              Upload background
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadBg} aria-label="Upload background image" />
            </label>
          </div>
          <p className="hint">PNG, JPEG, or WebP up to 5 MB. It’s saved with the published letter, not kept in your draft.</p>
        </fieldset>

        <fieldset className="picker">
          <legend>Stamp</legend>
          <div className="picker-options">
            <label className="picker-option">
              <input type="radio" name="stamp" checked={(draft.stamp ?? "bear") === "bear"}
                onChange={() => setDraft((d) => ({ ...d, stamp: "bear" }))} />
              <img src={bearStamp} alt="" /> Bear stamp
            </label>
            <label className="picker-option">
              <input type="radio" name="stamp" checked={draft.stamp === "none"}
                onChange={() => setDraft((d) => ({ ...d, stamp: "none" }))} />
              <span className="picker-none" aria-hidden="true" /> None
            </label>
          </div>
        </fieldset>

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

  const captureCard = useCallback(() => {
    const card = sheetRef.current?.querySelector<HTMLElement>(".cover, .reading");
    if (card) previousCard.current = card.getBoundingClientRect();
  }, []);
  const go = useCallback((target: number) => {
    captureCard();
    setStage(target);
  }, [captureCard]);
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
    const card = sheetRef.current?.querySelector<HTMLElement>(".cover, .reading");
    if (!previous || !card || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = previous.left + previous.width / 2 - (rect.left + rect.width / 2);
    const dy = previous.top + previous.height / 2 - (rect.top + rect.height / 2);
    card.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${previous.width / rect.width}, ${previous.height / rect.height})` },
      { transform: "none" },
    ], { duration: 550, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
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
    <main
      className={`present${letter.background === "none" ? " no-bg" : ""}`}
      ref={presentationRef}
      style={{ "--letter-bg": letter.background === "none" ? "none" : letter.background?.startsWith("data:") ? `url("${letter.background}")` : `url("${catalogBackground}")` } as React.CSSProperties}
    >
      <div className="present-bar">
        <a href="#/" className="bar-link">
          <ToolbarIcon name="edit" label="Write your own" />
        </a>
        {videoId && musicStarted && !audioFailed && (
          <button type="button" className="bar-link" onClick={toggleMute}>
            <ToolbarIcon name={muted ? "volumeOff" : "volumeUp"} label={muted ? "Unmute music" : "Mute music"} />
          </button>
        )}
        {document.fullscreenEnabled && (
          <button type="button" className="bar-link" onClick={toggleFullscreen}>
            <ToolbarIcon name={fullscreen ? "fullscreenExit" : "fullscreen"} label={fullscreen ? "Exit full screen" : "Full screen"} />
          </button>
        )}
        <button type="button" className="bar-link" onClick={share}>
          <ToolbarIcon name={copied ? "check" : "share"} label={copied ? "Link copied" : "Share"} />
        </button>
      </div>

      <section
        className="sheet"
        ref={sheetRef}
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
            <span className="cover-title">{letter.title || "Untitled letter"}</span>
            {letter.stamp !== "none" && <img className="cover-stamp" src={bearStamp} alt="" width="736" height="1104" />}
            <span className="cover-kicker">A letter for you</span>
            {letter.author && <span className="cover-sender">from {letter.author}</span>}
            <span className="cover-hint">Tap to open{videoId ? " · with music" : ""}</span>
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
              <button type="button" onClick={() => go(-1)}>Read again</button>
              <a href="#/">Create your own letter</a>
            </div>
          </div>
        )}
      </section>

      {stage >= 0 && (
        <div className="progress" role="progressbar" aria-label="Reading progress" aria-valuemin={0} aria-valuemax={n + 1} aria-valuenow={stage + 1}>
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
      {musicStarted && audioFailed && <p className="hint music-status" role="status">Music unavailable.</p>}
      {fullscreenError && <p className="hint music-status" role="status">Couldn’t switch full screen mode.</p>}
    </main>
  );
}

// Google Material Icons, rendered as SVG so they don't require an icon font.
const toolbarIcons = {
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.04a.996.996 0 000-1.41l-2.5-2.5a.996.996 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.99-1.67z",
  volumeUp: "M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 8v8a4.5 4.5 0 002.5-4zM14 3.23v2.06a7 7 0 010 13.42v2.06a9 9 0 000-17.54z",
  volumeOff: "M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12a9 9 0 00-7-8.77v2.06A7 7 0 0119 12zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.43.93-2.25 1.19v2.06c1.37-.31 2.62-.95 3.67-1.83L19.73 21 21 19.73 4.27 3zM12 4 9.91 6.09 12 8.18V4z",
  fullscreen: "M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z",
  fullscreenExit: "M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z",
  share: "M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7a3.3 3.3 0 000-1.4l7.05-4.11A3 3 0 1015 5c0 .24.03.47.09.7L8.04 9.81a3 3 0 100 4.38l7.12 4.16c-.05.21-.08.43-.08.65A2.92 2.92 0 1018 16.08z",
  check: "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
};

function ToolbarIcon({ name, label }: { name: keyof typeof toolbarIcons; label: string }) {
  return (
    <>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        <path d={toolbarIcons[name]} />
      </svg>
      <span className="bar-label">{label}</span>
    </>
  );
}
