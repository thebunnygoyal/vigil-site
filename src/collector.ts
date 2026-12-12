// The collector: find young tokens, certify them, grade them later.
// Runs forever; every step stays inside a daily credit budget so the same
// process can keep running on the free Basic plan after the hackathon.
//
//   npm run collect                 # all chains
//   CHAINS=solana npm run collect   # one chain

import { Cmc, CmcError } from "./cmc.ts";
import { CHAINS, chainOf, type Chain } from "./chains.ts";
import { openDb, saveReceipt, creditsSince, type DB } from "./db.ts";
import { discover, type Candidate } from "./discover.ts";
import { certify, gradeDue } from "./pipeline.ts";
import { keyInfo, allowanceSoFar, type KeyInfo } from "./budget.ts";
import { runForensics } from "./forensics.ts";
import { recordWeather, backfillFearGreed, lastWeatherAt } from "./weather.ts";

const MAX_AGE_MS = Number(process.env.MAX_AGE_HOURS ?? 6) * 3_600_000;
const DAILY_CREDITS = Number(process.env.DAILY_CREDITS ?? 2500); // hard ceiling per UTC day
const RESERVE = Number(process.env.RESERVE_CREDITS ?? 6000); // kept back until RESERVE_AFTER
const RESERVE_AFTER = Date.parse(process.env.RESERVE_AFTER ?? "2026-12-10T00:00:00Z");
const TICK_MS = Number(process.env.TICK_SECONDS ?? 60) * 1000;
const MIN_LIQ = Number(process.env.MIN_LIQ_USD ?? 1000);
const PER_TICK_PROBES = Number(process.env.PER_TICK_PROBES ?? 6);
const FORENSICS_DAILY = Number(process.env.FORENSICS_DAILY ?? 600); // credits a day for autopsies
const FORENSICS_PER_TICK = Number(process.env.FORENSICS_PER_TICK ?? 3); // tokens per tick
const WEATHER_MS = Number(process.env.WEATHER_MINUTES ?? 60) * 60_000;

