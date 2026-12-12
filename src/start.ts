// One process for hosts that run a single service (Railway): restores the
// database from a seed on first boot, then runs the collector and the web
// server side by side on the same SQLite file. If either stops, both stop,
// so the host restarts them together.
//
//   DB_PATH=/data/vigil.db SEED_DB_URL=https://…/vigil.db.gz npm start

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { gunzipSync } from "node:zlib";

const DB = process.env.DB_PATH ?? "data/vigil.db";
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), "[start]", ...a);

async function seed() {
  if (existsSync(DB) || !process.env.SEED_DB_URL) return;
  log(`no database at ${DB}; restoring from seed`);
  const r = await fetch(process.env.SEED_DB_URL, { redirect: "follow" });
  if (!r.ok) throw new Error(`seed download failed: HTTP ${r.status}`);
  let buf = Buffer.from(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  if (buf.subarray(0, 15).toString() !== "SQLite format 3") throw new Error("seed is not a SQLite database");
  mkdirSync(dirname(DB), { recursive: true });
  writeFileSync(DB, buf);
  log(`restored ${(buf.length / 1e6).toFixed(1)} MB`);
}

await seed();
mkdirSync(dirname(DB), { recursive: true });

const run = (file: string): ChildProcess =>
  spawn(process.execPath, ["--disable-warning=ExperimentalWarning", ...(existsSync(".env") ? ["--env-file=.env"] : []), new URL(file, import.meta.url).pathname], { stdio: "inherit", env: process.env });

const kids = [run("./server.ts"), run("./collector.ts")];
let stopping = false;
const stop = (code: number) => {
  if (stopping) return;
  stopping = true;
  for (const k of kids) k.kill("SIGTERM");
  setTimeout(() => process.exit(code), 3000).unref();
};
for (const k of kids) k.on("exit", (code) => { log(`child exited with ${code}; stopping`); stop(code ?? 1); });
process.on("SIGTERM", () => stop(0));
process.on("SIGINT", () => stop(0));
