# Hackathon demo and screenshot checklist

This guide is for the Long Tail: A Solana Hackathon — Analytics, Data & Media submission.

- Live app: https://solana-longtail-radar.onrender.com
- Repository: https://github.com/lexandermbila-code/long-tail-solana
- Track listing: https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/
- Hackathon overview: https://superteam.fun/earn/hackathon/long-tail

## Three-minute demo plan

Keep the recording under three minutes. Record the actual live app and actual data returned at recording time. Do not insert mock metrics or imply that a saved observation is real-time.

| Time | Show | Suggested narration |
| --- | --- | --- |
| 0:00–0:20 | Overview | “Solana Longtail Intelligence helps researchers explore Solana's smaller and newer DEX pools, then study what happens to their observed liquidity over time.” |
| 0:20–0:40 | Market analytics and Network pulse | “CoinGecko supplies the global market context and Solana pool data. A separate read-only Solana mainnet RPC integration supplies slot, block height, epoch progress and recent TPS context.” |
| 0:40–1:05 | Pool discovery | Search for a token or browse trending Solana pools. “Pool discovery and liquidity figures come from CoinGecko's on-chain API. Attribute pool discovery and liquidity observations to GeckoTerminal.” |
| 1:05–1:35 | Launchpad survival | Show the cohort and DEX comparison tables. “We compare each pool with its first valid positive-liquidity baseline. A milestone is measured only after the checkpoint has elapsed and a later saved observation exists.” |
| 1:35–2:00 | Liquidity Shock Detector | Show the filters and event table. “This identifies large changes between consecutive saved observations, including drops and recoveries. It is periodic research, not a real-time alert.” |
| 2:00–2:25 | Data confidence and Research reports | Show freshness/repeat coverage and a generated report or export. “Sample counts, freshness and limitations stay visible so readers can judge the evidence.” |
| 2:25–2:45 | Radar AI and close | Ask one supported question. “Radar AI summarises the saved research database; it is data-grounded, not a general-purpose LLM. Solana Longtail Intelligence is a research tool, not a safety audit or trading signal.” |

### Recording tips
- Use a desktop browser at a readable zoom level (around 90–100%).
- Refresh the live app before recording and wait for the overview to finish loading.
- Use the live values shown during the recording; do not narrate fixed figures from an earlier session.
- Avoid spending time on the onboarding tour unless the recording needs to explain the navigation.
- Keep the pointer deliberate and pause briefly after changing pages so judges can read the panel.
- End on the Liquidity Shock Detector or a generated report to leave the core research value visible.
- Upload the video to YouTube, Loom or X and set access so anyone with the link can view it.

## Screenshot capture checklist

The track asks for two to four real product screenshots or a GIF. Capture these from the deployed app after checking that each panel has loaded. Save the original images in `docs/screenshots/` and use PNG format.

1. **01-overview.png** — Overview page showing the market cards and Solana Longtail Intelligence identity.
2. **02-pool-discovery.png** — Pool Discovery page showing the search or trending-pool results.
3. **03-liquidity-shocks.png** — Liquidity Shock Detector with its filters, summary counts and event table.
4. **04-survival-research.png** — Launchpad Survival or Research Reports showing cohort/sample-size context or a generated report.

Use Windows Snipping Tool or `Win + Shift + S`:
1. Open the live app and navigate to the page.
2. Wait until the content is fully loaded; do not capture skeletons or “connecting” placeholders.
3. Press `Win + Shift + S`, choose rectangular snip and capture the application content.
4. Save the PNG using the exact filename above.
5. Check that the image contains no browser password manager, API keys, personal account details or unrelated desktop content.

Do not create fabricated dashboard screenshots or use mock data. If a panel is empty or waiting for enough observations, capture a different loaded panel instead.

## Final submission checklist

- [ ] Open the live app in a fresh browser session and confirm the overview loads.
- [ ] Visit each page from the navigation and check that its controls respond.
- [ ] Check the market overview, Solana network pulse, pool search and trending pools.
- [ ] Check persistence-backed panels: survival, leaderboard, liquidity shocks, data confidence, watchlist and reports.
- [ ] Test one report generation and one export; test a public share link if the database is available.
- [ ] Capture two to four genuine screenshots and commit them under `docs/screenshots/`.
- [ ] Record and publish a demo video no longer than three minutes.
- [ ] Confirm the video is viewable by anyone with the link.
- [ ] Make the GitHub repository public before submission; confirm the README and screenshots are visible without signing in.
- [ ] Submit the live app URL, public repository URL and public demo-video URL in the Analytics, Data & Media track listing.

## Accuracy notes for the demo

- CoinGecko provides market data. GeckoTerminal is credited for on-chain pool discovery and pool-liquidity observations.
- Solana mainnet-beta JSON-RPC provides separate read-only network telemetry.
- The app does not connect wallets, sign transactions or execute trades.
- Liquidity snapshots are saved at most once per pool every six hours while the service is awake; Render free-service sleep can interrupt the 15-minute collection scheduler.
- Retention cohorts use the first valid positive-liquidity baseline and the first saved snapshot at or after each milestone.
- Liquidity shocks compare consecutive saved observations; they are not real-time alerts.
- Radar AI is currently a data-grounded assistant, not a generative LLM.
