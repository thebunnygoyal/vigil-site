// Read-only views for the landing page and dashboard. No API calls.

import type { DB } from "./db.ts";

const LIVE = `source='live' AND COALESCE(liq0, 0) >= 1000`;
const HOUR = 3_600_000;

// Births per hour for the last `hours`, split by verdict.
export function births(db: DB, hours = 24, now = Date.now()) {
  const start = Math.floor((now - hours * HOUR) / HOUR) * HOUR;
  const rows = db
    .prepare(`SELECT CAST(cert_at / ${HOUR} AS INTEGER) * ${HOUR} AS h, verdict, COUNT(*) n FROM tokens WHERE ${LIVE} AND cert_at >= ? GROUP BY h, verdict`)
    .all(start) as { h: number; verdict: string; n: number }[];
  const out: { hour: number; RED: number; AMBER: number; GREEN: number }[] = [];
  for (let h = start; h <= now; h += HOUR) out.push({ hour: h, RED: 0, AMBER: 0, GREEN: 0 });
  for (const r of rows) {
    const b = out.find((x) => x.hour === Number(r.h));
    if (b && (r.verdict === "RED" || r.verdict === "AMBER" || r.verdict === "GREEN")) b[r.verdict] += Number(r.n);
  }
  return out;
}

// The first follow-up at which each token was found dead, with the move since birth.
export function deaths(db: DB, limit = 50) {
  return db
    .prepare(
      `SELECT t.chain, t.address, t.symbol, t.name, t.logo, t.verdict, t.risk, t.reasons, t.cert_at, t.born_at, t.price0, t.liq0,
              c.label, c.at, c.status, c.price, c.liq, c.receipt_id
       FROM checks c JOIN tokens t ON t.chain=c.chain AND t.address=c.address
       WHERE t.${LIVE} AND c.status != 'ALIVE'
         AND c.at = (SELECT MIN(c2.at) FROM checks c2 WHERE c2.chain=c.chain AND c2.address=c.address AND c2.status != 'ALIVE')
       ORDER BY c.at DESC LIMIT ?`,
    )
    .all(limit)
    .map((r: any) => ({
      chain: r.chain,
      address: r.address,
      symbol: r.symbol,
      name: r.name,
      logo: r.logo,
      verdict: r.verdict,
      risk: r.risk,
      topReason: (JSON.parse(r.reasons) as any[]).find((x) => x.kind === "hard" || x.kind === "risk")?.text ?? null,
      certAt: r.cert_at,
      ageAtCertMin: r.born_at ? Math.round((r.cert_at - r.born_at) / 60000) : null,
      foundAt: r.label,
      at: r.at,
      status: r.status,
      priceMove: r.price0 && r.price != null ? r.price / r.price0 - 1 : null,
      liq0: r.liq0,
      liq: r.liq,
      receiptId: r.receipt_id,
    }));
}

// Case files for the landing page: real calls with real outcomes.
// Red calls that died (the warning was right), green calls that lived, and
// the misses both ways, so the page never shows only the flattering half.
export function cases(db: DB) {
  const dead = deaths(db, 400);
  const pick = (xs: typeof dead, n: number) => xs.sort((a, b) => (a.priceMove ?? 0) - (b.priceMove ?? 0)).slice(0, n);
  const redRight = pick(dead.filter((d) => d.verdict === "RED"), 4);
  const greenMissed = pick(dead.filter((d) => d.verdict === "GREEN"), 1);
  const survivors = db
    .prepare(
      `SELECT t.chain, t.address, t.symbol, t.name, t.logo, t.verdict, t.risk, t.reasons, t.cert_at, t.born_at, t.price0, t.liq0, c.label, c.price, c.liq, c.receipt_id
       FROM tokens t JOIN checks c ON c.chain=t.chain AND c.address=t.address
       WHERE t.${LIVE} AND c.status='ALIVE' AND c.label = (SELECT c2.label FROM checks c2 WHERE c2.chain=t.chain AND c2.address=t.address ORDER BY c2.at DESC LIMIT 1)
       ORDER BY c.at DESC LIMIT 200`,
    )
    .all()
    .map((r: any) => ({
      chain: r.chain,
      address: r.address,
      symbol: r.symbol,
      name: r.name,
      logo: r.logo,
      verdict: r.verdict,
      risk: r.risk,
      topReason: (JSON.parse(r.reasons) as any[]).find((x) => x.kind !== "info")?.text ?? null,
      ageAtCertMin: r.born_at ? Math.round((r.cert_at - r.born_at) / 60000) : null,
      foundAt: r.label,
      status: "ALIVE",
      priceMove: r.price0 && r.price != null ? r.price / r.price0 - 1 : null,
      liq: r.liq,
      receiptId: r.receipt_id,
    }));
  const greenRight = survivors.filter((s) => s.verdict === "GREEN").sort((a, b) => (b.priceMove ?? 0) - (a.priceMove ?? 0)).slice(0, 2);
  const redMissed = survivors.filter((s) => s.verdict === "RED").sort((a, b) => (b.priceMove ?? 0) - (a.priceMove ?? 0)).slice(0, 1);
  return { redRight, greenRight, greenMissed, redMissed };
}

// Is the collector alive, what does the plan allow, how much budget is left.
export function status(db: DB, dailyBudget: number, now = Date.now()) {
  const dayStart = new Date(now).setUTCHours(0, 0, 0, 0);
  const monthStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1);
  const q = (sql: string, ...a: any[]) => db.prepare(sql).get(...a) as any;
  const last = q(`SELECT MAX(at) t FROM receipts`).t as number | null;
  const lastCert = q(`SELECT MAX(cert_at) t FROM tokens WHERE source='live'`).t as number | null;
  const endpoints = db
    .prepare(
      `SELECT endpoint, method, COUNT(*) calls, SUM(credits) credits,
              SUM(CASE WHEN error_code IN ('0','') THEN 1 ELSE 0 END) ok,
              SUM(CASE WHEN error_code='1006' THEN 1 ELSE 0 END) locked,
              MAX(at) last
       FROM receipts GROUP BY endpoint, method ORDER BY calls DESC`,
    )
    .all();
  const seen = db.prepare(`SELECT status, COUNT(*) n FROM seen GROUP BY status`).all() as { status: string; n: number }[];
  return {
    now,
    lastCallAt: last,
    lastCertAt: lastCert,
    healthy: last !== null && now - last < 5 * 60_000,
    creditsToday: Number(q(`SELECT COALESCE(SUM(credits),0) c FROM receipts WHERE at>=?`, dayStart).c),
    creditsMonth: Number(q(`SELECT COALESCE(SUM(credits),0) c FROM receipts WHERE at>=?`, monthStart).c),
    dailyBudget,
    calls: Number(q(`SELECT COUNT(*) n FROM receipts`).n),
    endpoints,
    screened: Object.fromEntries(seen.map((s) => [s.status, s.n])),
  };
}

export function receipts(db: DB, limit = 100, endpoint?: string) {
  const sql = `SELECT id, method, endpoint, params, http, error_code, credits, at, length(body) bytes FROM receipts ${endpoint ? "WHERE endpoint=?" : ""} ORDER BY at DESC LIMIT ?`;
  return (endpoint ? db.prepare(sql).all(endpoint, limit) : db.prepare(sql).all(limit)).map((r: any) => ({ ...r, params: JSON.parse(r.params) }));
}
