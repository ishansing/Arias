// shortcut: per-process counters; move to Redis/shared store if the app ever runs multiple instances.
const hits = new Map<string, { count: number; reset: number }>();

export function rateLimited(
  key: string,
  max: number,
  windowMs = 60_000,
): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.reset <= now) {
    if (hits.size > 1000) {
      for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    }
    hits.set(key, { count: 1, reset: now + windowMs });
    return false;
  }
  entry.count++;
  return entry.count > max;
}
