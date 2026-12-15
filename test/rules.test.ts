// The rule catalog that /api/rules serves must cover everything judge() can say.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { factsFrom, type Facts } from "../src/certificate.ts";
import { judge, RULES, ruleFor } from "../src/verdict.ts";
import { CHAINS } from "../src/chains.ts";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), "utf8")).data;
// One real CoinGecko read, then every branch of the engine is pushed by hand.
const base = (): Facts => factsFrom(CHAINS.solana, "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", fx("cg_mature"));

// Push the facts through every branch of the engine.
const variants: ((f: Facts) => void)[] = [
  () => {},
  (f) => (f.security = { ...f.security, available: false }),
  (f) => (f.security = { ...f.security, items: [] }),
  (f) => (f.security = { ...f.security, items: [{ code: "x", label: "High Risk Found", level: "r", hit: true }, { code: "Mutable Metadata", label: "Mutable Metadata Found", level: "y", hit: true }] }),
  (f) => (f.security = { ...f.security, items: [{ code: "Mutable Metadata", label: "Mutable Metadata Found", level: "y", hit: true }] }),
  (f) => (f.security = { ...f.security, items: [{ code: "ok", label: "Fine", level: "g", hit: false }], buyTax: 25, display: { honeypotStatus: "yes", mintableStatus: "1", freezableStatus: "true" } }),
  (f) => (f.security = { ...f.security, buyTax: 6 }),
  (f) => (f.holders = { ...f.holders, available: false }),
  (f) => (f.holders = { ...f.holders, top10Pct: 60, topWalletPct: 25, bundlerPct: 35, sniperPct: 12, devPct: 6, cluster: { funder: "F", wallets: 3, pct: 25 } }),
  (f) => (f.holders = { ...f.holders, top10Pct: 35, topWalletPct: 5, bundlerPct: 16, cluster: { funder: "F", wallets: 12, pct: 6 } }),
  (f) => (f.holders = { ...f.holders, top10Pct: 12, topWalletPct: 3, bundlerPct: 0, sniperPct: 0, devPct: 0, cluster: { funder: "F", wallets: 2, pct: 9 } }),
  (f) => ((f.liqUsd = null), (f.pool = { ...f.pool, liqUsd: null, count: 0 })),
  (f) => (f.liqUsd = 500),
  (f) => (f.liqUsd = 3000),
  (f) => (f.pool = { ...f.pool, launchpad: false, lockedPct: null, burnedPct: null }),
  (f) => (f.pool = { ...f.pool, launchpad: false, lockedPct: 10, burnedPct: 0 }),
  (f) => (f.pool = { ...f.pool, launchpad: false, lockedPct: 100, burnedPct: 0 }),
  (f) => (f.activity1h = { buys: 2, sells: 30, buyers: 2, sellers: 9, traders: 9, volumeUsd: 100, priceChangePct: -50 }),
  (f) => (f.links = {}),
  (f) => ((f.cexCount = 3), (f.holders = { ...f.holders, top10Pct: 70, topWalletPct: 30 })),
  (f) => ((f.holders = { ...f.holders, top10Pct: 12, topWalletPct: 3, bundlerPct: 0, sniperPct: 0, devPct: 0, cluster: null }), (f.security = { ...f.security, items: [] })),
  // the source answered but published no contract fields at all
  (f) => (f.security = { ...f.security, items: [], display: {} }),
  // would be GREEN, but the contract fields are missing, so it is held at AMBER
  (f) => ((f.security = { ...f.security, items: [], display: {} }), (f.holders = { ...f.holders, top10Pct: 12, topWalletPct: 3, bundlerPct: 0, sniperPct: 0, devPct: 0, cluster: null }), (f.liqUsd = 250_000), (f.pool = { ...f.pool, launchpad: true, dex: "pump-fun" }), (f.activity1h = { buys: 40, sells: 30, buyers: 25, sellers: 20, traders: 60, volumeUsd: 90_000, priceChangePct: 12 })),
  (f) => (f.pool = { ...f.pool, launchpad: true, dex: "pump-fun" }),
];

test("every reason judge() can give is in the rule catalog", () => {
  const seen = new Set<string>();
  for (const v of variants) {
    const f = base();
    v(f);
    for (const r of judge(f).reasons) {
      seen.add(r.id);
      assert.ok(ruleFor(r.id), `reason "${r.id}" (${r.text}) is missing from RULES`);
    }
  }
  // and the variants above really do reach most of the catalog
  const reached = RULES.filter((r) => [...seen].some((id) => ruleFor(id) === r)).length;
  assert.ok(reached >= RULES.length - 1, `only ${reached} of ${RULES.length} rules reached: ${[...seen].join(", ")}`);
});

test("rule ids are unique", () => {
  assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length);
});
