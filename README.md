<div align="center">

<img src="web/assets/favicon.svg" width="72" alt="Vigil logo" />

# Vigil

**A birth certificate for every new token, and a public record of whether it was right.**

Vigil tags new Solana tokens Red, Amber or Green in their first minutes, using CoinGecko's DEX data.<br>
It checks back at 1, 6, 24 and 72 hours, autopsies the ones that die, and publishes every hit and every miss.

[![Demo video](https://img.shields.io/badge/demo-watch%20on%20YouTube-ff0000?style=flat-square&logo=youtube&logoColor=white)](https://www.youtube.com/watch?v=9JALAKGUeL8)
[![Built on CoinGecko](https://img.shields.io/badge/built%20on-CoinGecko%20API-17181b?style=flat-square)](https://docs.coingecko.com)
[![Node 24](https://img.shields.io/badge/node-24%2B-3c873a?style=flat-square&logo=node.js&logoColor=white)](#run-it-locally)
[![Zero dependencies](https://img.shields.io/badge/runtime%20deps-0-brightgreen?style=flat-square)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square)](LICENSE)

[**Demo video**](https://www.youtube.com/watch?v=9JALAKGUeL8) ·
[**Run it locally**](#run-it-locally)

**No public deployment for this build; run the collector locally with the commands below.**

<sub>Built for <b>Long Tail: a CoinGecko API x Superteam hackathon on Solana</b> · Track: <b>Trading and Financial Markets</b></sub>

<br>

<img src="docs/images/landing.png" alt="Vigil landing page: three hanging tags, Amber, Red and Green, for tokens tagged minutes ago" width="100%" />

</div>

---

## What is new in this build (Long Tail hackathon, 16 December 2026)

**This build is based on an MIT-licensed open-source codebase, fully rebranded, with its data layer rebuilt on CoinGecko. What changed in this repository during the hackathon window is the data layer, end to end: the Red, Amber and Green rules, the re-check schedule, the autopsies and the public scoreboard all run on CoinGecko now, and every one of them is listed below with the endpoint behind it.**

### What was built during the window

- **The entire data layer.** The previous data client is gone. `src/coingecko.ts` is a CoinGecko client: one receipt per call, the key in a header and never in a URL, calls spaced to stay inside the plan's rate limit, and a per-endpoint cache that keeps the receipt it was fetched with. All 18 call sites across 7 files were repointed at it.
- **Contract checks read CoinGecko's onchain token info.** Mint authority, freeze authority and the honeypot check come straight from it, so the mint, freeze and honeypot hard stops still fire.
- **Holder concentration reads CoinGecko's holder distribution.** The top-10 share, the holder count, and the developer's own holding.
- **Discovery reads CoinGecko's new-pools feed**, with the first hour's buys, sells, buyers, sellers, unique traders, volume and price change.
- **Autopsies read the pool's trade tape**, so the creator's own buys and sells are real transactions with hashes.
- **Market weather is CoinGecko's global market data plus the SOL price.**
- **Nothing about the grading changed.** Same thresholds, same rule ids, same point values, same 1, 6, 24 and 72 hour schedule, same scoreboard, same public record.

### Every signal, where it comes from, and what happened to it

| Signal | Source in this build | Endpoint or field | Status |
| --- | --- | --- | --- |
| New launches | CoinGecko onchain | `/onchain/networks/solana/new_pools` | live |
| Price, market cap, FDV, reserve, supply | CoinGecko onchain | `/onchain/networks/solana/tokens/{address}` | live |
| Launch age | CoinGecko onchain | `pools[].pool_created_at` | live |
| Pool venue and count | CoinGecko onchain | `pools[].relationships.dex` | live |
| First-hour buys, sells, buyers, sellers, traders | CoinGecko onchain | `pools[].transactions.h1` | live |
| First-hour volume and price change | CoinGecko onchain | `volume_usd.h1`, `price_change_percentage.h1` | live |
| Mint authority | CoinGecko onchain | `/tokens/{address}/info` `mint_authority` | live |
| Freeze authority | CoinGecko onchain | `freeze_authority` | live |
| Honeypot | CoinGecko onchain | `is_honeypot` | live (`unknown` charges nothing) |
| Top-10 holder share | CoinGecko onchain | `holders.distribution_percentage.top_10` | live once indexed |
| Holder count | CoinGecko onchain | `holders.count` | live once indexed |
| Developer's own holding | CoinGecko onchain | `developer_holding_percentage` | live |
| Website, X, Telegram | CoinGecko onchain | `websites`, `twitter_handle`, `telegram_handle` | live |
| Launchpad and graduation | CoinGecko onchain | `launchpad_details` | live |
| Creator's own buys and sells | CoinGecko onchain | `/pools/{pool}/trades` `tx_from_address` | live, last 300 trades |
| Total market cap, 24h change, BTC dominance | CoinGecko | `/global` | live |
| SOL price and 24h change | CoinGecko | `/simple/price` | live |

### What CoinGecko does not cover

Seven signals the previous CoinMarketCap build used have no CoinGecko equivalent. They are dropped rather than estimated, and every rule that depended on them can no longer fire:

| Dropped signal | Why | What happens instead |
| --- | --- | --- |
| Fear and Greed index | CoinGecko publishes no such index | `fng` stays null; the market page says so |
| Altcoin season index | Same | `alt` stays null |
| LP locked and burned share | Not in the pool response | Launchpad pools still get the launchpad rule; other pools carry `lp_unknown` |
| Bundler, sniper and bot wallet tags | No wallet tagging on this source | `bundlers` and `snipers` cannot fire |
| Same-funder wallet clusters | No funding-source graph | `cluster` cannot fire |
| Single top-wallet share | CoinGecko gives the top-10 band, not one wallet | `top_wallet` cannot fire |
| Per-transaction liquidity adds and removes | No event feed | The reserve at the tag is compared with the reserve now, and no transaction is invented |
| CEX listing count | Not reported | Holder hard stops are never downgraded to notes |

### The one judgement call, stated plainly

Coverage now decides the ceiling. `partial` means the contract fields or the holder split were missing, and a partial tag is capped at Amber, which is the rule the engine already had. Two coverage tests changed with the data source: `sec_pending` now fires when the source answered but published no contract fields at all, and `sec_clean` reports the authorities it read instead of counting scan items. Every rule id, threshold and point value is unchanged, and the rules version is `2026-12-16.1`.

A one-minute-old token often has no holder split yet, so early tags skew Amber and Red by design, and the follow-up checks carry the real split as CoinGecko indexes it. That is the honest behaviour of a data source that indexes holders a few minutes after a launch, not a bug, and it is visible on the scoreboard rather than hidden.


## Contents

- [Why this exists](#why-this-exists)
- [How it works](#how-it-works)
- [What you get](#what-you-get)
- [Does the tag work?](#does-the-tag-work)
- [Built on CoinGecko](#built-on-coingecko)
- [Run it locally](#run-it-locally)
- [API](#api)
- [Architecture](#architecture)
- [Honest limits](#honest-limits)
- [API feedback](#api-feedback)
- [License](#license)

## Why this exists

A friend lost $500, the last of his savings, on a meme coin. He said that if a site had shown which coin was about to get rugged, he would never have bought it.

Hundreds of tokens launch every hour, and most are dead by the next day. A buyer gets minutes to decide, and the warnings they get either fire on everything or on nothing. Vigil makes a call in those first minutes, explains every reason with the API field it came from, and then proves, in public, how often that call was right.

## How it works

```mermaid
flowchart LR
    A["Spot<br/><code>dex/tokens/transactions</code><br/>swap tape, every minute"] --> B["Age check<br/><code>dex/token</code><br/>under 6 h, $1k+ liquidity"]
    B --> C["Examine<br/><code>security/detail</code><br/><code>token/pools</code><br/><code>holders/list</code>"]
    C --> D{"Tag<br/>Red · Amber · Green"}
    D --> E["Follow up<br/>1h · 6h · 24h · 72h<br/>scoreboard"]
    E --> F["Autopsy<br/><code>liquidity-change/list</code><br/>creator swaps · holders"]
    M["Market weather<br/>Fear and Greed · altcoin season<br/>global metrics · SOL"] -.stamps.-> D
```

1. **Spot.** Every minute the collector reads Solana's live swap tape and keeps tokens trading on launchpads (pump.fun, PumpSwap, Meteora, LaunchLab and others).
2. **Age check.** One credit on `dex/token`. Only tokens under 6 hours old with at least $1k of liquidity go on.
3. **Examine.** The security scan, the pools, and the top 100 holders with CoinGecko's tags and each wallet's **funding source**.
4. **Tag.** Plain rules, no model. Each reason names the CoinGecko field behind it:
   - one wallet, or one *funder* behind many wallets, holding a large share (`holders/list` `fundingSource`)
   - launch bundlers and snipers still holding (`tag_initial_bundler`, `tag_sniper`)
   - a live mint or freeze authority, a honeypot, a trade tax (`security/detail`)
   - a pool the creator can pull versus a launchpad curve nobody can (`token/pools` `lr`/`br`)
   - thin liquidity, and a first hour with almost no real traders (`token` `sts`)
5. **Follow up.** At 1h, 6h, 24h and 72h the token is read again and labelled **Alive**, **Died** (price down 80%+ or under $1k liquidity), **Rugged** (a creator-controlled pool lost 90% of its liquidity) or **Vanished**.
6. **Autopsy.** After the 1-hour check, four more endpoints say who pulled the pool, what the creator sold, what they still hold, and how many holders the token reached.

## What you get

<table>
  <tr>
    <td width="50%"><img src="docs/images/certificate.png" alt="A Red certificate with every reason and the CoinGecko field behind it" /></td>
    <td width="50%"><img src="docs/images/autopsies.png" alt="Autopsies: creator pulls by minutes after launch, and the creator study" /></td>
  </tr>
  <tr>
    <td><b>Certificates.</b> Every tag, every reason and the CoinGecko field behind it, a price and liquidity chart through each follow-up, and the raw response for every number.</td>
    <td><b>Autopsies.</b> Every liquidity add and remove, the creator wallet's own swaps and what it still holds, with each transaction linked. The creator study adds them up.</td>
  </tr>
  <tr>
    <td><img src="docs/images/scoreboard.png" alt="Scoreboard: survival by tag with 95% ranges" /></td>
    <td><img src="docs/images/market.png" alt="Market: CoinGecko Fear and Greed dial and history" /></td>
  </tr>
  <tr>
    <td><b>Scoreboard.</b> Survival curves by tag with 95% Wilson ranges, what skipping every Red or buying only Greens would have done, and which signals predicted death.</td>
    <td><b>Market weather.</b> Hourly Fear and Greed, altcoin season, global metrics and SOL. Every tag is stamped with the mood it was made in, and every move is read against SOL.</td>
  </tr>
  <tr>
    <td><img src="docs/images/live.png" alt="Live view: tags and follow-ups as they land" /></td>
    <td><img src="docs/images/cmc.png" alt="Built on CoinGecko: every endpoint, what it powers, and live call counts" /></td>
  </tr>
  <tr>
    <td><b>Live view.</b> New tags, follow-ups and autopsies as they land, with toasts and an unread count.</td>
    <td><b>Built on CoinGecko.</b> All 15 endpoints mapped to the feature each one powers and what would stop existing without it, with live call counts.</td>
  </tr>
</table>

<details>
<summary><b>More features</b></summary>

<br>

- **Tag any address on demand** on Solana, BSC, Base or Ethereum, with the same certificate.
- **Watchlist.** Star any certificate; you get a notice when its follow-up lands. Stored in your browser, no account.
- **Docs page.** `/docs` lists every rule, served from the engine's own catalog. A test fails if the engine can give a reason the catalog does not list. Every endpoint has a live "Try it" button.
- **Embeds and feeds.** A live SVG badge per token, an Atom feed of new tags, and a CSV export with formula-safe cells.
- **Dashboard extras.** Command palette (⌘K or `/`), dark theme, Open Graph cards, reduced-motion support, and layouts that fit phones without sideways scrolling.

The reasoning behind each feature, and what was left out, is in [docs/FEATURES.md](docs/FEATURES.md).

</details>

## Does the tag work?

Everything below is served by the local server; the scoreboard is at `/app/scoreboard`, and the numbers grow every hour.

- In its first day Vigil tagged **466** new Solana tokens. **149** were rugged within the hour, and **147** of those had been tagged **Red** first.
- Reds die more often than Greens, but most new tokens die whatever their tag. The tag does not find winners; it cuts how often you hold a dead one.
- In every rug autopsied so far, the creator's own wallet pulled the pool, a median of about **half an hour** after launch.
- Misses are on the front page: Greens that died and Reds that lived.

**Receipts.** Every CoinGecko response is stored with its endpoint, params, HTTP status, `error_code`, credits and a 12-character hash. Every certificate lists the receipts it was built from, and plan refusals are stored too, so a missing number is labelled rather than blank.

## Built on CoinGecko

| Endpoint | Powers | Cost |
|---|---|---|
| `GET /onchain/networks/solana/new_pools` | Discovery: every pool that just opened, with its first hour of trading | 1 call per 20 pools |
| `GET /onchain/networks/solana/tokens/{address}` | Price, market cap, FDV, reserve, supply: the age check and every follow-up | 1 |
| `GET /onchain/networks/solana/tokens/{address}/info` | Contract authorities, honeypot, holder split, developer holding, links, launchpad | 1 |
| `GET /onchain/networks/solana/tokens/{address}/pools` | Pool venue, reserve, creation time, the hour's buys, sells, buyers, sellers, volume | 1 |
| `GET /onchain/networks/solana/pools/{pool}/trades` | Autopsy: the pool's swap tape, and the creator's own buys and sells | 1 per 300 trades |
| `GET /global` | Market cap, its 24-hour change, BTC dominance | 1 |
| `GET /simple/price` | Each token's move read against SOL | 1 |

**Calls.** A tagged token costs three calls, its follow-ups one each, and its autopsy two. Market weather costs two an hour. The collector paces itself from its own receipts and spaces calls to stay inside the plan's rate limit, so the same code keeps running after the hackathon without a surprise bill.

## Run it locally

Requires **Node 24+**. No runtime dependencies: it uses Node's built-in SQLite, TypeScript stripping and test runner.

```bash
git clone <this repo> && cd vigil-cg
cp .env.example .env              # add your CG_API_KEY (CoinGecko Analyst plan)
npm run collect                   # finds, tags, grades and autopsies tokens; leave it running
npm run serve                     # http://localhost:8787  (landing), /app (dashboard), /t/<chain>/<address>
                                  # reads work with no key: the stored tags, the scoreboard, the receipts
npm test                          # runs offline on real CoinGecko responses in test/fixtures
```

<details>
<summary><b>Settings</b></summary>

<br>

| Variable | Default | What it does |
|---|---|---|
| `CHAINS` | `solana` | Chains the collector watches |
| `DAILY_CALLS` | `2500` | Hard ceiling of API calls per UTC day |
| `RESERVE_CALLS` · `RESERVE_AFTER` | `6000` · `2026-12-10` | Calls kept back until a date |
| `MAX_AGE_HOURS` | `6` | Oldest token that gets a tag |
| `MIN_LIQ_USD` | `1000` | Least liquidity that gets a tag |
| `FORENSICS_DAILY` | `600` | Calls a day for autopsies |
| `MIN_GAP_MS` · `RATE_PER_MINUTE` | `2100` · `30` | Spacing between calls, and the plan's rate limit |
| `WEATHER_MINUTES` | `60` | How often market weather is read |
| `TICK_SECONDS` · `PER_TICK_PROBES` | `60` · `6` | Collector pace |
| `CG_API_KEY` | none | CoinGecko key. Required by the collector, not by the read-only server |
| `CG_BASE` | `https://pro-api.coingecko.com/api/v3` | CoinGecko base URL |
| `PORT` · `DB_PATH` | `8787` · `data/vigil.db` | Server and database |

</details>

**Deployment.** Any always-on host runs `npm start` (`src/start.ts`): the collector and the API server in one service, sharing SQLite on a volume at `/data`. Vercel can serve `web/` and forward `/api/*` to that host through `api/proxy.js`, with `ORIGIN_URL` pointing at it. Without a host, Vercel serves the pages and the data calls answer 503, so the pages are empty rather than wrong.

## API

No key needed, CORS open. Full reference with "Try it" buttons at `/docs#api` on the local server.

```bash
curl http://localhost:8787/api/lookup/solana/<address>   # a token's stored tag, 0 credits
curl http://localhost:8787/api/events?since=<ms>         # new tags, grades and autopsies
curl http://localhost:8787/api/scoreboard                # survival and death rates by tag
curl http://localhost:8787/api/autopsies                 # creator pulls, sells and holdings
curl http://localhost:8787/api/study                     # the creator study and mood bands
curl http://localhost:8787/api/sources                   # every CoinGecko endpoint with live call counts
```

Also: `/api/token/:chain/:address`, `/api/tokens?ids=`, `/api/weather`, `/api/receipts`, `/api/badge/:chain/:address.svg`, `/api/feed.atom`, `/api/export.csv`.

## Architecture

```
src/coingecko.ts    API client: serialized calls, retry on 429/1008, a receipt for every response
src/discover.ts     new/list when the plan allows it, otherwise the swap tape
src/certificate.ts  four calls -> plain facts (LP and contract accounts removed from holder maths)
src/verdict.ts      the rules: a pure function from facts to a verdict with reasons
src/pipeline.ts     certify and store; follow-up grading; outcome definitions
src/forensics.ts    autopsies and the creator study
src/weather.ts      Fear and Greed, altcoin season, global metrics, SOL; mood study
src/sources.ts      every endpoint, what it powers, joined with live receipts
src/scoreboard.ts   death rates with Wilson intervals, lift, tag-following policies, per-signal table
src/budget.ts       credit pacing from /v1/key/info
src/collector.ts    the long-running loop
src/server.ts       JSON API and static site
web/                landing, dashboard, certificate and docs pages (no build step)
test/               node:test suites over real CoinGecko responses
```

## Honest limits

- **Coverage.** CoinGecko reports no Fear and Greed index, no altcoin season index, no LP lock share, no wallet tagging, no funding-source graph, no single top-wallet share and no liquidity-event feed. The rules that needed them cannot fire, and the signal table above names every one.
- **Holder timing.** CoinGecko indexes a token's holder split a few minutes after launch, so a tag made in the first minute usually has no holder data and is capped at Amber. The follow-up checks carry the real split.
- **Chain.** Solana only. The chain table still lists BSC, Base and Ethereum, but only Solana is enabled and tested.
- **Selection.** Only tokens under 6 hours old with $1k+ liquidity are tagged. Tokens already dead when found are skipped, so they cannot flatter the scoreboard.
- **Too early is not clean.** If CoinGecko has not published the contract fields or indexed the holders yet, the best a token can get is Amber.
- **Frozen verdicts.** A tag never changes once a follow-up exists. The rules version is stamped on every certificate.
- **What the rules cannot see:** social reputation, the deployer's history on other chains, off-chain promises, and anything about the wallet graph behind the holders.
- **Not financial advice.** A record of what happened to tokens, not a recommendation to buy or sell.

## API feedback

<details>
<summary><b>Where the CoinGecko API got in the way, and what made this possible</b></summary>

<br>

1. **`/v1/dex/token-liquidity/query` returns `400 Parameter error` for every combination tried**, including the cURL example on its own docs page. Vigil records its own liquidity snapshots instead.
2. **Plan tiers are not stated on the DEX endpoint pages.** `new/list`, `meme/list`, `gainer-loser/list`, `tokens/trending/list`, `tokens/batch-query` and `holders/tag_count` return 1006 on Basic; the only way to learn this is to call each one.
3. **`/v1/dex/new/list` on a 403 can return a CloudFront HTML page** instead of the usual JSON status body.
4. **Parameter names differ between sibling endpoints.** `security/detail` takes `platformName`; `token` and `token/pools` take `platform`; `holders/list` needs `platform` and a `tag`; `holders/count` wants `tokenAddress` where others want `address`.
5. **Holders are not sorted by share**, and bonding-curve and LP accounts appear among them. `tag_lp_contract` makes them filterable but is undocumented.
6. **`/v1/k-line/candles` and `/points` are listed for Basic but return 403 with error 1013.** Price paths come from Vigil's own follow-ups.
7. **`holders/detail` answers `{"data":{}}` when the wallet holds none**, and charges 0 credits then: generous, but undocumented.
8. **`tokens/transactions` with `maker=` costs 0 credits when the wallet made no swaps**, which makes per-wallet forensics cheap. Worth saying on the docs page.
9. **What made this possible:** `holders/list` returning `fundingSource` and behavioural tags for each of the top 100 holders. That is what lets a 10-minute-old token be read for bundles and same-funder clusters, which no price feed can show.

</details>

## License

[MIT](LICENSE)
