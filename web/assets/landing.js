import { api, esc, tag, chip, usd, pct, rate, int, ago, inFuture, WORD, OUTCOME, ARROW, MARK, certUrl, birthsChart, survivalChart, HORIZONS, mins, moodClass } from "./common.js";
import { REDUCED, FINE, onView, reveal, splitLines, countUp, loop, hang, kick, tilt, scrub, sleep, type, smoothDetails } from "./motion.js";

window.__dz = 1;
document.querySelectorAll("[data-mark]").forEach((e) => (e.outerHTML = MARK));
document.querySelectorAll("[data-arrow]").forEach((e) => (e.innerHTML = ARROW));

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const safe = (p) => p.catch(() => null);
const html = (s) => { const t = document.createElement("template"); t.innerHTML = s.trim(); return t.content.firstElementChild; };

/* ================= Motion that needs no data ================= */

// Headings rise line by line out of a mask; blocks fade up in sibling order.
$$("section h2").forEach(splitLines);
const stagger = (sel) => { const n = new Map(); $$(sel).forEach((el) => { const k = n.get(el.parentElement) ?? 0; n.set(el.parentElement, k + 1); el.setAttribute("data-reveal", ""); el.style.setProperty("--i", k); }); };
stagger(".built-on p, .built-on li");
stagger(".sec-head .pill, .sec-head > p, .sec-head.split > p");
stagger(".f-left, .f-mid, .f-right");
stagger(".tcard");
stagger(".steplist li");
stagger(".hlist li");
stagger(".qa details");
stagger(".dash-copy > .pill, .dash-copy > p, .dash-copy > .btn");
stagger(".honest .pill, .faq .pill, .faq .lede, .faq-card");
stagger(".final > .pill, .final > p, .final > .actions");
stagger(".foot-top > div");
reveal();

// Pointer light on the hero grid.
const hero = $(".hero");
if (FINE && !REDUCED) {
  let queued = false, ex = 0, ey = 0;
  hero.addEventListener("pointermove", (e) => {
    ex = e.clientX; ey = e.clientY;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; const r = hero.getBoundingClientRect(); hero.style.setProperty("--mx", `${ex - r.left}px`); hero.style.setProperty("--my", `${ey - r.top}px`); hero.classList.add("lit"); });
  });
  hero.addEventListener("pointerleave", () => hero.classList.remove("lit"));
}

// A compact nav appears once the hero is gone; its marker follows the section in view.
const mnav = $("#mnav");
const heroEnd = () => hero.offsetHeight - 80;
const onScrollNav = () => { const on = scrollY > heroEnd(); if (on !== mnav.classList.contains("on")) { mnav.classList.toggle("on", on); mnav.setAttribute("aria-hidden", String(!on)); mnav.querySelectorAll("a").forEach((a) => (on ? a.removeAttribute("tabindex") : a.setAttribute("tabindex", "-1"))); } };
addEventListener("scroll", onScrollNav, { passive: true });
onScrollNav();
const mind = $(".mind");
const moveMind = (a) => { if (!a) { mind.style.opacity = 0; return; } mind.style.opacity = 1; mind.style.width = `${a.offsetWidth}px`; mind.style.transform = `translateX(${a.offsetLeft}px)`; $$("#mlinks a").forEach((x) => x.classList.toggle("cur", x === a)); };
if ("IntersectionObserver" in window) {
  const seen = new Map();
  const io = new IntersectionObserver((es) => {
    es.forEach((e) => seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0));
    const best = [...seen].sort((a, b) => b[1] - a[1])[0];
    moveMind(best && best[1] > 0 ? $(`#mlinks a[href="#${best[0]}"]`) : null);
  }, { threshold: [0, 0.15, 0.35, 0.6] });
  ["how", "cases", "scoreboard", "faq"].forEach((id) => io.observe(document.getElementById(id)));
}

// FAQ opens and closes smoothly.
$$(".qa details").forEach(smoothDetails);

// The steps line fills as the protocol section scrolls past.
const steplist = $(".steplist");
const stepLis = $$(".steplist li");
scrub($(".steps"), (p) => {
  const k = Math.max(0, Math.min(1, (p - 0.28) / 0.32));
  steplist.style.setProperty("--prog", k.toFixed(4));
  stepLis.forEach((li, i) => li.classList.toggle("on", k >= i / stepLis.length + 0.02 || k === 1));
});

// Problem cards drift at different depths.
const depth = { a: -46, b: 34, c: 52, d: -28 };
const pcards = $$(".pcard");
scrub($(".problem"), (p) => pcards.forEach((c) => { const d = depth[[...c.classList].find((x) => x in depth)] ?? 0; c.style.translate = `0 ${((p - 0.5) * d * 2).toFixed(1)}px`; }));

