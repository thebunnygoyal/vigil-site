// The verdict engine over two real CoinGecko reads saved in test/fixtures:
// a one-minute-old pump.fun launch, and JUP, a mature token with 824k holders.
// No key, no network.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { factsFrom, type Facts } from "../src/certificate.ts";
import { judge } from "../src/verdict.ts";
import { CHAINS } from "../src/chains.ts";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), "utf8")).data;
const facts = (n: string, address = "Hmt1ye6q6ZYe7xiiHSYdYQVYRH2Px9sCyyPycNDcpump") => factsFrom(CHAINS.solana, address, fx(n));

test("a fresh launch: contract read, but no holder split yet, so it cannot be called GREEN", () => {
  const f = facts("cg_young");
  assert.equal(f.security.available, true);
  assert.equal(f.security.display.mintableStatus, "no");
  assert.equal(f.security.display.freezableStatus, "no");
  assert.equal(f.holders.available, false, "CoinGecko has not indexed the holder split yet");
  const j = judge(f);
  assert.equal(j.partial, true);
  assert.notEqual(j.verdict, "GREEN");
  assert.ok(j.reasons.some((r) => r.id === "no_holders"));
  assert.ok(j.reasons.some((r) => r.id === "sec_clean"), "no live mint or freeze authority is reported as a clean read");
});

test("a live mint authority is a hard stop", () => {
  const f = facts("cg_young");
  f.security = { ...f.security, display: { ...f.security.display, mintableStatus: "yes" } };
  const j = judge(f);
  assert.equal(j.verdict, "RED");
  assert.ok(j.reasons.some((r) => r.id === "mintable"));
});

test("a honeypot answer of unknown charges nothing", () => {
  const f = facts("cg_young");
  assert.equal(f.security.display.honeypotStatus, "unknown");
  assert.ok(!judge(f).reasons.some((r) => r.id === "honeypot"));
});

test("JUP: 824k holders and a top-10 share over 50% is a hard stop", () => {
  const f = facts("cg_mature", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
  assert.ok(f.holders.sampled > 100_000, `holder count ${f.holders.sampled}`);
  assert.ok(f.holders.top10Pct > 50, `top 10 ${f.holders.top10Pct}`);
  const j = judge(f);
  assert.equal(j.verdict, "RED");
  assert.ok(j.reasons.some((r) => r.id === "top10" && r.kind === "hard"));
});

test("a token with no pool is flagged, not crashed", () => {
  const f = facts("cg_young");
  f.liqUsd = null;
  f.pool = { ...f.pool, liqUsd: null, count: 0 };
  const j = judge(f);
  assert.ok(j.reasons.some((r) => r.id === "no_pool"));
});

test("every reason names the CoinGecko field it came from", () => {
  for (const name of ["cg_young", "cg_mature"]) {
    const f: Facts = facts(name);
    for (const r of judge(f).reasons) assert.ok(r.field.length > 0, `reason ${r.id} names its field`);
  }
});
