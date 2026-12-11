const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.COINGECKO_API_KEY;
const BASE_URL = (process.env.COINGECKO_BASE_URL || "https://pro-api.coingecko.com/api/v3").replace(/\/$/, "");
const IS_PRO = BASE_URL.includes("pro-api.coingecko.com");
const API_HEADER = IS_PRO ? "x-cg-pro-api-key" : "x-cg-demo-api-key";

app.use(express.static(path.join(__dirname, "public")));

const cache = new Map();
async function cg(pathname, params = {}) {
  const url = new URL(BASE_URL + pathname);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  const cacheKey = url.toString();
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.time < 60_000) return cached.data;

  const headers = { accept: "application/json" };
  if (API_KEY) headers[API_HEADER] = API_KEY;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    const detail = await response.text();
    const error = new Error(`CoinGecko returned ${response.status}`);
    error.status = response.status;
    error.detail = detail.slice(0, 500);
    throw error;
  }
  const data = await response.json();
  cache.set(cacheKey, { time: Date.now(), data });
  return data;
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, configured: Boolean(API_KEY), provider: "CoinGecko", timestamp: new Date().toISOString() });
});

app.get("/api/overview", async (_req, res) => {
  try {
    const [global, markets] = await Promise.all([
      cg("/global"),
      cg("/coins/markets", {
        vs_currency: "usd",
        order: "market_cap_desc",
        per_page: 30,
        page: 1,
        sparkline: true,
        price_change_percentage: "24h,7d"
      })
    ]);
    res.json({ global: global.data, markets, updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Overview request failed:", error.message, error.detail || "");
    res.status(error.status || 502).json({
      error: "Could not load CoinGecko market data.",
      hint: !API_KEY ? "Add COINGECKO_API_KEY to your server environment." : "Check your CoinGecko API key, plan access and API base URL."
    });
  }
});

app.get("/api/narratives", async (_req, res) => {
  try {
    const categories = await cg("/coins/categories", { order: "market_cap_change_24h_desc" });
    res.json({ categories: (categories || []).slice(0, 12), updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Narratives request failed:", error.message, error.detail || "");
    res.status(error.status || 502).json({ error: "Could not load sector market data.", hint: "Check CoinGecko API access for the categories endpoint." });
  }
});

app.get("/api/solana/trending-pools", async (_req, res) => {
  try {
    const data = await cg("/onchain/networks/solana/trending_pools", { page: 1 });
    res.json({ pools: data.data || [], included: data.included || [], updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Solana pools request failed:", error.message, error.detail || "");
    res.status(error.status || 502).json({
      error: "Could not load Solana trending pools.",
      hint: "This endpoint may require access enabled for your CoinGecko plan."
    });
  }
});

app.get("/api/solana/pools", async (req, res) => {
  const query = String(req.query.q || "").trim();
  if (!query || query.length > 100) return res.status(400).json({ error: "Enter a token name, symbol or pool address." });
  try {
    const data = await cg("/onchain/search/pools", { query, network: "solana", page: 1 });
    res.json({ pools: data.data || [], included: data.included || [] });
  } catch (error) {
    console.error("Solana search failed:", error.message, error.detail || "");
    res.status(error.status || 502).json({ error: "Search is unavailable right now." });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`Solana Longtail Radar running on port ${PORT}`));