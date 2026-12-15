// The CoinGecko data layer for Vigil.
//
// Everything Vigil knows now comes from CoinGecko:
//
//   /onchain/networks/solana/new_pools          the launch feed
//   /onchain/networks/solana/tokens/{mint}      price, supply, reserve, volume
//   /onchain/networks/solana/tokens/{mint}/info contract and holder fields
//   /onchain/networks/solana/tokens/{mint}/pools every pool the token trades in
//   /onchain/networks/solana/pools/{pool}/trades the swap tape
//   /global, /simple/price                      market weather
//
// One client, one receipt per call, one shared rate limit. The Analyst key is
// limited to 30 onchain calls a minute, so every response is cached and the
// client spaces calls out. A cached answer keeps the receipt it was fetched
// with, so a number on screen can still be traced to the call that produced it.
//
// `DexToken` keeps Vigil's own short field names (sym, p, liqUsd, sts) so
// the certificate builder, the verdict engine and the pages that read them are
// unchanged. Those names are this app's internal contract; they are not a
// CoinGecko shape and nothing below pretends otherwise.

import { createHash } from "node:crypto";
import type { Chain } from "./chains.ts";
import { IGNORE } from "./chains.ts";

export const BASE = process.env.CG_BASE ?? "https://pro-api.coingecko.com/api/v3";

export interface Receipt {
  id: string; // first 12 hex chars of sha256(request line + raw body)
  method: "GET";
  endpoint: string; // the CoinGecko path, with {address}/{pool} in place of ids
  params: Record<string, unknown>;
  http: number;
  errorCode: string;
  errorMessage: string;
  credits: number; // 1 per HTTP call: the unit the pacer counts
  at: number; // epoch ms
  body: string; // raw response body
}

export class CgError extends Error {
  receipt: Receipt;
  constructor(r: Receipt) {
    super(`GET ${r.endpoint} -> HTTP ${r.http}${r.errorCode ? `, error ${r.errorCode}` : ""}: ${r.errorMessage}`);
    this.receipt = r;
  }
  get rateLimited() {
    return this.receipt.http === 429;
  }
  get missing() {
    return this.receipt.http === 404;
  }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<{ status: number; text(): Promise<string> }>;

export interface ClientOptions {
  key?: string;
  fetch?: FetchLike;
  minGapMs?: number; // spacing between calls; Analyst allows 30 onchain a minute
  onReceipt?: (r: Receipt) => void;
  sleep?: (ms: number) => Promise<void>;
}

export function hashBody(body: string) {
  return createHash("sha256").update(body).digest("hex").slice(0, 12);
}

// How long an answer stays good. The onchain API is the rate-limited surface, so
// short-lived reads (a token's price) are cached for less than slow ones (links).
const TTL: [RegExp, number][] = [
  [/\/trades$/, 60_000],
  [/\/info$/, 120_000],
  [/\/pools$/, 45_000],
  [/\/new_pools$/, 30_000],
  [/\/global$/, 60_000],
  [/\/simple\/price$/, 60_000],
  [/\/ohlcv\//, 300_000],
  [/./, 45_000],
];
const ttlFor = (path: string) => TTL.find(([re]) => re.test(path))?.[1] ?? 45_000;

export class Cg {
  private key: string;
  private fetch: FetchLike;
  private minGapMs: number;
  private last = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private onReceipt?: (r: Receipt) => void;
  private sleep: (ms: number) => Promise<void>;
  private cache = new Map<string, { at: number; data: any; receipt: Receipt }>();
  creditsSpent = 0;
  calls = 0;

  constructor(opts: ClientOptions = {}) {
    const key = opts.key ?? process.env.CG_API_KEY ?? "";
    if (!key && !opts.fetch) throw new Error("CG_API_KEY is not set. Put it in .env (see .env.example).");
    this.key = key;
    this.fetch = opts.fetch ?? ((u, i) => fetch(u, i));
    this.minGapMs = opts.minGapMs ?? 2100;
    this.onReceipt = opts.onReceipt;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  // `as` names the endpoint in the receipt, so a hundred lookups of different
  // tokens group as one endpoint in the map and the pages instead of a hundred.
  get<T = any>(path: string, params: Record<string, string | number | boolean | undefined> = {}, as?: string) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v));
    const cacheKey = path + (qs.size ? `?${qs}` : "");
    const hit = this.cache.get(cacheKey);
    if (hit && Date.now() - hit.at < ttlFor(path)) return Promise.resolve({ data: hit.data as T, receipt: hit.receipt });
    return this.fetchAndCache<T>(path, params, cacheKey, as);
  }

