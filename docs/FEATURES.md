# Vigil: feature plan

Vigil is meant to be trusted, so each feature below has to answer one question: does it make the tags easier to check, use or share? Features that only add surface are left out.

Data as of 6 Dec 2026: 251 live tags, 232 graded at 1 hour.

| Tag   | Graded | Dead at 1h |
| ----- | ------ | ---------- |
| Red   | 118    | 92%        |
| Amber | 70     | 83%        |
| Green | 44     | 68%        |

Most new tokens die whatever tag they get. The product has to say that plainly and show how much the tag still helps.

## Essential

These are the features the product cannot do without.

### 1. Life chart on every certificate

**What it is:** a chart of price and liquidity from the moment of tagging through the 1h, 6h, 24h and 72h follow-ups. It is drawn on a log scale, and the "died" zone (price down 80% or more) is shaded.

**Why it matters:** a certificate today lists numbers. The chart shows what happened at a glance, and the receipts are still one click away.

**Data:** the `checks` table already holds this, so it costs no credits.

### 2. Honest scoreboard

**What it adds:**
- A 95% Wilson interval on every death rate, so small samples look small.
- Survival curves: the share still alive at each follow-up, one line per tag.
- What following the tags would have done:
  - Skipping every Red avoids X% of deaths and loses Y% of survivors.
  - Buying only Greens keeps Z% of survivors.

**Why it matters:** a judge or trader can see the real lift without having to trust a single ratio.

### 3. Live wire

**What it is:** new tags and new grades appear as they happen.
- The Live view drops tags in as they are issued and lists each grade with its price move.
- The sidebar shows an unread count.

**How it works:** it polls `GET /api/events?since=` and uses the server's clock for the cursor. This works through the Vercel cache, where a stream would not.

### 4. Rules as data

**What it is:** `GET /api/rules` returns every rule from the same source the verdict engine runs on: its threshold, its points and the CoinGecko field behind it.

**Where it shows:** the Docs page renders it.

**Why it can't drift:** a test fails if the engine emits a reason that is not in the catalog.

### 5. Public read API

**What it adds:**
- CORS on GET requests.
- `GET /api/lookup/:chain/:address`: the stored tag in a compact form, for bots. It costs 0 credits and never calls CoinGecko.
- `GET /api/tokens?ids=`: a batch lookup.

**Documentation:** every endpoint is documented on `/docs`, with live "Try it" buttons.

### 6. Shareable embeds

**What it adds:**
- `GET /api/badge/:chain/:address.svg`: a live tag badge for READMEs, sites and Notion.
- Copy-ready Markdown and HTML snippets on every certificate page.
- Open Graph cards, so links preview properly on X and Telegram.

## Optional

These are worth having, and each one is small and self-contained.

### 7. Command palette

**What it is:** a palette opened with ⌘K or `/`. It jumps to any token, view or action from the keyboard.

### 8. Watchlist

**What it is:** a star on any certificate saves the token in this browser, with no account.

**What it shows:** the Watchlist view gives each watched token's progress through the four follow-ups. A notice appears when one of them is graded.

### 9. Exports and feeds

**What it adds:**
- CSV export of every live tag with its follow-ups (`/api/export.csv`).
- An Atom feed of new tags (`/api/feed.atom`), for feed readers and Telegram bots.

### 10. Dark mode

**What it is:** a dark theme for the dashboard. It follows the system setting, and a toggle overrides it.

## Not doing

These were considered and dropped.

| Idea | Why not |
| --- | --- |
| Accounts or email alerts | Accounts add friction, and email alerts need personal data. The watchlist and Atom feed cover the same need. |
| Price charts from other sources | Every number in Vigil comes from a CoinGecko receipt. A second source would break that. |
| A machine-learned score | The rules are readable and testable. The scoreboard is how they get better. |

---

# Round 3: built on what only CoinGecko can see

## What the study found

I read CoinGecko's whole OpenAPI schema (`pro-api-reference/3.0.3/schema.json`, 1.2 MB) and called every DEX, holder and index endpoint the Basic plan lists, on real tokens Vigil had already graded.

