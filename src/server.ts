// HTTP API + static site. Zero dependencies.
//
//   GET  /api/feed                     latest birth certificates
//   GET  /api/token/:chain/:address    one certificate with its checks and receipts
//   GET  /api/receipt/:id              the raw CoinGecko response behind a number
//   GET  /api/scoreboard               how the calls turned out
//   GET  /api/events?since=ms          new tags and grades since a moment (live wire)
//   GET  /api/lookup/:chain/:address   the stored tag, compact, for bots (0 credits)
//   GET  /api/tokens?ids=chain:addr,…  several certificates at once (watchlists)
//   GET  /api/rules                    every rule the verdict engine runs
//   GET  /api/badge/:chain/:address.svg  an embeddable tag
//   GET  /api/feed.atom                new tags as an Atom feed
//   GET  /api/export.csv               every live tag with its follow-ups
//   POST /api/check {chain, address}   certify any token now (4 credits)
//
// Every GET answers with CORS open, so other tools can read it from a browser.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { openDb, saveReceipt, creditsSince } from "./db.ts";
import { Cg } from "./coingecko.ts";
import { CHAINS, chainOf } from "./chains.ts";
import { certify } from "./pipeline.ts";
import { scoreboard } from "./scoreboard.ts";
import { births, cases, deaths, receipts, status } from "./insights.ts";
import { keyInfo, allowanceSoFar, type KeyInfo } from "./budget.ts";
import { RULEBOOK } from "./verdict.ts";
import { badgeSvg, atomFeed, exportCsv, certLink, type TagRow } from "./publish.ts";
import { forensicsOf, autopsyList, study } from "./forensics.ts";
import { weatherAt, latestWeather, weatherHistory, moodStudy } from "./weather.ts";
import { sourceMap } from "./sources.ts";

const db = openDb();
const cg = process.env.CG_API_KEY ? new Cg({ onReceipt: (r) => saveReceipt(db, r) }) : null;
const PORT = Number(process.env.PORT ?? 8787);
const WEB = new URL("../web/", import.meta.url).pathname;
const DAILY = Number(process.env.DAILY_CREDITS ?? 2500);
const CHECK_DAILY = Number(process.env.CHECK_DAILY_CREDITS ?? 400);
const perIp = new Map<string, number[]>();
let checkDay = 0;
let checkSpent = 0; // credits spent by on-demand checks today

// The key's plan and usage (/v1/key/info costs 0 credits), cached for 10 minutes.
let plan: KeyInfo | null = null;
async function planInfo() {
  if (cg && (!plan || Date.now() - plan.fetchedAt > 10 * 60_000)) {
    try {
      plan = keyInfo(db);
    } catch {}
  }
  if (!plan) return null;
  const pace = allowanceSoFar(plan, { reserve: Number(process.env.RESERVE_CREDITS ?? 6000), reserveAfter: Date.parse(process.env.RESERVE_AFTER ?? "2026-12-10T00:00:00Z"), maxDaily: DAILY }, Date.now());
  // The cached usage is up to 10 minutes old; add what was spent since, from our own receipts.
  const since = plan.fetchedAt >= new Date().setUTCHours(0, 0, 0, 0) ? creditsSince(db, plan.fetchedAt) : 0;
  return { limitMonthly: plan.limitMonthly, usedMonth: plan.usedMonth + since, leftMonth: plan.leftMonth - since, usedToday: plan.usedToday + since, resetAt: plan.resetAt, ratePerMinute: plan.ratePerMinute, fetchedAt: plan.fetchedAt, dailyAllowance: pace.daily, allowedSoFar: pace.soFar };
}
const fullStatus = async () => ({ ...status(db, DAILY), plan: await planInfo() });

const json = (res: ServerResponse, code: number, body: unknown) => {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(body));
};
const send = (res: ServerResponse, type: string, body: string, extra: Record<string, string> = {}) => {
  res.writeHead(200, { "Content-Type": type, "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff", ...extra });
  res.end(body);
};

const LIVE = "source='live' AND COALESCE(liq0,0) >= 1000";
const checksOf = (chain: string, address: string) =>
  db.prepare(`SELECT label, status, price, liq, at FROM checks WHERE chain=? AND address=? ORDER BY at`).all(chain, address) as unknown as NonNullable<TagRow["checks"]>;