// The launch fan draws itself, then launches stream down into Vigil.
const fan = $(".fan svg");
if (fan) {
  const paths = [...fan.querySelectorAll("path")];
  paths.forEach((p, i) => { p.setAttribute("pathLength", "1"); p.setAttribute("vector-effect", "non-scaling-stroke"); p.style.setProperty("--i", Math.abs(i - 3)); });
  const colors = ["var(--red)", "var(--amber)", "var(--green)", "var(--blue)", "var(--red)", "var(--blue)", "var(--red)"];
  paths.forEach((p, i) => {
    const c = p.cloneNode();
    c.setAttribute("class", "comet");
    c.style.setProperty("--c", colors[i]);
    c.style.setProperty("--dur", `${2.6 + ((i * 7) % 5) * 0.45}s`);
    c.style.setProperty("--dl", `${(i * 0.83) % 3}s`);
    fan.appendChild(c);
  });
  onView($(".intro"), () => $(".intro").classList.add("in"));
}

// Footer word rises letter by letter.
const giant = $("#giant");
giant.innerHTML = [...giant.textContent].map((ch, i) => `<span style="--i:${i}">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("");
onView(giant, () => giant.classList.add("in"));

// The dashboard window settles flat as it comes into view.
const win = $(".window");
scrub($(".dash"), (p) => { const k = Math.max(0, Math.min(1, (p - 0.08) / 0.34)); win.style.setProperty("--wx", `${((1 - k) * 16).toFixed(2)}deg`); win.style.setProperty("--ws", (0.94 + k * 0.06).toFixed(4)); });

/* ================= Data ================= */

const since0 = Date.now() - 6 * 3_600_000;
const [feed, overview, cases, deaths, score, rcpts, events0] = await Promise.all([
  safe(api("/api/feed?limit=80")),
  safe(api("/api/overview")),
  safe(api("/api/cases")),
  safe(api("/api/deaths?limit=40")),
  safe(api("/api/scoreboard")),
  safe(api("/api/receipts?limit=6")),
  safe(api(`/api/events?since=${since0}`)),
]);
const tokens = feed ?? [];
const latest = (v) => tokens.find((t) => t.verdict === v);
let cursor = events0?.now ?? Date.now();

const outcomeLine = (g) => g.status === "ALIVE" ? `still alive at its ${g.label} check` : g.status === "VANISHED" ? `vanished by its ${g.label} check` : `${OUTCOME[g.status].toLowerCase()} by its ${g.label} check`;

/* ---------- Hero: a ticker of what is happening right now ---------- */

const ticker = $("#ticker");
const tickQueue = [];
let tickIdx = 0;
let tagged24 = overview ? overview.births.reduce((s, b) => s + b.RED + b.AMBER + b.GREEN, 0) : null;
const headline = () => tagged24 == null ? null : { cls: "", html: `<b data-n>${int(tagged24)}</b> tokens tagged in the last 24 hours` };
const gradeMsg = (g) => ({ cls: g.status === "ALIVE" ? "GREEN" : "DEAD", html: `<b>${esc(g.symbol)}</b> ${esc(outcomeLine(g))}, <span data-ago="${g.at}">${esc(ago(g.at))}</span>` });
const tagMsg = (t) => ({ cls: t.verdict, html: `<b>${esc(t.symbol)}</b> tagged ${esc(WORD[t.verdict])}, ${esc(t.ageAtCertMin ?? "?")} min after launch, <span data-ago="${t.certAt}">${esc(ago(t.certAt))}</span>` });
(events0?.grades ?? []).slice(0, 8).forEach((g) => tickQueue.push(gradeMsg(g)));
(events0?.tags ?? []).slice(0, 3).forEach((t) => tickQueue.splice(1, 0, tagMsg(t)));

function showTick(m, fresh = false) {
  if (!m) return;
  const old = ticker.querySelector(".tk:not(.out)");
  const el = html(`<span class="tk ${m.cls ? `k-${m.cls}` : ""}${fresh ? " fresh" : ""}">${m.cls ? '<i class="kd"></i>' : ""}${m.html}</span>`);
  ticker.appendChild(el);
  const w = el.scrollWidth;
  ticker.style.width = `${w}px`;
  if (old) { old.classList.add("out"); setTimeout(() => old.remove(), 700); }
  if (REDUCED) old?.remove();
}
function nextTick() {
  const pool = [headline(), ...tickQueue].filter(Boolean);
  if (!pool.length) return;
  showTick(pool[tickIdx++ % pool.length]);
}
ticker.style.width = `${ticker.scrollWidth}px`;
nextTick();
setInterval(() => { if (!document.hidden && scrollY < innerHeight) nextTick(); }, 4200);
// relative times keep ticking
setInterval(() => $$("[data-ago]").forEach((e) => (e.textContent = ago(Number(e.dataset.ago)))), 1000);
if (tagged24 != null) $("#mnav-live").textContent = `${int(tagged24)} tagged today`;

/* ---------- Hero: the rack of hanging tags ---------- */

const slotOf = { AMBER: "left", RED: "center", GREEN: "right" };
const rackPend = {};
function hangIn(slot, t, { delay = 0, fresh = false } = {}) {
  const el = $(`#rack .slot.${slot}`);
  const old = el.querySelector(".tag-wrap");
  if (old) { old.classList.add("drop"); setTimeout(() => old.remove(), 900); }
  el.querySelector(".skeleton")?.remove();
  const w = html(tag(t, { hung: true, swing: true }));
  w.querySelector(".tag").style.animationDelay = `${delay}s`;
  if (fresh) w.insertAdjacentHTML("beforeend", `<span class="just">Just tagged</span>`);
  el.appendChild(w);
  rackPend[slot] = hang(w, { k: 0.0045, c: 0.03, max: 7 });
  if (fresh) { setTimeout(() => w.querySelector(".just")?.classList.add("gone"), 9000); }
}
const rack = { left: latest("AMBER"), center: latest("RED") ?? tokens[0], right: latest("GREEN") };
for (const [slot, t] of Object.entries(rack)) {
  if (t) hangIn(slot, t, { delay: { left: 0.55, center: 0.4, right: 0.7 }[slot] });
  else $(`#rack .slot.${slot}`).innerHTML = "";
}

