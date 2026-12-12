// How good were the calls? Everything here is computed from stored rows; no API calls.

import type { DB } from "./db.ts";
import { HORIZONS } from "./pipeline.ts";

const DEAD = new Set(["DIED", "RUGGED", "VANISHED"]);

export interface Bucket {
  n: number;
  dead: number;
  rugged: number;
  died: number;
  vanished: number;
  alive: number;
  deathRate: number | null;
  ci: [number, number] | null; // 95% Wilson interval on deathRate
}

const empty = (): Bucket => ({ n: 0, dead: 0, rugged: 0, died: 0, vanished: 0, alive: 0, deathRate: null, ci: null });

// 95% Wilson score interval: honest about small samples, never outside 0..1.
export function wilson(k: number, n: number, z = 1.96): [number, number] | null {
  if (!n) return null;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

function add(b: Bucket, status: string) {
  b.n++;
  if (status === "RUGGED") b.rugged++;
  else if (status === "DIED") b.died++;
  else if (status === "VANISHED") b.vanished++;
  else b.alive++;
  if (DEAD.has(status)) b.dead++;
  b.deathRate = b.dead / b.n;
  b.ci = wilson(b.dead, b.n);
}

export function scoreboard(db: DB) {
  const births = db.prepare(`SELECT verdict, COUNT(*) n FROM tokens WHERE source='live' AND COALESCE(liq0, 0) >= 1000 GROUP BY verdict`).all() as { verdict: string; n: number }[];
  const total = births.reduce((s, b) => s + b.n, 0);
  const since = db.prepare(`SELECT MIN(cert_at) t FROM tokens WHERE source='live'`).get() as { t: number | null };

  const horizons = HORIZONS.map(({ label }) => {
    const rows = db
      .prepare(
        `SELECT t.verdict, t.reasons, c.status FROM tokens t JOIN checks c ON c.chain=t.chain AND c.address=t.address
         WHERE t.source='live' AND c.label=? AND COALESCE(t.liq0, 0) >= 1000`,
      )
      .all(label) as { verdict: string; reasons: string; status: string }[];
    const byVerdict: Record<string, Bucket> = { RED: empty(), AMBER: empty(), GREEN: empty() };
    const all = empty();
    // Per signal: how often tokens died when the signal fired vs when it did not.
    const fired = new Map<string, { text: string; with: Bucket }>();
    for (const r of rows) {
      add(byVerdict[r.verdict] ?? (byVerdict[r.verdict] = empty()), r.status);
      add(all, r.status);
      const seen = new Set<string>();
      for (const reason of JSON.parse(r.reasons) as { id: string; kind: string; text: string }[]) {
        if (reason.kind === "ok" || seen.has(reason.id)) continue;
        seen.add(reason.id);
        const s = fired.get(reason.id) ?? { text: reason.text.replace(/[\d.]+%|\$[\d.]+[kM]?|\d+ /g, "…").trim(), with: empty() };
        add(s.with, r.status);
        fired.set(reason.id, s);
      }
    }
    const signals = [...fired.entries()]
      .map(([id, s]) => {
        const without = empty();
        // tokens at this horizon without the signal
        const withoutN = all.n - s.with.n;
        const withoutDead = all.dead - s.with.dead;
        without.n = withoutN;
        without.dead = withoutDead;
        without.deathRate = withoutN ? withoutDead / withoutN : null;
        without.ci = wilson(withoutDead, withoutN);
        return { id, example: s.text, with: s.with, without, lift: s.with.deathRate !== null && without.deathRate ? s.with.deathRate / without.deathRate : null };
      })
      .filter((s) => s.with.n >= 3)
      .sort((a, b) => (b.lift ?? 0) - (a.lift ?? 0));
    const red = byVerdict.RED.deathRate;
    const green = byVerdict.GREEN.deathRate;
    // What a trader following the tags would have got, against buying everything.
    const R = byVerdict.RED, G = byVerdict.GREEN;
    const policy = all.n
      ? {
          skipRed: { deathsAvoided: all.dead ? R.dead / all.dead : null, survivorsMissed: all.alive ? R.alive / all.alive : null, deathRate: all.n - R.n ? (all.dead - R.dead) / (all.n - R.n) : null },
          onlyGreen: { deathsAvoided: all.dead ? (all.dead - G.dead) / all.dead : null, survivorsKept: all.alive ? G.alive / all.alive : null, deathRate: G.n ? G.dead / G.n : null },
        }
      : null;
    return { label, graded: all.n, all, byVerdict, lift: red !== null && green ? red / green : null, policy, signals };
  });

  const credits = db.prepare(`SELECT COALESCE(SUM(credits),0) c, COUNT(*) calls FROM receipts`).get() as { c: number; calls: number };
  return { births: Object.fromEntries(births.map((b) => [b.verdict, b.n])), total, since: since.t, horizons, credits: Number(credits.c), calls: Number(credits.calls) };
}