  private async fetchAndCache<T>(path: string, params: Record<string, unknown>, cacheKey: string, as?: string) {
    const run = this.queue.then(() => this.send<T>(path, params, as ?? path));
    this.queue = run.catch(() => undefined);
    const out = await run;
    if (this.cache.size > 600) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(cacheKey, { at: Date.now(), data: out.data, receipt: out.receipt });
    return out;
  }

  private async send<T>(path: string, params: Record<string, unknown>, receiptPath: string, attempt = 0): Promise<{ data: T; receipt: Receipt }> {
    const wait = this.last + this.minGapMs - Date.now();
    if (wait > 0) await this.sleep(wait);
    this.last = Date.now();
    this.calls++;

    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v));
    const url = BASE + path + (qs.size ? `?${qs}` : "");
    // The key travels only in the header, never in a URL that could be logged.
    const res = await this.fetch(url, { method: "GET", headers: { Accept: "application/json", "x-cg-pro-api-key": this.key } });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* an HTML error page is not JSON */
    }
    const st = json?.status ?? {};
    const receipt: Receipt = {
      id: hashBody(`GET ${path} ${JSON.stringify(params)}\n${text}`),
      method: "GET",
      endpoint: receiptPath,
      params,
      http: res.status,
      errorCode: String(st.error_code ?? (json?.error ? res.status : res.status === 200 ? "0" : res.status)),
      errorMessage: String(st.error_message ?? json?.error ?? (json ? "" : text.slice(0, 120).replace(/\s+/g, " "))),
      credits: 1,
      at: Date.now(),
      body: text,
    };
    this.creditsSpent += 1;
    this.onReceipt?.(receipt);

    if (res.status === 429 && attempt < 3) {
      await this.sleep(20_000 * (attempt + 1));
      return this.send<T>(path, params, receiptPath, attempt + 1);
    }
    const ok = res.status === 200 && !json?.error && (!st.error_code || st.error_code === 0);
    if (!ok) throw new CgError(receipt);
    return { data: (json?.data ?? json) as T, receipt };
  }
}

/* ------------------------------------------------------------------ *
 * Vigil's own record for one token, filled from CoinGecko.
 * ------------------------------------------------------------------ */

export interface HourActivity {
  tp: string;
  nb: number; // buys
  ns: number; // sells
  but: number; // buyers
  sut: number; // sellers
  ut: number; // unique traders
  vu: number; // volume in USD
  pc: number; // price change as a fraction, e.g. -0.2694
}

export interface DexToken {
  sym?: string;
  n?: string;
  lg?: string;
  p?: number;
  mcap?: number;
  liqUsd?: number;
  pubAt?: number;
  crt?: string | null;
  own?: string | null;
  sts?: HourActivity[];
  web?: string | null;
  tw?: string | null;
  tg?: string | null;
  cexs?: unknown[];
}

export interface DexPool {
  addr: string;
  exn: string | null; // the exchange, by name
  liqUsd: number | null;
  pubAt: number | null;
  lr: number | null; // LP locked share: CoinGecko does not report it
  br: number | null; // LP burned share: CoinGecko does not report it
}

export interface TokenInfo {
  address: string;
  name: string | null;
  symbol: string | null;
  websites: string[];
  twitter: string | null;
  telegram: string | null;
  gt_score: number | null;
  holders: { count: number | null; top10Pct: number | null; lastUpdated: string | null } | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  honeypot: string | null;
  developerAddress: string | null;
  developerPct: number | null;
  launchpad: { completed: boolean; graduatedPct: number | null; completedAt: number | null } | null;
}

