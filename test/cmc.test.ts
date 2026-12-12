import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Cmc, CmcError } from "../src/cmc.ts";

const body = (n: string) => readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), "utf8");
const fake = (status: number, text: string, seen: { url?: string; headers?: any } = {}) =>
  new Cmc({
    key: "test-key",
    minGapMs: 0,
    fetch: async (url, init) => {
      seen.url = url;
      seen.headers = init.headers;
      return { status, text: async () => text };
    },
  });

test("success returns data plus a receipt with credits and a body hash", async () => {
  const seen: any = {};
  const { data, receipt } = await fake(200, body("sol_security"), seen).get<any[]>("/v1/dex/security/detail", { platformName: "solana", address: "abc" });
  assert.equal(data[0].securityLevel, "safe");
  assert.equal(receipt.credits, 1);
  assert.match(receipt.id, /^[0-9a-f]{12}$/);
  assert.equal(seen.headers["X-CMC_PRO_API_KEY"], "test-key");
  assert.ok(!seen.url.includes("test-key"), "key never goes in the URL");
});

test("1006 plan-locked comes back as a labelled CmcError with its receipt", async () => {
  await assert.rejects(
    () => fake(403, body("err_1006")).post("/v1/dex/new/list", { pageSize: 10 }),
    (e: unknown) => e instanceof CmcError && e.planLocked && e.receipt.http === 403,
  );
});

test("a CloudFront HTML page is an error, not a crash", async () => {
  await assert.rejects(
    () => fake(403, "<HTML><TITLE>ERROR: The request could not be satisfied</TITLE></HTML>").get("/x"),
    (e: unknown) => e instanceof CmcError && e.receipt.errorCode === "403",
  );
});

test("rate limit 429 is retried, then succeeds", async () => {
  let n = 0;
  const cmc = new Cmc({
    key: "k",
    minGapMs: 0,
    sleep: async () => {},
    fetch: async () => (n++ === 0 ? { status: 429, text: async () => '{"status":{"error_code":1008,"error_message":"rate"}}' } : { status: 200, text: async () => body("sol_security") }),
  });
  const { data } = await cmc.get<any[]>("/v1/dex/security/detail");
  assert.equal(n, 2);
  assert.equal(data[0].platformId, 16);
});
