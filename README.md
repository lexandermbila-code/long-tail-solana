# Solana Longtail Radar

A Solana market-discovery dashboard built for the **Long Tail: A Solana Hackathon**.

It combines CoinGecko global market benchmarks with Solana DEX pool discovery and liquidity observations, plus read-only Solana mainnet telemetry.

## Features

- First-visit guided dashboard tour with section-by-section explanations, skip controls and replay from the top bar.
- Light and dark appearance modes with a remembered browser preference.

- Global market capitalization, 24-hour volume and Bitcoin dominance.
- SOL price and 24-hour movement.
- Market-watch table with prices, market caps and 7-day sparklines.
- Live Solana mainnet telemetry (slot, block height, epoch progress and recent average TPS) queried through Solana JSON-RPC.
- Trending Solana liquidity pools with price, 24-hour volume and liquidity.
- New-pool registry with six-hour-per-pool liquidity snapshots while the service is awake.
- Liquidity survival cohorts at 24 hours, 48 hours, 7 days and 30 days, measured from each pool's first valid positive-liquidity baseline.
- DEX-level median retention comparisons with measured-versus-eligible sample counts.
- Searchable, filterable pool research table and downloadable full-registry CSV dataset.
- Collector status showing snapshot coverage, due pools, retry backoff and refresh errors.
- Data Confidence & Coverage panel for snapshot freshness, repeated-observation coverage, valid baselines, refresh errors and 7D/30D cohort maturity.
- Personal Pool Watchlist with browser-saved pools, recent saved-liquidity history, interval changes and compact trend lines.
- Shareable Research Pages with persistent, read-only report snapshots, unique public links, print/PDF and copy-link actions.
- Pool search by token, symbol or pool address.
- Server-side CoinGecko requests, API-key protection and a 60-second in-memory cache.

## Requirements

- Node.js 20 or later.
- A CoinGecko Analyst API key with access to the endpoints used by the app.

## Local setup