const n = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const ms = (v: unknown): number | null => {
  if (!v) return null;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
};
const attr = (d: any) => d?.attributes ?? d ?? {};
const relId = (rel: any) => String(rel?.data?.id ?? "").replace(/^[a-z0-9-]+_/i, "");

/* ---------- pools ---------- */

export function poolsFrom(rows: any[]): DexPool[] {
  return rows
    .map((p) => {
      const a = attr(p);
      return {
        addr: String(a.address ?? ""),
        exn: relId(p?.relationships?.dex) || null,
        liqUsd: n(a.reserve_in_usd),
        pubAt: ms(a.pool_created_at),
        lr: null,
        br: null,
      };
    })
    .filter((p) => p.addr)
    .sort((a, b) => (b.liqUsd ?? 0) - (a.liqUsd ?? 0));
}

export async function tokenPools(cg: Cg, chain: Chain, address: string) {
  const { data, receipt } = await cg.get<any[]>(`/onchain/networks/${chain.platform}/tokens/${address}/pools`, { page: 1 }, "/onchain/networks/{network}/tokens/{address}/pools");
  return { data: poolsFrom(Array.isArray(data) ? data : []), receipts: [receipt] };
}

/* ---------- token record ---------- */

export async function tokenDetail(cg: Cg, chain: Chain, address: string) {
  const receipts: Receipt[] = [];
  const token = await cg.get<any>(`/onchain/networks/${chain.platform}/tokens/${address}`, {}, "/onchain/networks/{network}/tokens/{address}");
  receipts.push(token.receipt);
  const t = attr(token.data);

  // The token record carries price and supply but not the trading tape; the
  // pools carry the hour's buys, sells and volume. One extra cached call.
  const pools = await tokenPools(cg, chain, address);
  receipts.push(...pools.receipts);
  const top = pools.data[0];
  const rows = await cg.get<any[]>(`/onchain/networks/${chain.platform}/tokens/${address}/pools`, { page: 1 }, "/onchain/networks/{network}/tokens/{address}/pools");
  const topRaw = (Array.isArray(rows.data) ? rows.data : [])[0];

  const bornAt = pools.data.reduce<number | null>((min, p) => (p.pubAt && (!min || p.pubAt < min) ? p.pubAt : min), null);
  const h1 = attr(topRaw)?.transactions?.h1;
  const pc = n(attr(topRaw)?.price_change_percentage?.h1);

  const data: DexToken = {
    sym: t.symbol ?? "?",
    n: t.name ?? "",
    lg: t.image_url ?? undefined,
    p: n(t.price_usd) ?? undefined,
    mcap: n(t.market_cap_usd) ?? n(t.fdv_usd) ?? undefined,
    liqUsd: n(t.total_reserve_in_usd) ?? top?.liqUsd ?? undefined,
    pubAt: bornAt ?? undefined,
    crt: null, // CoinGecko names the developer in the token info, not here
    own: null,
    sts: h1
      ? [{ tp: "1h", nb: n(h1.buys) ?? 0, ns: n(h1.sells) ?? 0, but: n(h1.buyers) ?? 0, sut: n(h1.sellers) ?? 0, ut: n(h1.unique_traders) ?? 0, vu: n(attr(topRaw)?.volume_usd?.h1) ?? 0, pc: pc === null ? 0 : pc / 100 }]
      : [],
    web: null,
    tw: null,
    tg: null,
    cexs: [],
  };
  return { data, receipts };
}

/* ---------- contract and holders ---------- */

