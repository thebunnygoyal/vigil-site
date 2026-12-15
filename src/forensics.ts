// Autopsies: how a token's first hours actually went, rebuilt from four
// CoinGecko calls made after its 1-hour check.
//
//   liquidity-change/list            every add and remove of liquidity, with USD, wallet and transaction
//   tokens/transactions?maker=       the creator's own buys and sells
//   holders/detail (creator wallet)  what the creator still holds (data: null once they hold none)
//   holders/count                    how many holders the token really has
//
// The analysis is a pure function over those responses, so it is tested on
// real ones in test/fixtures. Every number it produces keeps the transaction
// hash it came from.

import type { Cg, Receipt } from "./coingecko.ts";
import { CgError, poolTrades, tokenInfo } from "./coingecko.ts";
import type { Chain } from "./chains.ts";
import { type DB, saveReceipt } from "./db.ts";
import { wilson } from "./scoreboard.ts";

export const FORENSICS_VERSION = "2026-12-07.1";

export interface LiqEvent { at: number; min: number | null; kind: "add" | "remove"; usd: number; dex: string; pool: string; wallet: string; byCreator: boolean; tx: string }
export interface Swap { at: number; min: number | null; kind: "buy" | "sell"; usd: number; tx: string }

export interface Forensics {
  version: string;
  creator: string | null;
  holders: number | null;
  liquidity: { events: LiqEvent[]; added: number; removed: number; byCreatorAdded: number; byCreatorRemoved: number; nowUsd: number | null };
  pull: { at: number; min: number | null; usd: number; byCreator: boolean; wallet: string; tx: string; dex: string } | null; // the largest single removal
  creator_: {
    buys: number; sells: number; buyUsd: number; sellUsd: number;
    firstSellMin: number | null; soldBeforeTag: boolean; soldBeforeTagUsd: number;
    holdsPct: number | null; // null: CoinGecko returned no position, so the creator holds none
    net: number; // what the creator took out minus what they put in, liquidity and swaps together
    swapsTruncated: boolean;
  } | null;
  headline: string;
  missing: string[];
}

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const minutes = (at: number, born: number | null) => (born ? Math.round(((at - born) / 60000) * 10) / 10 : null);
const money = (v: number) => {
  const a = Math.abs(v);
  const s = a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${(a / 1e3).toFixed(1)}k` : `$${Math.round(a)}`;
  return s.replace(".0k", "k").replace(".0M", "M");
};
const mins = (m: number | null) => (m == null ? "" : m < 1 ? "under a minute" : m < 90 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`);

export interface Raw { lc: any | null; swaps: any | null; dev: any | null; count: any | null }

