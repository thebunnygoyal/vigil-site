> **Note, 16 December 2026.** This is the original plan, written for an earlier hackathon (DoraHacks, CoinMarketCap API). The build shipped on CoinGecko's onchain API for the Long Tail hackathon. The README describes what exists today; treat this file as history.

# Vigil — every new token gets a birth certificate, and we prove our calls

> Every token born on a DEX gets a verdict in its first hour: can the dev mint more, can they pull the liquidity, who holds it, how deep is the pool. Then we keep watching. The public scoreboard shows how many of our calls came true.

Hackathon: Build with CoinGecko: API Hackathon, Round 2 (DoraHacks). Deadline **Wed 9 Dec 2026, 23:59 UTC**.
Track: **Markets and Trading Tools** (fallback: AI Agents and Automation).

## Why this one (what the research showed)

**What the judges reward.** Round 1's top 3 and top 30 share one pattern: take an ambiguous alarm, give a plain verdict, and show the API rows that prove it.
- 1st: Investor Intel (RWA plus issuer, filings and liquidity, with a receipt for every number)
- 2nd: Forwarding Address (follows the wallet behind an LP removal and says whether the money left or only moved)
- 3rd: Parity Radar (RWA wrapper spreads)
- Top 30 also includes Litmus (grades agents against known right answers), Receipts, Second Opinion and Backed.

**What is already taken in Round 2.** I read all 85 builds:
- About 15 MCP servers and market-brief agents
- About 15 RWA builds (spreads, oracle gaps, wrappers, issuer outage). Off-Hours Ledger already covers the weekend gap on tokenized stocks very thoroughly.
- Screeners, regime detectors, liquidation autopsy, meme-loss autopsy (after the fact), call checkers, and a "Scam Coin Detector" (a static check on listed coins)

**What nobody uses.** The DEX side of the API:
- `/v1/dex/new/list`, `/v1/dex/security/detail` and `/v1/dex/token-liquidity/query` (liquidity over time)
- Holder analytics
- The WebSocket on-chain channels (`onchain@liquidity_event`, `onchain@transaction`)

**What no build has.** A risk call that is made *before* the outcome and then graded publicly afterwards. That is the Litmus and Receipts pattern, which judges ranked highly, applied to the riskiest thing a real person does in crypto: buying a token that is a few hours old.

## How it scores against the criteria

| Criterion | Pts | How Vigil wins it |
|---|---|---|
| Does it work | 30 | Collector running live from day 1, live site, every number has a receipt, tests replay real CoinGecko error bodies |
| Useful to a real trader | 25 | Paste a contract and get a verdict in seconds. Live "liquidity pulled" alerts. The scoreboard shows the verdicts can be trusted. |
| Interesting use of API | 20 | DEX new list, security, pools, liquidity history, holders, transactions, DEX OHLCV, WebSocket on-chain streams. Almost nobody else touches these. |
| Code and docs | 15 | Typed TS, tests with no key and no network, README with the endpoint table and a credit budget, API feedback with repro scripts |
| Presentation | 10 | A punchy demo video. The hook is a real token we flagged RED that rugged on camera. |

## Product

1. **Birth Collector** (every 5 min). Polls `/v1/dex/new/list` on Solana, BSC, Base and Ethereum. For each newborn token it snapshots:
   - `security/detail`: mintable, owner, honeypot, tax and similar flags
   - `token`: holders and top-10 share
   - `token/pools`: pool depth and age
   Each raw response is hashed and stored as a receipt.
2. **Verdict engine.** Transparent rules, no black box: RED, AMBER or GREEN, with each reason citing the CoinGecko field and value behind it.
3. **Follow-up grader.** At +1h, +6h, +24h and +72h it checks `token-liquidity/query`, `token/price` and pools, then labels the outcome:
   - RUGGED: liquidity down 90% or more
   - DIED: price down 90% or more
   - ALIVE
4. **Scoreboard.** Precision and recall of RED calls, a calibration chart, and "N tokens born today, X already rugged, we flagged Y of them in their first hour."
5. **Live wire.** A WebSocket `onchain@liquidity_event` subscription on tracked tokens raises an instant "LIQUIDITY PULLED" alert, shown on the site and sent to a Telegram bot.
6. **Check any address.** The same certificate, on demand, for any contract.
7. **Agent surface.** An MCP tool `birth_certificate(chain, address)` plus a CoinGecko-style skill, so any agent can run the pre-trade check.
8. **Backfill.** `token-liquidity/query` history lets us grade tokens born in the last 1–2 weeks, so the scoreboard has a large sample on day 1. These are labelled "backfilled" (rules applied to static contract flags) and kept separate from "called live".

## Stack

- Node and TypeScript
- SQLite for storage
- A collector worker plus a cron, hosted on Railway, Fly or a local machine
- Next.js or a static site on Vercel for the UI
- The `@coinmarketcap/sdk` where it helps
- Key only in `.env`, never committed

## 3-day plan

- **Sun 6 Dec:** get the key working; confirm DEX endpoint access on Startup and the credit costs; start the collector immediately (every hour of live data counts); verdict rules
- **Mon 7 Dec:** follow-up grader, backfill, scoreboard, address checker, UI
- **Tue 8 Dec:** WebSocket live wire, Telegram alert, MCP tool, tests, README, API feedback notes
- **Wed 9 Dec:** demo video, X post with #BuildwithCMC, DoraHacks submission (well before 23:59 UTC)

## Risks

- **DEX endpoints may be refused on the Startup tier (error 1006).** Verify in the first hour. Fallback: run the same "verdict then graded" concept on CEX new listings (`/v1/cryptocurrency/listings/new`, every 15s) plus derivatives.
- **Credit budget.** Startup gives 450k a month. Thousands of births a day times 3–4 calls needs filtering, e.g. pools with at least $5k liquidity.
- **Rules can't see social or deployer history.** We say so plainly in the README, as part of the honest-limits section judges liked.