export function infoFrom(raw: any): TokenInfo {
  const a = attr(raw);
  const h = a.holders ?? null;
  const dist = h?.distribution_percentage ?? null;
  const lp = a.launchpad_details ?? null;
  return {
    address: String(a.address ?? ""),
    name: a.name ?? null,
    symbol: a.symbol ?? null,
    websites: Array.isArray(a.websites) ? a.websites.filter(Boolean) : [],
    twitter: a.twitter_handle ?? null,
    telegram: a.telegram_handle ?? null,
    gt_score: n(a.gt_score),
    holders: h
      ? {
          count: n(h.count),
          // CoinGecko reports the top-10 share as a percentage of supply.
          top10Pct: n(dist?.top_10),
          lastUpdated: h.last_updated ?? null,
        }
      : null,
    mintAuthority: a.mint_authority ?? null,
    freezeAuthority: a.freeze_authority ?? null,
    honeypot: a.is_honeypot ?? null,
    developerAddress: a.developer_address ?? null,
    developerPct: n(a.developer_holding_percentage),
    launchpad: lp ? { completed: Boolean(lp.completed), graduatedPct: n(lp.graduation_percentage), completedAt: ms(lp.completed_at) } : null,
  };
}

export async function tokenInfo(cg: Cg, chain: Chain, address: string) {
  const { data, receipt } = await cg.get<any>(`/onchain/networks/${chain.platform}/tokens/${address}/info`, {}, "/onchain/networks/{network}/tokens/{address}/info");
  return { data: infoFrom(data), receipts: [receipt] };
}

/* ---------- the launch feed ---------- */

export interface Candidate {
  chain: string;
  address: string;
  symbol: string;
  venue: string;
  swaps: number;
  bornAt?: number;
}

export async function newPools(cg: Cg, chain: Chain, pages = 2) {
  const receipts: Receipt[] = [];
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= pages; page++) {
    const { data, receipt } = await cg.get<any[]>(`/onchain/networks/${chain.platform}/new_pools`, { page }, "/onchain/networks/{network}/new_pools");
    receipts.push(receipt);
    const rows: any[] = Array.isArray(data) ? data : [];
    if (!rows.length) break;
    for (const p of rows) {
      const a = attr(p);
      const address = relId(p?.relationships?.base_token);
      if (!address || IGNORE.has(address.toLowerCase()) || seen.has(address)) continue;
      seen.add(address);
      const h1 = a.transactions?.h1 ?? {};
      out.push({
        chain: chain.key,
        address,
        symbol: a.name ? String(a.name).split(" / ")[0] : "?",
        venue: relId(p?.relationships?.dex),
        swaps: (n(h1.buys) ?? 0) + (n(h1.sells) ?? 0),
        bornAt: ms(a.pool_created_at) ?? undefined,
      });
    }
  }
  return { data: out.sort((a, b) => b.swaps - a.swaps), receipts };
}

/* ---------- trades ---------- */

export interface RawTrade {
  at: number;
  kind: "buy" | "sell";
  usd: number;
  tx: string;
  maker: string;
}

export async function poolTrades(cg: Cg, chain: Chain, pool: string, limit = 300) {
  const { data, receipt } = await cg.get<any[]>(`/onchain/networks/${chain.platform}/pools/${pool}/trades`, { trade_volume_in_usd_greater_than: 0 }, "/onchain/networks/{network}/pools/{pool}/trades");
  const rows: any[] = (Array.isArray(data) ? data : []).slice(0, limit);
  const trades: RawTrade[] = rows.map((t) => {
    const a = attr(t);
    return {
      at: ms(a.block_timestamp) ?? 0,
      kind: a.kind === "sell" ? "sell" : "buy",
      usd: Math.abs(n(a.volume_in_usd) ?? 0),
      tx: String(a.tx_hash ?? ""),
      maker: String(a.tx_from_address ?? ""),
    };
  });
  return { data: trades, receipts: [receipt] };
}

/* ---------- market weather ---------- */

export async function marketWeather(cg: Cg) {
  const receipts: Receipt[] = [];
  let global: any = null;
  let sol: any = null;
  try {
    const r = await cg.get<any>("/global");
    receipts.push(r.receipt);
    global = r.data;
  } catch (e) {
    if (!(e instanceof CgError)) throw e;
    receipts.push(e.receipt);
  }
  try {
    const r = await cg.get<any>("/simple/price", { ids: "solana", vs_currencies: "usd", include_24hr_change: "true" });
    receipts.push(r.receipt);
    sol = r.data;
  } catch (e) {
    if (!(e instanceof CgError)) throw e;
    receipts.push(e.receipt);
  }
  return { data: { global, sol }, receipts };
}
