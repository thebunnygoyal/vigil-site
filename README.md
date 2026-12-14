# Vigil

**A birth certificate for every new token, and a public record of whether it was right.**

Vigil tags new Solana tokens Red, Amber or Green in their first minutes, using CoinMarketCap's DEX data. It comes back at 1, 6, 24 and 72 hours, autopsies the ones that die, and publishes every hit and every miss.

- **Live site:** https://vigil-site-eight.vercel.app
- **Dashboard:** https://vigil-site-eight.vercel.app/app
- **Docs and API:** https://vigil-site-eight.vercel.app/docs

Numbers in this file are read from the live scoreboard on 15 December 2026, unless a date says otherwise.

## 1. What this is and who it is for

Vigil is a public record of what a new token looked like in its first minutes, and what happened to it afterwards.

It is for the person deciding whether to buy something that launched an hour ago. It is also for the person who wants to know whether a tool like this is worth trusting, which is why the scoreboard is public and the misses are on it.

It is not a signal service and it does not tell anyone to buy or sell.

## 2. Story and inspiration

Hundreds of tokens launch every hour and most are dead by the next day. I kept buying them anyway, and the warnings I could find either fired on everything or on nothing.

The two products that made me think this was possible were the ones that graded themselves in public. A risk call made before the outcome, then checked afterwards, is a different kind of claim from a score that nobody ever audits.

Vigil was built for the Build with CMC: API Hackathon, Round 2, in the Markets and Trading Tools track. The DEX side of the CoinMarketCap API was almost unused by the other entries, and a call that gets graded afterwards was the gap.

## 3. Problem

A buyer has minutes. In those minutes they can see the contract scan, the pool, and the holder list. What they cannot see is who those holders are, who funded them, whether the creator has already sold, and whether the liquidity can be pulled.

Every number is available somewhere and none of it is in one place. The default answer is a score with no reasons, and no record of whether that score was right last week.

## 4. Solution

Vigil makes one call per token, in the first minutes, and then proves the call.

- **One call.** Red, Amber or Green, from plain rules and no model.
- **Reasons you can check.** Every line names the CoinMarketCap field behind it and links to the stored response.
- **A public record.** Four follow-ups per token. The scoreboard counts the hits and the misses.

## 5. How it works

1. **Spot.** Every minute the collector reads Solana's swap tape and keeps tokens trading on launchpads: pump.fun, PumpSwap, Meteora, LaunchLab and others.
2. **Age check.** One credit on `dex/token`. Only tokens under 6 hours old with at least 1,000 dollars of liquidity go on.
3. **Examine.** The security scan, the pools, and the top 100 holders with CoinMarketCap's tags and each wallet's funding source.
4. **Tag.** The rules add up the risks. A hard stop makes it Red. Smaller risks add up.
5. **Follow up.** Each tag is re-read at 1, 6, 24 and 72 hours and labelled alive, died, rugged or vanished.
6. **Autopsy.** After the one hour check, the dead ones are opened up: liquidity changes, the creator's own swaps, what they still hold, the real holder count.

The first follow-up freezes the tag. A tag is never edited after that, and a rule change only applies to tokens tagged later.

Diagrams for each step: [docs/DIAGRAMS.md](docs/DIAGRAMS.md).

## 6. Target users

- **The buyer in the first hour.** Paste an address, get a call and the reasons behind it.
- **The trader who wants a record.** The scoreboard says how often a Red died compared with a Green, on the same market.
- **Builders and bots.** The same tags, outcomes and receipts as plain JSON, with no key.
- **Anyone writing about a launch.** The badge SVG and the Atom feed embed the current tag anywhere.

## 7. Features

- **Certificate for any token.** Solana, BSC, Base and Ethereum addresses, tagged on request.
- **Live registry.** Every token Vigil has looked at, with its tag and its follow-ups.
- **Scoreboard.** Death rate per tag with a 95% Wilson interval, lift, and what following the tags would have done.
- **Signal study.** Which rule predicted death, and how often, with the numbers behind each one.
- **Autopsies.** What killed a token, named as a transaction where the data allows it.
- **Receipts.** Every CoinMarketCap response stored with its endpoint, parameters, credits and a hash.
- **Free JSON API.** Tags, outcomes, scoreboard, receipts, badges, CSV and an Atom feed.
- **No account.** Nothing to sign up for, no key, no wallet connection.