// Credits spent today on autopsies: the forensic endpoints, and swap lookups by maker.
function forensicCreditsToday(db: DB) {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(credits),0) c FROM receipts WHERE at >= ? AND (endpoint IN ('/v1/dex/liquidity-change/list','/v1/dex/holders/detail','/v1/dex/holders/count')
         OR (endpoint='/v1/dex/tokens/transactions' AND params LIKE '%"maker"%'))`,
    )
    .get(dayStart()) as { c: number };
  return Number(row.c);
}

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

function dayStart() {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime();
}

// Pacing comes from the key's real usage (/v1/key/info, 0 credits), refreshed
// every 10 minutes; credits spent since the last refresh are counted locally.
let info: KeyInfo | null = null;
let cmcRef: Cmc | null = null;

async function refreshInfo() {
  if (!cmcRef || (info && Date.now() - info.fetchedAt < 10 * 60_000)) return;
  try {
    info = await keyInfo(cmcRef);
  } catch (e) {
    log("key/info failed, using the fixed daily budget:", (e as Error).message);
  }
}

export function budgetLeft(db: DB) {
  const fixed = DAILY_CREDITS - creditsSince(db, dayStart());
  if (!info || info.fetchedAt < dayStart()) return fixed;
  const spent = info.usedToday + creditsSince(db, info.fetchedAt);
  const allowed = allowanceSoFar(info, { reserve: RESERVE, reserveAfter: RESERVE_AFTER, maxDaily: DAILY_CREDITS }, Date.now()).soFar;
  return Math.min(fixed, allowed - spent);
}

function isSeen(db: DB, c: Candidate) {
  return Boolean(db.prepare(`SELECT 1 FROM seen WHERE chain=? AND address=?`).get(c.chain, c.address));
}

function markSeen(db: DB, c: Candidate, bornAt: number | null, status: string) {
  db.prepare(`INSERT OR IGNORE INTO seen (chain, address, first_seen, born_at, status) VALUES (?, ?, ?, ?, ?)`).run(c.chain, c.address, Date.now(), bornAt, status);
}

async function tick(cmc: Cmc, db: DB, chains: Chain[], round: number) {
  await refreshInfo();
  // 1. Follow-ups first: the scoreboard is the product.
  const graded = await gradeDue(cmc, db, CHAINS, Math.max(0, Math.min(20, budgetLeft(db) - 5)));
  if (graded) log(`graded ${graded} follow-ups`);

  // 2. Market weather once an hour (4 credits): the context every tag is read in.
  if (Date.now() - lastWeatherAt(db) >= WEATHER_MS && budgetLeft(db) >= 8) {
    const w = await recordWeather(cmc, db);
    log(`weather: Fear and Greed ${w.fng} (${w.fngLabel}), altcoin season ${w.alt}, SOL $${w.sol?.toFixed(2)}`);
  }

  // 3. Autopsies for tokens past their 1-hour check, inside their own daily share.
  // They run before discovery so new tags can't starve them of the paced budget.
  const share = Math.min(FORENSICS_DAILY - forensicCreditsToday(db), budgetLeft(db) - 2);
  if (share >= 4) {
    const n = await runForensics(cmc, db, CHAINS, Math.min(FORENSICS_PER_TICK, Math.floor(share / 4)));
    if (n) log(`autopsied ${n} tokens`);
  }

  // 4. Discovery on one chain per tick, rotating.
  if (budgetLeft(db) < 10) return log(`paced budget reached (${budgetLeft(db)} left now); waiting`);
  const chain = chains[round % chains.length];
  const { candidates, source } = await discover(cmc, chain);
  const fresh = candidates.filter((c) => !isSeen(db, c));
  log(`${chain.label}: ${candidates.length} candidates via ${source}, ${fresh.length} unseen`);

  // 5. Age probe (1 credit), then a full certificate for the young ones (+3 credits).
  let probes = 0;
  for (const c of fresh) {
    if (probes >= PER_TICK_PROBES || budgetLeft(db) < 6) break;
    probes++;
    try {
      const { data: token, receipt } = await cmc.get<any>("/v1/dex/token", { platform: chain.platform, address: c.address });
      saveReceipt(db, receipt);
      const bornAt = Number(token?.pubAt) || null;
      const age = bornAt ? Date.now() - bornAt : Infinity;
      if (age > MAX_AGE_MS) {
        markSeen(db, c, bornAt, "too_old");
        continue;
      }
      // Already dead when we found it: grading it would flatter the scoreboard.
      if ((Number(token?.liqUsd) || 0) < MIN_LIQ) {
        markSeen(db, c, bornAt, "stillborn");
        continue;
      }
      const s = await certify(cmc, db, chain, c.address, "live", { token, receipt });
      log(`  ${s.judgement.verdict.padEnd(5)} ${s.facts.symbol} (${Math.round(age / 60000)} min old) risk ${s.judgement.risk} — ${s.judgement.reasons[0]?.text ?? ""}`);
    } catch (e) {
      if (e instanceof CmcError) {
        saveReceipt(db, e.receipt);
        markSeen(db, c, null, `error_${e.receipt.errorCode}`);
        log(`  skip ${c.symbol}: ${e.message}`);
      } else throw e;
    }
  }
}

async function main() {
  const db = openDb();
  // Every response, including refusals, is kept as a receipt and counted against the budget.
  const cmc = new Cmc({ onReceipt: (r) => saveReceipt(db, r), minGapMs: Number(process.env.MIN_GAP_MS ?? 2000) });
  cmcRef = cmc;
  await refreshInfo();
  if (info) log(`key: ${info.usedMonth}/${info.limitMonthly} credits used this month, ${info.usedToday} today`);
  if (!db.prepare(`SELECT 1 FROM weather WHERE kind='daily' LIMIT 1`).get()) log(`fear and greed history: ${await backfillFearGreed(cmc, db, 30)} days`);
  const chains = (process.env.CHAINS ?? "solana").split(",").map((k) => chainOf(k.trim()));
  log(`Vigil collector: ${chains.map((c) => c.label).join(", ")}; budget ${DAILY_CREDITS} credits/day, ${budgetLeft(db)} left today`);
  for (let round = 0; ; round++) {
    const t0 = Date.now();
    try {
      await tick(cmc, db, chains, round);
    } catch (e) {
      log("tick failed:", (e as Error).message);
    }
    await new Promise((r) => setTimeout(r, Math.max(1000, TICK_MS - (Date.now() - t0))));
  }
}

if (process.argv[1]?.endsWith("collector.ts")) main();
