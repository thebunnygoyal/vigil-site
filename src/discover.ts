// Finding tokens in their first hours.
//
// Startup plan and up: POST /v1/dex/new/list is the feed of newly launched tokens.
// Basic plan: that endpoint returns 1006, so we read the live swap tape of each
// chain's wrapped native token (1 credit per 100 swaps) and keep tokens trading
// on launchpad venues, where new tokens live. Their age is checked before we
// spend anything else on them.

import type { Cmc } from "./cmc.ts";
import { CmcError } from "./cmc.ts";
import { type Chain, IGNORE } from "./chains.ts";

export interface Candidate {
  chain: string;
  address: string;
  symbol: string;
  venue: string;
  swaps: number; // how often it appeared in this sample
  bornAt?: number; // known when the feed reports it
}

export const LAUNCH_VENUES = /pump\.?fun|pumpswap|four\.?meme|meteora d(bc|amm)|launchlab|bonk|moonshot|believe|clanker|zora|virtuals|flap|uniswap v4|aerodrome/i;

let feedLocked = false; // remembers a 1006 so we stop asking every minute

export function fromSwaps(chain: Chain, swaps: any[]): Candidate[] {
  const byAddr = new Map<string, Candidate>();
  for (const s of swaps) {
    for (const side of [0, 1] as const) {
      const addr: string = s[`t${side}a`];
      if (!addr || IGNORE.has(addr.toLowerCase()) || addr.toLowerCase() === chain.quote.toLowerCase()) continue;
      const venue = String(s.en ?? "");
      const launchpadName = chain.key === "solana" && /(pump|bonk)$/i.test(addr);
      if (!LAUNCH_VENUES.test(venue) && !launchpadName) continue;
      const c = byAddr.get(addr) ?? { chain: chain.key, address: addr, symbol: s[`t${side}s`] ?? "?", venue, swaps: 0 };
      c.swaps++;
      byAddr.set(addr, c);
    }
  }
  return [...byAddr.values()].sort((a, b) => b.swaps - a.swaps);
}

export async function discover(cmc: Cmc, chain: Chain): Promise<{ candidates: Candidate[]; source: "new/list" | "swap-tape" }> {
  if (!feedLocked) {
    try {
      const { data } = await cmc.post<any>("/v1/dex/new/list", { platformIds: String(chain.platformId), pageSize: 50 });
      const rows: any[] = data?.list ?? data?.items ?? data ?? [];
      return {
        source: "new/list",
        candidates: rows
          .map((r) => ({ chain: chain.key, address: r.addr ?? r.address, symbol: r.sym ?? r.symbol ?? "?", venue: r.exn ?? "", swaps: 0, bornAt: Number(r.pubAt ?? r.createTime) || undefined }))
          .filter((c) => c.address),
      };
    } catch (e) {
      if (!(e instanceof CmcError && e.planLocked)) throw e;
      feedLocked = true;
    }
  }
  const { data } = await cmc.get<any>("/v1/dex/tokens/transactions", { platform: chain.platform, address: chain.quote, limit: 100 });
  return { source: "swap-tape", candidates: fromSwaps(chain, data?.swaps ?? []) };
}

export function resetFeedLock() {
  feedLocked = false;
}