const tagRow = (t: any): TagRow => ({
  chain: t.chain, address: t.address, symbol: t.symbol, name: t.name, verdict: t.verdict, risk: t.risk,
  reasons: JSON.parse(t.reasons ?? "[]"), bornAt: t.born_at, certAt: t.cert_at,
  ageAtCertMin: t.born_at ? Math.round((t.cert_at - t.born_at) / 60000) : null,
  price0: t.price0, liq0: t.liq0, mcap0: t.mcap0, rulesVersion: JSON.parse(t.facts ?? "{}").rulesVersion ?? null,
  checks: checksOf(t.chain, t.address),
});
const ADDR = /^([A-Za-z0-9]{32,48}|0x[0-9a-fA-F]{40})$/;

const row2token = (t: any) => {
  const facts = JSON.parse(t.facts ?? "{}");
  const last = db.prepare(`SELECT label, status, price, liq, at FROM checks WHERE chain=? AND address=? ORDER BY at DESC LIMIT 1`).get(t.chain, t.address) as any;
  return {
    chain: t.chain,
    address: t.address,
    symbol: t.symbol,
    name: t.name,
    logo: t.logo,
    bornAt: t.born_at,
    certAt: t.cert_at,
    ageAtCertMin: t.born_at ? Math.round((t.cert_at - t.born_at) / 60000) : null,
    source: t.source,
    verdict: t.verdict,
    risk: t.risk,
    reasons: JSON.parse(t.reasons ?? "[]"),
    price0: t.price0,
    liq0: t.liq0,
    mcap0: t.mcap0,
    venue: facts.pool?.dex ?? null,
    outcome: t.outcome,
    latest: last ?? null,
  };
};

