// Runs on real CoinMarketCap responses saved in test/fixtures. No key, no network.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { factsFrom } from "../src/certificate.ts";
import { judge } from "../src/verdict.ts";
import { CHAINS } from "../src/chains.ts";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), "utf8")).data;

const solFacts = () =>
  factsFrom(CHAINS.solana, "7DkL5AMjGRgriAtiZALaa96V9E3KF8EFdc9dk3Y6pump", {
    token: fx("sol_token"),
    security: fx("sol_security"),
    pools: fx("sol_pools"),
    holders: fx("sol_holders").holders,
  });

test("young pump.fun token: LP accounts are excluded from holder concentration", () => {
  const f = solFacts();
  assert.equal(f.pool.launchpad, true);
  assert.equal(f.holders.sampled, 100);
  // the PumpSwap pool holds 18.48% but is tagged tag_lp_contract, so it is not "a wallet"
  assert.ok(Math.abs(f.holders.topWalletPct - 20.19) < 0.01, `top wallet ${f.holders.topWalletPct}`);
});

test("young pump.fun token: one bundler wallet with 20% makes it RED despite a clean security scan", () => {
  const f = solFacts();
  assert.equal(f.security.level, "safe");
  const j = judge(f);
  assert.equal(j.verdict, "RED");
  const ids = j.reasons.map((r) => r.id);
  assert.ok(ids.includes("top_wallet"));
  assert.ok(ids.includes("bundlers"), "54 of the top 100 are tagged initial bundlers");
  assert.ok(ids.includes("launchpad"), "says the pool itself cannot be pulled");
  for (const r of j.reasons) assert.ok(r.field.length > 0, `reason ${r.id} names its CMC field`);
});

test("PEPE: listed on CEXs, so big holders are treated as exchange wallets, not insiders", () => {
  const f = factsFrom(CHAINS.ethereum, "0x6982508145454ce325ddbe47a25d4ec3d2311933", {
    token: fx("eth_token_pepe"),
    security: fx("eth_security_pepe"),
    pools: fx("eth_pools_pepe"),
    holders: [
      { walletAddress: "0xexchange", percent: "35", tags: "{}", fundingSource: "a" },
      { walletAddress: "0xwhale", percent: "20", tags: "{}", fundingSource: "b" },
    ],
  });
  assert.ok(f.cexCount > 0);
  const j = judge(f);
  assert.notEqual(j.verdict, "RED");
  assert.ok(j.reasons.some((r) => r.id === "sec_blacklist_function" && r.kind === "risk"), "blacklist function is a yellow flag");
});

test("same-funder cluster is detected", () => {
  const f = solFacts();
  f.holders.cluster = { funder: "FUNDERxxxxxxxxxxxxx", wallets: 6, pct: 24 };
  f.holders.topWalletPct = 5;
  f.holders.bundlerPct = 0;
  f.holders.top10Pct = 25;
  const j = judge(f);
  assert.equal(j.verdict, "RED");
  assert.match(j.reasons[0].text, /6 wallets funded by one address/);
});

test("clean token with deep liquidity and spread holders is GREEN", () => {
  const f = solFacts();
  Object.assign(f.holders, { topWalletPct: 3, top10Pct: 18, bundlerPct: 2, sniperPct: 0, devPct: 0, cluster: null });
  f.liqUsd = 250_000;
  f.links = { website: "https://x.y" };
  const j = judge(f);
  assert.equal(j.verdict, "GREEN", JSON.stringify(j.reasons));
});

test("missing security scan is flagged and marked partial, not silently passed", () => {
  const f = solFacts();
  f.security = { available: false, level: null, buyTax: null, sellTax: null, items: [], display: {} };
  const j = judge(f);
  assert.equal(j.partial, true);
  assert.ok(j.reasons.some((r) => r.id === "no_security"));
});

test("a token CMC has not indexed yet (empty scan, only pool holders) is never GREEN", () => {
  const f = solFacts();
  Object.assign(f.holders, { topWalletPct: 0, top10Pct: 0, bundlerPct: 0, sniperPct: 0, devPct: 0, cluster: null });
  f.security.items = [];
  f.liqUsd = 250_000;
  f.links = { website: "https://x.y" };
  const j = judge(f);
  assert.equal(j.verdict, "AMBER", JSON.stringify(j.reasons));
  assert.equal(j.partial, true);
  assert.ok(j.reasons.some((r) => r.id === "sec_pending"));
  assert.ok(j.reasons.some((r) => r.id === "no_holders"));
  assert.ok(!j.reasons.some((r) => r.id === "sec_clean" || r.id === "top10"));
});
