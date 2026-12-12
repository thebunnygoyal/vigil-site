// A birth certificate: everything CoinMarketCap can tell us about a token in
// four calls (token detail, security, pools, top-100 holders), boiled down to
// plain facts. The verdict engine reads only these facts.

import type { Cmc, Receipt } from "./cmc.ts";
import { CmcError } from "./cmc.ts";
import type { Chain } from "./chains.ts";

export interface SecurityItem {
  code: string; // CMC's riskCode, or its label when riskCode is missing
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
  bornAt: number | null; // ms, from token.pubAt
  observedAt: number;
  priceUsd: number | null;
  mcapUsd: number | null;
  liqUsd: number | null;
  security: {
    available: boolean;
    level: string | null; // CMC securityLevel
    buyTax: number | null; // percent
    sellTax: number | null;
    items: SecurityItem[];
    display: Record<string, string>; // honeypotStatus, mintableStatus, ...
  };
  pool: {
    count: number;
    dex: string | null;
    liqUsd: number | null;
    createdAt: number | null;
    lockedPct: number | null;
    burnedPct: number | null;
    launchpad: boolean; // bonding-curve launchpads: the creator cannot pull this liquidity
  };
  holders: {
    available: boolean;
    sampled: number; // holders returned (top 100)
    top10Pct: number; // excludes LP and contract accounts
    topWalletPct: number;
    bundlerPct: number; // tag_initial_bundler
    sniperPct: number;
    botPct: number;
    devPct: number;
    cluster: { funder: string; wallets: number; pct: number } | null; // largest same-funder group
  };
  activity1h: { buys: number; sells: number; buyers: number; sellers: number; traders: number; volumeUsd: number; priceChangePct: number } | null;
  links: { website?: string; twitter?: string; telegram?: string };
  cexCount: number; // centralized exchanges listing it; their wallets inflate holder concentration
}

export interface Certificate {
  facts: Facts;
  receipts: Receipt[];
  missing: string[]; // calls the plan refused or that failed
}

const LAUNCHPADS = /pump\.fun|pumpswap|four\.meme|moonshot|bonk|letsbonk|raydium launchlab|meteora dbc|believe|virtuals|clanker|zora/i;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const tagsOf = (raw: unknown): Record<string, number> => {
  if (!raw) return {};
  if (typeof raw === "object") return raw as Record<string, number>;
  try {
    return JSON.parse(String(raw));
  } catch {
    return {};
  }
};