## 8. Addresses and revenue

**Contract addresses:** none. Vigil has no token and no contracts deployed.

**Revenue:** none. The product is free and needs no account.

When there is a token, its mint address and the treasury address go in this section before anything is announced. Until then this section says nothing else, because there is nothing to say.

## 9. Sponsor and partner integrations

None.

CoinMarketCap's DEX API is the data source. It is not a sponsor, and Vigil is not affiliated with CoinMarketCap. Fifteen endpoints are used, and every response is stored as a receipt so the dependency can be checked rather than claimed.

## 10. Tech stack

- **Node 24** and **TypeScript**, run directly with no build step.
- **SQLite** for storage, through `node:sqlite`.
- **Static HTML, CSS and JavaScript** for the site. No framework.
- **Vercel** for the site and one serverless proxy function.
- **CoinMarketCap DEX API** for every number in the product.

The collector has two dependencies, both dev only: TypeScript and the Node types. There is no runtime dependency.

## 11. Architecture

Three parts, one database.

| Part | Where | What it does |
| --- | --- | --- |
| Collector | `src/collector.ts`, `src/start.ts` | Runs the loop, tags tokens, grades them, writes the scoreboard |
| API | `src/server.ts` | Serves JSON, badges, CSV and the feed from the database |
| Site | `web/` | Static pages that read the API |

The site is served by Vercel. `/api/*` goes to `api/proxy.js`, which forwards to the collector at `ORIGIN_URL`. The collector holds the database and the only copy of the CoinMarketCap key.

