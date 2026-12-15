// One-off: autopsy a mixed batch now, outside the collector's pacing.
//   node src/autopsy-now.ts RUGGED=6 DIED=5 SURVIVED=5
import { Cg } from "./coingecko.ts";
import { CHAINS } from "./chains.ts";
import { openDb, saveReceipt } from "./db.ts";
import { runForensics } from "./forensics.ts";

const db = openDb();
const cg = new Cg({ onReceipt: (r) => saveReceipt(db, r), minGapMs: 2100 });
for (const arg of process.argv.slice(2)) {
  const [status, n] = arg.split("=");
  console.log(status, await runForensics(cg, db, CHAINS, Number(n), status));
}