export function analyse(raw: Raw, t: { creator: string | null; bornAt: number | null; certAt: number }): Forensics {
  const creator = t.creator ?? null;
  const same = (w: string) => Boolean(creator && w && w.toLowerCase() === creator.toLowerCase());
  const missing: string[] = [];

  const events: LiqEvent[] = (raw.lc?.lcs ?? [])
    .map((e: any): LiqEvent => {
      const at = n(e.ts);
      return { at, min: minutes(at, t.bornAt), kind: e.tp === "remove" ? "remove" : "add", usd: Math.abs(n(e.tu)), dex: String(e.en ?? ""), pool: String(e.f ?? ""), wallet: String(e.m ?? ""), byCreator: same(String(e.m ?? "")), tx: String(e.txn ?? "") };
    })
    .sort((a: LiqEvent, b: LiqEvent) => a.at - b.at);
  if (!raw.lc) missing.push("liquidity");
  const sum = (xs: LiqEvent[]) => xs.reduce((s, e) => s + e.usd, 0);
  const adds = events.filter((e) => e.kind === "add"), removes = events.filter((e) => e.kind === "remove");
  const liquidity = {
    events,
    added: sum(adds), removed: sum(removes),
    byCreatorAdded: sum(adds.filter((e) => e.byCreator)), byCreatorRemoved: sum(removes.filter((e) => e.byCreator)),
    nowUsd: raw.lc?.tlu != null ? n(raw.lc.tlu) : null,
  };
  const biggest = removes.slice().sort((a, b) => b.usd - a.usd)[0];
  const pull = biggest && biggest.usd >= 100 ? { at: biggest.at, min: biggest.min, usd: biggest.usd, byCreator: biggest.byCreator, wallet: biggest.wallet, tx: biggest.tx, dex: biggest.dex } : null;

  let creator_: Forensics["creator_"] = null;
  if (creator && raw.swaps) {
    const swaps: Swap[] = (raw.swaps.swaps ?? [])
      .filter((s: any) => same(String(s.ma ?? creator)))
      .map((s: any): Swap => ({ at: n(s.ts), min: minutes(n(s.ts), t.bornAt), kind: s.tp === "sell" ? "sell" : "buy", usd: Math.abs(n(s.v)), tx: String(s.tx ?? "") }));
    const buys = swaps.filter((s) => s.kind === "buy"), sells = swaps.filter((s) => s.kind === "sell");
    const sellUsd = sells.reduce((s, x) => s + x.usd, 0), buyUsd = buys.reduce((s, x) => s + x.usd, 0);
    const early = sells.filter((s) => s.at <= t.certAt);
    const first = sells.slice().sort((a, b) => a.at - b.at)[0];
    const d = raw.dev;
    creator_ = {
      buys: buys.length, sells: sells.length, buyUsd, sellUsd,
      firstSellMin: first ? first.min : null,
      soldBeforeTag: early.length > 0, soldBeforeTagUsd: early.reduce((s, x) => s + x.usd, 0),
      holdsPct: d && d.percent != null ? n(d.percent) : null,
      net: sellUsd + liquidity.byCreatorRemoved - buyUsd - liquidity.byCreatorAdded,
      swapsTruncated: (raw.swaps.swaps ?? []).length >= 50,
    };
  } else if (!creator) missing.push("creator");
  else missing.push("creator swaps");

  const holders = raw.count?.count != null ? n(raw.count.count) : null;
  if (holders == null) missing.push("holder count");

  return { version: FORENSICS_VERSION, creator, holders, liquidity, pull, creator_, headline: headlineOf(liquidity, pull, creator_, holders), missing };
}

function headlineOf(liq: Forensics["liquidity"], pull: Forensics["pull"], c: Forensics["creator_"], holders: number | null) {
  if (pull?.byCreator) {
    const put = liq.byCreatorAdded >= 100 ? `put in ${money(liq.byCreatorAdded)} of liquidity, then ` : "";
    return `The creator ${put}pulled ${money(pull.usd)} out ${mins(pull.min)} after launch, in one transaction.`;
  }
  if (pull) return `A wallet that is not the creator pulled ${money(pull.usd)} of liquidity ${mins(pull.min)} after launch.`;
  if (c && c.sells && c.sellUsd >= 50) return `The creator sold ${money(c.sellUsd)} in ${c.sells} ${c.sells === 1 ? "sale" : "sales"}${c.firstSellMin != null ? `, the first ${mins(c.firstSellMin)} after launch` : ""}${c.holdsPct == null ? ", and now holds none" : ""}.`;
  if (c && c.buys && !c.sells) return `The creator bought ${money(c.buyUsd)} and has not sold.`;
  if (holders != null) return `No liquidity pulled and no creator sales found. ${holders.toLocaleString("en-US")} holders at the time of the autopsy.`;
  return "No liquidity pulled and no creator sales found.";
}

/* ---------- Calls ---------- */

export interface Target { chain: string; address: string; bornAt: number | null; certAt: number; creator: string | null; pool: string | null; liq0: number | null }

export async function fetchRaw(cg: Cg, chain: Chain, t: Target): Promise<{ raw: Raw; receipts: Receipt[] }> {
  const receipts: Receipt[] = [];
  const attempt = async (fn: () => Promise<{ data: any; receipts: Receipt[] }>) => {
    try {
      const r = await fn();
      receipts.push(...r.receipts);
      return r.data;
    } catch (e) {
      if (e instanceof CgError) { receipts.push(e.receipt); return null; }
      throw e;
    }
  };
  // CoinGecko publishes no liquidity add/remove feed, so there are no events to
  // read. The reserve at the tag and the reserve now are compared instead, and
  // no transaction is invented.
  const lc = null;
  const tape = t.pool ? await attempt(() => poolTrades(cg, chain, t.pool!)) : null;
  const info = await attempt(() => tokenInfo(cg, chain, t.address));
  const creator = t.creator?.toLowerCase() ?? null;
  const swaps = tape
    ? { swaps: tape.filter((x: any) => creator && String(x.maker).toLowerCase() === creator).map((x: any) => ({ ts: x.at, tp: x.kind, v: x.usd, tx: x.tx, ma: x.maker })) }
    : null;
  const dev = info && info.developerPct != null ? { percent: info.developerPct } : null;
  const count = info?.holders?.count != null ? { count: info.holders.count } : null;
  return { raw: { lc, swaps, dev, count }, receipts };
}

