// The verdict engine. Plain rules, no model: every reason names the CMC field
// and value it came from, so a reader can check it against the receipt.

import type { Facts } from "./certificate.ts";

export type Verdict = "RED" | "AMBER" | "GREEN";

export interface Reason {
  id: string;
  kind: "hard" | "risk" | "ok" | "info";
  points: number;
  text: string;
  field: string; // the CMC field behind it, e.g. "holders/list percent+fundingSource"
}

export interface Judgement {
  verdict: Verdict;
  risk: number; // 0-100
  reasons: Reason[];
  partial: boolean; // a call was refused, so some rules could not run
  rulesVersion: string;
}

export const RULES_VERSION = "2026-12-06.3";

export const T = {
  hardTax: 20,
  warnTax: 5,
  hardTopWallet: 20,
  hardCluster: 20,
  warnCluster: 8,
  hardBundler: 30,
  warnBundler: 15,
  hardTop10: 50,
  warnTop10: 30,
  warnSniper: 10,
  warnDev: 5,
  thinLiq: 5_000,
  deadLiq: 1_000,
  red: 45,
  amber: 20,
};

const pct = (n: number) => `${n.toFixed(1)}%`;
const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

const slug = (c: string) => c.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const yes = (v?: string) => /^(yes|true|1)$/i.test(v ?? "");

