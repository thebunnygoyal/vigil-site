import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeSvg, atomFeed, exportCsv, cell, type TagRow } from "../src/publish.ts";

const row = (o: Partial<TagRow> = {}): TagRow => ({
  chain: "solana", address: "So1aNa1111111111111111111111111111111111", symbol: "<b>X&Y</b>", name: '"=HYPERLINK(1)"', verdict: "RED", risk: 85,
  reasons: [{ id: "bundlers", kind: "hard", text: "Launch bundlers still hold 40.0%" }], bornAt: 0, certAt: 240_000, ageAtCertMin: 4,
  price0: 1, liq0: 5000, mcap0: 9000, checks: [{ label: "1h", status: "DIED", price: 0.06, liq: 900, at: 3_840_000 }], ...o,
});

test("badge: escapes hostile token names and shows the latest outcome", () => {
  const svg = badgeSvg(row());
  assert.ok(!svg.includes("<b>"), "raw markup from a token name must not reach the SVG");
  assert.ok(svg.includes("&lt;b&gt;X&amp;Y"));
  assert.ok(svg.includes("Died at 1h, −94%"));
  assert.ok(badgeSvg(null).includes("Untagged"));
});

test("csv: formula injection is defused, numbers are left alone", () => {
  assert.equal(cell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(cell("-12.5"), "-12.5");
  assert.equal(cell("@SUM"), "'@SUM");
  assert.equal(cell('say "hi", ok'), '"say ""hi"", ok"');
  const csv = exportCsv([row()]);
  const [head, line] = csv.trim().split("\r\n");
  assert.ok(head.startsWith("chain,address,symbol"));
  assert.ok(line.includes("DIED,0.06,900"));
  assert.ok(!/,=HYPERLINK/.test(line));
});

test("atom: valid entries, escaped content", () => {
  const xml = atomFeed([row()], 0);
  assert.ok(xml.startsWith("<?xml"));
  assert.equal((xml.match(/<entry>/g) ?? []).length, 1);
  assert.ok(!xml.includes("<b>X"));
});