/* ---------- The rails: real events, swapping as new ones come in ---------- */

const evItem = (t, inner) => ({ key: `${t.address}:${inner.length}`, t, inner });
const pool = [
  ...(deaths ?? []).map((d) => evItem(d, `${chip(d.status, `${OUTCOME[d.status]} by ${d.foundAt}`)}<span class="what">tagged ${esc(WORD[d.verdict])}${d.priceMove != null ? `, ${esc(pct(d.priceMove))}` : ""}</span>`)),
  ...tokens.slice(0, 30).map((t) => evItem(t, `${chip(t.verdict)}<span class="what">${esc(t.ageAtCertMin ?? "?")} min after launch</span>`)),
];
// interleave deaths and tags so the rails read as a mix
const mixed = [];
const dPart = pool.slice(0, deaths?.length ?? 0), tPart = pool.slice(deaths?.length ?? 0);
for (let i = 0; i < Math.max(dPart.length, tPart.length); i++) { if (dPart[i]) mixed.push(dPart[i]); if (tPart[i]) mixed.push(tPart[i]); }
const spots = [[4, 10], [56, 0], [30, 44], [74, 38], [12, 76], [60, 80]];
const chipEl = ({ t, inner }, [x, y], k, extra = "") => html(`<a class="ev${extra}" href="${certUrl(t)}" style="left:${x}%;top:${y}%;--d:${(5 + (k % 4) * 0.9).toFixed(1)}s;--dl:${(-k * 0.77).toFixed(2)}s">${t.logo ? `<img src="${esc(t.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : '<span class="lg"></span>'}<span class="sym">${esc(t.symbol)}</span>${inner}</a>`);
const holders = [$("#events-top"), $("#events-bottom")];
const showing = [];
mixed.slice(0, 12).forEach((e, i) => {
  const box = holders[i < 6 ? 0 : 1];
  const spot = i < 6 ? spots[i] : spots[(i + 3) % 6];
  const el = chipEl(e, spot, i);
  el.style.setProperty("--i", i);
  box.appendChild(el);
  showing.push({ el, e, spot, box, k: i });
});
const evQueue = mixed.slice(12);
const linesSec = $(".lines");
let linesVisible = false;
onView(linesSec, () => { linesSec.classList.add("in"); linesVisible = true; }, { once: false, leave: () => (linesVisible = false) });
scrub(linesSec, (p) => { holders[0].style.translate = `0 ${((p - 0.5) * -70).toFixed(1)}px`; holders[1].style.translate = `0 ${((p - 0.5) * 70).toFixed(1)}px`; });
let lastSwap = -1;
function swapChip(next, live = false) {
  if (!showing.length || !next) return;
  let k;
  do k = Math.floor(Math.random() * showing.length); while (showing.length > 1 && k === lastSwap);
  lastSwap = k;
  const s = showing[k];
  evQueue.push(s.e);
  const el = chipEl(next, s.spot, s.k + 3, live ? " pop live-ev" : " pop");
  s.el.classList.add("out");
  const gone = s.el;
  setTimeout(() => gone.remove(), 600);
  s.el.before(el);
  s.el = el; s.e = next;
}
setInterval(() => { if (linesVisible && !document.hidden && evQueue.length) swapChip(evQueue.shift()); }, 2600);

/* ---------- Feature previews ---------- */

const withCluster = tokens.find((t) => t.verdict === "RED" && t.reasons.some((r) => r.id === "cluster")) ?? latest("RED") ?? tokens[0];
if (withCluster) {
  const d = await safe(api(`/api/token/${withCluster.chain}/${withCluster.address}`));
  const h = d?.facts?.holders;
  if (h) {
    const row = (label, v, hot, i) => `<div class="hrow${hot ? " hot" : ""}" style="--i:${i}"><div>${esc(label)}<div class="bar"><i style="--w:${Math.min(100, v ?? 0) / 100}"></i></div></div><span class="v" data-v="${v ?? ""}">${v == null ? "–" : "0.0%"}</span></div>`;
    const box = $("#preview-holders");
    box.innerHTML = `<div class="fh"><span>${esc(d.symbol)} holders</span><span class="faint">${esc(d.ageAtCertMin)} min after launch</span></div>
      ${row(h.cluster ? `${h.cluster.wallets} wallets, one funder` : "Largest same-funder group", h.cluster?.pct ?? 0, (h.cluster?.pct ?? 0) >= 8, 0)}
      ${row("Largest single wallet", h.topWalletPct, h.topWalletPct >= 20, 1)}
      ${row("Top 10 wallets", h.top10Pct, h.top10Pct >= 30, 2)}
      ${row("Launch bundlers", h.bundlerPct, h.bundlerPct >= 15, 3)}
      ${row("Snipers", h.sniperPct, h.sniperPct >= 10, 4)}
      <div class="small faint" style="padding:10px 4px 0">Pool and contract accounts removed. From <code>holders/list</code>.</div>`;
    onView(box, () => {
      box.classList.add("in");
      box.querySelectorAll(".v[data-v]").forEach((v, i) => { const n = parseFloat(v.dataset.v); if (isFinite(n)) setTimeout(() => countUp(v, n, { dur: 1300, fmt: (x) => `${x.toFixed(1)}%` }), i * 110); });
    });
  }
}
const previewTag = $("#preview-tag");
const ptok = latest("AMBER") ?? latest("RED") ?? tokens[0];
if (ptok) { previewTag.innerHTML = tag(ptok, { light: true }); tilt(previewTag, { max: 10 }); }

const sb = score;
const firstWithData = sb?.horizons.find((h) => h.graded > 0);
if (sb) {
  const rows = ["RED", "AMBER", "GREEN"].map((v, i) => `<tr style="--i:${i}"><td>${chip(v)}</td><td class="num">${int(sb.births[v] ?? 0)}</td>${["1h", "24h"].map((l) => { const h = sb.horizons.find((x) => x.label === l); const r = h?.byVerdict[v]; return `<td class="num">${r?.n ? rate(r.deathRate) : '<span class="faint">waiting</span>'}</td>`; }).join("")}</tr>`).join("");
  const ps = $("#preview-score");
  ps.innerHTML = `<div class="fh"><span>Scoreboard</span><span class="faint">${int(sb.total)} tagged</span></div><table class="sc-table"><thead><tr><th>Tag</th><th>Tagged</th><th>Dead at 1h</th><th>Dead at 24h</th></tr></thead><tbody>${rows}</tbody></table>`;
  onView(ps, () => ps.classList.add("in"));
}

// The little tag glyphs swing when the pointer brushes them.
$$(".tag-glyph").forEach((g) => hang(g, { k: 0.02, c: 0.05, max: 22, breeze: 0.4, push: 2.2 }));

/* ---------- Case files ---------- */

const caseCard = (c, kind, quote) => `<a class="case ${esc(c.verdict)}" href="${certUrl(c)}" style="text-decoration:none">
  <div class="case-tag">${tag(c, { mini: true, link: false })}</div>
  <div><span class="kind">${esc(kind)}</span><p class="q">${quote}</p></div><div class="case-spacer"></div>
  <div class="by"><span><strong>${esc(c.symbol)}</strong> <span class="faint">${esc(c.name)}</span></span><span class="faint">Open the certificate</span></div></a>`;
const reasonOf = (c) => esc(c.topReason ?? c.reasons?.find((r) => r.kind !== "info" && r.kind !== "ok")?.text ?? c.reasons?.[0]?.text ?? "No warning signs found");
const decided = [
  ...(cases?.redRight ?? []).slice(0, 2).map((c) => caseCard(c, "Tagged Red, and it died", `“${reasonOf(c)}.” Tagged ${c.ageAtCertMin} min after launch. Found ${OUTCOME[c.status].toLowerCase()} at the ${esc(c.foundAt)} check${c.priceMove != null ? `, price ${esc(pct(c.priceMove))}` : ""}.`)),
  ...(cases?.greenRight ?? []).slice(0, 1).map((c) => caseCard(c, "Tagged Green, and it lived", `Nothing alarming in the holders or the contract. Still alive at the ${esc(c.foundAt)} check${c.priceMove != null ? `, price ${esc(pct(c.priceMove))}` : ""}.`)),
  ...(cases?.greenMissed ?? []).map((c) => caseCard(c, "A miss: tagged Green, but it died", `We saw nothing wrong. It was ${OUTCOME[c.status].toLowerCase()} by the ${esc(c.foundAt)} check${c.priceMove != null ? `, price ${esc(pct(c.priceMove))}` : ""}. It counts against us on the scoreboard.`)),
  ...(cases?.redMissed ?? []).map((c) => caseCard(c, "A miss: tagged Red, but it lived", `“${reasonOf(c)}.” Still alive at the ${esc(c.foundAt)} check. It counts against us on the scoreboard.`)),
];
const caseRow = $("#case-row");
if (decided.length) caseRow.innerHTML = decided.join("");
else {
  const open = [latest("RED"), latest("GREEN"), latest("AMBER")].filter(Boolean);
  caseRow.innerHTML = open.map((c) => {
    const due = HORIZONS.map(([, d]) => c.certAt + d).find((x) => x > Date.now());
    return caseCard(c, `Open case: tagged ${WORD[c.verdict]}`, `“${reasonOf(c)}.” Tagged ${c.ageAtCertMin} min after launch. The first verdict on this call lands ${esc(due ? inFuture(due) : "soon")}.`);
  }).join("") || `<div class="empty"><strong>No tags yet.</strong> The collector writes the first ones within minutes of starting.</div>`;
}
caseRow.querySelectorAll(".case").forEach((c, i) => {
  c.setAttribute("data-reveal", ""); c.style.setProperty("--i", i);
  const p = hang(c.querySelector(".case-tag"), { k: 0.012, c: 0.04, max: 12, breeze: 0.5, push: 1.4 });
  c.addEventListener("pointerenter", () => kick(p, (i % 2 ? -1 : 1) * 0.9));
});
reveal(caseRow);
// Drag the case row sideways with a mouse; momentum carries it.
if (FINE) {
  let down = false, sx = 0, sl = 0, vx = 0, lx = 0, moved = false, stop = null;
  caseRow.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") return; down = true; moved = false; sx = lx = e.clientX; sl = caseRow.scrollLeft; vx = 0; stop?.(); caseRow.classList.add("grab"); });
  addEventListener("pointermove", (e) => { if (!down) return; const dx = e.clientX - sx; if (Math.abs(dx) > 4) moved = true; caseRow.scrollLeft = sl - dx; vx = e.clientX - lx; lx = e.clientX; });
  addEventListener("pointerup", () => {
    if (!down) return; down = false; caseRow.classList.remove("grab");
    let v = -vx * 1.4;
    stop = loop((dt) => { caseRow.scrollLeft += v * dt; v *= Math.pow(0.92, dt); if (Math.abs(v) < 0.3) { stop(); stop = null; } });
  });
  caseRow.addEventListener("click", (e) => { if (moved) { e.preventDefault(); moved = false; } }, true);
  caseRow.addEventListener("dragstart", (e) => e.preventDefault());
}

/* ---------- Dashboard window: the real registry, live ---------- */

$("#win-count").textContent = tokens.length ? `${int(sb?.total ?? tokens.length)} tags` : "";
const rowOf = (t) => `<tr data-k="${esc(t.chain)}:${esc(t.address)}"><td>${t.logo ? `<img src="${esc(t.logo)}" alt="" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : ""}${esc(t.symbol)}</td><td>${chip(t.verdict)}</td><td class="num">${esc(t.ageAtCertMin)} min</td><td class="num">${esc(usd(t.liq0))}</td><td>${esc((t.reasons.find((r) => r.kind !== "info") ?? t.reasons[0])?.text ?? "").slice(0, 48)}</td><td class="oc">${t.latest ? chip(t.latest.status) : chip("PENDING", "Pending")}</td></tr>`;
const winTable = $("#win-table");
winTable.innerHTML = `<thead><tr><th>Token</th><th>Tag</th><th>Age</th><th>Liquidity</th><th>Top reason</th><th>Outcome</th></tr></thead><tbody>${tokens.slice(0, 10).map(rowOf).join("")}</tbody>`;
winTable.querySelectorAll("tbody tr").forEach((r, i) => r.style.setProperty("--i", i));
onView(win, () => win.classList.add("in"));
let lastSync = Date.now();
setInterval(() => { const s = Math.round((Date.now() - lastSync) / 1000); $("#win-ago").textContent = s < 5 ? "Live, just synced" : `Live, synced ${s}s ago`; }, 1000);

/* ---------- Three cards: a form that fills itself, receipts, a terminal ---------- */

const rlist = $("#rlist");
const rItem = (r) => `<div data-id="${esc(r.id)}"><code>${esc(r.endpoint.replace("/v1/dex/", ""))}</code><span class="faint">${esc(r.id)}</span></div>`;
rlist.innerHTML = (rcpts ?? []).slice(0, 4).map(rItem).join("");

const mf = $("#mf");
let mfVisible = false;
onView(mf, () => (mfVisible = true), { once: false, leave: () => (mfVisible = false) });
(async function formLoop() {
  const samples = tokens.filter((t) => t.address).slice(0, 12);
  if (!samples.length || REDUCED) return;
  const text = $("#mf-text"), field = $("#mf-field"), go = $("#mf-go"), goT = $("#mf-go-t"), res = $("#mf-result");
  for (let i = 0; ; i++) {
    while (!mfVisible || document.hidden) await sleep(400);
    const t = samples[i % samples.length];
    field.classList.add("focus");
    await type(text, `${t.address.slice(0, 26)}…`, { cps: 34 });
    await sleep(350);
    field.classList.remove("focus");
    go.classList.add("press");
    await sleep(160);
    go.classList.remove("press");
    go.classList.add("busy");
    goT.textContent = "Reading four sources";
    await sleep(1500);
    go.classList.remove("busy");
    goT.textContent = "Tag it";
    res.innerHTML = `${chip(t.verdict)}<b>${esc(t.symbol)}</b><span class="faint">${t.risk != null ? `risk ${esc(t.risk)} of 100` : ""}</span>`;
    res.classList.add("show");
    await sleep(2800);
    res.classList.remove("show");
    text.textContent = "Paste a token address";
    await sleep(900);
  }
})();

const term = $("#term");
let termVisible = false;
onView(term, () => (termVisible = true), { once: false, leave: () => (termVisible = false) });
(async function termLoop() {
  const t = tokens[0];
  if (!t || REDUCED) return;
  const look = await safe(api(`/api/lookup/${t.chain}/${t.address}`));
  const j = (o) => esc(JSON.stringify(o, null, 2)).replace(/&quot;([^&]+?)&quot;:/g, '<span class="k">"$1"</span>:').replace(/: &quot;(.*?)&quot;/g, ': <span class="s">"$1"</span>');
  const scripts = [
    { cmd: `curl /api/lookup/solana/${t.address.slice(0, 6)}…`, out: () => look ? j({ symbol: look.symbol, verdict: look.verdict, risk: look.risk, reasons: look.reasons.slice(0, 2), ageAtTagMin: look.ageAtTagMin }) : "" },
    { cmd: "curl /api/events?since=$(date -v-1H +%s000)", out: async () => { const e = await safe(api(`/api/events?since=${Date.now() - 3_600_000}`)); return e ? j({ tags: e.tags.length, grades: e.grades.length, latest: e.grades[0] ? `${e.grades[0].symbol} ${e.grades[0].status.toLowerCase()} at ${e.grades[0].label}` : null }) : ""; } },
    { cmd: "curl /api/scoreboard", out: () => sb && firstWithData ? j({ horizon: firstWithData.label, graded: firstWithData.graded, deadIfRed: rate(firstWithData.byVerdict.RED?.deathRate), deadIfGreen: rate(firstWithData.byVerdict.GREEN?.deathRate) }) : "" },
  ];
  for (let i = 0; ; i++) {
    while (!termVisible || document.hidden) await sleep(400);
    const s = scripts[i % scripts.length];
    term.innerHTML = `<span class="pr">$</span> <span class="cmd"></span><i class="caret"></i>`;
    await type(term.querySelector(".cmd"), s.cmd, { cps: 30 });
    await sleep(300);
    term.querySelector(".caret").remove();
    const out = await s.out();
    const lines = out.split("\n");
    term.insertAdjacentHTML("beforeend", `\n<span class="out"></span>`);
    const o = term.querySelector(".out");
    for (const l of lines) { o.insertAdjacentHTML("beforeend", `${l}\n`); await sleep(55); }
    await sleep(3800);
  }
})();

/* ---------- Scoreboard ---------- */

if (sb) {
  const h = firstWithData ?? sb.horizons[0];
  const lift = h.lift;
  const P = h.policy;
  const bar = (label, r, cls, note) => `<div class="pbar"><div class="pbar-l"><span>${label}</span><strong>${r == null ? "–" : `<span data-rate="${r}">0%</span> died`}</strong></div><div class="pbar-t"><i class="${cls}" style="--w:${r ?? 0}"></i></div><div class="faint small">${note}</div></div>`;
  $("#score-body").innerHTML = `<div class="score-panel"><h3>Still alive at each follow-up, by tag</h3>${survivalChart(sb.horizons, { height: 300 })}
      <p class="small faint" style="margin:6px 0 0">Bands are 95% ranges. Each point counts only tokens old enough to reach it, so later points fill in over the coming days.</p></div>
    <div class="score-panel"><h3>${P ? `If you had followed the tags, at ${esc(h.label)}` : "Tagged so far"}</h3>
      ${P ? `<div class="pbars">${bar("Bought everything", h.all.deathRate, "all", `${int(h.all.n)} tokens graded`)}${bar("Skipped every Red", P.skipRed.deathRate, "amber", `${rate(P.skipRed.deathsAvoided)} of the deaths avoided`)}${bar("Bought only Greens", P.onlyGreen.deathRate, "green", `${rate(P.onlyGreen.deathsAvoided)} of the deaths avoided, ${rate(P.onlyGreen.survivorsKept)} of survivors kept`)}</div>
        <p class="small muted" style="margin:18px 0 0">Red died ${lift != null ? `${lift.toFixed(1)}×` : "–"} as often as Green. Most new tokens die whatever their tag; the tag cuts how often you hold one.</p>`
      : `<div class="big-stat" data-big="${sb.total}">0</div><p class="small muted" style="margin:10px 0 14px">Red ${int(sb.births.RED ?? 0)}, Amber ${int(sb.births.AMBER ?? 0)}, Green ${int(sb.births.GREEN ?? 0)}. The first outcomes arrive at the 1-hour follow-up.</p>${overview ? `<div class="births-mini">${birthsChart(overview.births.slice(-12), { height: 120 })}</div>` : ""}`}
      <a class="btn" href="/app/scoreboard" style="margin-top:20px">Open the full scoreboard <span class="arr" data-arrow></span></a></div>`;
  document.querySelectorAll("#score-body [data-arrow]").forEach((e) => (e.innerHTML = ARROW));
  const body = $("#score-body");
  const svg = body.querySelector(".survival");
  svg?.querySelectorAll("path").forEach((p, i) => { const L = p.getTotalLength(); p.style.setProperty("--len", L); p.style.setProperty("--i", i); });
  svg?.querySelectorAll("circle").forEach((c, i) => c.style.setProperty("--i", i));
  body.querySelectorAll(".score-panel").forEach((p, i) => { p.setAttribute("data-reveal", ""); p.style.setProperty("--i", i); });
  reveal(body);
  onView(body, () => {
    body.classList.add("drawn");
    body.querySelectorAll("[data-rate]").forEach((e, i) => setTimeout(() => countUp(e, Number(e.dataset.rate) * 100, { dur: 1200, fmt: (x) => `${Math.round(x)}%` }), 300 + i * 160));
    body.querySelectorAll("[data-big]").forEach((e) => countUp(e, Number(e.dataset.big)));
  });
}

/* ---------- Autopsies: who pulled the pool ---------- */

(async () => {
  const box = $("#aut-body");
  const [st, list, wx, cmc] = await Promise.all([safe(api("/api/study")), safe(api("/api/autopsies?limit=24")), safe(api("/api/weather?hours=1")), safe(api("/api/sources"))]);
  if (cmc?.totals) { $("#cmc-calls").textContent = `${int(cmc.totals.calls)} calls and counting`; $("#cmc-n").textContent = String(cmc.entries.length); }
  if (!st || !st.autopsies) { box.innerHTML = `<div class="aut-panel"><p class="aut-lead">The first autopsies land after a token's 1-hour check.</p><a class="btn" href="/app/autopsies">Open Autopsies</a></div>`; return; }
  const pm = st.pullMinutes ?? [], max = Math.max(60, ...pm), x = (m) => (Math.log1p(m) / Math.log1p(max)) * 100;
  const dots = pm.map((m, i) => `<i style="left:${x(m).toFixed(1)}%;--i:${i}" title="${esc(mins(m))} after launch"></i>`).join("");
  const med = st.medianMinutesToPull != null ? `<div class="med" style="left:${x(st.medianMinutesToPull).toFixed(1)}%"><span>median ${esc(mins(st.medianMinutesToPull))}</span></div>` : "";
  const lead = st.rugs ? `Of ${int(st.rugs)} rugs autopsied, the creator's own wallet pulled the pool in ${int(st.rugsByCreator)}.` : `${int(st.autopsies)} tokens autopsied so far.`;
  const w = wx?.latest;
  const row = (a) => `<li><a href="${certUrl(a)}">${a.logo ? `<img src="${esc(a.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : '<span class="lg"></span>'}<span><b>${esc(a.symbol)}</b><small>${esc(a.headline)}</small></span>${a.pull?.byCreator ? `<span class="usd">−${esc(usd(a.pull.usd))}</span>` : ""}</a></li>`;
  box.innerHTML = `<div class="aut-panel" data-reveal style="--i:0">
      <p class="aut-lead">${esc(lead)}</p>
      <div><div class="aut-dots">${med}${dots}</div><div class="aut-axis"><span>Launch</span><span>${esc(mins(max))} after</span></div></div>
      <div class="aut-stats"><div><b data-n="${st.medianMinutesToPull ?? 0}" data-f="min">${esc(mins(st.medianMinutesToPull ?? 0))}</b><span>median launch to pull</span></div><div><b data-n="${st.creatorPulledUsd}" data-f="usd">${esc(usd(st.creatorPulledUsd))}</b><span>pulled by creators</span></div><div><b data-n="${(st.taggedRedBeforePull ?? 0) * 100}" data-f="pct">${Math.round((st.taggedRedBeforePull ?? 0) * 100)}%</b><span>tagged Red before the pull</span></div></div>
      ${w ? `<a class="aut-mood ${esc(moodClass(w.fngLabel))}" href="/app/market"><strong style="color:var(--mood)">${int(w.fng)}</strong><span>CoinGecko Fear and Greed, ${esc(w.fngLabel.toLowerCase())}. Every tag is stamped with the mood it was made in.</span></a>` : ""}
      <div class="aut-links"><a class="btn" href="/app/autopsies">Open the creator study <span class="arr" data-arrow></span></a></div>
    </div>
    <div class="aut-panel" data-reveal style="--i:1"><ul class="aut-feed">${[...(list ?? [])].sort((a, b) => (b.pull?.byCreator ? 1 : 0) - (a.pull?.byCreator ? 1 : 0)).slice(0, 5).map(row).join("")}</ul></div>`;
  box.querySelectorAll("[data-arrow]").forEach((e) => (e.innerHTML = ARROW));
  reveal(box);
  onView(box, () => {
    box.classList.add("in");
    const f = { min: (v) => mins(v), usd: (v) => usd(v), pct: (v) => `${Math.round(v)}%` };
    box.querySelectorAll("[data-n]").forEach((e, i) => setTimeout(() => countUp(e, Number(e.dataset.n), { dur: 1300, fmt: f[e.dataset.f] }), 200 + i * 150));
  });
})();