Diagrams: [collector loop](docs/DIAGRAMS.md#1-the-collector-loop), [one tag](docs/DIAGRAMS.md#2-what-happens-when-one-token-is-tagged), [follow-ups](docs/DIAGRAMS.md#3-the-follow-up-grader), [scoreboard](docs/DIAGRAMS.md#4-the-scoreboard), [request path](docs/DIAGRAMS.md#5-the-request-path).

## 12. Competitors

RugCheck, GoPlus, TokenSniffer and Honeypot read the contract and the pool and give you a score at the moment you look. Bubblemaps draws who holds what. Trading terminals like Photon and Trojan put a safety tab next to the buy button. DexScreener gives the chart.

They answer what a token looks like now. Vigil also answers what it said before, and whether that was right.

## 13. Go to market

- **The scoreboard is the content.** A public record of calls invites the argument that makes a tool known. Every week it can be read as a result.
- **The free API is the distribution.** Bots, dashboards and Telegram groups can read Vigil with no key. Each one carries the badge or a link back.
- **X is the front door.** Tags on live launches, autopsies when a named token dies, and the scoreboard when it has something to say.
- **Telegram is where the launch crowd already is.** Alerts on tokens Vigil has tagged Red, and the autopsy when one of them dies.
- **The embeddable badge** puts Vigil on other people's pages, next to the token itself.

Nothing here is bought. Every channel starts with a public page that can be checked.

## 14. Business model

There is no charge today. Vigil is free, has no account, and gives away the API.

Any future fee will be written here first, with who pays it, what it buys, and where the money goes. The rule already agreed for the project is that one per cent of fees goes to the treasury. That is a commitment about money that does not exist yet, so this section will not pretend it is running.

## 15. Roadmap

**Now:** the collector runs live, the scoreboard is public, the API is open.

**Next:** a staking page for the token, a public dashboard for traffic, and an ambassador programme.

**Later:** more chains on the live collector, alerts in Telegram, and a paid tier if a fee can be justified.

Dated commitments go here when they are real. A roadmap with invented dates is worse than no roadmap.

## 16. Team

Bunny Goyal built Vigil. He is based in Bengaluru and has built and shipped before, in Web3 and in video.

The token is being prepared separately from the product. The people behind it will be named in this section before it launches, not after.

## 17. Run locally

Node 24 or newer.

```bash
npm install
cp .env.example .env      # add CMC_API_KEY
npm run collect           # the collector loop
npm run serve             # the API on :8787
npm test
```

The site in `web/` is plain HTML and JavaScript. Open it with any static server, or deploy the repo as it is: `vercel.json` serves `web/` and rewrites `/api/*` to the proxy function. Set `ORIGIN_URL` on the deployment to the URL of the running collector.

The collector needs a CoinMarketCap API key. Everything else is optional, and the defaults in `.env.example` are safe to run with.

## 18. Verify and tests

```bash
npm test          # 28 tests
npm run typecheck # tsc --noEmit
```

The tests run with no key and no network. They replay stored CoinMarketCap responses, including the error bodies, so the rules can be checked without spending a credit. A test fails if the engine emits a reason that is not in the published rulebook.

Every number in the product can be checked from outside:

```bash
curl https://vigil-site-eight.vercel.app/api/rules
curl https://vigil-site-eight.vercel.app/api/scoreboard
curl https://vigil-site-eight.vercel.app/api/lookup/solana/<address>
curl https://vigil-site-eight.vercel.app/api/export.csv
```

`/api/export.csv` holds every tag, so the scoreboard can be recomputed by hand.

## 19. Repo layout

| Path | What it is |
| --- | --- |
| `src/` | The collector, the rules, the grader, the scoreboard, the API |
| `src/verdict.ts` | The rules. Plain thresholds, no model |
| `src/pipeline.ts` | Tag, then grade at 1, 6, 24 and 72 hours |
| `src/forensics.ts` | The autopsy on tokens that died |
| `src/db.ts` | The six tables: tokens, checks, receipts, forensics, weather, seen |
| `api/proxy.js` | The only serverless function. Forwards `/api/*` to the collector |
| `web/` | The static site: landing page, dashboard, docs, certificates |
| `test/` | 28 tests and the fixtures they replay |
| `docs/` | The feature plan and the diagrams in DIAGRAMS.md |

## 20. Security notes

- **No key in the repo.** The CoinMarketCap key lives in the environment. `.env.example` carries names, never values, and `.gitignore` covers `.env` and the database.
- **The key never reaches the browser.** The proxy forwards to the collector; the collector is the only thing that calls CoinMarketCap.
- **Reads are open, writes are not.** Every read endpoint is a GET. Tagging on request is a POST and is rate limited per IP.
- **Receipts are stored before rules run.** If a tag is ever questioned, the response that produced it is still there.
- **Tags are frozen.** After the first follow-up a tag cannot change, so a rule change cannot be used to rewrite history.
- **No wallet, no account, no custody.** Vigil never asks anyone to connect anything.
- **Known limits.** The live collector watches Solana launchpads. Tagging on request works on four chains. If CoinMarketCap has not indexed a contract or its holders, the best a token can get is Amber.

## 21. Licence

MIT, in Bunny Goyal's name. See [LICENSE](LICENSE).

## 22. Previous hackathon wins

None claimed here.

Vigil was built for the Build with CMC: API Hackathon, Round 2 (DoraHacks), in the Markets and Trading Tools track, with a deadline of 9 December 2026. No award is claimed in this file.

## 23. Previous grants taken

None.

No grant has been received for Vigil or for any earlier project of mine. If that changes, it goes here with the name of the programme and the amount.

## 24. Public tweet links from reputable people

None yet.

This section stays empty until there are real posts from real accounts. A quote from a friend is not evidence, and an empty section is more useful than a padded one.

## 25. Token flywheel (after token launch)

Not launched. Nothing to describe.

When there is a token, this section will say what the token does for the product: how a holder is treated differently from a reader, what the staking page pays, and where the fees go. It will not describe a flywheel that does not exist.

## 26. Token details (after token launch)

Not launched. No mint address, no supply, no allocation, no vesting.

The mint address, the treasury address and the terms will be published here before the token is traded, not after.

---

Not financial advice. Data from the CoinMarketCap DEX API. Vigil is an independent project and is not affiliated with CoinMarketCap.
