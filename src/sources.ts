// Every CoinGecko endpoint Vigil depends on, what it powers, and what would
// be missing without it, joined with the receipts of real calls. This is the
// answer to "what is this built on, and what did it cost?".

import type { DB } from "./db.ts";

export interface MapEntry {
  method: "GET";
  endpoint: string;
  family: "Discovery" | "Certificate" | "Grading" | "Autopsy" | "Market" | "Plan";
  feature: string;
  gives: string;
  without: string;
  cost: string;
}

export const MAP: MapEntry[] = [
  { method: "GET", endpoint: "/onchain/networks/{network}/new_pools", family: "Discovery", feature: "Finding launches", gives: "New Solana pools as they open: the base token, the exchange, the first hour's buys and sells.", without: "Vigil would not know a token exists until it is hours old.", cost: "1 call per 20 pools" },
  { method: "GET", endpoint: "/onchain/networks/{network}/tokens/{address}", family: "Certificate", feature: "Price, supply, reserve, every follow-up", gives: "Price in USD, market cap, FDV, total reserve across pools, supply.", without: "No price at tag, and nothing to grade against later.", cost: "1 call" },
  { method: "GET", endpoint: "/onchain/networks/{network}/tokens/{address}/info", family: "Certificate", feature: "Contract rules, holders, links", gives: "Mint and freeze authority, honeypot check, top-10 holder share, holder count, the developer's holding, website and socials.", without: "A live mint authority would look clean, and concentration would be invisible.", cost: "1 call" },
  { method: "GET", endpoint: "/onchain/networks/{network}/tokens/{address}/pools", family: "Certificate", feature: "Pool rules, the hour's trading, rug grading", gives: "Every pool with its exchange, reserve, creation time, buys, sells, buyers, sellers and volume for the last hour.", without: "No way to tell a launchpad curve from a pool the creator can pull, and no first-hour activity.", cost: "1 call" },
  { method: "GET", endpoint: "/onchain/networks/{network}/pools/{pool}/trades", family: "Autopsy", feature: "Autopsies: what the creator sold", gives: "The pool's swap tape: maker, side, USD, transaction hash and time.", without: "No way to tell a creator who dumped from a token that faded.", cost: "1 call per 300 trades" },
  { method: "GET", endpoint: "/global", family: "Market", feature: "Market weather", gives: "Total market cap, its 24-hour change, BTC dominance.", without: "No market-wide baseline for the tags.", cost: "1 call" },
  { method: "GET", endpoint: "/simple/price", family: "Market", feature: "Moves against SOL", gives: "SOL's price and 24-hour change, so a token's move can be read against its chain's.", without: "A token down 20% on a day SOL fell 20% would look like a failure.", cost: "1 call" },
];

// Signals the previous data source (CoinGecko) supplied and CoinGecko does
// not. Each one is dropped rather than estimated, and named in the README.
export const REFUSED = [
  { endpoint: "Fear and Greed index", code: "dropped", note: "No CoinGecko equivalent. Market weather carries market cap, dominance and SOL only." },
  { endpoint: "Altcoin season index", code: "dropped", note: "No CoinGecko equivalent. Dropped with the Fear and Greed index." },
  { endpoint: "LP locked and burned share", code: "dropped", note: "CoinGecko does not report it. Launchpad pools still get the launchpad rule; other pools carry lp_unknown." },
  { endpoint: "Bundler, sniper and bot wallet tags", code: "dropped", note: "No tagging on this source. The holder rules that use them cannot fire." },
  { endpoint: "Same-funder wallet clusters", code: "dropped", note: "No funding-source graph. The cluster rule cannot fire." },
  { endpoint: "Liquidity add and remove events", code: "dropped", note: "No event feed. The autopsy reports the reserve it can see instead of inventing transactions." },
  { endpoint: "Single top-wallet share", code: "dropped", note: "CoinGecko publishes the top-10 band, not one wallet's share." },
];

export function sourceMap(db: DB, now = Date.now()) {
  const day = new Date(now).setUTCHours(0, 0, 0, 0);
  const stat = (endpoint: string) => {
    const q = (since: number) =>
      db.prepare(`SELECT COUNT(*) calls, COALESCE(SUM(credits),0) credits, SUM(CASE WHEN http = 200 THEN 1 ELSE 0 END) ok, MAX(at) last FROM receipts WHERE endpoint=? AND at>=?`).get(endpoint, since) as any;
    const all = q(0), today = q(day);
    const lastId = (db.prepare(`SELECT id FROM receipts WHERE endpoint=? ORDER BY at DESC LIMIT 1`).get(endpoint) as any)?.id ?? null;
    return { calls: Number(all.calls), credits: Number(all.credits), ok: Number(all.ok ?? 0), last: all.last, lastId, callsToday: Number(today.calls), creditsToday: Number(today.credits) };
  };
  const entries = MAP.map((m) => ({ ...m, ...stat(m.endpoint) }));
  const totals = entries.reduce((a, e) => ({ calls: a.calls + e.calls, credits: a.credits + e.credits, callsToday: a.callsToday + e.callsToday, creditsToday: a.creditsToday + e.creditsToday }), { calls: 0, credits: 0, callsToday: 0, creditsToday: 0 });
  return { entries, refused: REFUSED, totals };
}
