# Diagrams

Five diagrams, each one a fact about how Vigil runs. The mermaid source is the diagram, so GitHub draws them without any extra tool.

## 1. The collector loop

One pass a minute. The collector only spends a credit when a token is new enough and liquid enough to be worth reading.

```mermaid
flowchart TD
    A["Every 60 seconds"] --> B["Read the Solana swap tape<br/>dex/tokens/transactions"]
    B --> C{"Token seen before?"}
    C -->|"yes"| A
    C -->|"no"| D["One credit: dex/token<br/>age and liquidity"]
    D --> E{"Older than 6 hours<br/>or under 1k liquidity?"}
    E -->|"yes"| F["Drop it. No tag, no credits."]
    E -->|"no"| G["Examine: security, pools,<br/>top 100 holders"]
    G --> H["Rules decide<br/>RED, AMBER or GREEN"]
    H --> I["Write the tag, the reasons<br/>and the receipts"]
    I --> J["Schedule the four follow-ups"]
    J --> A
    F --> A
```

The loop is `src/collector.ts`. Discovery is `src/discover.ts`. The credit ceiling is `src/budget.ts`: `DAILY_CREDITS` is a hard stop for the UTC day, and `RESERVE_CREDITS` is held back until `RESERVE_AFTER`.

## 2. What happens when one token is tagged

Four CoinMarketCap calls decide a tag. Each response is stored as a receipt before any rule runs.

```mermaid
sequenceDiagram
    autonumber
    participant U as Browser
    participant P as Vercel proxy
    participant C as Collector
    participant M as CoinMarketCap
    participant D as SQLite

    U->>P: GET /api/lookup/solana/<address>
    P->>C: forward to ORIGIN_URL
    C->>D: do we already hold this tag?
    alt tag exists
        D-->>C: tag, reasons, receipts
    else no tag
        C->>M: dex/token
        C->>M: dex/security/detail
        C->>M: dex/token/pools
        C->>M: dex/holders/list (top 100, tags, funding)
        M-->>C: four responses
        C->>D: store each response as a receipt (hash, endpoint, params, credits)
        C->>C: run the rules
        C->>D: write the tag, reasons, rules version
    end
    C-->>P: certificate JSON
    P-->>U: certificate JSON
    U->>U: render /t/<chain>/<address>
```

No model runs here. Every reason names the field it came from, and every number links back to the receipt that produced it.

## 3. The follow-up grader

A tag is a claim. The grader comes back four times and records what happened, right or wrong.

```mermaid
flowchart LR
    T["Tag written at T0"] --> H1["+1 hour"]
    H1 --> H6["+6 hours"]
    H6 --> H24["+24 hours"]
    H24 --> H72["+72 hours"]
    H1 --> G{"Read price and liquidity against SOL's own move"}
    H6 --> G
    H24 --> G
    H72 --> G
    G --> S{"Outcome"}
    S -->|"price down 80% or liquidity under 1k"| DEAD["Died"]
    S -->|"creator pool lost 90% of liquidity"| RUG["Rugged"]
    S -->|"CMC no longer returns it"| VAN["Vanished"]
    S -->|"still trading"| ALIVE["Alive"]
    DEAD --> SC["Scoreboard"]
    RUG --> SC
    VAN --> SC
    ALIVE --> SC
```

The first follow-up freezes the tag. After that the rules version on a token can never change, and a rule change only applies to tokens tagged later. The grader lives in `src/pipeline.ts` and the labels come from `src/scoreboard.ts`.

## 4. The scoreboard

The scoreboard is the product's own report card. It compares what Vigil said with what happened.

```mermaid
flowchart TD
    A[("tokens: every tag")] --> B[("checks: every follow-up")]
    B --> C["Group by tag and by horizon"]
    C --> D["Death rate per tag<br/>with a 95% Wilson interval"]
    C --> E["Lift: RED death rate<br/>divided by GREEN death rate"]
    C --> F["Policy: skip every RED,<br/>or buy only GREEN"]
    C --> G["Signal study: which rule<br/>predicted death, and how often"]
    D --> H["/api/scoreboard"]
    E --> H
    F --> H
    G --> H
    H --> I["The public page"]
```

Tokens already dead when found are left out, so they cannot flatter the numbers. Every figure on the page comes from `GET /api/scoreboard` and can be recomputed from `/api/export.csv`.

## 5. The request path

The site is static. One serverless function forwards `/api/*` to the collector, which holds the database and the CoinMarketCap key.

```mermaid
flowchart LR
    B["Browser"] -->|"static files"| V["Vercel: web/"]
    B -->|"/api/*"| F["api/proxy.js<br/>the only function"]
    F -->|"ORIGIN_URL"| K["Collector<br/>src/server.ts"]
    K --> DB[("SQLite")]
    K -->|"only when a new tag is needed"| M["CoinMarketCap"]
    C["Collector loop<br/>src/collector.ts"] --> DB
    C --> M
```

`vercel.json` serves `web/` and rewrites `/api/:path*` to the proxy. `ORIGIN_URL` is set on the deployment and points at the running collector. The proxy is the only server-side code on Vercel, so the site keeps working when the collector restarts and the API returns 502 instead of pretending.