1. Clone this repository.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env`.
4. Set `COINGECKO_API_KEY` in `.env`. Never commit your real key.
5. Start the app:

   ```bash
   npm start
   ```

6. Open http://localhost:3000.

For a local `.env` file, install and use a dotenv loader if desired, or export the variables in your shell before starting Node. Render injects environment variables directly into the service process.

## Environment variables

| Variable | Description |
| --- | --- |
| `COINGECKO_API_KEY` | Secret CoinGecko API key |
| `COINGECKO_BASE_URL` | Defaults to the CoinGecko Pro API base URL |
| `PORT` | Server port; defaults to 3000 |

The default base URL and authentication header are configured for a paid/Analyst key. Do not switch to the Demo API host unless your key is a Demo key.

## API routes

- `GET /api/health` — server and key-configuration status (does not expose the key).
- `GET /api/overview` — global market data and coin markets.
- `GET /api/solana/network` — read-only Solana mainnet slot, block height, epoch progress and recent performance samples.
- `GET /api/solana/trending-pools` — trending Solana pools.
- `GET /api/solana/new-pools` — collect the latest new pools and record snapshots when PostgreSQL is configured.
- `GET /api/solana/survival` — tracked pool cohorts, pool-level milestones and DEX comparisons.
- `GET /api/solana/survival.csv` — full tracked-pool research export with milestone observations and retention percentages.
- `GET /api/solana/collector-status` — collection coverage, due queue, retry state and latest snapshot time.
- `GET /api/solana/data-confidence` — freshness bands, repeat-observation coverage, valid baselines, refresh errors and cohort maturity.
- `GET /api/solana/watchlist?addresses=...` — saved registry pools and up to 30 recent liquidity snapshots per selected pool.
- `POST /api/research/share` — publish a generated report snapshot and return its public link.
- `GET /api/research/share/:id` — retrieve a published report snapshot.
- `GET /research/share/:id` — responsive public report page.
- `GET /api/solana/pools?q=...` — search Solana pools.

## Deploy on Render

Create a Node web service connected to this repository:

- Build command: `npm install`
- Start command: `npm start`
- Add environment variable `COINGECKO_API_KEY` in the Render service's Environment settings.
- Keep the key out of GitHub files and frontend JavaScript.

## Data attribution

Market and on-chain data provided by [CoinGecko](https://www.coingecko.com/en/api). Solana pool discovery and liquidity observations are supplied by CoinGecko's GeckoTerminal data; live network telemetry is queried separately from Solana mainnet-beta JSON-RPC.

## Liquidity-survival methodology

The registry preserves when a pool was first discovered (`first_seen_at`) separately from when its first valid positive-liquidity baseline was observed (`baseline_observed_at`). Retention milestones are measured from that baseline timestamp, not from discovery time. For each milestone, the calculation uses the first saved snapshot at or after the milestone. Pools without a valid positive baseline are not included in retention medians until a baseline is available. Snapshot collection is scheduled every 15 minutes while the web service is running, but each pool is refreshed no more than once every six hours. Render's free service may suspend during inactivity, so this schedule does not guarantee continuous collection. No pre-tracking liquidity history is inferred.

## Solana integration

The app includes a read-only integration with Solana mainnet-beta JSON-RPC for live slot, block-height, epoch and recent performance telemetry. It does not connect wallets, sign transactions or submit on-chain actions. Pool discovery and pool-liquidity observations are supplied by CoinGecko/GeckoTerminal; the Solana RPC panel is a separate direct mainnet telemetry integration.

## Hackathon submission checklist

- [ ] Confirm API access for all endpoints used.
- [ ] Deploy a working public demo.
- [ ] Add screenshots or a short product GIF.
- [ ] Record a demo video (maximum 3 minutes, per track instructions).
- [ ] Make the repository public before submission.
- [ ] Verify the README, environment setup and CoinGecko attribution.


## Data confidence and coverage

The Data Confidence & Coverage endpoint describes the state of the saved research dataset rather than assigning a financial or predictive score. Freshness is measured from each pool's latest saved snapshot: fresh means within 12 hours, aging means 12–24 hours, and stale or unobserved means older than 24 hours or no snapshot. Repeat-observation coverage counts pools with at least two saved snapshots. Cohort maturity counts pools whose positive-liquidity baseline is old enough to qualify for a 7-day or 30-day checkpoint; it does not imply that the checkpoint has already been measured. These thresholds are descriptive and should be read alongside the six-hour per-pool collection interval and possible free-service sleep periods.


## Personal pool watchlist

The watchlist stores up to 25 pool addresses in the visitor's browser local storage; it does not require an account or add personal watchlist records to the shared database. Saved pool details and up to 30 most recent recorded liquidity snapshots are loaded from the research registry. The displayed change compares the two latest saved observations and is not a real-time alert or trade signal. Clearing browser storage removes the local saved list.


## Shareable research pages

Generated reports can be published as immutable, read-only snapshots with a random 12-character public identifier. The report is stored in the `shared_research_reports` PostgreSQL table and served at `/research/share/:id`. Anyone with the link can view its report data, charts, sample sizes, methodology and limitations, and print or save it as PDF. A small in-memory per-IP creation limit reduces casual abuse; it is not a substitute for a managed rate limiter. Public report links are not indexed by search engines. Do not include private or sensitive information in reports intended for sharing. Links currently have no expiry or revoke control.


## Research Insights Export Center

The Research Reports workspace includes an export center for the full tracked-pool CSV, a readable TXT summary of the latest generated report, the structured report JSON, public share-link creation and print/save PDF. Report-specific exports become available after a report is generated. The full CSV is generated by the existing `/api/solana/survival.csv` endpoint and includes registry, baseline, snapshot-count and 24H/48H/7D/30D observation and retention fields. All exports reflect saved research observations; they are not live quotes.

## Workspace navigation

The dashboard is organized into direct page views with shareable hash routes: Overview, Network pulse, Market analytics, Launchpad survival, Liquidity shocks, My watchlist, Data confidence, Pool discovery, Research reports, and Radar AI. Navigation works on desktop and mobile, supports browser back/forward and deep links, and keeps existing data panels mounted so their controls and data loaders continue to work. Learn & Q&A remains available as a separate guide page.