/* ---------- Honesty: a real receipt, printed ---------- */

const rv = $("#receipt-vis");
function printReceipt(r0, again = false) {
  if (!r0) { rv.innerHTML = ""; return; }
  rv.innerHTML = `<div class="paper${again ? " reprint" : ""}"><div class="t">Receipt</div>
    <div class="r"><span>endpoint</span><span>${esc(r0.method)} ${esc(r0.endpoint.replace("/v1/dex/", "dex/"))}</span></div>
    <div class="r"><span>http</span><span>${esc(r0.http)}</span></div>
    <div class="r"><span>error_code</span><span>${esc(r0.error_code)}</span></div>
    <div class="r"><span>credits</span><span>${esc(r0.credits)}</span></div>
    <div class="r"><span>bytes</span><span>${int(r0.bytes)}</span></div>
    <div class="r"><span>fetched</span><span data-ago="${r0.at}">${esc(ago(r0.at))}</span></div>
    <div class="hash">sha256 ${esc(r0.id)}…</div></div>`;
}
printReceipt((rcpts ?? []).find((r) => r.endpoint.includes("holders")) ?? (rcpts ?? [])[0]);
onView(rv, () => rv.classList.add("in"));
tilt(rv, { max: 6 });

/* ---------- Final CTA: real tags hanging in the air ---------- */

