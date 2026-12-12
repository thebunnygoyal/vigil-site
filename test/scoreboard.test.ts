import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../src/db.ts";
import { scoreboard } from "../src/scoreboard.ts";
import { outcomeOf } from "../src/pipeline.ts";

test("outcomes: pulled pool, dump, vanished, alive", () => {
  const birth = { price: 1, liq: 50_000, launchpad: false };
  assert.equal(outcomeOf(birth, { price: 0.9, liq: 2_000 }), "RUGGED");
  assert.equal(outcomeOf({ ...birth, launchpad: true }, { price: 0.9, liq: 2_000 }), "ALIVE", "launchpad liquidity is not a creator pull");
  assert.equal(outcomeOf(birth, { price: 0.1, liq: 40_000 }), "DIED");
  assert.equal(outcomeOf(birth, { price: 0.9, liq: 500 }), "RUGGED");
  assert.equal(outcomeOf(birth, null), "VANISHED");
  assert.equal(outcomeOf(birth, { price: 1.5, liq: 60_000 }), "ALIVE");
});

test("scoreboard: death rate per verdict, lift, and per-signal rates", () => {
  const db = openDb(":memory:");
  const ins = db.prepare(`INSERT INTO tokens (chain,address,symbol,cert_at,source,verdict,risk,reasons,facts,liq0) VALUES ('solana',?,?,?,?,?,0,?,'{}',5000)`);
  const chk = db.prepare(`INSERT INTO checks (chain,address,label,at,status) VALUES ('solana',?,'24h',0,?)`);
  const bundle = JSON.stringify([{ id: "bundlers", kind: "hard", text: "Launch bundlers still hold 40.0%" }]);
  const clean = JSON.stringify([{ id: "top10", kind: "ok", text: "Top 10 wallets hold 12%" }]);
  const rows: [string, string, string][] = [
    ["RED", bundle, "DIED"], ["RED", bundle, "RUGGED"], ["RED", bundle, "DIED"], ["RED", bundle, "ALIVE"],
    ["GREEN", clean, "ALIVE"], ["GREEN", clean, "ALIVE"], ["GREEN", clean, "ALIVE"], ["GREEN", clean, "DIED"],
  ];
  rows.forEach(([v, r, s], i) => {
    ins.run(`a${i}`, `T${i}`, i, "live", v, r);
    chk.run(`a${i}`, s);
  });
  ins.run("x", "CHECKED", 99, "check", "RED", bundle); // on-demand checks never count
  db.prepare(`INSERT INTO tokens (chain,address,symbol,cert_at,source,verdict,risk,reasons,facts,liq0) VALUES ('solana','dead','DEAD',1,'live','RED',0,?,'{}',5)`).run(bundle);
  chk.run("dead", "DIED"); // stillborn: under $1k at birth, never counted
  const sb = scoreboard(db);
  assert.equal(sb.total, 8);
  const h = sb.horizons.find((h) => h.label === "24h")!;
  assert.equal(h.byVerdict.RED.deathRate, 0.75);
  assert.equal(h.byVerdict.GREEN.deathRate, 0.25);
  assert.equal(h.lift, 3);
  const s = h.signals.find((x) => x.id === "bundlers")!;
  assert.equal(s.with.deathRate, 0.75);
  assert.equal(s.without.deathRate, 0.25);
});

test("wilson interval: contains the rate, narrows with n, stays in 0..1", async () => {
  const { wilson } = await import("../src/scoreboard.ts");
  const [lo, hi] = wilson(3, 4)!;
  assert.ok(lo < 0.75 && hi > 0.75 && lo >= 0 && hi <= 1);
  const [lo2, hi2] = wilson(300, 400)!;
  assert.ok(hi2 - lo2 < hi - lo);
  assert.deepEqual(wilson(0, 0), null);
  assert.ok(wilson(0, 5)![0] === 0 && wilson(5, 5)![1] === 1);
});

test("policy: skipping Red and buying only Green, against buying everything", () => {
  const db = openDb(":memory:");
  const ins = db.prepare(`INSERT INTO tokens (chain,address,symbol,cert_at,source,verdict,risk,reasons,facts,liq0) VALUES ('solana',?,?,0,'live',?,0,'[]','{}',5000)`);
  const chk = db.prepare(`INSERT INTO checks (chain,address,label,at,status) VALUES ('solana',?,'1h',0,?)`);
  const rows: [string, string][] = [["RED", "DIED"], ["RED", "DIED"], ["RED", "DIED"], ["RED", "ALIVE"], ["AMBER", "DIED"], ["AMBER", "ALIVE"], ["GREEN", "ALIVE"], ["GREEN", "DIED"]];
  rows.forEach(([v, s], i) => (ins.run(`a${i}`, `T${i}`, v), chk.run(`a${i}`, s)));
  const h = scoreboard(db).horizons.find((h) => h.label === "1h")!;
  // 5 dead, 3 alive in all
  assert.equal(h.policy!.skipRed.deathsAvoided, 3 / 5);
  assert.equal(h.policy!.skipRed.survivorsMissed, 1 / 3);
  assert.equal(h.policy!.skipRed.deathRate, 2 / 4);
  assert.equal(h.policy!.onlyGreen.deathsAvoided, 4 / 5);
  assert.equal(h.policy!.onlyGreen.survivorsKept, 1 / 3);
});
