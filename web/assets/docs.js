import { api, esc, chip, jsonHtml, wireCopy, MARK, WORD, MEANS, tag } from "./common.js";

document.querySelectorAll("[data-mark]").forEach((e) => (e.outerHTML = MARK));
wireCopy(document);
const $ = (s) => document.querySelector(s);
const origin = location.origin;
$("#base").textContent = `${origin}/api`;
$("#base-copy").dataset.copy = `${origin}/api`;

// A real token makes every example and "Try it" button return real data.
const [rules, sample] = await Promise.all([api("/api/rules"), api("/api/feed?limit=40").catch(() => [])]);
const ex = sample.find((t) => t.latest) ?? sample[0] ?? { chain: "solana", address: "So11111111111111111111111111111111111111112", symbol: "SOL" };
const ref = `${ex.chain}/${ex.address}`;

/* What a tag means */
const demo = { RED: sample.find((t) => t.verdict === "RED"), AMBER: sample.find((t) => t.verdict === "AMBER"), GREEN: sample.find((t) => t.verdict === "GREEN") };
$("#verdicts").innerHTML = ["RED", "AMBER", "GREEN"].map((v) => `<div class="verdict">${chip(v)}<div><b>${esc(MEANS[v])}.</b><p>${esc(rules.verdicts[v])}.</p>${demo[v] ? `<a class="small" href="/t/${esc(demo[v].chain)}/${esc(demo[v].address)}">See a real ${esc(WORD[v])} certificate: ${esc(demo[v].symbol)}</a>` : ""}</div></div>`).join("");

/* Rules */
const KIND = { hard: "Hard stop", risk: "Risk", info: "Note", ok: "Checked" };
const groups = [...new Set(rules.rules.map((r) => r.group))];
$("#rulebook").innerHTML = `<p class="small muted">Rules version <code>${esc(rules.version)}</code>. Red at ${rules.thresholds.red} points or any hard stop; Amber from ${rules.thresholds.amber}.</p>
  ${groups.map((g) => `<h3>${esc(g)}</h3><div class="rule-t"><table><thead><tr><th>Signal</th><th>When</th><th class="r">Points</th><th>Source field</th></tr></thead><tbody>${rules.rules.filter((r) => r.group === g).map((r) => `<tr id="rule-${esc(r.id.replace("*", "x"))}"><td><code>${esc(r.id)}</code><span class="k ${esc(r.kind)}">${esc(KIND[r.kind])}</span></td><td>${esc(r.when)}</td><td class="r num">${esc(r.points)}</td><td><span class="f">${esc(r.field)}</span></td></tr>`).join("")}</tbody></table></div>`).join("")}
  <ul class="plain small">${rules.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`;