const pos = [[4, 8, -10], [82, 6, 9], [0, 58, 7], [86, 54, -8], [16, 30, 4], [72, 30, -5]];
const floaters = $("#floaters");
floaters.innerHTML = tokens.slice(0, 6).map((t, i) => `<div class="fl" style="left:${pos[i][0]}%;top:${pos[i][1]}%;--r:${pos[i][2]}deg;--z:${[0.6, 1, 0.8, 0.5, 1.2, 0.7][i]};--d:${(6 + i * 0.7).toFixed(1)}s">${tag(t, { mini: true, link: false, reasons: [] })}</div>`).join("");
floaters.querySelectorAll(".tag-wrap").forEach((w) => hang(w, { k: 0.01, c: 0.03, max: 10, breeze: 1.4 }));
const fin = $(".final");
if (FINE && !REDUCED) {
  let tx = 0, ty = 0, x = 0, y = 0, stop = null;
  fin.addEventListener("pointermove", (e) => {
    const r = fin.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5;
    stop ??= loop((dt) => { x += (tx - x) * 0.06 * dt; y += (ty - y) * 0.06 * dt; fin.style.setProperty("--fx", x.toFixed(4)); fin.style.setProperty("--fy", y.toFixed(4)); if (Math.abs(tx - x) < 0.001 && Math.abs(ty - y) < 0.001) { stop(); stop = null; } });
  });
}
onView(fin, () => fin.classList.add("in"));

