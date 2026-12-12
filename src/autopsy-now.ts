// One-off: autopsy a mixed batch now, outside the collector's pacing.
//   node src/autopsy-now.ts RUGGED=6 DIED=5 SURVIVED=5
import { Cmc } from "./cmc.ts";
import { CHAINS } from "./chains.ts";
import { openDb, saveReceipt } from "./db.ts";
import { runForensics } from "./forensics.ts";

const db = openDb();
const cmc = new Cmc({ onReceipt: (r) => saveReceipt(db, r), minGapMs: 1500 });
for (const arg of process.argv.slice(2)) {
  const [status, n] = arg.split("=");
  console.log(status, await runForensics(cmc, db, CHAINS, Number(n), status));
}