async function body(req: IncomingMessage) {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

function limited(ip: string) {
  const now = Date.now();
  const hits = (perIp.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  hits.push(now);
  perIp.set(ip, hits);
  return hits.length > 6;
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const p = url.pathname.split("/").filter(Boolean); // ["api", ...]
  if (req.method === "GET" && p[1] === "feed.atom") {
    const rows = db.prepare(`SELECT * FROM tokens WHERE ${LIVE} ORDER BY cert_at DESC LIMIT 50`).all();
    return send(res, "application/atom+xml; charset=utf-8", atomFeed(rows.map(tagRow)), { "Cache-Control": "public, max-age=60" });
  }
  if (req.method === "GET" && p[1] === "export.csv") {
    const verdict = url.searchParams.get("verdict");
    const rows = verdict
      ? db.prepare(`SELECT * FROM tokens WHERE ${LIVE} AND verdict=? ORDER BY cert_at DESC`).all(verdict)
      : db.prepare(`SELECT * FROM tokens WHERE ${LIVE} ORDER BY cert_at DESC`).all();
    const day = new Date().toISOString().slice(0, 10);
    return send(res, "text/csv; charset=utf-8", exportCsv(rows.map(tagRow)), { "Content-Disposition": `attachment; filename="vigil-tags-${day}${verdict ? `-${verdict.toLowerCase()}` : ""}.csv"`, "Cache-Control": "no-store" });
  }
  if (req.method === "GET" && p[1] === "badge" && p[2] && p[3]) {
    const address = p[3].replace(/\.svg$/, "");
    const t = db.prepare(`SELECT * FROM tokens WHERE chain=? AND address=?`).get(p[2], address);
    return send(res, "image/svg+xml; charset=utf-8", badgeSvg(t ? tagRow(t) : null), { "Cache-Control": "public, max-age=300" });
  }
  if (req.method === "GET" && p[1] === "rules") return json(res, 200, RULEBOOK);
  if (req.method === "GET" && p[1] === "autopsies") {
    const limit = Math.min(200, Number(url.searchParams.get("limit") ?? 60));
    return json(res, 200, autopsyList(db, limit, Math.max(0, Number(url.searchParams.get("offset") ?? 0))));
  }
  if (req.method === "GET" && p[1] === "study") return json(res, 200, { ...study(db), mood: moodStudy(db) });
  if (req.method === "GET" && p[1] === "weather") return json(res, 200, { latest: latestWeather(db), history: weatherHistory(db, Math.min(24 * 31, Number(url.searchParams.get("hours") ?? 72))) });
  if (req.method === "GET" && p[1] === "sources") return json(res, 200, sourceMap(db));
  if (req.method === "GET" && p[1] === "events") {
    const now = Date.now();
    const since = Math.max(now - 24 * 3_600_000, Number(url.searchParams.get("since")) || now - 3_600_000);
    const tags = db.prepare(`SELECT * FROM tokens WHERE ${LIVE} AND cert_at > ? ORDER BY cert_at DESC LIMIT 40`).all(since).map(row2token);
    const grades = db
      .prepare(
        `SELECT t.chain, t.address, t.symbol, t.name, t.logo, t.verdict, t.risk, t.price0, t.liq0, c.label, c.status, c.at, c.price, c.liq, c.receipt_id
         FROM checks c JOIN tokens t ON t.chain=c.chain AND t.address=c.address
         WHERE t.${LIVE} AND c.at > ? ORDER BY c.at DESC LIMIT 60`,
      )
      .all(since)
      .map((r: any) => ({ chain: r.chain, address: r.address, symbol: r.symbol, name: r.name, logo: r.logo, verdict: r.verdict, risk: r.risk, label: r.label, status: r.status, at: r.at, priceMove: r.price0 && r.price != null ? r.price / r.price0 - 1 : null, liq0: r.liq0, liq: r.liq, receiptId: r.receipt_id }));
    const autopsies = autopsyList(db, 20).filter((a) => a.at > since);
    return json(res, 200, { now, since, tags, grades, autopsies });
  }
  if (req.method === "GET" && p[1] === "lookup" && p[2] && p[3]) {
    const t = db.prepare(`SELECT * FROM tokens WHERE chain=? AND address=?`).get(p[2], p[3]) as any;
    if (!t) return json(res, 404, { tagged: false, error: "Vigil has not tagged this token. POST /api/check to tag it now." });
    const r = tagRow(t);
    return json(res, 200, {
      tagged: true, chain: r.chain, address: r.address, symbol: r.symbol, name: r.name,
      verdict: r.verdict, risk: r.risk, reasons: r.reasons.filter((x) => x.kind !== "ok").slice(0, 5).map((x) => x.text),
      taggedAt: new Date(r.certAt).toISOString(), ageAtTagMin: r.ageAtCertMin, onScoreboard: t.source === "live",
      followUps: (r.checks ?? []).map((c) => ({ at: c.label, status: c.status, priceMove: r.price0 && c.price != null ? Math.round((c.price / r.price0 - 1) * 1000) / 1000 : null })),
      rulesVersion: r.rulesVersion, certificate: certLink(r), badge: `${certLink(r).replace("/t/", "/api/badge/")}.svg`,
    });
  }
  if (req.method === "GET" && p[1] === "tokens") {
    const ids = (url.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50);
    const get = db.prepare(`SELECT * FROM tokens WHERE chain=? AND address=?`);
    const out = ids.map((id) => {
      const [chain, address] = id.split(":");
      const t = chain && address && ADDR.test(address) ? (get.get(chain, address) as any) : null;
      return t ? { ...row2token(t), checks: checksOf(t.chain, t.address) } : null;
    });
    return json(res, 200, out.filter(Boolean));
  }
  if (req.method === "GET" && p[1] === "feed") {
    const verdict = url.searchParams.get("verdict");
    const q = (url.searchParams.get("q") ?? "").trim();
    const limit = Math.min(200, Number(url.searchParams.get("limit") ?? 60));
    const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0));
    const where = ["source='live'", "COALESCE(liq0,0) >= 1000"];
    const args: (string | number)[] = [];
    if (verdict) where.push("verdict=?"), args.push(verdict);
    if (q) where.push("(symbol LIKE ? OR name LIKE ? OR address = ?)"), args.push(`%${q}%`, `%${q}%`, q);
    const rows = db.prepare(`SELECT * FROM tokens WHERE ${where.join(" AND ")} ORDER BY cert_at DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
    return json(res, 200, rows.map(row2token));
  }
  if (req.method === "GET" && p[1] === "overview") {
    return json(res, 200, { births: births(db, Number(url.searchParams.get("hours") ?? 24)), status: await fullStatus() });
  }
  if (req.method === "GET" && p[1] === "status") return json(res, 200, await fullStatus());
  if (req.method === "GET" && p[1] === "cases") return json(res, 200, cases(db));
  if (req.method === "GET" && p[1] === "deaths") return json(res, 200, deaths(db, Math.min(200, Number(url.searchParams.get("limit") ?? 50))));
  if (req.method === "GET" && p[1] === "receipts") return json(res, 200, receipts(db, Math.min(300, Number(url.searchParams.get("limit") ?? 100)), url.searchParams.get("endpoint") ?? undefined));
  if (req.method === "GET" && p[1] === "token" && p[2] && p[3]) {
    const t = db.prepare(`SELECT * FROM tokens WHERE chain=? AND address=?`).get(p[2], p[3]) as any;
    if (!t) return json(res, 404, { error: "not certified yet" });
    const weather = weatherAt(db, t.cert_at);
    // Each check's SOL move since the tag, so a token's move can be read against its chain's.
    const checks = (db.prepare(`SELECT label, at, price, liq, mcap, status, receipt_id FROM checks WHERE chain=? AND address=? ORDER BY at`).all(p[2], p[3]) as any[]).map((c) => {
      const w = weatherAt(db, c.at);
      return { ...c, solMove: weather?.sol && w?.sol && w.at !== weather.at ? w.sol / weather.sol - 1 : null };
    });
    const ch = CHAINS[t.chain as keyof typeof CHAINS];
    return json(res, 200, {
      ...row2token(t), facts: JSON.parse(t.facts), receipts: JSON.parse(t.receipt_ids ?? "[]"), checks,
      explorer: ch?.explorer.replace("%s", t.address), txUrl: ch?.tx ?? null, walletUrl: ch?.wallet ?? null,
      forensics: forensicsOf(db, t.chain, t.address), weather,
    });
  }
  if (req.method === "GET" && p[1] === "receipt" && p[2]) {
    const r = db.prepare(`SELECT id, method, endpoint, params, http, error_code, error_message, credits, at, body FROM receipts WHERE id=?`).get(p[2]) as any;
    if (!r) return json(res, 404, { error: "no such receipt" });
    let parsed: unknown = r.body;
    try {
      parsed = JSON.parse(r.body);
    } catch {}
    return json(res, 200, { ...r, params: JSON.parse(r.params), body: parsed });
  }
  if (req.method === "GET" && p[1] === "scoreboard") {
    const dayStart = new Date().setUTCHours(0, 0, 0, 0);
    return json(res, 200, { ...scoreboard(db), creditsToday: creditsSince(db, dayStart) });
  }
  if (req.method === "POST" && p[1] === "check") {
    if (!cg) return json(res, 503, { error: "this server has no CoinGecko key configured" });
    const { chain, address } = await body(req);
    const ip = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "?").split(",")[0];
    if (limited(ip)) return json(res, 429, { error: "slow down: 6 checks per 10 minutes" });
    const today = new Date().setUTCHours(0, 0, 0, 0);
    if (checkDay !== today) (checkDay = today), (checkSpent = 0);
    if (checkSpent + 4 > CHECK_DAILY) return json(res, 429, { error: "today's credit budget for checks is spent; try tomorrow" });
    let c;
    try {
      c = chainOf(String(chain));
    } catch (e) {
      return json(res, 400, { error: (e as Error).message });
    }
    const addr = String(address ?? "").trim();
    if (!ADDR.test(addr)) return json(res, 400, { error: "that does not look like a token address" });
    try {
      const before = cg.creditsSpent;
      try {
        await certify(cg, db, c, addr, "check");
      } finally {
        checkSpent += cg.creditsSpent - before;
      }
      const t = db.prepare(`SELECT * FROM tokens WHERE chain=? AND address=?`).get(c.key, addr) as any;
      return json(res, 200, row2token(t));
    } catch (e) {
      return json(res, 502, { error: (e as Error).message });
    }
  }
  json(res, 404, { error: "unknown route" });
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    // Pages: landing at /, dashboard under /app, shareable certificates under /t/
    if (path === "/" || path === "/index.html") path = "/index.html";
    else if (path === "/app" || path.startsWith("/app/")) path = extname(path) ? path : "/app.html";
    else if (path.startsWith("/t/")) path = "/cert.html";
    else if (path === "/docs" || path === "/docs/") path = "/docs.html";
    else if (!extname(path)) path = "/404.html";
    const file = await readFile(join(WEB, path));
    res.writeHead(path === "/404.html" ? 404 : 200, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-cache" });
    res.end(file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return json(res, 404, { error: "not found" });
    json(res, 500, { error: (e as Error).message });
  }
}).listen(PORT, () => console.log(`Vigil on http://localhost:${PORT}`));