/* ================= Live: poll for new tags and grades ================= */

const winBody = winTable.querySelector("tbody");
function onNewTag(t) {
  tagged24 = (tagged24 ?? 0) + 1;
  $("#mnav-live").textContent = `${int(tagged24)} tagged today`;
  tickQueue.unshift(tagMsg(t));
  if (scrollY < innerHeight) showTick(tagMsg(t), true);
  hangIn(slotOf[t.verdict], t, { fresh: scrollY < innerHeight });
  const r = html(`<table><tbody>${rowOf(t)}</tbody></table>`).querySelector("tr");
  r.classList.add("new");
  winBody.prepend(r);
  winBody.querySelectorAll("tr")[10]?.remove();
  const e = evItem({ ...t }, `${chip(t.verdict)}<span class="what">${esc(t.ageAtCertMin ?? "?")} min after launch</span>`);
  if (linesVisible) swapChip(e, true); else evQueue.unshift(e);
}
function onGrade(g) {
  tickQueue.unshift(gradeMsg(g));
  if (tickQueue.length > 30) tickQueue.length = 30;
  if (scrollY < innerHeight) showTick(gradeMsg(g), true);
  const cell = winBody.querySelector(`tr[data-k="${CSS.escape(`${g.chain}:${g.address}`)}"] .oc`);
  if (cell) { cell.innerHTML = chip(g.status); cell.classList.remove("flash"); void cell.offsetWidth; cell.classList.add("flash"); }
  const e = evItem(g, `${chip(g.status, `${OUTCOME[g.status]} by ${g.label}`)}<span class="what">tagged ${esc(WORD[g.verdict])}${g.priceMove != null ? `, ${esc(pct(g.priceMove))}` : ""}</span>`);
  if (linesVisible) swapChip(e, true); else evQueue.unshift(e);
}
async function poll() {
  if (document.hidden) return;
  const [ev, rc] = await Promise.all([safe(api(`/api/events?since=${cursor}`)), safe(api("/api/receipts?limit=4"))]);
  if (ev) {
    cursor = ev.now;
    lastSync = Date.now();
    ev.tags.slice().reverse().forEach((t, i) => setTimeout(() => onNewTag(t), i * 900));
    ev.grades.slice(0, 6).reverse().forEach((g, i) => setTimeout(() => onGrade(g), (ev.tags.length + i) * 900));
  }
  if (rc?.length) {
    const have = new Set([...rlist.children].map((d) => d.dataset.id));
    const fresh = rc.filter((r) => !have.has(r.id)).reverse();
    fresh.forEach((r) => { const el = html(rItem(r)); el.classList.add("new"); rlist.prepend(el); });
    while (rlist.children.length > 4) rlist.lastElementChild.remove();
    if (fresh.length) printReceipt(rc[0], true);
  }
}
setInterval(poll, 15_000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