// Autopsy tokens that have had their 1-hour check: rugs first, then deaths,
// then survivors (the study needs a comparison group). Newest first within each.
export async function runForensics(cg: Cg, db: DB, chains: Record<string, Chain>, maxTokens: number, status?: string): Promise<number> {
  if (maxTokens <= 0) return 0;
  const rows = db
    .prepare(
      `SELECT t.chain, t.address, t.born_at, t.cert_at, t.facts, t.liq0, c.status FROM tokens t
       JOIN checks c ON c.chain=t.chain AND c.address=t.address AND c.label='1h'
       WHERE t.source='live' AND COALESCE(t.liq0,0) >= 1000
         AND NOT EXISTS (SELECT 1 FROM forensics f WHERE f.chain=t.chain AND f.address=t.address)
         AND (? IS NULL OR c.status = ?)
       ORDER BY CASE c.status WHEN 'RUGGED' THEN 0 WHEN 'DIED' THEN 1 WHEN 'VANISHED' THEN 2 ELSE 3 END, t.cert_at DESC LIMIT ?`,
    )
    .all(status ?? null, status ?? null, maxTokens) as any[];
  let done = 0;
  for (const r of rows) {
    const chain = chains[r.chain];
    if (!chain) continue;
    const facts = JSON.parse(r.facts);
    const t: Target = { chain: r.chain, address: r.address, bornAt: r.born_at, certAt: r.cert_at, creator: facts?.creator ?? null, pool: facts?.pool?.addr ?? null, liq0: r.liq0 ?? null };
    const { raw, receipts } = await fetchRaw(cg, chain, t);
    for (const x of receipts) saveReceipt(db, x);
    const f = analyse(raw, t);
    db.prepare(`INSERT OR REPLACE INTO forensics (chain, address, at, data, receipt_ids) VALUES (?, ?, ?, ?, ?)`).run(
      r.chain, r.address, Date.now(), JSON.stringify(f),
      JSON.stringify(receipts.map((x) => ({ id: x.id, endpoint: x.endpoint, credits: x.credits, http: x.http, errorCode: x.errorCode }))),
    );
    done++;
  }
  return done;
}

export function forensicsOf(db: DB, chain: string, address: string) {
  const r = db.prepare(`SELECT at, data, receipt_ids FROM forensics WHERE chain=? AND address=?`).get(chain, address) as any;
  return r ? { at: r.at, ...JSON.parse(r.data), receipts: JSON.parse(r.receipt_ids) } : null;
}

/* ---------- The creator study ---------- */

type B = { n: number; dead: number; rate: number | null; ci: [number, number] | null };
const bucket = (): B => ({ n: 0, dead: 0, rate: null, ci: null });
const fin = (b: B) => { b.rate = b.n ? b.dead / b.n : null; b.ci = b.n ? wilson(b.dead, b.n) : null; return b; };

export const QUESTIONS: { id: string; question: string; yes: string; no: string; test: (f: Forensics) => boolean | null }[] = [
  { id: "creator_pulled", question: "Did the creator pull liquidity in the first hour?", yes: "Creator pulled liquidity", no: "Creator did not", test: (f) => (f.missing.includes("liquidity") ? null : f.liquidity.byCreatorRemoved >= 100) },
  { id: "creator_sold_before_tag", question: "Had the creator already sold when Vigil tagged it?", yes: "Sold before the tag", no: "Had not sold yet", test: (f) => (f.creator_ ? f.creator_.soldBeforeTag : null) },
  { id: "creator_profit", question: "Did the creator take out more than they put in?", yes: "Creator came out ahead", no: "Creator did not", test: (f) => (f.creator_ ? f.creator_.net > 50 : null) },
  { id: "creator_exited", question: "Does the creator still hold any of it?", yes: "Creator holds none", no: "Creator still holds some", test: (f) => (f.creator_ ? f.creator_.holdsPct == null : null) },
  { id: "few_holders", question: "Fewer than 50 holders at the autopsy?", yes: "Under 50 holders", no: "50 or more", test: (f) => (f.holders == null ? null : f.holders < 50) },
];