export function factsFrom(chain: Chain, address: string, raw: { token?: any; security?: any; pools?: any[]; holders?: any[] }, observedAt = Date.now()): Facts {
  const t = raw.token ?? {};
  const secRaw = Array.isArray(raw.security) ? raw.security[0] : raw.security;
  const pools = (raw.pools ?? []).slice().sort((a, b) => (num(b.liqUsd) ?? 0) - (num(a.liqUsd) ?? 0));
  const top = pools[0];

  const items: SecurityItem[] = (secRaw?.securityItems ?? []).map((i: any) => ({
    code: i.riskCode ?? i.code,
    label: i.code,
    level: i.riskyLevel,
    hit: Boolean(i.isHit),
  }));
  const display: Record<string, string> = { ...(secRaw?.evmDisplay ?? {}), ...(secRaw?.solanaDisplay ?? {}) };

  // Holders: drop LP pools and contracts so concentration means people.
  const poolAddrs = new Set(pools.map((p) => String(p.addr).toLowerCase()));
  const people = (raw.holders ?? [])
    .map((h) => ({ ...h, pct: num(h.percent) ?? 0, tags: tagsOf(h.tags) }))
    .filter((h) => !h.tags.tag_lp_contract && !h.tags.tag_smart_contract && !poolAddrs.has(String(h.walletAddress).toLowerCase()))
    .sort((a, b) => b.pct - a.pct);
  const sum = (xs: { pct: number }[]) => xs.reduce((s, h) => s + h.pct, 0);
  const tagged = (tag: string) => sum(people.filter((h) => h.tags[tag]));

  let cluster: Facts["holders"]["cluster"] = null;
  const byFunder = new Map<string, { wallets: number; pct: number }>();
  for (const h of people) {
    const f = h.fundingSource;
    if (!f) continue;
    const g = byFunder.get(f) ?? { wallets: 0, pct: 0 };
    g.wallets++;
    g.pct += h.pct;
    byFunder.set(f, g);
  }
  for (const [funder, g] of byFunder) if (g.wallets >= 2 && (!cluster || g.pct > cluster.pct)) cluster = { funder, ...g };

  const h1 = (t.sts ?? []).find((s: any) => s.tp === "1h");

  return {
    chain: chain.key,
    address,
    symbol: t.sym ?? "?",
    name: t.n ?? "",
    logo: t.lg || undefined,
    creator: t.crt || undefined,
    owner: t.own ?? null,
    bornAt: num(t.pubAt) ?? num(top?.pubAt),
    observedAt,
    priceUsd: num(t.p),
    mcapUsd: num(t.mcap),
    liqUsd: num(t.liqUsd) ?? num(top?.liqUsd),
    security: {
      available: Boolean(secRaw),
      level: secRaw?.securityLevel ?? null,
      buyTax: num(secRaw?.extra?.buyTax),
      sellTax: num(secRaw?.extra?.sellTax),
      items,
      display,
    },
    pool: {
      count: pools.length,
      dex: top?.exn ?? null,
      liqUsd: num(top?.liqUsd),
      createdAt: num(top?.pubAt),
      lockedPct: num(top?.lr) === null ? null : num(top?.lr)! * (num(top?.lr)! <= 1 ? 100 : 1),
      burnedPct: num(top?.br) === null ? null : num(top?.br)! * (num(top?.br)! <= 1 ? 100 : 1),
      launchpad: pools.length > 0 && pools.every((p) => LAUNCHPADS.test(String(p.exn ?? ""))),
    },
    holders: {
      available: (raw.holders ?? []).length > 0,
      sampled: (raw.holders ?? []).length,
      top10Pct: sum(people.slice(0, 10)),
      topWalletPct: people[0]?.pct ?? 0,
      bundlerPct: tagged("tag_initial_bundler"),
      sniperPct: tagged("tag_sniper"),
      botPct: tagged("tag_bot"),
      devPct: tagged("tag_dev"),
      cluster,
    },
    activity1h: h1
      ? {
          buys: num(h1.nb) ?? 0,
          sells: num(h1.ns) ?? 0,
          buyers: num(h1.but) ?? 0,
          sellers: num(h1.sut) ?? 0,
          traders: num(h1.ut) ?? 0,
          volumeUsd: num(h1.vu) ?? 0,
          priceChangePct: (num(h1.pc) ?? 0) * 100,
        }
      : null,
    links: { website: t.web || undefined, twitter: t.tw || undefined, telegram: t.tg || undefined },
    cexCount: Array.isArray(t.cexs) ? t.cexs.length : 0,
  };
}

// Fetch the four calls. A call the plan refuses is recorded as missing, not fatal.
export async function buildCertificate(cmc: Cmc, chain: Chain, address: string, pre?: { token: any; receipt: Receipt }): Promise<Certificate> {
  const receipts: Receipt[] = [];
  const missing: string[] = [];
  const attempt = async <T>(name: string, fn: () => Promise<{ data: T; receipt: Receipt }>): Promise<T | undefined> => {
    try {
      const { data, receipt } = await fn();
      receipts.push(receipt);
      return data;
    } catch (e) {
      if (e instanceof CmcError) {
        receipts.push(e.receipt);
        missing.push(`${name} (${e.receipt.errorCode})`);
        return undefined;
      }
      throw e;
    }
  };

  // The collector already fetched token detail to check the age; reuse it.
  if (pre) receipts.push(pre.receipt);
  const token = pre?.token ?? (await attempt<any>("token", () => cmc.get("/v1/dex/token", { platform: chain.platform, address })));
  if (!token) throw new Error(`CMC has no DEX token record for ${address} on ${chain.label}`);
  const security = await attempt<any>("security", () => cmc.get("/v1/dex/security/detail", { platformName: chain.platform, address }));
  const pools = await attempt<any[]>("pools", () => cmc.get("/v1/dex/token/pools", { platform: chain.platform, address }));
  const holders = await attempt<any>("holders", () => cmc.post("/v1/dex/holders/list", { platform: chain.platform, tokenAddress: address, tag: "tag_all" }));

  return {
    facts: factsFrom(chain, address, { token, security, pools: pools ?? [], holders: holders?.holders ?? [] }),
    receipts,
    missing,
  };
}
