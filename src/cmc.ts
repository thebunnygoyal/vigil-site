// Thin CoinMarketCap Pro API client. Every call returns a receipt: the
// endpoint, params, HTTP status, CMC error_code, credits charged and a hash
// of the raw body, so any number shown in the UI can be traced to the exact
// response it came from. The key travels only in the request header.

import { createHash } from "node:crypto";

export const BASE = "https://pro-api.coinmarketcap.com";

export interface Receipt {
  id: string; // first 12 hex chars of sha256(request line + raw body)
  method: "GET" | "POST";
  endpoint: string;
  params: Record<string, unknown>;
  http: number;
  errorCode: string;
  errorMessage: string;
  credits: number;
  at: number; // epoch ms
  body: string; // raw response body
}

export class CmcError extends Error {
  receipt: Receipt;
  constructor(r: Receipt) {
    super(`${r.method} ${r.endpoint} -> HTTP ${r.http}, error_code ${r.errorCode}: ${r.errorMessage}`);
    this.receipt = r;
  }
  get planLocked() {
    return this.receipt.errorCode === "1006";
  }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<{ status: number; text(): Promise<string> }>;

export interface ClientOptions {
  key?: string;
  fetch?: FetchLike;
  minGapMs?: number; // spacing between calls; Basic allows 50/min
  onReceipt?: (r: Receipt) => void;
  sleep?: (ms: number) => Promise<void>;
}

export function hashBody(body: string) {
  return createHash("sha256").update(body).digest("hex").slice(0, 12);
}

export class Cmc {
  private key: string;
  private fetch: FetchLike;
  private minGapMs: number;
  private last = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private onReceipt?: (r: Receipt) => void;
  private sleep: (ms: number) => Promise<void>;
  creditsSpent = 0;

  constructor(opts: ClientOptions = {}) {
    const key = opts.key ?? process.env.CMC_API_KEY ?? "";
    if (!key && !opts.fetch) throw new Error("CMC_API_KEY is not set. Put it in .env (see .env.example).");
    this.key = key;
    this.fetch = opts.fetch ?? ((u, i) => fetch(u, i));
    this.minGapMs = opts.minGapMs ?? 1300;
    this.onReceipt = opts.onReceipt;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  get<T = any>(endpoint: string, params: Record<string, string | number | boolean | undefined> = {}) {
    return this.call<T>("GET", endpoint, params);
  }

  post<T = any>(endpoint: string, body: Record<string, unknown>) {
    return this.call<T>("POST", endpoint, body);
  }

  // Calls run one at a time with a minimum gap, so the collector and the
  // web checker can share one key without tripping the per-minute limit.
  private call<T>(method: "GET" | "POST", endpoint: string, params: Record<string, unknown>) {
    const run = this.queue.then(() => this.send<T>(method, endpoint, params));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async send<T>(method: "GET" | "POST", endpoint: string, params: Record<string, unknown>, attempt = 0): Promise<{ data: T; receipt: Receipt }> {
    const wait = this.last + this.minGapMs - Date.now();
    if (wait > 0) await this.sleep(wait);
    this.last = Date.now();

    let url = BASE + endpoint;
    const headers: Record<string, string> = { Accept: "application/json", "X-CMC_PRO_API_KEY": this.key };
    let body: string | undefined;
    if (method === "GET") {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
      if ([...q].length) url += "?" + q.toString();
    } else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(params);
    }

    const res = await this.fetch(url, { method, headers, body });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* CloudFront HTML error pages are not JSON */
    }
    const st = json?.status ?? {};
    const receipt: Receipt = {
      id: hashBody(`${method} ${endpoint} ${JSON.stringify(params)}\n${text}`),
      method,
      endpoint,
      params,
      http: res.status,
      errorCode: String(st.error_code ?? (json ? "0" : res.status)),
      errorMessage: st.error_message ?? (json ? "" : text.slice(0, 120).replace(/\s+/g, " ")),
      credits: Number(st.credit_count ?? 0),
      at: Date.now(),
      body: text,
    };
    this.creditsSpent += receipt.credits;
    this.onReceipt?.(receipt);

    const rateLimited = res.status === 429 || receipt.errorCode === "1008";
    if (rateLimited && attempt < 3) {
      await this.sleep(15_000 * (attempt + 1));
      return this.send<T>(method, endpoint, params, attempt + 1);
    }
    const ok = res.status === 200 && (receipt.errorCode === "0" || receipt.errorCode === "");
    if (!ok) throw new CmcError(receipt);
    return { data: json.data as T, receipt };
  }
}
