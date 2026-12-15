// Finding tokens in their first hours.
//
// CoinGecko's onchain API publishes a new-pools feed per network, newest first.
// Each row is a pool that has just started trading, with the base token, the
// exchange and the last hour's buys and sells. We take the base token and let
// the age check decide whether it is worth a certificate.

import type { Cg } from "./coingecko.ts";
import { newPools, type Candidate } from "./coingecko.ts";
import type { Chain } from "./chains.ts";

export type { Candidate };

export const LAUNCH_VENUES = /pump[-.]?fun|bonk|moonshot|believe|virtuals|clanker|zora|meteora|raydium|launchlab|four|flap|uniswap|aerodrome|orca|raydium/i;

export async function discover(cg: Cg, chain: Chain, pages = 2): Promise<{ candidates: Candidate[]; source: "new_pools" }> {
  const { data } = await newPools(cg, chain, pages);
  return { source: "new_pools", candidates: data };
}