| Endpoint | Docs say | What it actually did | What it makes possible |
| --- | --- | --- | --- |
| `GET /v1/dex/liquidity-change/list` | Basic | Works, 1 credit. Every add and remove of liquidity with its USD value, the wallet that did it and the transaction. | The exact minute a pool was pulled, by whom, and for how much. |
| `GET /v1/dex/tokens/transactions?maker=` | Basic | Works, 1 credit per 100 swaps, 0 when the wallet never swapped. | What the creator bought and sold, and when. |
| `POST /v1/dex/holders/detail` | Basic | Works. Returns an empty `data` object and charges 0 credits once the wallet holds none of the token. | What the creator still holds. |
| `GET /v1/dex/holders/count` | Basic | Works, 1 credit. | How many holders a token really had at each check. |
| `GET /v3/fear-and-greed/latest` and `/historical` | Basic | Work, 1 credit. | The market mood when each tag was issued. |
| `GET /v1/altcoin-season-index/latest` | Basic | Works, 1 credit. | Whether money was moving into altcoins at the time. |
| `GET /v1/global-metrics/quotes/latest` | Basic | Works, 1 credit. | Total market cap and its 24-hour change. |
| `GET /v2/cryptocurrency/quotes/latest?symbol=SOL` | Basic | Works, 1 credit. | A token's move compared with SOL over the same hours. |
| `GET /v1/k-line/candles` and `/points` | Basic | **Refused: error 1013**, "plan doesn't support historical data access for Dex API". | Nothing on this plan; reported as API feedback. |

Two things stood out in the data:

- **On 4CHAN, one wallet did everything.** It added $12,308 of liquidity one second after launch. Thirteen and a half minutes later it removed $31,467 in a single transaction. Vigil had tagged the token Red at minute 1. Only CoinGecko's liquidity-change feed shows this.
- **Rugs are common.** Of the first 200 graded tokens, 84 were rugged: a pool the creator controlled lost 90% of its liquidity. The scoreboard knew *that* they died. It could not say *how*.

## Essential

### 11. Autopsies

**What it is:** after a token's 1-hour check, Vigil spends about three credits reconstructing its first hours from CoinGecko data:

- the liquidity timeline: every add and remove, with USD, minute after launch, wallet and transaction (`liquidity-change/list`)
- the creator's own buys and sells (`tokens/transactions` with `maker`)
- what the creator still holds (`holders/detail`)
- the real holder count (`holders/count`)

**What it produces:** one line per token that a person can check. For example: "The creator put in $12.3k, then took $31.5k out 13 min after launch." Every number links to the transaction and to the CoinGecko receipt.

**Where it shows:** on every certificate, in a new Autopsies view, and in the Live wire.

### 12. The creator study

**What it is:** the autopsies become a study. For every graded token, it compares the death rate when the creator did something with the rate when they did not, each with a 95% interval:

- the creator sold before the tag
- the creator pulled liquidity
- the creator came out ahead
- few holders at one hour

**Why it matters:** these are candidate rules for the next rules version. They are shown as evidence first and only become rules if the intervals say so.

### 13. Market weather

**What it is:** every hour the collector records four CoinGecko numbers, for 4 credits:

- the Fear & Greed index
- the altcoin season index
- total market cap and its 24-hour change
- the SOL price

**Where it shows:**

- Every certificate is stamped with the market at tag time.
- Every follow-up shows the token's move next to SOL's move over the same hours.
- The scoreboard splits death rates by market mood.
- Fear & Greed history fills in the days before the feature existed.

### 14. The CoinGecko map

**What it is:** a dashboard view, plus a section on the docs page, listing every CoinGecko endpoint Vigil calls. For each one it shows:

- what it powers, and what would be missing without it
- calls and credits today
- the latest receipt
- the endpoints the plan refuses, with the error code CoinGecko returned

**Why it matters:** this is the honest answer to "could this be built without CoinGecko?"

## Optional

### 15. A living dashboard

**What it adds:** the same motion system as the landing page, applied to the dashboard:

- views cross-fade
- numbers count up
- charts draw in
- new rows and grades slide in as the live poller finds them
- autopsies appear the moment they are written

## Budget

| Feature | Credits |
| --- | --- |
| Autopsies | About 3–4 per token, with their own daily share (`FORENSICS_DAILY`, default 600). Rugs and deaths go first, then survivors, so the study has a comparison group. |
| Weather | 96 a day |

All of it stays inside the existing paced budget.
