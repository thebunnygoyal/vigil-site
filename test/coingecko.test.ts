// The CoinGecko client: one receipt per call, the key never in a URL, a retry on
// a rate limit, and a cache that keeps the receipt it was fetched with.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Cg, CgError } from "../src/coingecko.ts";

const ok = JSON.stringify({ data: { address: "abc", symbol: "TST", mint_authority: "no" } });
const fake = (status: number, text: string, seen: { url?: string; headers?: any } = {}) =>
  new Cg({
    key: "test-key",
    minGapMs: 0,
    sleep: async () => {},
    fetch: async (url, init) => {
      seen.url = url;
      seen.headers = init.headers;
      return { status, text: async () => text };
    },
  });

test("success returns data plus a receipt with a body hash and one call counted", async () => {
  const seen: any = {};
  const { data, receipt } = await fake(200, ok, seen).get<any>("/onchain/networks/solana/tokens/abc");
  assert.equal(data.symbol, "TST");
  assert.equal(receipt.credits, 1);
  assert.match(receipt.id, /^[0-9a-f]{12}$/);
  assert.equal(seen.headers["x-cg-pro-api-key"], "test-key");
  assert.ok(!seen.url.includes("test-key"), "the key never goes in the URL");
});

test("a 404 comes back as a CgError carrying its receipt", async () => {
  const notFound = JSON.stringify({ status: { error_code: 404, error_message: "Not found" } });
  await assert.rejects(
    () => fake(404, notFound).get("/onchain/networks/solana/tokens/abc"),
    (e: unknown) => e instanceof CgError && e.missing && e.receipt.http === 404,
  );
});

test("a 429 is retried, then succeeds", async () => {
  let n = 0;
  const cg = new Cg({
    key: "k",
    minGapMs: 0,
    sleep: async () => {},
    fetch: async () => (n++ === 0 ? { status: 429, text: async () => '{"status":{"error_code":429,"error_message":"rate"}}' } : { status: 200, text: async () => ok }),
  });
  const { data } = await cg.get<any>("/onchain/networks/solana/tokens/abc");
  assert.equal(n, 2);
  assert.equal(data.symbol, "TST");
});

test("a cached answer is served without a second call, and keeps its receipt", async () => {
  let calls = 0;
  const cg = new Cg({
    key: "k",
    minGapMs: 0,
    sleep: async () => {},
    fetch: async () => {
      calls++;
      return { status: 200, text: async () => ok };
    },
  });
  const a = await cg.get<any>("/onchain/networks/solana/tokens/abc");
  const b = await cg.get<any>("/onchain/networks/solana/tokens/abc");
  assert.equal(calls, 1, "the second read is served from the cache");
  assert.equal(a.receipt.id, b.receipt.id, "the cached answer keeps the receipt it was fetched with");
});

test("a receipt names the endpoint pattern, not one token's address", async () => {
  const { receipt } = await fake(200, ok).get("/onchain/networks/solana/tokens/abc", {}, "/onchain/networks/{network}/tokens/{address}");
  assert.equal(receipt.endpoint, "/onchain/networks/{network}/tokens/{address}");
});
