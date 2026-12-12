// Re-run the current rules over stored facts. Only for tokens with no follow-up
// checks yet, so a verdict is never changed after its outcome is known.
import { openDb } from "./db.ts";
import { judge } from "./verdict.ts";

const db = openDb();
const rows = db.prepare(`SELECT chain, address, facts FROM tokens t WHERE NOT EXISTS (SELECT 1 FROM checks c WHERE c.chain=t.chain AND c.address=t.address)`).all() as any[];
for (const r of rows) {
  const facts = JSON.parse(r.facts);
  const j = judge(facts);
  db.prepare(`UPDATE tokens SET verdict=?, risk=?, reasons=?, facts=? WHERE chain=? AND address=?`).run(j.verdict, j.risk, JSON.stringify(j.reasons), JSON.stringify({ ...facts, rulesVersion: j.rulesVersion }), r.chain, r.address);
}
console.log(`re-judged ${rows.length} tokens with no outcomes yet`);
