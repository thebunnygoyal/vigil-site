import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyse, QUESTIONS } from "../src/forensics.ts";
import { readWeather, mood } from "../src/weather.ts";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), "utf8")).data;

test("4CHAN: the creator added liquidity at launch and pulled it 13.5 minutes later", () => {
  const f = analyse(
    { lc: fx("forensic_4chan_lc"), swaps: fx("forensic_4chan_devsw"), dev: fx("forensic_4chan_dev"), count: fx("forensic_4chan_hc") },
    { creator: "54mAS51z3fe4FuKESdZhfE42WvvabEAcpCJ941VLxUdG", bornAt: 1796580706000, certAt: 1796580776091 },
  );
  assert.ok(f.pull);
  assert.equal(f.pull.byCreator, true);
  assert.equal(Math.round(f.pull.usd), 31467);
  assert.equal(f.pull.min, 13.5);
  assert.match(f.pull.tx, /^5As1ix/);
  assert.equal(Math.round(f.liquidity.byCreatorAdded), 12308);
  assert.equal(f.holders, 1241);
  assert.ok(f.creator_ && f.creator_.net > 19_000, "creator came out about $19k ahead");
  assert.match(f.headline, /creator put in \$12\.3k of liquidity, then pulled \$31\.5k out 14 min after launch/);
  assert.deepEqual(f.missing, []);
});

test("PushCoin: no pull, the creator sold, and CoinGecko returns no position once they hold none", () => {
  const f = analyse(
    { lc: fx("forensic_push_lc"), swaps: fx("forensic_push_devsw"), dev: fx("forensic_push_dev"), count: fx("forensic_push_hc") },
    { creator: "EGGuvXireJ5CVbpBpkAFNFeo3x9yBG16P6ztQGcrYP9n", bornAt: 1796580473000, certAt: 1796581128383 },
  );
  assert.equal(f.pull, null);
  assert.ok(f.creator_);
  assert.ok(f.creator_.sells > 0);
  assert.equal(f.creator_.holdsPct, null);
  assert.equal(f.creator_.swapsTruncated, true);
  assert.equal(f.holders, 19);
  assert.match(f.headline, /^The creator sold \$/);
});

test("missing responses are named, never guessed", () => {
  const f = analyse({ lc: null, swaps: null, dev: null, count: null }, { creator: null, bornAt: null, certAt: 0 });
  assert.deepEqual(f.missing, ["liquidity", "creator", "holder count"]);
  for (const q of QUESTIONS) if (q.id !== "creator_pulled") assert.equal(q.test(f), null, q.id);
  assert.equal(QUESTIONS.find((q) => q.id === "creator_pulled")!.test(f), null);
});

test("weather reads the four CoinGecko responses", () => {
  const sol = fx("weather_sol");
  const w = readWeather({ fng: fx("weather_fng"), alt: fx("weather_alt"), global: fx("weather_global"), sol: { SOL: sol.SOL } }, 1);
  assert.equal(w.fng, 3);
  assert.equal(w.fngLabel, "Extreme fear");
  assert.equal(w.alt, 67);
  assert.ok(w.mcap! > 1e12);
  assert.ok(w.sol! > 10 && w.sol! < 1000);
  assert.equal(mood(3), "Extreme fear");
  assert.equal(mood(50), "Neutral");
  assert.equal(mood(80), "Extreme greed");
});
