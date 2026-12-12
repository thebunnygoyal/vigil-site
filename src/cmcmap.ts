// Every CoinMarketCap endpoint Vigil depends on, what it powers, and what
// would be missing without it, joined with the receipts of real calls.
// This is the answer to "could this be built without CoinMarketCap?".

import type { DB } from "./db.ts";

export interface MapEntry {
  method: "GET" | "POST";
  endpoint: string;
  family: "Discovery" | "Certificate" | "Grading" | "Autopsy" | "Market" | "Plan";
  feature: string; // the Vigil feature it feeds
  gives: string; // the fields that matter, in plain words
  without: string; // what would be impossible without it
  cost: string;
}

export const MAP: MapEntry[] = [
  { method: "GET", endpoint: "/v1/dex/tokens/transactions", family: "Discovery", feature: "Finding launches", gives: "The live swap tape on Solana: every swap with its token, venue and maker.", without: "Vigil would not know a token exists until it is hours old.", cost: "1 credit per 100 swaps" },
  { method: "GET", endpoint: "/v1/dex/token", family: "Certificate", feature: "Age check, every certificate, every follow-up", gives: "Launch time, price, liquidity, market cap, first-hour buyers and sellers.", without: "No age filter, no price at tag, and nothing to grade against later.", cost: "1 credit" },
  { method: "GET", endpoint: "/v1/dex/security/detail", family: "Certificate", feature: "Contract rules", gives: "Mint and freeze authority, honeypot, buy and sell tax, CMC's own risk level.", without: "No contract checks: a live mint authority would look clean.", cost: "1 credit" },
  { method: "GET", endpoint: "/v1/dex/token/pools", family: "Certificate", feature: "Pool rules, rug grading", gives: "Each pool's venue and its locked and burned LP share.", without: "No way to tell a launchpad curve nobody can pull from a pool the creator can.", cost: "1 credit" },
  { method: "POST", endpoint: "/v1/dex/holders/list", family: "Certificate", feature: "Holder rules", gives: "Top 100 holders with CMC's tags (bundler, sniper, dev, LP) and each wallet's funding source.", without: "No same-funder clusters, no bundlers, no snipers. This is the heart of the tag.", cost: "1 credit" },
  { method: "GET", endpoint: "/v1/dex/liquidity-change/list", family: "Autopsy", feature: "Autopsies: who pulled the pool", gives: "Every liquidity add and remove with USD, wallet, venue and transaction.", without: "A rug would be a number at the next check, not a transaction with a time and a wallet.", cost: "1 credit" },
  { method: "GET", endpoint: "/v1/dex/tokens/transactions?maker=", family: "Autopsy", feature: "Autopsies: what the creator sold", gives: "The creator wallet's own buys and sells, with USD.", without: "No way to tell a creator who dumped from a token that faded.", cost: "1 credit per 100 swaps, 0 if none" },
  { method: "POST", endpoint: "/v1/dex/holders/detail", family: "Autopsy", feature: "Autopsies: what the creator holds", gives: "The creator's position; an empty answer once they hold none.", without: "No way to say the creator walked away.", cost: "1 credit, 0 when empty" },
  { method: "GET", endpoint: "/v1/dex/holders/count", family: "Autopsy", feature: "Autopsies and the creator study", gives: "The true number of holders, not just the top 100.", without: "No reading of how many people a token reached.", cost: "1 credit" },
  { method: "GET", endpoint: "/v3/fear-and-greed/latest", family: "Market", feature: "Market weather", gives: "CMC's Fear and Greed index, 0 to 100.", without: "Tags would have no market context.", cost: "1 credit" },
  { method: "GET", endpoint: "/v3/fear-and-greed/historical", family: "Market", feature: "Market weather history", gives: "Daily index values for the days before hourly readings began.", without: "Older tags would have no mood stamp.", cost: "1 credit" },
  { method: "GET", endpoint: "/v1/altcoin-season-index/latest", family: "Market", feature: "Market weather", gives: "How much of the market's gains are going to altcoins.", without: "No sense of whether money was flowing to small caps.", cost: "1 credit" },
  { method: "GET", endpoint: "/v1/global-metrics/quotes/latest", family: "Market", feature: "Market weather", gives: "Total market cap, its 24-hour change, BTC dominance.", without: "No market-wide baseline.", cost: "1 credit" },
  { method: "GET", endpoint: "/v2/cryptocurrency/quotes/latest", family: "Market", feature: "Moves against SOL", gives: "SOL's price, so a token's move can be read against its chain's.", without: "A token down 20% on a day SOL fell 20% would look like a failure.", cost: "1 credit" },
  { method: "GET", endpoint: "/v1/key/info", family: "Plan", feature: "Credit pacing", gives: "Plan, monthly and daily credit usage.", without: "The collector could not pace itself to last the month.", cost: "0 credits" },
];

// Endpoints the plan refused when probed, with what CoinMarketCap answered.
export const REFUSED = [
  { endpoint: "/v1/dex/new/list", code: "1006", note: "Not on Basic. Discovery reads the swap tape instead." },
  { endpoint: "/v1/k-line/candles", code: "1013", note: "Docs list it for Basic; the API refuses historical DEX data on this plan. Price paths come from Vigil's own checks." },
  { endpoint: "/v1/dex/holders/trend/list", code: "plan", note: "Builder plan and up, per the schema." },
  { endpoint: "/v1/dex/tokens/trending/list", code: "1006", note: "Startup plan and up." },
];

export function cmcMap(db: DB, now = Date.now()) {
  const day = new Date(now).setUTCHours(0, 0, 0, 0);
  const stat = (endpoint: string, maker: boolean | null, method: string) => {
    const extra = maker === null ? "" : maker ? ` AND params LIKE '%"maker"%'` : ` AND params NOT LIKE '%"maker"%'`;
    const q = (since: number) =>
      db.prepare(`SELECT COUNT(*) calls, COALESCE(SUM(credits),0) credits, SUM(CASE WHEN error_code IN ('0','') THEN 1 ELSE 0 END) ok, MAX(at) last FROM receipts WHERE endpoint=? AND method=? AND at>=?${extra}`).get(endpoint, method, since) as any;
    const all = q(0), today = q(day);
    const lastId = (db.prepare(`SELECT id FROM receipts WHERE endpoint=? AND method=?${extra} ORDER BY at DESC LIMIT 1`).get(endpoint, method) as any)?.id ?? null;
    return { calls: Number(all.calls), credits: Number(all.credits), ok: Number(all.ok ?? 0), last: all.last, lastId, callsToday: Number(today.calls), creditsToday: Number(today.credits) };
  };
  const entries = MAP.map((m) => {
    const [ep, q] = m.endpoint.split("?");
    const maker = ep === "/v1/dex/tokens/transactions" ? Boolean(q) : null;
    return { ...m, ...stat(ep, maker, m.method) };
  });
  const totals = entries.reduce((a, e) => ({ calls: a.calls + e.calls, credits: a.credits + e.credits, callsToday: a.callsToday + e.callsToday, creditsToday: a.creditsToday + e.creditsToday }), { calls: 0, credits: 0, callsToday: 0, creditsToday: 0 });
  return { entries, refused: REFUSED, totals };
}
