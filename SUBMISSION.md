# Long Tail submission: paste-ready fields

Hackathon: Long Tail, CoinGecko API x Superteam, on Solana.
Listing: https://superteam.fun/earn/hackathon/long-tail/
Deadline: 15 December 2026, 23:59 UTC = 16 December 2026, 05:29:59 IST.

---

**Project name**
Vigil

**One line**
A birth certificate for every new Solana token in its first minutes, and a public record of whether the call was right.

**Track**
Trading and Financial Markets

**Public GitHub repo**
`https://github.com/thebunnygoyal/vigil-site`

**Live URL**
Leave blank. There is no public deployment of this build; the collector runs locally with `npm run collect`, one command, and the README explains it.

**Demo video (max 3 minutes)**
`https://youtu.be/GNyD7rGqfSQ` — a one-minute motion explainer of this build: the call in minutes, the 1, 6, 24 and 72 hour re-checks, and the public scoreboard. Unlisted, viewable by anyone with the link.

**Description**
This build is the data layer, end to end, on CoinGecko. Vigil tags every new Solana token Red, Amber or Green within minutes of its first pool opening, then re-checks it at 1, 6, 24 and 72 hours and publishes whether the call was right. Seven live CoinGecko endpoints do the work: `/onchain/networks/solana/new_pools` for discovery, the token record for price, supply and reserve, token info for mint and freeze authority, the honeypot check, holder distribution and the developer's own holding, the pools endpoint for venue, reserve and the first hour's trading, and the pool trade tape for autopsies, with `/global` and `/simple/price` for market context. Every call is stored as a receipt, so any number on screen traces to the response that produced it, and calls are paced and cached to stay inside the plan's rate limit. Each tag is a plain-rule verdict, not a model: every reason names the CoinGecko field behind it and links to the raw response. Nothing on a tag can be rewritten after the fact. Tokens that die get an autopsy built from the pool's real swap tape, and the whole record, hits and misses together, is public and exportable.

This build is based on an MIT-licensed open-source codebase, fully rebranded, with its data layer rebuilt on CoinGecko.

**What was built during the hackathon window**
The data layer, end to end, on CoinGecko. This build replaces the previous data layer with CoinGecko's onchain API and the CoinGecko market endpoints, and keeps the grading identical: same rules, same thresholds, same rule ids, same 1, 6, 24 and 72 hour schedule, same public scoreboard. A new client handles receipts, rate-limit pacing and caching; contract checks read mint authority, freeze authority and the honeypot flag from CoinGecko's token info; holder concentration reads its holder distribution and the developer's own holding; discovery reads its new-pools feed; autopsies read the pool trade tape. Eight signals CoinGecko does not publish are dropped rather than estimated, and the README names every one with the rule that can no longer fire.

**How CoinGecko is used**
Seven endpoints, all live: `/onchain/networks/solana/new_pools` for discovery, `/onchain/networks/solana/tokens/{address}` for price, supply and reserve, `/tokens/{address}/info` for contract authorities, the honeypot check, holder distribution and the developer holding, `/tokens/{address}/pools` for venue, reserve and the first hour's trading, `/pools/{pool}/trades` for the creator's own buys and sells, plus `/global` and `/simple/price` for market context. One receipt is stored per call, so any number on screen traces to the response that produced it. Calls are spaced and cached to stay inside the plan's rate limit.

**Team**
Bunny Goyal

**Prior work disclosure**
This build is based on an MIT-licensed open-source codebase, fully rebranded, with its data layer rebuilt on CoinGecko.

---

## The short answers the form asks for

**How does your project use CoinGecko's API?**
Vigil is built on CoinGecko's onchain API. Discovery reads `/onchain/networks/solana/new_pools` for every pool that has just opened. Each tag is made from three calls: `/tokens/{address}` for price, market cap, FDV, reserve and supply, `/tokens/{address}/info` for the mint and freeze authority, the honeypot check, the top-10 holder share, the holder count and the developer's own holding, and `/tokens/{address}/pools` for the venue, the reserve and the first hour's buys, sells, buyers, sellers, unique traders, volume and price change. Follow-up checks at 1, 6, 24 and 72 hours re-read the token record, autopsies read `/pools/{pool}/trades` for the creator's own buys and sells, and market context comes from `/global` and `/simple/price`. Every response is stored as a receipt with its endpoint, params, status and a hash of the body, so any number on screen traces back to the call that produced it.

**Why Solana?**
Because the first hour is the whole question, and Solana is where tokens are born at that rate. Launchpads open hundreds of pools an hour, the trade tape is readable second by second, and liquidity can genuinely be pulled in one transaction, which is the thing Vigil exists to catch. Grading a token in its first minutes only means something on a chain where the first minutes are where the outcome is decided.

---

## Notes

**1. The demo video.** The video (https://youtu.be/GNyD7rGqfSQ) is a one-minute motion explainer made for this submission. It walks the call, the checks, the re-checks and the public record, and it contains no capture of any earlier build.

**2. The live URL.** Vercel serves the static pages plus a proxy that needs `ORIGIN_URL` pointing at a host running the collector. Without a host the site loads but shows no data, so there is no live URL for this build. The collector runs locally with `npm run collect`.

**3. Attribution.** Every screen that shows data carries "Data by Coingecko API": the landing page footer, the dashboard sidebar, the certificate pages, the docs page, and the badge SVG.
