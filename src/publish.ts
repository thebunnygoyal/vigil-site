// Ways out of Vigil for other tools: an SVG badge, an Atom feed and a CSV
// export. Pure functions over stored rows, so they are tested without a server.
// Every string here comes from the open internet (token names), so each one is
// escaped for its format, and CSV cells are guarded against formula injection.

export const SITE = (process.env.PUBLIC_URL ?? "http://localhost:8787").replace(/\/$/, "");

export interface TagRow {
  chain: string;
  address: string;
  symbol: string | null;
  name: string | null;
  verdict: string;
  risk: number | null;
  reasons: { id: string; kind: string; text: string }[];
  bornAt: number | null;
  certAt: number;
  ageAtCertMin: number | null;
  price0: number | null;
  liq0: number | null;
  mcap0: number | null;
  rulesVersion?: string | null;
  checks?: { label: string; status: string; price: number | null; liq: number | null; at: number }[];
}

export const certLink = (t: { chain: string; address: string }) => `${SITE}/t/${encodeURIComponent(t.chain)}/${encodeURIComponent(t.address)}`;

const xml = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const WORD: Record<string, string> = { RED: "Red", AMBER: "Amber", GREEN: "Green" };
const COLOR: Record<string, string> = { RED: "#ea3943", AMBER: "#f5a623", GREEN: "#16c784" };
const OUT: Record<string, string> = { DIED: "Died", RUGGED: "Rugged", VANISHED: "Vanished", ALIVE: "Alive" };
const mainReason = (t: TagRow) => (t.reasons.find((r) => r.kind === "hard" || r.kind === "risk") ?? t.reasons.find((r) => r.kind !== "info"))?.text ?? "";

function pctMove(p0: number | null, p: number | null) {
  if (!p0 || p == null) return "";
  const m = (p / p0 - 1) * 100;
  return `${m > 0 ? "+" : m < 0 ? "−" : ""}${Math.abs(m).toFixed(0)}%`;
}

// The line under the symbol: the latest outcome if graded, otherwise how young it was.
export function badgeLine(t: TagRow) {
  const last = (t.checks ?? []).slice().sort((a, b) => a.at - b.at).pop();
  if (last) {
    const move = pctMove(t.price0, last.price);
    return `${OUT[last.status] ?? last.status} at ${last.label}${move ? `, ${move}` : ""}`;
  }
  if (t.ageAtCertMin == null) return "Tagged on request";
  return `Tagged ${t.ageAtCertMin < 1 ? "under a minute" : t.ageAtCertMin < 90 ? `${t.ageAtCertMin} min` : `${Math.round(t.ageAtCertMin / 60)} h`} after launch`;
}

// A 320×56 ticket: the verdict band with its punched hole, then the token and its fate.
export function badgeSvg(t: TagRow | null) {
  const W = 320, H = 64, band = 96;
  const color = t ? COLOR[t.verdict] ?? "#8a94a6" : "#8a94a6";
  const word = t ? WORD[t.verdict] ?? t.verdict : "Untagged";
  const risk = t?.risk != null ? `risk ${t.risk} of 100` : "";
  const sym = t ? clip(t.symbol || "?", 16) : "Not tagged";
  const line = t ? clip(badgeLine(t), 34) : "Vigil has not seen this token";
  const label = t ? `${word} tag for ${t.symbol}: ${line}` : "Vigil has not tagged this token";
  const ink = t?.verdict === "AMBER" ? "#0d1421" : "#ffffff";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${xml(label)}">
<title>${xml(label)}</title>
<defs><mask id="h"><rect width="${W}" height="${H}" rx="8" fill="#fff"/><circle cx="14" cy="${H / 2}" r="4.5" fill="#000"/></mask></defs>
<g mask="url(#h)" font-family="Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">
<rect width="${W}" height="${H}" fill="#ffffff"/>
<rect width="${band}" height="${H}" fill="${color}"/>
<text x="28" y="27" font-size="16" font-weight="700" fill="${ink}" letter-spacing="-0.2">${xml(word)}</text>
<text x="28" y="43" font-size="10.5" fill="${ink}" fill-opacity="0.85">${xml(risk)}</text>
<text x="${band + 14}" y="25" font-size="15" font-weight="600" fill="#0d1421">${xml(sym)}</text>
<text x="${band + 14}" y="43" font-size="11.5" fill="#58667e">${xml(line)}</text>
<text x="${W - 12}" y="18" font-size="9.5" text-anchor="end" fill="#8a94a6">Vigil</text>
<text x="${band + 14}" y="${H - 7}" font-size="9" fill="#8a94a6">Data by Coingecko API</text>
</g>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="7.5" fill="none" stroke="#0d1421" stroke-opacity="0.12"/>
</svg>`;
}

export function atomFeed(rows: TagRow[], updated = Date.now()) {
  const entry = (t: TagRow) => {
    const link = certLink(t);
    const title = `${WORD[t.verdict] ?? t.verdict}: ${t.symbol ?? "?"}${t.risk != null ? `, risk ${t.risk}` : ""}`;
    const reasons = t.reasons.filter((r) => r.kind !== "ok").slice(0, 5).map((r) => `<li>${xml(r.text)}</li>`).join("");
    const html = `<p>${xml(t.name ?? "")} on ${xml(t.chain)}, ${xml(badgeLine(t).toLowerCase())}.</p><ul>${reasons}</ul><p><a href="${xml(link)}">Open the certificate and its receipts</a></p>`;
    return `<entry><id>tag:vigil,2026:${xml(t.chain)}/${xml(t.address)}</id><title>${xml(title)}</title><link href="${xml(link)}"/><updated>${new Date(t.certAt).toISOString()}</updated><category term="${xml(t.verdict)}"/><summary>${xml(mainReason(t))}</summary><content type="html">${xml(html)}</content></entry>`;
  };
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><id>${xml(SITE)}/</id><title>Vigil: new token tags</title><subtitle>Red, Amber or Green for new DEX tokens in their first hours, from CoinGecko data. Data by Coingecko API.</subtitle><link href="${xml(SITE)}/"/><link rel="self" href="${xml(SITE)}/api/feed.atom"/><updated>${new Date(updated).toISOString()}</updated><author><name>Vigil</name></author>
${rows.map(entry).join("\n")}
</feed>`;
}

// A CSV cell: quoted, and never starting with a character a spreadsheet would execute.
export function cell(v: unknown) {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const HZ = ["1h", "6h", "24h", "72h"];
export function exportCsv(rows: TagRow[]) {
  const head = ["chain", "address", "symbol", "name", "verdict", "risk", "rules_version", "born_at", "tagged_at", "age_at_tag_min", "price_at_tag", "liquidity_at_tag", "mcap_at_tag", "main_reason", ...HZ.flatMap((h) => [`status_${h}`, `price_${h}`, `liquidity_${h}`]), "certificate"];
  const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : "");
  const lines = rows.map((t) => {
    const c = Object.fromEntries((t.checks ?? []).map((x) => [x.label, x]));
    return [t.chain, t.address, t.symbol, t.name, t.verdict, t.risk, t.rulesVersion ?? "", iso(t.bornAt), iso(t.certAt), t.ageAtCertMin, t.price0, t.liq0, t.mcap0, mainReason(t), ...HZ.flatMap((h) => [c[h]?.status, c[h]?.price, c[h]?.liq]), certLink(t)].map(cell).join(",");
  });
  return [head.join(","), ...lines, "# Data by Coingecko API"].join("\r\n") + "\r\n";
}
