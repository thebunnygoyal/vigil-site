// Chains Vigil watches. `platform` is the name the DEX endpoints accept,
// `platformId` the numeric id from /v1/dex/platform/list, and `quote` the
// wrapped native token we read the swap tape of to find young tokens.

export type ChainKey = "solana" | "bsc" | "base" | "ethereum";

export interface Chain {
  key: ChainKey;
  label: string;
  platform: string;
  platformId: number;
  quote: string;
  explorer: string; // %s = address
  tx: string; // %s = transaction hash
  wallet: string; // %s = wallet address
}

export const CHAINS: Record<ChainKey, Chain> = {
  solana: {
    key: "solana",
    label: "Solana",
    platform: "solana",
    platformId: 16,
    quote: "So11111111111111111111111111111111111111112",
    explorer: "https://solscan.io/token/%s",
    tx: "https://solscan.io/tx/%s",
    wallet: "https://solscan.io/account/%s",
  },
  bsc: {
    key: "bsc",
    label: "BNB Chain",
    platform: "bsc",
    platformId: 14,
    quote: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    explorer: "https://bscscan.com/token/%s",
    tx: "https://bscscan.com/tx/%s",
    wallet: "https://bscscan.com/address/%s",
  },
  base: {
    key: "base",
    label: "Base",
    platform: "base",
    platformId: 199,
    quote: "0x4200000000000000000000000000000000000006",
    explorer: "https://basescan.org/token/%s",
    tx: "https://basescan.org/tx/%s",
    wallet: "https://basescan.org/address/%s",
  },
  ethereum: {
    key: "ethereum",
    label: "Ethereum",
    platform: "ethereum",
    platformId: 1,
    quote: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    explorer: "https://etherscan.io/token/%s",
    tx: "https://etherscan.io/tx/%s",
    wallet: "https://etherscan.io/address/%s",
  },
};

export function chainOf(key: string): Chain {
  const c = CHAINS[key as ChainKey];
  if (!c) throw new Error(`unknown chain "${key}" (use ${Object.keys(CHAINS).join(", ")})`);
  return c;
}

// Tokens that are plumbing, not launches: stables and wrapped majors.
export const IGNORE = new Set(
  [
    "So11111111111111111111111111111111111111112",
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    "0x55d398326f99059ff775485246999027b3197955",
    "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
    "0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c",
    "0x4200000000000000000000000000000000000006",
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2",
    "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf",
    "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  ].map((a) => a.toLowerCase()),
);
