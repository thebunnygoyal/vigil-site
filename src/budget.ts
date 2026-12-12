// Credit pacing. The collector must keep running for the whole month on
// whatever plan the key has, so the daily allowance comes from the key's real
// remaining credits (/v1/key/info costs 0 credits), not from a fixed number.
//
// Before RESERVE_AFTER (the hackathon deadline) it may spend down to RESERVE
// credits; after that it spreads what is left evenly to the monthly reset.
// Within a day, spending is paced so the budget is not gone by breakfast.

import type { Cmc } from "./cmc.ts";

export interface KeyInfo {
  limitMonthly: number;
  usedMonth: number;
  leftMonth: number;
  usedToday: number;
  resetAt: number;
  ratePerMinute: number;
  fetchedAt: number;
}

export async function keyInfo(cmc: Cmc): Promise<KeyInfo> {
  const { data } = await cmc.get<any>("/v1/key/info");
  return {
    limitMonthly: Number(data.plan.credit_limit_monthly),
    usedMonth: Number(data.usage.current_month.credits_used),
    leftMonth: Number(data.usage.current_month.credits_left),
    usedToday: Number(data.usage.current_day.credits_used),
    resetAt: Date.parse(data.plan.credit_limit_monthly_reset_timestamp),
    ratePerMinute: Number(data.plan.rate_limit_minute),
    fetchedAt: Date.now(),
  };
}

export interface PacingOptions {
  reserve: number; // credits kept back until reserveAfter
  reserveAfter: number; // epoch ms
  maxDaily: number; // hard ceiling per UTC day
}

const DAY = 86_400_000;

// Credits the collector may have spent by `now` today (UTC). Pure, so tested directly.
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