export function judge(f: Facts): Judgement {
  const reasons: Reason[] = [];
  const add = (r: Reason) => reasons.push(r);

  // Contract: what the code allows the creator to do.
  const s = f.security;
  if (!s.available) {
    add({ id: "no_security", kind: "risk", points: 10, text: "CMC has no security scan for this contract yet", field: "security/detail" });
  } else {
    // "Newly Created Token" fires on everything we look at, so it carries no signal here.
    const hits = s.items.filter((i) => i.hit && !/newly created/i.test(i.label));
    const yellow = hits.filter((i) => i.level !== "r" && i.level !== "g");
    const summary = hits.find((i) => i.level === "r" && /high risk found/i.test(i.label));
    if (summary) {
      const why = yellow.map((i) => i.label.replace(/ Found$/, "").toLowerCase()).join(", ");
      add({ id: "cmc_high_risk", kind: "hard", points: 100, text: `CMC's security scan rates it high-risk${why ? ` (${why})` : ""}`, field: "security/detail securityLevel=highRisk" });
    }
    for (const i of hits.filter((i) => i.level === "r" && i !== summary)) {
      add({ id: `sec_${i.code}`, kind: "hard", points: 100, text: `Security scan flags: ${i.label}`, field: `security/detail securityItems.${i.code}` });
    }
    let amberPts = 0;
    for (const i of yellow) {
      const p = Math.max(0, Math.min(15, 30 - amberPts));
      amberPts += p;
      add({ id: `sec_${slug(i.code)}`, kind: summary ? "info" : "risk", points: summary ? 0 : p, text: `Security scan warns: ${i.label}`, field: `security/detail securityItems.${i.code}` });
    }
    if (yes(s.display.honeypotStatus)) add({ id: "honeypot", kind: "hard", points: 100, text: "Honeypot: holders may be unable to sell", field: "security/detail honeypotStatus" });
    if (yes(s.display.mintableStatus)) add({ id: "mintable", kind: "hard", points: 100, text: "Mint authority is live: the creator can print more supply", field: "security/detail mintableStatus" });
    if (yes(s.display.freezableStatus)) add({ id: "freezable", kind: "hard", points: 100, text: "Freeze authority is live: the creator can freeze your tokens", field: "security/detail freezableStatus" });
    const tax = Math.max(s.buyTax ?? 0, s.sellTax ?? 0);
    if (tax >= T.hardTax) add({ id: "tax_high", kind: "hard", points: 100, text: `Trade tax of ${pct(tax)}`, field: "security/detail extra.buyTax/sellTax" });
    else if (tax >= T.warnTax) add({ id: "tax", kind: "risk", points: 15, text: `Trade tax of ${pct(tax)}`, field: "security/detail extra.buyTax/sellTax" });
    if (!s.items.length) add({ id: "sec_pending", kind: "risk", points: 10, text: "CMC has not scanned the contract yet", field: "security/detail securityItems" });
    else if (!hits.length && !reasons.some((r) => r.kind === "hard")) add({ id: "sec_clean", kind: "ok", points: 0, text: `Security scan: ${s.items.length} checks, none hit`, field: "security/detail securityItems" });
  }

  // Holders: who actually owns it.
  const h = f.holders;
  // Once a token trades on centralized exchanges, its biggest holders are usually
  // exchange wallets, so concentration stops meaning "one insider owns it".
  const listed = f.cexCount > 0;
  const conc = (r: Reason): Reason => (listed && r.kind === "hard" && r.id !== "cluster" ? { ...r, kind: "info", points: 0, text: `${r.text} (listed on ${f.cexCount} CEXs; likely exchange wallets)` } : r);
  // Only pool accounts listed (or none) means CMC has not indexed the holders yet.
  const holdersReady = h.available && h.top10Pct > 0;
  if (!holdersReady) {
    add({ id: "no_holders", kind: "risk", points: 10, text: h.available ? "Holder list has only pool accounts so far" : "No holder breakdown available", field: "holders/list" });
  } else {
    if (h.cluster && h.cluster.pct >= T.hardCluster)
      add({ id: "cluster", kind: "hard", points: 100, text: `${h.cluster.wallets} wallets funded by one address (${short(h.cluster.funder)}) hold ${pct(h.cluster.pct)}`, field: "holders/list fundingSource+percent" });
    else if (h.cluster && h.cluster.wallets >= 10 && h.cluster.pct >= 5)
      add({ id: "cluster", kind: "risk", points: 30, text: `${h.cluster.wallets} wallets funded by one address hold ${pct(h.cluster.pct)}: a bundle farm`, field: "holders/list fundingSource+percent" });
    else if (h.cluster && h.cluster.pct >= T.warnCluster)
      add({ id: "cluster", kind: "risk", points: 15, text: `${h.cluster.wallets} wallets funded by one address hold ${pct(h.cluster.pct)}`, field: "holders/list fundingSource+percent" });

    if (h.topWalletPct >= T.hardTopWallet) add(conc({ id: "top_wallet", kind: "hard", points: 100, text: `One wallet holds ${pct(h.topWalletPct)} of supply`, field: "holders/list percent" }));

    if (h.top10Pct >= T.hardTop10) add(conc({ id: "top10", kind: "hard", points: 100, text: `Top 10 wallets hold ${pct(h.top10Pct)}`, field: "holders/list percent" }));
    else if (h.top10Pct >= T.warnTop10) add({ id: "top10", kind: "risk", points: 20, text: `Top 10 wallets hold ${pct(h.top10Pct)}`, field: "holders/list percent" });
    else add({ id: "top10", kind: "ok", points: 0, text: `Top 10 wallets hold ${pct(h.top10Pct)}`, field: "holders/list percent" });

    if (h.bundlerPct >= T.hardBundler) add({ id: "bundlers", kind: "hard", points: 100, text: `Launch bundlers still hold ${pct(h.bundlerPct)}`, field: "holders/list tags.tag_initial_bundler" });
    else if (h.bundlerPct >= T.warnBundler) add({ id: "bundlers", kind: "risk", points: 20, text: `Launch bundlers still hold ${pct(h.bundlerPct)}`, field: "holders/list tags.tag_initial_bundler" });
    if (h.sniperPct >= T.warnSniper) add({ id: "snipers", kind: "risk", points: 10, text: `Snipers hold ${pct(h.sniperPct)}`, field: "holders/list tags.tag_sniper" });
    if (h.devPct >= T.warnDev) add({ id: "dev", kind: "risk", points: 15, text: `The developer's wallet holds ${pct(h.devPct)}`, field: "holders/list tags.tag_dev" });
  }

  // Liquidity: can you get out, and can the creator take the pool.
  const liq = f.liqUsd ?? f.pool.liqUsd;
  if (liq === null) add({ id: "no_pool", kind: "risk", points: 20, text: "No liquidity pool found", field: "token/pools" });
  else if (liq < T.deadLiq) add({ id: "liq_dead", kind: "risk", points: 40, text: `Only ${usd(liq)} of liquidity`, field: "token liqUsd" });
  else if (liq < T.thinLiq) add({ id: "liq_thin", kind: "risk", points: 20, text: `Thin liquidity: ${usd(liq)}`, field: "token liqUsd" });
  else add({ id: "liq", kind: "ok", points: 0, text: `${usd(liq)} of liquidity`, field: "token liqUsd" });

  if (f.pool.count) {
    if (f.pool.launchpad) {
      add({ id: "launchpad", kind: "info", points: 0, text: `Pool is on ${f.pool.dex}: the creator cannot withdraw it. The risk here is a dump, not a pulled pool.`, field: "token/pools exn" });
    } else {
      const safe = (f.pool.lockedPct ?? 0) + (f.pool.burnedPct ?? 0);
      if (f.pool.lockedPct === null && f.pool.burnedPct === null)
        add({ id: "lp_unknown", kind: "risk", points: 10, text: `LP lock status on ${f.pool.dex} is unknown`, field: "token/pools lr/br" });
      else if (safe < 50) add({ id: "lp_unlocked", kind: "risk", points: 25, text: `Only ${pct(safe)} of the LP is locked or burned: the pool can be pulled`, field: "token/pools lr/br" });
      else add({ id: "lp_locked", kind: "ok", points: 0, text: `${pct(safe)} of the LP is locked or burned`, field: "token/pools lr/br" });
    }
  }

  // First-hour trading: is anyone real here.
  const a = f.activity1h;
  if (a) {
    if (a.traders > 0 && a.traders < 10) add({ id: "thin_trading", kind: "risk", points: 10, text: `Only ${a.traders} traders in the last hour`, field: "token sts[1h].ut" });
    if (a.sells > 20 && a.sellers > 3 * Math.max(1, a.buyers)) add({ id: "exit_rush", kind: "risk", points: 10, text: `${a.sellers} sellers vs ${a.buyers} buyers in the last hour`, field: "token sts[1h].sut/but" });
  }

  if (!f.links.website && !f.links.twitter && !f.links.telegram) add({ id: "no_links", kind: "info", points: 5, text: "No website or socials on record", field: "token web/tw/tg" });

  const hard = reasons.some((r) => r.kind === "hard");
  const risk = Math.min(100, reasons.reduce((s, r) => s + r.points, 0));
  const partial = !s.available || !s.items.length || !holdersReady;
  let verdict: Verdict = hard || risk >= T.red ? "RED" : risk >= T.amber ? "AMBER" : "GREEN";
  // GREEN is a claim that we looked and found nothing. Without the scan or the
  // holders we have not looked, so the best it can get is AMBER.
  if (verdict === "GREEN" && partial) {
    verdict = "AMBER";
    add({ id: "too_early", kind: "info", points: 0, text: "Too early to call GREEN: CMC has not indexed everything yet", field: "security/detail + holders/list" });
  }
  const order = { hard: 0, risk: 1, info: 2, ok: 3 };
  reasons.sort((x, y) => order[x.kind] - order[y.kind] || y.points - x.points);
  return { verdict, risk, reasons, partial, rulesVersion: RULES_VERSION };
}

