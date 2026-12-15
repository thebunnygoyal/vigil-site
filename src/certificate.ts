// A birth certificate: everything CoinGecko can tell us about a token, boiled
// down to plain facts. Three calls: the token record (price, supply, reserve),
// its pools (the hour's buys and sells), and its info (contract authorities,
// holder concentration, the developer's holding, links). The verdict engine
// reads only these facts.

import type { Cg, Receipt, DexToken, DexPool, TokenInfo } from "./coingecko.ts";
import { CgError, tokenDetail, tokenInfo, tokenPools } from "./coingecko.ts";
import type { Chain } from "./chains.ts";

export interface SecurityItem {
  code: string;
  label: string;
  level: "g" | "y" | "r" | string;
  hit: boolean;
}

export interface Facts {
  chain: string;
  address: string;
  symbol: string;
  name: string;
  logo?: string;
  creator?: string;
  owner?: string | null;
  bornAt: number | null; // ms, the first pool's creation time
  observedAt: number;
  priceUsd: number | null;
  mcapUsd: number | null;
  liqUsd: number | null;
  security: {
    available: boolean;
    level: string | null;
    buyTax: number | null;
    sellTax: number | null;
    items: SecurityItem[];
    display: Record<string, string>; // honeypotStatus, mintableStatus, freezableStatus
  };
  pool: {
    count: number;
    addr: string | null;
    dex: string | null;
    liqUsd: number | null;
    createdAt: number | null;
    lockedPct: number | null;
    burnedPct: number | null;
    launchpad: boolean;
  };
  holders: {
    available: boolean;
    sampled: number;
    top10Pct: number;
    topWalletPct: number;
    bundlerPct: number;
    sniperPct: number;
    botPct: number;
    devPct: number;
    cluster: { funder: string; wallets: number; pct: number } | null;
  };
  activity1h: { buys: number; sells: number; buyers: number; sellers: number; traders: number; volumeUsd: number; priceChangePct: number } | null;
  links: { website?: string; twitter?: string; telegram?: string };
  cexCount: number;
}

export interface Certificate {
  facts: Facts;
  receipts: Receipt[];
  missing: string[]; // calls that failed or fields the source does not report
}

const LAUNCHPADS = /pump[-.]?fun|pumpswap|four\.meme|moonshot|bonk|letsbonk|raydium launchlab|meteora dbc|believe|virtuals|clanker|zora/i;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function factsFrom(chain: Chain, address: string, raw: { token?: DexToken; info?: TokenInfo; pools?: DexPool[] }, observedAt = Date.now()): Facts {
  const t = raw.token ?? {};
  const info = raw.info;
  const pools = (raw.pools ?? []).slice().sort((a, b) => (b.liqUsd ?? 0) - (a.liqUsd ?? 0));
  const top = pools[0];

  // CoinGecko reports the two Solana authorities and the honeypot check as
  // "yes", "no" or "unknown". "no" is the clean answer; "unknown" charges
  // nothing, because a missing answer is not a finding.
  const display: Record<string, string> = info
    ? {
        mintableStatus: info.mintAuthority ?? "unknown",
        freezableStatus: info.freezeAuthority ?? "unknown",
        honeypotStatus: info.honeypot ?? "unknown",
      }
    : {};

  const h = info?.holders ?? null;
  const holdersAvailable = Boolean(h && h.count !== null && h.top10Pct !== null);
  const h1 = (t.sts ?? []).find((s) => s.tp === "1h");

  return {
    chain: chain.key,
    address,
    symbol: t.sym ?? "?",
    name: t.n ?? "",
    logo: t.lg || undefined,
    creator: info?.developerAddress ?? undefined,
    owner: null,
    bornAt: num(t.pubAt) ?? num(top?.pubAt),
    observedAt,
    priceUsd: num(t.p),
    mcapUsd: num(t.mcap),
    liqUsd: num(t.liqUsd) ?? num(top?.liqUsd),
    security: {
      available: Boolean(info),
      level: null, // CoinGecko does not publish a contract risk level
      buyTax: null, // no buy or sell tax exists on an SPL token
      sellTax: null,
      items: [], // the authorities above are the contract checks this source reports
      display,
    },
    pool: {
      count: pools.length,
      addr: top?.addr ?? null,
      dex: top?.exn ?? null,
      liqUsd: num(top?.liqUsd),
      createdAt: num(top?.pubAt),
      lockedPct: null, // CoinGecko does not report the LP locked or burned share
      burnedPct: null,
      launchpad: pools.length > 0 && pools.every((p) => LAUNCHPADS.test(String(p.exn ?? ""))),
    },
    holders: {
      available: holdersAvailable,
      sampled: h?.count ?? 0,
      top10Pct: h?.top10Pct ?? 0,
      topWalletPct: 0, // CoinGecko gives the top-10 band, not a single wallet's share
      bundlerPct: 0, // no bundler, sniper or bot tagging on this source
      sniperPct: 0,
      botPct: 0,
      devPct: info?.developerPct ?? 0,
      cluster: null, // no funding-source graph on this source
    },
    activity1h: h1
      ? {
          buys: h1.nb,
          sells: h1.ns,
          buyers: h1.but,
          sellers: h1.sut,
          traders: h1.ut,
          volumeUsd: h1.vu,
          priceChangePct: h1.pc * 100,
        }
      : null,
    links: { website: info?.websites?.[0] || undefined, twitter: info?.twitter || undefined, telegram: info?.telegram || undefined },
    cexCount: 0,
  };
}

// Fetch the three calls. A call that fails is recorded as missing, not fatal.
export async function buildCertificate(cg: Cg, chain: Chain, address: string, pre?: { token: DexToken; receipts: Receipt[] }): Promise<Certificate> {
  const receipts: Receipt[] = [];
  const missing: string[] = [];
  const attempt = async <T>(name: string, fn: () => Promise<{ data: T; receipts: Receipt[] }>): Promise<T | undefined> => {
    try {
      const { data, receipts: rs } = await fn();
      receipts.push(...rs);
      return data;
    } catch (e) {
      if (e instanceof CgError) {
        receipts.push(e.receipt);
        missing.push(`${name} (HTTP ${e.receipt.http})`);
        return undefined;
      }
      throw e;
    }
  };

  // The collector already fetched the token record to check the age; reuse it.
  if (pre) receipts.push(...pre.receipts);
  const token = pre?.token ?? (await attempt<DexToken>("token", () => tokenDetail(cg, chain, address)));
  if (!token) throw new Error(`CoinGecko has no record for ${address} on ${chain.label}`);
  const pools = await attempt<DexPool[]>("pools", () => tokenPools(cg, chain, address));
  const info = await attempt<TokenInfo>("info", () => tokenInfo(cg, chain, address));

  return {
    facts: factsFrom(chain, address, { token, pools: pools ?? [], info }),
    receipts,
    missing,
  };
}
