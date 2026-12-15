// Call pacing. Vigil must keep running for weeks on one API plan, so the
// daily allowance comes from what the account has already spent today, read
// from the receipts table, not from a fixed number.
//
// CoinGecko's Analyst plan allows 30 onchain calls a minute. There is no
// credit-per-endpoint price to consult, so one call is one unit.

import type { DB } from "./db.ts";

export interface KeyInfo {
  limitMonthly: number;
  usedMonth: number;
  leftMonth: number;
  usedToday: number;
  resetAt: number;
  ratePerMinute: number;
  fetchedAt: number;
}

const DAY = 86_400_000;

function monthStart(now: number) {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}
function nextMonth(now: number) {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

// No network call: the account's own receipts are the meter.
export function keyInfo(db: DB, monthlyLimit = Number(process.env.MONTHLY_CALLS ?? 30_000), now = Date.now()): KeyInfo {
  const usedMonth = Number((db.prepare(`SELECT COUNT(*) c FROM receipts WHERE at >= ?`).get(monthStart(now)) as any).c);
  const usedToday = Number((db.prepare(`SELECT COUNT(*) c FROM receipts WHERE at >= ?`).get(Math.floor(now / DAY) * DAY) as any).c);
  return {
    limitMonthly: monthlyLimit,
    usedMonth,
    leftMonth: Math.max(0, monthlyLimit - usedMonth),
    usedToday,
    resetAt: nextMonth(now),
    ratePerMinute: Number(process.env.RATE_PER_MINUTE ?? 30),
    fetchedAt: now,
  };
}

export interface PacingOptions {
  reserve: number;
  reserveAfter: number;
  maxDaily: number;
}

// Calls the collector may have spent by `now` today (UTC). Pure, so tested directly.
export function allowanceSoFar(k: Pick<KeyInfo, "leftMonth" | "usedToday" | "resetAt">, o: PacingOptions, now: number): { daily: number; soFar: number } {
  const dayStart = Math.floor(now / DAY) * DAY;
  const leftAtDayStart = k.leftMonth + k.usedToday;
  let daily: number;
  if (now < o.reserveAfter) {
    const days = Math.max(1, Math.ceil((o.reserveAfter - dayStart) / DAY));
    daily = Math.max(0, (leftAtDayStart - o.reserve) / days);
  } else {
    const days = Math.max(1, Math.ceil((k.resetAt - dayStart) / DAY));
    daily = leftAtDayStart / days;
  }
  daily = Math.min(daily, o.maxDaily);
  const fraction = Math.min(1, (now - dayStart) / DAY);
  // a small burst allowance so a new day does not start at zero
  const soFar = Math.min(daily, daily * fraction + Math.min(60, daily * 0.05));
  return { daily: Math.floor(daily), soFar: Math.floor(soFar) };
}
