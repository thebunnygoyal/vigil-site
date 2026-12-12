// Certify a token, store it, and grade it later.

import type { Cmc, Receipt } from "./cmc.ts";
import { CmcError } from "./cmc.ts";
import type { Chain } from "./chains.ts";
import { type DB, saveReceipt } from "./db.ts";
import { buildCertificate, type Facts } from "./certificate.ts";
import { judge, type Judgement } from "./verdict.ts";

export const HORIZONS: { label: string; ms: number }[] = [
  { label: "1h", ms: 3_600_000 },
  { label: "6h", ms: 6 * 3_600_000 },
  { label: "24h", ms: 24 * 3_600_000 },
  { label: "72h", ms: 72 * 3_600_000 },
];
export const FINAL = "24h"; // the horizon the scoreboard grades on

export type Status = "ALIVE" | "DIED" | "RUGGED" | "VANISHED";

// What happened to a token since its certificate. Pure, so it is tested directly.
export function outcomeOf(birth: { price: number | null; liq: number | null; launchpad: boolean }, now: { price: number | null; liq: number | null } | null): Status {
  if (!now) return "VANISHED";
  const { price: p0, liq: l0 } = birth;
  if (!birth.launchpad && l0 && l0 > 0 && now.liq !== null && now.liq <= l0 * 0.1) return "RUGGED";
  if (p0 && p0 > 0 && now.price !== null && now.price <= p0 * 0.2) return "DIED";
  if (now.liq !== null && now.liq < 1_000) return "DIED";
  return "ALIVE";
}

export interface Stored {
  facts: Facts;
  judgement: Judgement;
  receipts: Receipt[];
  missing: string[];
}

export async function certify(cmc: Cmc, db: DB, chain: Chain, address: string, source: "live" | "check", pre?: { token: any; receipt: Receipt }): Promise<Stored> {
  const cert = await buildCertificate(cmc, chain, address, pre);
  for (const r of cert.receipts) saveReceipt(db, r);
  const judgement = judge(cert.facts);
  const f = cert.facts;
  db.prepare(
    `INSERT INTO tokens (chain, address, symbol, name, logo, born_at, cert_at, source, verdict, risk, reasons, facts, receipt_ids, price0, liq0, mcap0)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(chain, address) DO UPDATE SET
       symbol=excluded.symbol, name=excluded.name, logo=excluded.logo,
       -- a live certificate is never overwritten by a later on-demand check
       verdict=CASE WHEN tokens.source='live' THEN tokens.verdict ELSE excluded.verdict END,
       risk=CASE WHEN tokens.source='live' THEN tokens.risk ELSE excluded.risk END,
       reasons=CASE WHEN tokens.source='live' THEN tokens.reasons ELSE excluded.reasons END,
       facts=CASE WHEN tokens.source='live' THEN tokens.facts ELSE excluded.facts END,
       receipt_ids=CASE WHEN tokens.source='live' THEN tokens.receipt_ids ELSE excluded.receipt_ids END,
       source=CASE WHEN tokens.source='live' THEN 'live' ELSE excluded.source END,
       cert_at=CASE WHEN tokens.source='live' THEN tokens.cert_at ELSE excluded.cert_at END`,
  ).run(
    chain.key, address, f.symbol, f.name, f.logo ?? null, f.bornAt, f.observedAt, source,
    judgement.verdict, judgement.risk, JSON.stringify(judgement.reasons),
    JSON.stringify({ ...f, missing: cert.missing, partial: judgement.partial, rulesVersion: judgement.rulesVersion }),
    JSON.stringify(cert.receipts.map((r) => ({ id: r.id, endpoint: r.endpoint, credits: r.credits, http: r.http, errorCode: r.errorCode }))),
    f.priceUsd, f.liqUsd, f.mcapUsd,
  );
  db.prepare(`INSERT OR REPLACE INTO seen (chain, address, first_seen, born_at, status) VALUES (?, ?, COALESCE((SELECT first_seen FROM seen WHERE chain=? AND address=?), ?), ?, 'certified')`).run(
    chain.key, address, chain.key, address, Date.now(), f.bornAt,
  );
  return { facts: f, judgement, receipts: cert.receipts, missing: cert.missing };
}

interface DueRow {
  chain: string;
  address: string;
  cert_at: number;
  price0: number | null;
  liq0: number | null;
  facts: string;
}

// Run every follow-up check that has come due. Each costs one token-detail call.
export async function gradeDue(cmc: Cmc, db: DB, chains: Record<string, Chain>, maxCalls: number, now = Date.now()): Promise<number> {
  let calls = 0;
  for (const h of HORIZONS) {
    if (calls >= maxCalls) break;
    const due = db
      .prepare(
        `SELECT t.chain, t.address, t.cert_at, t.price0, t.liq0, t.facts FROM tokens t
         WHERE t.source='live' AND t.cert_at <= ?
           AND NOT EXISTS (SELECT 1 FROM checks c WHERE c.chain=t.chain AND c.address=t.address AND c.label=?)
         ORDER BY t.cert_at LIMIT ?`,
      )
      .all(now - h.ms, h.label, maxCalls - calls) as unknown as DueRow[];
    for (const row of due) {
      const chain = chains[row.chain];
      if (!chain) continue;
      calls++;
      let cur: { price: number | null; liq: number | null; mcap: number | null } | null = null;
      let receiptId: string | null = null;
      try {
        const { data, receipt } = await cmc.get<any>("/v1/dex/token", { platform: chain.platform, address: row.address });
        saveReceipt(db, receipt);
        receiptId = receipt.id;
        cur = data ? { price: num(data.p), liq: num(data.liqUsd), mcap: num(data.mcap) } : null;
      } catch (e) {
        if (!(e instanceof CmcError)) throw e;
        saveReceipt(db, e.receipt);
        receiptId = e.receipt.id;
        if (e.planLocked || e.receipt.http >= 500 || e.receipt.errorCode === "1008") continue; // try again later
      }
      const launchpad = Boolean(JSON.parse(row.facts)?.pool?.launchpad);
      const status = outcomeOf({ price: row.price0, liq: row.liq0, launchpad }, cur);
      db.prepare(`INSERT OR REPLACE INTO checks (chain, address, label, at, price, liq, mcap, status, receipt_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        row.chain, row.address, h.label, now, cur?.price ?? null, cur?.liq ?? null, cur?.mcap ?? null, status, receiptId,
      );
      if (h.label === FINAL) {
        // A pool pulled at hour 1 stays a rug even if someone re-adds dust liquidity by hour 24.
        const earlier = db.prepare(`SELECT status FROM checks WHERE chain=? AND address=? AND label IN ('1h','6h')`).all(row.chain, row.address) as { status: Status }[];
        const final = earlier.some((c) => c.status === "RUGGED") ? "RUGGED" : status;
        db.prepare(`UPDATE tokens SET outcome=?, outcome_at=? WHERE chain=? AND address=?`).run(final, now, row.chain, row.address);
      }
    }
  }
  return calls;
}

const num = (v: unknown) => {
  const n = Number(v);
  return v === null || v === undefined || v === "" || !Number.isFinite(n) ? null : n;
};
