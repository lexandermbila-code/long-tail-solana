# Solana Longtail Intelligence

**Find the signal in Solana's long tail.** Solana Longtail Intelligence is a research dashboard for discovering Solana DEX pools and studying how their observed liquidity changes over time.

It combines CoinGecko market data, CoinGecko/GeckoTerminal Solana pool data, read-only Solana mainnet telemetry and a PostgreSQL observation history. The goal is to make the less-visible part of the Solana market easier to explore without presenting incomplete observations as certainty.

- **Live app:** https://solana-longtail-radar.onrender.com
- **GitHub:** https://github.com/lexandermbila-code/long-tail-solana
- **Hackathon:** [Long Tail — Analytics, Data & Media](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/)
- **Organiser overview:** [Long Tail: A Solana Hackathon](https://superteam.fun/earn/hackathon/long-tail)

## The problem

Market dashboards tend to make the largest assets easy to find. Smaller and newer Solana pools can be harder to follow, and a single liquidity snapshot cannot explain whether liquidity is holding, changing sharply or simply has not been observed again.

Solana Longtail Intelligence brings discovery, repeat observations, cohort analysis and research exports into one place. It is designed for researchers, ecosystem analysts and people exploring Solana's long-tail markets.

## What it does

### Market and network overview
- Global crypto market capitalisation, 24-hour volume and Bitcoin dominance.
- SOL price and market movement.
- Market-watch and category/narrative context.
- Solana mainnet pulse: confirmed slot, block height, epoch progress and recent average TPS.

### Solana pool discovery
- Trending Solana pools with pool, DEX, token, liquidity and volume context.
- Search by token name, symbol or pool address.
- A persistent registry of discovered pools and their saved liquidity observations.
- Searchable and filterable pool research table, with copy-address and source links.

### Launchpad survival study
- Liquidity observations at 24 hours, 48 hours, 7 days and 30 days after a pool's first valid positive-liquidity baseline.
- Cohort and DEX comparisons using medians and measured-versus-eligible sample counts.
- A DEX survival leaderboard. A DEX is ranked only after at least five pools have measured observations for that milestone; smaller samples are labelled provisional or awaiting data.
- Downloadable full-registry CSV research dataset.

### Liquidity Shock Detector
- Finds large changes between consecutive saved liquidity observations for the same pool.
- Adjustable percentage threshold, lookback period and minimum previous-liquidity floor.
- Separates liquidity drops from recoveries and shows the two observation timestamps.
- Includes later zero-liquidity observations when the previous saved observation was positive.

**Important:** these are changes between periodic saved observations, not real-time alerts. Movements between snapshots can be missed.

### Data confidence and coverage
- Shows how many pools have valid baselines and repeat observations.
- Reports freshness bands, stale/unobserved pools, refresh errors and cohort maturity.
- Helps readers judge the coverage and age of the dataset instead of treating every metric as equally complete.

### Research tools
- Personal pool watchlist saved in the visitor's browser.
- Research report generator with DEX, pool and period filters.
- Daily median-liquidity series, sample sizes, methodology and limitations.
- TXT, JSON, CSV and print/save-to-PDF exports.
- Public, read-only share links for immutable report snapshots.

### Radar AI and guided navigation
- Radar AI answers supported questions using the saved research database, including retention, DEX comparisons, observed liquidity and data limitations.
- Its current implementation is **data-grounded and rule-based**, not a general-purpose generative LLM.
- A guided tour, plain-language explanations, light/dark theme and page-based navigation help new users explore the dashboard.

## Hackathon-window work

The project was built and expanded during the 1–15 December 2026 hackathon window. The clearest separately identifiable feature added during that window is the **Liquidity Shock Detector**, implemented on 12 December 2026. It compares consecutive saved pool observations and exposes significant liquidity drops and recoveries with their observation times and filters.

Other hackathon-window work includes the pool survival study and DEX leaderboard, data-confidence panel, research report generator, shareable research pages, export centre, Radar AI research assistant and multi-page workspace navigation. These are working product features, not mock-ups.

## How CoinGecko is used

CoinGecko data is a core input to the product, not just a logo or decorative market ticker.

The server makes authenticated requests to the CoinGecko API for:
- `/global` — global market capitalisation, volume and dominance.
- `/coins/markets` — market prices, market caps, 24-hour movement and 7-day sparklines for the market-watch view.
- `/coins/categories` — category-level market context used by the narrative view.
- `/onchain/networks/solana/trending_pools` — trending Solana DEX pools.
- `/onchain/search/pools` — Solana pool search.

The on-chain pool endpoints are CoinGecko API endpoints serving GeckoTerminal-powered data. Pool discovery, pool metadata, token/pool context, liquidity and volume observations come from these on-chain endpoints. The server uses the configured CoinGecko API base URL and sends the key in the appropriate request header; the key is never sent to the browser. Successful API responses are cached in memory for 60 seconds to reduce repeated upstream calls.

Market-data attribution is linked in the dashboard footer. On-chain pool discovery and liquidity sections also display a nearby GeckoTerminal attribution. The UI follows the [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide): market data is credited to CoinGecko, while on-chain data is credited to GeckoTerminal.

## How Solana is used

Solana Longtail Intelligence separately queries the **Solana mainnet-beta JSON-RPC** endpoint for:
- `getSlot` — confirmed slot.
- `getBlockHeight` — confirmed block height.
- `getEpochInfo` — epoch and epoch progress.
- `getRecentPerformanceSamples` — recent transaction samples used to calculate an average TPS figure.

This is a direct, read-only Solana network integration. It provides live network context alongside the CoinGecko-powered Solana pool research. This RPC telemetry integration does not submit transactions or execute trades. Pool discovery and liquidity figures are from CoinGecko/GeckoTerminal, not from the RPC telemetry endpoint.

## Google sign-in

The public overview remains accessible without an account. Google sign-in is required for the member research workspace. The browser uses Google Identity Services to obtain an ID token; the server verifies the token with Google's token information endpoint, checks the configured client audience, issuer, expiry and verified email, then issues a seven-day `HttpOnly`, `Secure`, `SameSite=Lax` session cookie. Session tokens are stored as SHA-256 hashes in PostgreSQL.

Solana wallet sign-in has been disabled. The previous wallet challenge endpoints return HTTP 410 and the wallet sign-in client has been replaced by the Google sign-in interface. No wallet connection, transaction signature, token approval, SOL transfer, seed phrase or private key is requested.

To enable Google sign-in in a deployment:

1. Create a Google OAuth 2.0 **Web application** client in Google Cloud Console and configure the OAuth consent screen.
2. Add the deployed app origin (for example, `https://solana-longtail-radar.onrender.com`) to **Authorized JavaScript origins**.
3. Set the resulting client ID as the server-side `GOOGLE_CLIENT_ID` environment variable in Render. Do not commit credentials or secrets to GitHub.
4. Ensure the app's public origin matches `APP_ORIGIN`, then deploy.

Until `GOOGLE_CLIENT_ID` is configured, the sign-in dialog reports that Google sign-in is not configured; protected workspace pages remain gated.
## Architecture

```mermaid
flowchart LR
  U[Researcher in browser] --> W[Solana Longtail Intelligence web UI]
  W --> A[Express API on Render]
  A --> CG[CoinGecko API]
  A --> GT[CoinGecko on-chain pool data / GeckoTerminal]
  A --> RPC[Solana mainnet-beta JSON-RPC]
  A <--> DB[(Render PostgreSQL)]
  DB --> A
  A --> W
```

- **Frontend:** HTML, CSS and browser JavaScript, served by Express.
- **Backend:** Node.js 20+ and Express.
- **Persistence:** PostgreSQL stores the pool registry, liquidity snapshots and shared report snapshots.
- **Hosting:** Render web service and Render PostgreSQL.
- **External data:** CoinGecko API / GeckoTerminal and Solana mainnet-beta JSON-RPC.

The CoinGecko API key, database connection string and collector token are server-side environment variables. Do not put real credentials in frontend files, screenshots, documentation or Git commits.

## Data methodology and limitations

### Pool observations
- The registry stores pool discovery time separately from the first valid positive-liquidity baseline time.
- A pool's baseline is its first recorded positive-liquidity observation.
- Each pool is eligible for a new saved liquidity snapshot no more than once every six hours.
- A collection pass is scheduled every 15 minutes while the web service is running. Render's free service can suspend during inactivity, so this is not a guarantee of continuous collection.
- The system refreshes a bounded batch of tracked pools per pass. Failed pool refreshes are recorded and do not stop other pool refreshes.
- No liquidity history from before tracking began is inferred.

### Retention cohorts
For a milestone, the calculation selects the first saved snapshot at or after 24 hours, 48 hours, 7 days or 30 days from the positive-liquidity baseline timestamp. Retention is:

`observed liquidity at milestone / baseline liquidity × 100`

A pool is only measured when the milestone has elapsed and a qualifying snapshot exists. Eligible does not mean measured. Medians and rankings should always be read alongside their sample counts.

### Liquidity shocks
A shock is a percentage change between consecutive saved snapshots for one pool. The event is timestamped at the later observation. The detector is not a streaming alert service; it cannot reveal every movement that happened between observations.

### Reading the data responsibly
- A last-observed value is not necessarily a live quote or executable liquidity.
- Thin or immature cohorts can produce unstable comparisons.
- Snapshot gaps, upstream API failures and free-service sleep periods affect coverage.
- A liquidity change does not establish why it happened.
- The dashboard does not audit token contracts, prove pool safety or make buy/sell recommendations.
- Radar AI summarises supported database queries; it does not independently verify contract security or predict prices.

## Run locally

### Requirements
- Node.js 20 or later.
- A CoinGecko API key with access to the endpoints used by the app.
- PostgreSQL for persistent pool tracking, snapshots, report generation and share links. The market overview and read-only network panel can run without the research database, but persistence-backed features will be unavailable.

### Setup
1. Clone the repository.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env`.
4. Add your CoinGecko API key and, if using persistence, your PostgreSQL connection string. Generate a private random value for `COLLECTOR_TOKEN` if you intend to call the protected collector endpoint.
5. Start the server:
   ```bash
   npm start
   ```
6. Open [http://localhost:3000](http://localhost:3000).

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `COINGECKO_API_KEY` | Yes for market/pool API data | Secret CoinGecko API key. Never expose it to the browser. |
| `COINGECKO_BASE_URL` | No | Defaults to `https://pro-api.coingecko.com/api/v3`. Use a base URL that matches your key type. |
| `DATABASE_URL` | For persistence features | PostgreSQL connection string. |
| `COLLECTOR_TOKEN` | For protected manual collection | Private bearer token for `POST /api/solana/collector/run`. |
| `PORT` | No | HTTP port; defaults to `3000`. |

The default CoinGecko base URL and authentication header are configured for a paid/Analyst key. Do not switch to the Demo API host unless the configured key is a Demo key.

## API routes

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Reports API-key and database configuration status without exposing credentials. |
| `GET /api/auth/nonce?address=...` | Issue a short-lived, single-use wallet sign-in challenge. |
| `POST /api/auth/verify` | Verify an Ed25519 wallet message signature and create a secure session. |
| `GET /api/auth/me` | Check the current wallet session. |
| `POST /api/auth/logout` | Revoke the current wallet session. |
| `GET /api/overview` | CoinGecko global market data and coin markets. |
| `GET /api/narratives` | CoinGecko category market context. |
| `GET /api/solana/network` | Read-only Solana mainnet slot, block height, epoch and recent performance samples. |
| `GET /api/solana/trending-pools` | Trending Solana pools from CoinGecko on-chain data. |
| `GET /api/solana/pools?q=...` | Search Solana pools. |
| `GET /api/solana/new-pools` | Discover new pools and record observations. |
| `GET /api/solana/survival` | Tracked-pool cohorts, milestone observations and DEX comparisons. |
| `GET /api/solana/survival-leaderboard` | DEX survival rankings with minimum-sample handling. |
| `GET /api/solana/liquidity-shocks` | Consecutive-observation liquidity changes. |
| `GET /api/solana/data-confidence` | Freshness, repeat-observation coverage, baselines and cohort maturity. |
| `GET /api/solana/collector-status` | Collection coverage, due queue, retry state and latest snapshot time. |
| `POST /api/solana/collector/run` | Protected manual collection trigger; requires a bearer token. |
| `GET /api/solana/survival.csv` | Full tracked-pool CSV dataset. |
| `GET /api/solana/watchlist?addresses=...` | Saved pool details and recent observations for browser-saved addresses. |
| `GET /api/research/options` | Research report filter options. |
| `POST /api/research/report` | Generate a database-backed research report. |
| `POST /api/research/share` | Publish an immutable report snapshot. |
| `GET /api/research/share/:id` | Retrieve a published report snapshot. |
| `GET /research/share/:id` | Public, read-only report page. |
| `POST /api/radar/analyze` | Data-grounded research explanations and analyses. |


## Optional Solana wallet sign-in

The research dashboard remains publicly accessible. Users can optionally sign in with a compatible Solana wallet (including Phantom, Solflare, Backpack and other Wallet Standard wallets) to establish a wallet-verified session. The flow requests a short-lived, domain-bound message signature; it does not submit a blockchain transaction, request SOL, or require a network fee. Private keys and recovery phrases are never requested or stored.

The server verifies the Ed25519 signature, consumes the one-time nonce, and stores only a hash of a randomly generated session token in PostgreSQL. The browser receives the session in an HttpOnly, Secure, SameSite=Lax cookie. Set APP_ORIGIN to the canonical HTTPS origin if deploying behind a custom domain; otherwise the Render production origin is used by default. Wallet sign-in requires the PostgreSQL database to be connected.

## Deploy on Render

The production service is configured with:
- Build command: `npm install`
- Start command: `npm start`
- Node runtime.
- Environment variables configured in the Render dashboard.
- A PostgreSQL database for persistent research observations.

For a new deployment, create a Node web service connected to this repository, provision PostgreSQL, and set `COINGECKO_API_KEY`, `COINGECKO_BASE_URL`, `DATABASE_URL` and a private `COLLECTOR_TOKEN` in the service environment. Never commit production values.

## Demo, screenshots and submission

See [the hackathon demo walkthrough and screenshot capture checklist](docs/HACKATHON-SUBMISSION.md) for a concise recording plan, the recommended 2–4 screenshots and the final submission checks.

The Analytics, Data & Media track requests a working live demo, a public GitHub repository, a demo video of up to three minutes, a README with setup and data-source explanations, and two to four screenshots or a GIF. Before submitting, make sure the repository visibility is public and the video is viewable by anyone with the link.

## License and attribution

Market data is attributed to [CoinGecko](https://www.coingecko.com/). On-chain pool data is attributed to [GeckoTerminal](https://www.geckoterminal.com/). Solana network telemetry is queried separately from the public Solana mainnet-beta JSON-RPC endpoint. Product names and third-party marks belong to their respective owners.