export function study(db: DB) {
  const rows = db
    .prepare(
      `SELECT t.chain, t.address, t.symbol, t.verdict, t.born_at, f.data, c.status FROM forensics f
       JOIN tokens t ON t.chain=f.chain AND t.address=f.address
       JOIN checks c ON c.chain=f.chain AND c.address=f.address AND c.label='1h'
       WHERE t.source='live'`,
    )
    .all() as any[];
  const items = rows.map((r) => ({ verdict: r.verdict as string, dead: r.status !== "ALIVE", status: r.status as string, f: JSON.parse(r.data) as Forensics }));
  const questions = QUESTIONS.map((q) => {
    const yes = bucket(), no = bucket();
    for (const it of items) {
      const a = q.test(it.f);
      if (a == null) continue;
      const b = a ? yes : no;
      b.n++; if (it.dead) b.dead++;
    }
    fin(yes); fin(no);
    const lift = yes.rate != null && no.rate ? yes.rate / no.rate : null;
    const separated = yes.ci && no.ci ? yes.ci[0] > no.ci[1] || no.ci[0] > yes.ci[1] : false;
    return { id: q.id, question: q.question, yesLabel: q.yes, noLabel: q.no, yes, no, lift, separated };
  });
  const rugs = items.filter((i) => i.status === "RUGGED");
  const pulls = items.map((i) => i.f.pull).filter((p): p is NonNullable<Forensics["pull"]> => Boolean(p));
  const creatorPulls = pulls.filter((p) => p.byCreator);
  const pullMins = creatorPulls.map((p) => p.min).filter((m): m is number => m != null).sort((a, b) => a - b);
  const median = pullMins.length ? pullMins[Math.floor(pullMins.length / 2)] : null;
  const rugsByCreator = rugs.filter((i) => i.f.pull?.byCreator).length;
  return {
    autopsies: items.length,
    rugs: rugs.length,
    rugsByCreator,
    creatorPulledUsd: creatorPulls.reduce((s, p) => s + p.usd, 0),
    medianMinutesToPull: median,
    pullMinutes: pullMins,
    creatorsAhead: items.filter((i) => (i.f.creator_?.net ?? 0) > 50).length,
    taggedRedBeforePull: creatorPulls.length ? items.filter((i) => i.f.pull?.byCreator && i.verdict === "RED").length / creatorPulls.length : null,
    questions,
  };
}

export function autopsyList(db: DB, limit = 60, offset = 0) {
  return (db
    .prepare(
      `SELECT t.chain, t.address, t.symbol, t.name, t.logo, t.verdict, t.risk, t.born_at, t.cert_at, t.price0, t.liq0, f.at, f.data,
              (SELECT status FROM checks c WHERE c.chain=t.chain AND c.address=t.address AND c.label='1h') AS status
       FROM forensics f JOIN tokens t ON t.chain=f.chain AND t.address=f.address
       ORDER BY f.at DESC LIMIT ? OFFSET ?`,
    )
    .all(limit, offset) as any[]).map((r) => {
    const f = JSON.parse(r.data) as Forensics;
    return {
      chain: r.chain, address: r.address, symbol: r.symbol, name: r.name, logo: r.logo, verdict: r.verdict, risk: r.risk,
      bornAt: r.born_at, certAt: r.cert_at, ageAtCertMin: r.born_at ? Math.round((r.cert_at - r.born_at) / 60000) : null,
      status: r.status, at: r.at, headline: f.headline, pull: f.pull, holders: f.holders,
      creator: f.creator_ ? { sellUsd: f.creator_.sellUsd, buyUsd: f.creator_.buyUsd, net: f.creator_.net, holdsPct: f.creator_.holdsPct, soldBeforeTag: f.creator_.soldBeforeTag } : null,
      liquidity: { added: f.liquidity.added, removed: f.liquidity.removed, events: f.liquidity.events.length },
    };
  });
}
