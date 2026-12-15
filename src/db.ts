// Storage on Node's built-in SQLite. No native dependencies.

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Receipt } from "./coingecko.ts";

export type DB = DatabaseSync;

export function openDb(path = process.env.DB_PATH ?? "data/vigil.db"): DB {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  // The server and the collector open the same file at the same moment; wait
  // for the other's schema writes instead of failing with "database is locked".
  const db = new DatabaseSync(path, { timeout: 15_000 });
  db.exec(`
    PRAGMA busy_timeout = 15000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY, method TEXT, endpoint TEXT, params TEXT, http INTEGER,
      error_code TEXT, error_message TEXT, credits INTEGER, at INTEGER, body TEXT
    );
    CREATE INDEX IF NOT EXISTS receipts_at ON receipts(at);
    -- every token address we have looked up, so we never pay for it twice
    CREATE TABLE IF NOT EXISTS seen (
      chain TEXT, address TEXT, first_seen INTEGER, born_at INTEGER, status TEXT,
      PRIMARY KEY (chain, address)
    );
    -- one birth certificate per token
    CREATE TABLE IF NOT EXISTS tokens (
      chain TEXT, address TEXT, symbol TEXT, name TEXT, logo TEXT,
      born_at INTEGER, cert_at INTEGER, source TEXT,
      verdict TEXT, risk INTEGER, reasons TEXT, facts TEXT, receipt_ids TEXT,
      price0 REAL, liq0 REAL, mcap0 REAL,
      outcome TEXT, outcome_at INTEGER,
      PRIMARY KEY (chain, address)
    );
    CREATE INDEX IF NOT EXISTS tokens_cert ON tokens(cert_at);
    -- follow-up observations after birth
    CREATE TABLE IF NOT EXISTS checks (
      chain TEXT, address TEXT, label TEXT, at INTEGER,
      price REAL, liq REAL, mcap REAL, status TEXT, receipt_id TEXT,
      PRIMARY KEY (chain, address, label)
    );
    -- autopsies: a token's first hours rebuilt from CoinGecko after its 1-hour check
    CREATE TABLE IF NOT EXISTS forensics (
      chain TEXT, address TEXT, at INTEGER, data TEXT, receipt_ids TEXT,
      PRIMARY KEY (chain, address)
    );
    CREATE INDEX IF NOT EXISTS forensics_at ON forensics(at);
    -- market weather: hourly readings, plus daily Fear and Greed history
    CREATE TABLE IF NOT EXISTS weather (at INTEGER PRIMARY KEY, kind TEXT, data TEXT);
  `);
  return db;
}

export function saveReceipt(db: DB, r: Receipt) {
  db.prepare(
    `INSERT OR IGNORE INTO receipts (id, method, endpoint, params, http, error_code, error_message, credits, at, body)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(r.id, r.method, r.endpoint, JSON.stringify(r.params), r.http, r.errorCode, r.errorMessage, r.credits, r.at, r.body);
}

export function creditsSince(db: DB, since: number): number {
  const row = db.prepare(`SELECT COALESCE(SUM(credits), 0) AS c FROM receipts WHERE at >= ?`).get(since) as { c: number };
  return Number(row.c);
}
