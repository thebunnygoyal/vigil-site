# Vigil

**A birth certificate for every new token, and a public record of whether it was right.**

Vigil tags new Solana tokens Red, Amber or Green in their first minutes, using CoinMarketCap's DEX data. It checks back at 1, 6, 24 and 72 hours, autopsies the ones that die, and publishes every hit and every miss.

- **Live site:** https://vigil-site-eight.vercel.app
- **Dashboard:** /app
- **Docs and API:** /docs

## Why this exists

Hundreds of tokens launch every hour and most are dead by the next day. A buyer gets minutes to decide, and the warnings they get either fire on everything or on nothing. Vigil makes a call in those first minutes, explains every reason with the API field it came from, and then proves in public how often that call was right.

## How it works

1. **Spot.** Every minute the collector reads Solana's live swap tape and keeps tokens trading on launchpads (pump.fun, PumpSwap, Meteora, LaunchLab and others).
2. **Age check.** One credit on `dex/token`. Only tokens under 6 hours old with at least $1k of liquidity go on.
3. **Examine.** The security scan, the pools, and the top 100 holders with CoinMarketCap's tags and each wallet's funding source.
4. **Tag.** Plain rules, no model. Each reason names the CMC field behind it.
5. **Follow up.** Every tag is re-read at 1, 6, 24 and 72 hours and the scoreboard is public, misses included.

## Layout

| Path | What it is |
| --- | --- |
| `web/` | The static site Vercel serves: landing page, dashboard, docs, token certificates |
| `api/proxy.js` | The only serverless function. Forwards `/api/*` to the collector (`ORIGIN_URL`) |
| `src/` | The collector: discovery, rules, follow-ups, scoreboard, HTTP API |
| `test/` | Fixture-backed tests for the rules and the CMC client |

## Run it locally

Node 24+.

```bash
npm install
cp .env.example .env      # add CMC_API_KEY
npm run collect           # the collector loop
npm run serve             # the API on :8787
npm test
```

The site in `web/` is plain HTML and JS. Open it with any static server, or deploy the repo as is: `vercel.json` serves `web/` and rewrites `/api/*` to the proxy function. Set `ORIGIN_URL` on the deployment to the URL of the running collector.

## API

Plain JSON over HTTPS, no key, CORS open for GET. Full list on the site at `/docs`.

## Licence

MIT. See [LICENSE](LICENSE).

Not financial advice. Data from the CoinMarketCap DEX API. Vigil is an independent project and is not affiliated with CoinMarketCap.