// The rule catalog: what the engine above can say, in the order a reader
// meets it. /api/rules serves this and the docs page renders it; a test fails
// if judge() ever emits a reason id that is not listed here.
export interface Rule {
  id: string; // exact id, or a prefix ending in * for families of security items
  group: "Contract" | "Holders" | "Liquidity" | "Trading" | "Profile" | "Coverage";
  kind: Reason["kind"];
  points: number | string;
  when: string;
  field: string;
}

export const RULES: Rule[] = [
  { id: "cmc_high_risk", group: "Contract", kind: "hard", points: 100, when: "CMC's own security scan rates the contract high-risk", field: "security/detail securityLevel" },
  { id: "honeypot", group: "Contract", kind: "hard", points: 100, when: "The scan says holders may be unable to sell", field: "security/detail honeypotStatus" },
  { id: "mintable", group: "Contract", kind: "hard", points: 100, when: "Mint authority is still live, so supply can be printed", field: "security/detail mintableStatus" },
  { id: "freezable", group: "Contract", kind: "hard", points: 100, when: "Freeze authority is still live, so holders can be frozen", field: "security/detail freezableStatus" },
  { id: "tax_high", group: "Contract", kind: "hard", points: 100, when: `Buy or sell tax of ${T.hardTax}% or more`, field: "security/detail extra.buyTax/sellTax" },
  { id: "tax", group: "Contract", kind: "risk", points: 15, when: `Buy or sell tax of ${T.warnTax}% or more`, field: "security/detail extra.buyTax/sellTax" },
  { id: "sec_*", group: "Contract", kind: "risk", points: "up to 15 each, 30 in all", when: "Any other item the scan flags. A red-level item is a hard stop; the scan's own 'newly created' flag is ignored", field: "security/detail securityItems" },
  { id: "sec_clean", group: "Contract", kind: "ok", points: 0, when: "The scan ran and none of its checks hit", field: "security/detail securityItems" },
  { id: "cluster", group: "Holders", kind: "hard", points: "100, 30 or 15", when: `Wallets funded by one address hold ${T.hardCluster}% or more (hard stop); 10+ such wallets holding 5%+ (a bundle farm, +30); or ${T.warnCluster}%+ (+15)`, field: "holders/list fundingSource + percent" },
  { id: "top_wallet", group: "Holders", kind: "hard", points: 100, when: `One wallet holds ${T.hardTopWallet}% or more of supply. Pools and contracts are left out`, field: "holders/list percent" },
  { id: "top10", group: "Holders", kind: "risk", points: "100 or 20", when: `Top 10 wallets hold ${T.hardTop10}%+ (hard stop) or ${T.warnTop10}%+ (+20)`, field: "holders/list percent" },
  { id: "bundlers", group: "Holders", kind: "risk", points: "100 or 20", when: `Wallets CMC tags as launch bundlers still hold ${T.hardBundler}%+ (hard stop) or ${T.warnBundler}%+ (+20)`, field: "holders/list tags.tag_initial_bundler" },
  { id: "snipers", group: "Holders", kind: "risk", points: 10, when: `Wallets CMC tags as snipers hold ${T.warnSniper}% or more`, field: "holders/list tags.tag_sniper" },
  { id: "dev", group: "Holders", kind: "risk", points: 15, when: `The developer's wallet holds ${T.warnDev}% or more`, field: "holders/list tags.tag_dev" },
  { id: "liq_dead", group: "Liquidity", kind: "risk", points: 40, when: `Under $${T.deadLiq.toLocaleString("en-US")} of liquidity`, field: "token liqUsd" },
  { id: "liq_thin", group: "Liquidity", kind: "risk", points: 20, when: `Under $${T.thinLiq.toLocaleString("en-US")} of liquidity`, field: "token liqUsd" },
  { id: "liq", group: "Liquidity", kind: "ok", points: 0, when: `$${T.thinLiq.toLocaleString("en-US")} or more of liquidity`, field: "token liqUsd" },
  { id: "no_pool", group: "Liquidity", kind: "risk", points: 20, when: "CMC lists no pool for the token", field: "token/pools" },
  { id: "lp_unlocked", group: "Liquidity", kind: "risk", points: 25, when: "Less than half the LP is locked or burned, so the pool can be pulled", field: "token/pools lr + br" },
  { id: "lp_unknown", group: "Liquidity", kind: "risk", points: 10, when: "The pool's lock status is not reported", field: "token/pools lr + br" },
  { id: "lp_locked", group: "Liquidity", kind: "ok", points: 0, when: "Half or more of the LP is locked or burned", field: "token/pools lr + br" },
  { id: "launchpad", group: "Liquidity", kind: "info", points: 0, when: "Every pool is a launchpad bonding curve: the creator cannot pull it, so the risk is a dump instead", field: "token/pools exn" },
  { id: "thin_trading", group: "Trading", kind: "risk", points: 10, when: "Fewer than 10 traders in the last hour", field: "token sts[1h].ut" },
  { id: "exit_rush", group: "Trading", kind: "risk", points: 10, when: "Over 20 sells and three times as many sellers as buyers in the last hour", field: "token sts[1h].sut + but" },
  { id: "no_links", group: "Profile", kind: "info", points: 5, when: "No website, X or Telegram on record", field: "token web + tw + tg" },
  { id: "no_security", group: "Coverage", kind: "risk", points: 10, when: "CMC returned no security scan", field: "security/detail" },
  { id: "sec_pending", group: "Coverage", kind: "risk", points: 10, when: "The scan exists but has not run its checks yet", field: "security/detail securityItems" },
  { id: "no_holders", group: "Coverage", kind: "risk", points: 10, when: "No holder breakdown, or only pool accounts so far", field: "holders/list" },
  { id: "too_early", group: "Coverage", kind: "info", points: 0, when: "Would have been Green, but the scan or the holders are missing, so it is held at Amber", field: "security/detail + holders/list" },
];

export const ruleFor = (id: string) => RULES.find((r) => r.id === id) ?? RULES.find((r) => r.id.endsWith("*") && id.startsWith(r.id.slice(0, -1)));

export const RULEBOOK = {
  version: RULES_VERSION,
  thresholds: { red: T.red, amber: T.amber },
  verdicts: {
    RED: `Any hard stop, or a risk score of ${T.red} or more`,
    AMBER: `A risk score of ${T.amber} to ${T.red - 1}, or Green with data still missing`,
    GREEN: `A risk score under ${T.amber}, with the security scan and holders both read`,
  },
  notes: [
    "Risk points add up and are capped at 100.",
    "Once a token is listed on centralized exchanges, holder-concentration hard stops become notes: the big wallets are usually exchanges.",
    "A live tag is never rewritten. When the rules change, old tags keep the rules version they were issued under.",
  ],
  rules: RULES,
};
