// Vercel function: forwards /api/* to the Vigil server that runs next to the
// collector (ORIGIN_URL, e.g. a Railway service). The pages are static and
// served by Vercel; only the data comes from the origin.

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  const origin = process.env.ORIGIN_URL;
  if (!origin) return res.status(503).json({ error: "ORIGIN_URL is not set on this deployment" });
  const clientIp = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
  let body;
  if (req.method === "POST") body = typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {});
  try {
    // vercel.json rewrites /api/:path* to /api/proxy?__p=:path*, keeping the query string.
    const incoming = new URL(req.url, "http://x");
    const path = incoming.searchParams.get("__p") ?? "";
    incoming.searchParams.delete("__p");
    if (!/^[a-z0-9/_.-]*$/i.test(path)) return res.status(400).json({ error: "bad path" });
    const target = new URL(`/api/${path}${incoming.search}`, origin);
    const r = await fetch(target, {
      method: req.method,
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": clientIp,
        "user-agent": "vigil-vercel-proxy",
      },
      body,
      signal: AbortSignal.timeout(28_000),
    });
    const text = await r.text();
    res.status(r.status);
    res.setHeader("content-type", r.headers.get("content-type") ?? "application/json");
    for (const h of ["content-disposition", "access-control-allow-origin", "x-content-type-options"]) if (r.headers.get(h)) res.setHeader(h, r.headers.get(h));
    res.setHeader("cache-control", r.ok && req.method === "GET" ? "public, s-maxage=15, stale-while-revalidate=60" : "no-store");
    res.send(text);
  } catch (e) {
    res.status(502).json({ error: "The Vigil collector is offline right now. Its data will be back when it reconnects." });
  }
}