/* API reference */
const E = [
  { m: "GET", p: `/api/lookup/${ref}`, show: "/api/lookup/:chain/:address", d: "The stored tag for one token, compact, for bots. 404 with tagged: false if Vigil has not seen it. Never calls CoinGecko." },
  { m: "GET", p: `/api/token/${ref}`, show: "/api/token/:chain/:address", d: "The full certificate: every fact, every reason with its CoinGecko field, every follow-up and the receipt ids behind them, plus the autopsy and the market reading at tag time when they exist." },
  { m: "GET", p: "/api/feed?limit=3", show: "/api/feed", d: "Latest live tags, newest first.", q: [["verdict", "RED, AMBER or GREEN"], ["q", "symbol, name or exact address"], ["limit", "up to 200, default 60"], ["offset", "for paging"]] },
  { m: "GET", p: `/api/events?since=${Date.now() - 3600e3}`, show: "/api/events?since=ms", d: "New tags and new follow-ups since a moment. Poll it with the returned now as the next since; the dashboard's Live view does exactly that.", q: [["since", "milliseconds since epoch; at most 24 hours back"]] },
  { m: "GET", p: `/api/tokens?ids=${ex.chain}:${ex.address}`, show: "/api/tokens?ids=chain:address,…", d: "Up to 50 certificates in one call, with their follow-ups. Used by the watchlist." },
  { m: "GET", p: "/api/scoreboard", show: "/api/scoreboard", d: "How the calls turned out at each horizon: counts, death rates with 95% intervals, what following the tags would have done, and which signals predicted death." },
  { m: "GET", p: "/api/autopsies?limit=2", show: "/api/autopsies", d: "Autopsies, newest first: who added and pulled liquidity, what the creator sold and still holds, and how many holders the token reached. Read from the pool trade tape and the token info after each 1-hour check.", q: [["limit", "up to 200, default 60"], ["offset", "for paging"]] },
  { m: "GET", p: "/api/study", show: "/api/study", d: "The creator study across every autopsy: how many rugs the creator pulled, the median minutes to the pull, death rates by what the creator did, and death rates by the market mood at tag time." },
  { m: "GET", p: "/api/weather?hours=24", show: "/api/weather", d: "CoinGecko's Fear and Greed, altcoin season, global metrics and SOL, read hourly; the latest reading and its history.", q: [["hours", "how far back, up to 744"]] },
  { m: "GET", p: "/api/sources", show: "/api/sources", d: "Every CoinGecko endpoint Vigil uses, what it powers, what would be missing without it, the signals this source cannot supply, and live call counts from the stored receipts." },
  { m: "GET", p: "/api/rules", show: "/api/rules", d: "The rule catalog on this page, as JSON." },
  { m: "GET", p: "/api/receipts?limit=2", show: "/api/receipts", d: "The newest stored CoinGecko responses, without bodies.", q: [["endpoint", "e.g. /v1/dex/token"], ["limit", "up to 300"]] },
  { m: "GET", p: "/api/status", show: "/api/status", d: "Collector health, credits spent today and this month, and which endpoints this plan allows." },
  { m: "POST", show: "/api/check", d: "Tag any token now. Makes three live CoinGecko calls, so it is limited to 6 calls per 10 minutes per visitor and a daily budget. Tags made this way never count on the scoreboard.", curl: `curl -X POST ${origin}/api/check \\\n  -H 'content-type: application/json' \\\n  -d '{"chain":"solana","address":"${ex.address}"}'` },
];
$("#endpoints").innerHTML = E.map((e, i) => `<article class="ep" id="ep-${i}">
  <header><span class="m ${e.m}">${e.m}</span><code>${esc(e.show)}</code>${e.p ? `<button type="button" class="btn small-btn" data-try="${i}" aria-expanded="false" aria-controls="out-${i}">Try it</button>` : ""}</header>
  <p>${esc(e.d)}</p>
  ${e.q ? `<dl class="params">${e.q.map(([k, v]) => `<div><dt><code>${esc(k)}</code></dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
  ${e.curl ? `<pre class="json">${esc(e.curl)}</pre>` : `<div class="snip"><span class="faint small">curl</span><code>curl ${esc(origin + e.p)}</code><button type="button" class="icon-btn" data-copy="curl ${esc(origin + e.p)}">Copy</button></div>`}
  <div class="out" id="out-${i}" hidden></div></article>`).join("");
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-try]");
  if (!b) return;
  const e = E[Number(b.dataset.try)];
  const out = $(`#out-${b.dataset.try}`);
  if (!out.hidden) { out.hidden = true; b.setAttribute("aria-expanded", "false"); b.textContent = "Try it"; return; }
  out.hidden = false;
  b.setAttribute("aria-expanded", "true");
  b.textContent = "Hide";
  out.innerHTML = `<div class="skeleton" style="height:120px"></div>`;
  const t0 = performance.now();
  try {
    const r = await fetch(e.p);
    const body = await r.json();
    const text = JSON.stringify(body, null, 2).split("\n");
    const shown = text.length > 80 ? JSON.parse(JSON.stringify(trim(body))) : body;
    out.innerHTML = `<div class="out-h"><span class="${r.ok ? "up" : "down"}">${r.status}</span><span class="faint small">${Math.round(performance.now() - t0)} ms, ${text.length} lines${text.length > 80 ? ", long arrays shortened here" : ""}</span></div><pre class="json">${jsonHtml(shown)}</pre>`;
  } catch (err) {
    out.innerHTML = `<p class="down small">${esc(err.message)}</p>`;
  }
});
// Shorten long arrays so a response stays readable on the page.
function trim(v, depth = 0) {
  if (Array.isArray(v)) return v.length > 3 ? [...v.slice(0, 3).map((x) => trim(x, depth + 1)), `… ${v.length - 3} more`] : v.map((x) => trim(x, depth + 1));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x, depth + 1)]));
  return v;
}

/* Badge demo */
const badge = `${origin}/api/badge/${ref}.svg`;
const page = `${origin}/t/${ref}`;
$("#badge-demo").innerHTML = `<a href="${esc(page)}" class="badge-prev"><img src="${esc(badge)}" alt="Vigil badge for ${esc(ex.symbol)}" width="320" height="56"></a>
  <div class="snips">${[["Markdown", `[![Vigil tag for ${ex.symbol}](${badge})](${page})`], ["HTML", `<a href="${page}"><img src="${badge}" alt="Vigil tag for ${ex.symbol}" width="320" height="56"></a>`]].map(([k, v]) => `<div class="snip"><span class="faint small">${k}</span><code>${esc(v)}</code><button type="button" class="icon-btn" data-copy="${esc(v)}">Copy</button></div>`).join("")}</div>`;

/* Highlight the section in view */
const links = [...document.querySelectorAll(".toc a")];
const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && links.forEach((a) => a.toggleAttribute("aria-current", a.hash === `#${x.target.id}`))), { rootMargin: "-20% 0px -70% 0px" });
document.querySelectorAll("main section[id]").forEach((s) => io.observe(s));
if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
