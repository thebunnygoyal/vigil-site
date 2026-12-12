// Market weather: the state of the whole market when each tag was issued,
// from four CoinMarketCap calls an hour (4 credits).
//
//   /v3/fear-and-greed/latest           CMC's Fear and Greed index, 0 to 100
//   /v1/altcoin-season-index/latest     how much of the market's gains go to altcoins
//   /v1/global-metrics/quotes/latest    total market cap and its 24-hour change
//   /v2/cryptocurrency/quotes/latest    SOL price, to compare a token's move with its chain's
//
// /v3/fear-and-greed/historical (1 credit) fills the days before the feature existed.

import type { Cmc, Receipt } from "./cmc.ts";
import { CmcError } from "./cmc.ts";
import { type DB, saveReceipt } from "./db.ts";

export interface Weather {
  at: number;
  kind: "hourly" | "daily";
  fng: number | null;
  fngLabel: string | null;
  alt: number | null;
  mcap: number | null;
  mcapChange: number | null; // percent, 24h
  btcDom: number | null;
  sol: number | null;
  solChange: number | null; // percent, 24h
  receipts: string[];
}

const num = (v: unknown) => { const x = Number(v); return v == null || v === "" || !Number.isFinite(x) ? null : x; };

// Pure: four responses (any of which may be null) into one reading.
export function readWeather(parts: { fng?: any; alt?: any; global?: any; sol?: any }, at: number, receipts: string[] = []): Weather {
  const q = parts.global?.quote?.USD;
  const solRow = parts.sol?.SOL ? (Array.isArray(parts.sol.SOL) ? parts.sol.SOL.find((x: any) => x.id === 5426) ?? parts.sol.SOL[0] : parts.sol.SOL) : null;
  return {
    at, kind: "hourly",
    fng: num(parts.fng?.value), fngLabel: parts.fng?.value_classification ?? null,
    alt: num(parts.alt?.altcoin_index),
    mcap: num(q?.total_market_cap), mcapChange: num(q?.total_market_cap_yesterday_percentage_change),
    btcDom: num(parts.global?.btc_dominance),
    sol: num(solRow?.quote?.USD?.price), solChange: num(solRow?.quote?.USD?.percent_change_24h),
    receipts,
  };
}

// The mood bands CMC itself uses for the index.
export const mood = (v: number | null) => (v == null ? null : v < 25 ? "Extreme fear" : v < 45 ? "Fear" : v < 55 ? "Neutral" : v < 75 ? "Greed" : "Extreme greed");

export async function recordWeather(cmc: Cmc, db: DB, now = Date.now()): Promise<Weather> {
  const receipts: Receipt[] = [];
  const get = async (ep: string, params: Record<string, string | number> = {}) => {
    try {
      const r = await cmc.get(ep, params);
      receipts.push(r.receipt);
      return r.data;
    } catch (e) {
      if (e instanceof CmcError) { receipts.push(e.receipt); return null; }
      throw e;
    }
  };
  const fng = await get("/v3/fear-and-greed/latest");
  const alt = await get("/v1/altcoin-season-index/latest");
  const global = await get("/v1/global-metrics/quotes/latest");
  const sol = await get("/v2/cryptocurrency/quotes/latest", { id: 5426 });
  for (const r of receipts) saveReceipt(db, r);
  const w = readWeather({ fng, alt, global, sol: sol ? { SOL: sol["5426"] ?? sol.SOL } : null }, now, receipts.map((r) => r.id));
  saveWeather(db, w);
  return w;
}

export async function backfillFearGreed(cmc: Cmc, db: DB, days = 30) {
  try {
    const { data, receipt } = await cmc.get<any[]>("/v3/fear-and-greed/historical", { limit: days });
    saveReceipt(db, receipt);
    for (const d of data ?? []) {
      const at = Number(d.timestamp) * 1000;
      if (db.prepare(`SELECT 1 FROM weather WHERE at=?`).get(at)) continue;
      saveWeather(db, { at, kind: "daily", fng: num(d.value), fngLabel: d.value_classification ?? null, alt: null, mcap: null, mcapChange: null, btcDom: null, sol: null, solChange: null, receipts: [receipt.id] });
    }
    return (data ?? []).length;
  } catch (e) {
    if (e instanceof CmcError) { saveReceipt(db, e.receipt); return 0; }
    throw e;
  }
}

export function saveWeather(db: DB, w: Weather) {
  db.prepare(`INSERT OR REPLACE INTO weather (at, kind, data) VALUES (?, ?, ?)`).run(w.at, w.kind, JSON.stringify(w));
}

// The reading in force at a moment: the latest hourly one before it within 3 hours,
// else that day's daily Fear and Greed value.
export function weatherAt(db: DB, at: number): Weather | null {
  const h = db.prepare(`SELECT data FROM weather WHERE kind='hourly' AND at <= ? AND at > ? ORDER BY at DESC LIMIT 1`).get(at, at - 3 * 3_600_000) as any;
  if (h) return JSON.parse(h.data);
  const d = db.prepare(`SELECT data FROM weather WHERE kind='daily' AND at <= ? AND at > ? ORDER BY at DESC LIMIT 1`).get(at, at - 2 * 86_400_000) as any;
  return d ? JSON.parse(d.data) : null;
}

export function latestWeather(db: DB) {
  const r = db.prepare(`SELECT data FROM weather WHERE kind='hourly' ORDER BY at DESC LIMIT 1`).get() as any;
  return r ? (JSON.parse(r.data) as Weather) : null;
}

export function weatherHistory(db: DB, hours = 72) {
  return (db.prepare(`SELECT data FROM weather WHERE at > ? ORDER BY at`).all(Date.now() - hours * 3_600_000) as any[]).map((r) => JSON.parse(r.data) as Weather);
}

export const lastWeatherAt = (db: DB) => Number((db.prepare(`SELECT MAX(at) m FROM weather WHERE kind='hourly'`).get() as any)?.m ?? 0);

// How tokens tagged in each market mood did by their 1-hour check.
export function moodStudy(db: DB) {
  const rows = db
    .prepare(
      `SELECT t.cert_at, t.verdict, c.status FROM tokens t JOIN checks c ON c.chain=t.chain AND c.address=t.address AND c.label='1h'
       WHERE t.source='live' AND COALESCE(t.liq0,0) >= 1000`,
    )
    .all() as any[];
  const bands = ["Extreme fear", "Fear", "Neutral", "Greed", "Extreme greed"].map((label) => ({ label, n: 0, dead: 0, red: 0, redDead: 0, rate: null as number | null }));
  let unstamped = 0;
  for (const r of rows) {
    const w = weatherAt(db, r.cert_at);
    const b = bands.find((x) => x.label === w?.fngLabel);
    if (!b) { unstamped++; continue; }
    b.n++;
    const dead = r.status !== "ALIVE";
    if (dead) b.dead++;
    if (r.verdict === "RED") { b.red++; if (dead) b.redDead++; }
  }
  for (const b of bands) b.rate = b.n ? b.dead / b.n : null;
  return { bands, stamped: rows.length - unstamped, unstamped };
}
