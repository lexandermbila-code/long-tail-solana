# Solana Longtail Radar

A Solana market-discovery dashboard built for the **Long Tail: A Solana Hackathon**.

It combines CoinGecko global market benchmarks with Solana on-chain DEX pool discovery.

## Features

- Global market capitalization, 24-hour volume and Bitcoin dominance.
- SOL price and 24-hour movement.
- Market-watch table with prices, market caps and 7-day sparklines.
- Live Solana mainnet telemetry (slot, block height, epoch progress and recent average TPS) queried through Solana JSON-RPC.\n- Trending Solana liquidity pools with price, 24-hour volume and liquidity.\n- New-pool registry with periodic liquidity snapshots and 7-day/30-day retention measurement as cohorts mature.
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
- `GET /api/solana/network` — read-only Solana mainnet slot, block height, epoch progress and recent performance samples.\n- `GET /api/solana/trending-pools` — trending Solana pools.\n- `GET /api/solana/new-pools` — collect the latest new pools and record snapshots when PostgreSQL is configured.\n- `GET /api/solana/survival` — tracked pool cohorts and observed liquidity retention.
- `GET /api/solana/pools?q=...` — search Solana pools.

## Deploy on Render

Create a Node web service connected to this repository:

- Build command: `npm install`
- Start command: `npm start`
- Add environment variable `COINGECKO_API_KEY` in the Render service's Environment settings.
- Keep the key out of GitHub files and frontend JavaScript.

## Data attribution

Market and on-chain data provided by [CoinGecko](https://www.coingecko.com/en/api). On-chain pool discovery is powered by CoinGecko's GeckoTerminal data.

## Solana integration

The app now includes a read-only integration with Solana mainnet-beta JSON-RPC for live slot, block-height, epoch and recent performance telemetry. It does not connect wallets, sign transactions or submit on-chain actions.

## Hackathon submission checklist

- [ ] Confirm API access for all endpoints used.
- [ ] Deploy a working public demo.
- [ ] Add screenshots or a short product GIF.
- [ ] Record a demo video (maximum 3 minutes, per track instructions).
- [ ] Make the repository public before submission.
- [ ] Verify the README, environment setup and CoinGecko attribution.
