const express = require("express");
const path = require("path");
const { Pool } = require("pg");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.COINGECKO_API_KEY;
const BASE_URL = (process.env.COINGECKO_BASE_URL || "https://pro-api.coingecko.com/api/v3").replace(/\/$/, "");
const IS_PRO = BASE_URL.includes("pro-api.coingecko.com");
const API_HEADER = IS_PRO ? "x-cg-pro-api-key" : "x-cg-demo-api-key";
const db = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
  max: 5
}) : null;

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

async function initDatabase() {
  if (!db) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS shared_research_reports (
      id TEXT PRIMARY KEY,
      report JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      view_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS auth_users (
      wallet_address TEXT PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS auth_sessions (
      session_hash TEXT PRIMARY KEY,
      wallet_address TEXT NOT NULL REFERENCES auth_users(wallet_address) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx ON auth_sessions(expires_at);
    CREATE TABLE IF NOT EXISTS google_auth_users (
      google_sub TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      display_name TEXT,
      picture_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS google_auth_sessions (
      session_hash TEXT PRIMARY KEY,
      google_sub TEXT NOT NULL REFERENCES google_auth_users(google_sub) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS google_auth_sessions_expiry_idx ON google_auth_sessions(expires_at);
    CREATE TABLE IF NOT EXISTS solana_pool_registry (
      pool_address TEXT PRIMARY KEY,
      pool_name TEXT,
      dex_id TEXT,
      base_token_address TEXT,
      base_token_name TEXT,
      base_token_symbol TEXT,
      base_token_image_url TEXT,
      dex_image_url TEXT,
      pool_created_at TIMESTAMPTZ,
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      initial_liquidity_usd NUMERIC,
      initial_volume_24h_usd NUMERIC,
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_liquidity_usd NUMERIC,
      last_volume_24h_usd NUMERIC
    );
    CREATE TABLE IF NOT EXISTS solana_pool_snapshots (
      id BIGSERIAL PRIMARY KEY,
      pool_address TEXT NOT NULL REFERENCES solana_pool_registry(pool_address) ON DELETE CASCADE,
      observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      reserve_in_usd NUMERIC,
      volume_24h_usd NUMERIC,
      base_token_price_usd NUMERIC
    );
    ALTER TABLE solana_pool_registry ADD COLUMN IF NOT EXISTS base_token_image_url TEXT;
    ALTER TABLE solana_pool_registry ADD COLUMN IF NOT EXISTS dex_image_url TEXT;
    ALTER TABLE solana_pool_registry ADD COLUMN IF NOT EXISTS last_refresh_attempt_at TIMESTAMPTZ;
    ALTER TABLE solana_pool_registry ADD COLUMN IF NOT EXISTS refresh_failures INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE solana_pool_registry ADD COLUMN IF NOT EXISTS last_refresh_error TEXT;
    ALTER TABLE solana_pool_registry ADD COLUMN IF NOT EXISTS baseline_observed_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS solana_pool_snapshots_pool_time_idx
      ON solana_pool_snapshots(pool_address, observed_at);
    CREATE INDEX IF NOT EXISTS solana_pool_registry_first_seen_idx
      ON solana_pool_registry(first_seen_at);
    UPDATE solana_pool_registry r
    SET initial_liquidity_usd=s.reserve_in_usd,
        initial_volume_24h_usd=COALESCE(r.initial_volume_24h_usd,s.volume_24h_usd),
        baseline_observed_at=s.observed_at
    FROM (
      SELECT DISTINCT ON (pool_address) pool_address,reserve_in_usd,volume_24h_usd,observed_at
      FROM solana_pool_snapshots
      WHERE reserve_in_usd > 0
      ORDER BY pool_address,observed_at ASC
    ) s
    WHERE r.pool_address=s.pool_address
      AND (r.initial_liquidity_usd IS NULL OR r.initial_liquidity_usd <= 0);
    UPDATE solana_pool_registry r
    SET baseline_observed_at=COALESCE(
      (SELECT MIN(s.observed_at) FROM solana_pool_snapshots s
       WHERE s.pool_address=r.pool_address AND s.reserve_in_usd > 0),
      r.first_seen_at
    )
    WHERE r.initial_liquidity_usd > 0 AND r.baseline_observed_at IS NULL;
  `);
}

function poolFields(pool) {
  const a = pool.attributes || {};
  const rel = pool.relationships || {};
  const baseId = rel.base_token?.data?.id || null;
  const dexId = rel.dex?.data?.id || null;
  const address = a.address || (pool.id || "").split("_").slice(1).join("_");
  return {
    address, name: a.name || "Unnamed pool", dexId, baseId,
    createdAt: a.pool_created_at || null,
    liquidity: a.reserve_in_usd == null ? null : Number(a.reserve_in_usd),
    volume: a.volume_usd?.h24 == null ? null : Number(a.volume_usd.h24),
    price: a.base_token_price_usd == null ? null : Number(a.base_token_price_usd)
  };
}

async function recordPoolSnapshots(pools, included = []) {
  if (!db) throw new Error("Database is not configured.");
  const includedMap = new Map(included.map(item => [item.id, item.attributes || {}]));
  for (const pool of pools) {
    const f = poolFields(pool);
    if (!f.address) continue;
    const token = includedMap.get(f.baseId) || {};
    await db.query(`
      INSERT INTO solana_pool_registry
        (pool_address,pool_name,dex_id,base_token_address,base_token_name,base_token_symbol,base_token_image_url,dex_image_url,pool_created_at,initial_liquidity_usd,baseline_observed_at,initial_volume_24h_usd,last_seen_at,last_liquidity_usd,last_volume_24h_usd)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $10::numeric > 0 THEN NOW() ELSE NULL END,$11,NOW(),$10,$11)
      ON CONFLICT (pool_address) DO UPDATE SET
        pool_name=EXCLUDED.pool_name,
        dex_id=COALESCE(EXCLUDED.dex_id,solana_pool_registry.dex_id),
        base_token_address=COALESCE(EXCLUDED.base_token_address,solana_pool_registry.base_token_address),
        base_token_name=COALESCE(EXCLUDED.base_token_name,solana_pool_registry.base_token_name),
        base_token_symbol=COALESCE(EXCLUDED.base_token_symbol,solana_pool_registry.base_token_symbol),
        base_token_image_url=COALESCE(EXCLUDED.base_token_image_url,solana_pool_registry.base_token_image_url),
        dex_image_url=COALESCE(EXCLUDED.dex_image_url,solana_pool_registry.dex_image_url),
        pool_created_at=COALESCE(EXCLUDED.pool_created_at,solana_pool_registry.pool_created_at),
        initial_liquidity_usd=CASE WHEN solana_pool_registry.initial_liquidity_usd IS NULL OR solana_pool_registry.initial_liquidity_usd <= 0 THEN EXCLUDED.initial_liquidity_usd ELSE solana_pool_registry.initial_liquidity_usd END,
        baseline_observed_at=CASE WHEN (solana_pool_registry.initial_liquidity_usd IS NULL OR solana_pool_registry.initial_liquidity_usd <= 0) AND EXCLUDED.initial_liquidity_usd > 0 THEN NOW() ELSE solana_pool_registry.baseline_observed_at END,
        initial_volume_24h_usd=COALESCE(solana_pool_registry.initial_volume_24h_usd,EXCLUDED.initial_volume_24h_usd),
        last_seen_at=NOW(),
        last_liquidity_usd=EXCLUDED.last_liquidity_usd,
        last_volume_24h_usd=EXCLUDED.last_volume_24h_usd
    `, [f.address,f.name,f.dexId,token.address || null,token.name || null,token.symbol || null,token.image_url || token.image?.thumb || null,(includedMap.get(f.dexId) || {}).image_url || null,f.createdAt,f.liquidity,f.volume]);
    const recent = await db.query(
      "SELECT observed_at FROM solana_pool_snapshots WHERE pool_address=$1 ORDER BY observed_at DESC LIMIT 1",
      [f.address]
    );
    if (!recent.rows.length || Date.now() - new Date(recent.rows[0].observed_at).getTime() >= 6 * 60 * 60 * 1000) {
      await db.query(
        "INSERT INTO solana_pool_snapshots (pool_address,reserve_in_usd,volume_24h_usd,base_token_price_usd) VALUES ($1,$2,$3,$4)",
        [f.address,f.liquidity,f.volume,f.price]
      );
    }
  }
}


const SOLANA_RPC_URL = "https://api.mainnet-beta.solana.com";
let solanaNetworkCache = { time: 0, data: null };
async function solanaRpc(method, params = []) {
  const response = await fetch(SOLANA_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: method, method, params }),
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) throw new Error(`Solana RPC returned ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || "Solana RPC request failed");
  return payload.result;
}

app.get("/api/solana/network", async (_req, res) => {
  if (solanaNetworkCache.data && Date.now() - solanaNetworkCache.time < 30_000) {
    return res.json(solanaNetworkCache.data);
  }
  try {
    const [slot, blockHeight, epoch, samples] = await Promise.all([
      solanaRpc("getSlot", [{ commitment: "confirmed" }]),
      solanaRpc("getBlockHeight", [{ commitment: "confirmed" }]),
      solanaRpc("getEpochInfo", [{ commitment: "confirmed" }]),
      solanaRpc("getRecentPerformanceSamples", [5])
    ]);
    const sampleRows = Array.isArray(samples) ? samples : [];
    const totalTransactions = sampleRows.reduce((sum, sample) => sum + Number(sample.numTransactions || 0), 0);
    const totalSeconds = sampleRows.reduce((sum, sample) => sum + Number(sample.samplePeriodSecs || 0), 0);
    const result = {
      slot,
      blockHeight,
      epoch: epoch.epoch,
      epochProgress: epoch.slotsInEpoch ? Number((epoch.slotIndex / epoch.slotsInEpoch * 100).toFixed(1)) : null,
      recentTransactions: totalTransactions,
      averageTps: totalSeconds ? Number((totalTransactions / totalSeconds).toFixed(1)) : null,
      sampleCount: sampleRows.length,
      updatedAt: new Date().toISOString(),
      source: "Solana mainnet-beta JSON-RPC"
    };
    solanaNetworkCache = { time: Date.now(), data: result };
    res.json(result);
  } catch (error) {
    console.error("Solana network status failed:", error.message);
    res.status(502).json({ error: "Solana mainnet network data is temporarily unavailable.", hint: error.message });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, configured: Boolean(API_KEY), databaseConfigured: Boolean(db), provider: "CoinGecko", timestamp: new Date().toISOString() });
});

app.get("/api/overview", async (_req, res) => {
  try {
    const [global, markets] = await Promise.all([
      cg("/global"),
      cg("/coins/markets", { vs_currency:"usd",order:"market_cap_desc",per_page:30,page:1,sparkline:true,price_change_percentage:"24h,7d" })
    ]);
    res.json({ global:global.data,markets,updatedAt:new Date().toISOString() });
  } catch (error) {
    console.error("Overview request failed:",error.message,error.detail || "");
    res.status(error.status || 502).json({ error:"Could not load CoinGecko market data.",hint:!API_KEY ? "Add COINGECKO_API_KEY to your server environment." : "Check your CoinGecko API key, plan access and API base URL." });
  }
});

app.get("/api/narratives", async (_req,res) => {
  try {
    const categories = await cg("/coins/categories",{order:"market_cap_change_24h_desc"});
    res.json({categories:(categories || []).slice(0,12),updatedAt:new Date().toISOString()});
  } catch(error) {
    console.error("Narratives request failed:",error.message,error.detail || "");
    res.status(error.status || 502).json({error:"Could not load sector market data.",hint:"Check CoinGecko API access for the categories endpoint."});
  }
});

app.get("/api/solana/trending-pools", async (_req,res) => {
  try {
    const data = await cg("/onchain/networks/solana/trending_pools",{page:1});
    res.json({pools:data.data || [],included:data.included || [],updatedAt:new Date().toISOString()});
  } catch(error) {
    console.error("Solana pools request failed:",error.message,error.detail || "");
    res.status(error.status || 502).json({error:"Could not load Solana trending pools.",hint:"This endpoint may require access enabled for your CoinGecko plan."});
  }
});

app.get("/api/solana/pools", async (req,res) => {
  const query = String(req.query.q || "").trim();
  if (!query || query.length > 100) return res.status(400).json({error:"Enter a token name, symbol or pool address."});
  try {
    const data = await cg("/onchain/search/pools",{query,network:"solana",page:1});
    res.json({pools:data.data || [],included:data.included || []});
  } catch(error) {
    console.error("Solana search failed:",error.message,error.detail || "");
    res.status(error.status || 502).json({error:"Search is unavailable right now."});
  }
});

app.get("/api/solana/survival", async (_req,res) => {
  if (!db) return res.status(503).json({error:"Survival tracking database is not connected yet."});
  try {
    const [summary, cohorts, dexComparisons, rows] = await Promise.all([
      db.query(`
        SELECT COUNT(*)::int AS tracked_pools,
          COUNT(*) FILTER (WHERE first_seen_at >= NOW() - INTERVAL '7 days')::int AS added_7d,
          COUNT(*) FILTER (WHERE first_seen_at >= NOW() - INTERVAL '30 days')::int AS added_30d,
          COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '24 hours')::int AS seen_24h
        FROM solana_pool_registry
      `),
      db.query(`
        WITH milestones AS (
          SELECT '24H'::text AS label, INTERVAL '24 hours' AS age
          UNION ALL SELECT '48H', INTERVAL '48 hours'
          UNION ALL SELECT '7D', INTERVAL '7 days'
          UNION ALL SELECT '30D', INTERVAL '30 days'
        ), cohort AS (
          SELECT m.label,m.age,r.first_seen_at,r.baseline_observed_at,r.initial_liquidity_usd,s.reserve_in_usd
          FROM milestones m
          CROSS JOIN solana_pool_registry r
          LEFT JOIN LATERAL (
            SELECT reserve_in_usd
            FROM solana_pool_snapshots
            WHERE pool_address=r.pool_address
              AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + m.age
            ORDER BY observed_at ASC
            LIMIT 1
          ) s ON TRUE
        )
        SELECT label,
          COUNT(*) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW())::int AS eligible,
          COUNT(*) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW()
            AND initial_liquidity_usd > 0 AND reserve_in_usd IS NOT NULL)::int AS measured,
          COUNT(*) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW()
            AND initial_liquidity_usd > 0 AND reserve_in_usd >= initial_liquidity_usd)::int AS retained_or_grown,
          COUNT(*) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW()
            AND initial_liquidity_usd > 0 AND reserve_in_usd < initial_liquidity_usd)::int AS below_baseline,
          percentile_cont(0.5) WITHIN GROUP (
            ORDER BY (reserve_in_usd / NULLIF(initial_liquidity_usd,0) * 100)::double precision
          ) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW()
            AND initial_liquidity_usd > 0 AND reserve_in_usd IS NOT NULL) AS median_retention
        FROM cohort
        GROUP BY label,age
        ORDER BY age
      `),
      db.query(`
        WITH milestones AS (
          SELECT '24H'::text AS label, INTERVAL '24 hours' AS age, 1 AS sort_order
          UNION ALL SELECT '48H', INTERVAL '48 hours', 2
          UNION ALL SELECT '7D', INTERVAL '7 days', 3
          UNION ALL SELECT '30D', INTERVAL '30 days', 4
        ), cohort AS (
          SELECT COALESCE(r.dex_id,'Unknown DEX') AS dex_id,m.label,m.age,m.sort_order,
            r.first_seen_at,r.baseline_observed_at,r.initial_liquidity_usd,s.reserve_in_usd
          FROM milestones m
          CROSS JOIN solana_pool_registry r
          LEFT JOIN LATERAL (
            SELECT reserve_in_usd
            FROM solana_pool_snapshots
            WHERE pool_address=r.pool_address
              AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + m.age
            ORDER BY observed_at ASC
            LIMIT 1
          ) s ON TRUE
        )
        SELECT dex_id,label,sort_order,
          COUNT(*) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW())::int AS eligible,
          COUNT(*) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW()
            AND initial_liquidity_usd > 0 AND reserve_in_usd IS NOT NULL)::int AS measured,
          COUNT(*) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW()
            AND initial_liquidity_usd > 0 AND reserve_in_usd >= initial_liquidity_usd)::int AS retained_or_grown,
          percentile_cont(0.5) WITHIN GROUP (
            ORDER BY (reserve_in_usd / NULLIF(initial_liquidity_usd,0) * 100)::double precision
          ) FILTER (WHERE COALESCE(baseline_observed_at,first_seen_at) + age <= NOW()
            AND initial_liquidity_usd > 0 AND reserve_in_usd IS NOT NULL) AS median_retention
        FROM cohort
        GROUP BY dex_id,label,sort_order
        ORDER BY dex_id,sort_order
      `),
      db.query(`
        SELECT r.pool_address,r.pool_name,r.dex_id,r.base_token_symbol,r.base_token_image_url,r.dex_image_url,r.pool_created_at,
          r.first_seen_at,r.baseline_observed_at,r.last_seen_at,r.initial_liquidity_usd,r.last_liquidity_usd,
          s24.reserve_in_usd AS liquidity_24h,s24.observed_at AS observed_24h,
          s48.reserve_in_usd AS liquidity_48h,s48.observed_at AS observed_48h,
          s7.reserve_in_usd AS liquidity_7d,s7.observed_at AS observed_7d,
          s30.reserve_in_usd AS liquidity_30d,s30.observed_at AS observed_30d,
          (SELECT COUNT(*)::int FROM solana_pool_snapshots sx WHERE sx.pool_address=r.pool_address) AS snapshots
        FROM solana_pool_registry r
        LEFT JOIN LATERAL (
          SELECT reserve_in_usd,observed_at FROM solana_pool_snapshots
          WHERE pool_address=r.pool_address AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + INTERVAL '24 hours'
          ORDER BY observed_at ASC LIMIT 1
        ) s24 ON TRUE
        LEFT JOIN LATERAL (
          SELECT reserve_in_usd,observed_at FROM solana_pool_snapshots
          WHERE pool_address=r.pool_address AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + INTERVAL '48 hours'
          ORDER BY observed_at ASC LIMIT 1
        ) s48 ON TRUE
        LEFT JOIN LATERAL (
          SELECT reserve_in_usd,observed_at FROM solana_pool_snapshots
          WHERE pool_address=r.pool_address AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + INTERVAL '7 days'
          ORDER BY observed_at ASC LIMIT 1
        ) s7 ON TRUE
        LEFT JOIN LATERAL (
          SELECT reserve_in_usd,observed_at FROM solana_pool_snapshots
          WHERE pool_address=r.pool_address AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + INTERVAL '30 days'
          ORDER BY observed_at ASC LIMIT 1
        ) s30 ON TRUE
        ORDER BY r.first_seen_at DESC
      `)
    ]);
    const pools = rows.rows.map(p => {
      const initial = p.initial_liquidity_usd == null ? null : Number(p.initial_liquidity_usd);
      const current = p.last_liquidity_usd == null ? null : Number(p.last_liquidity_usd);
      const at24 = p.liquidity_24h == null ? null : Number(p.liquidity_24h);
      const at48 = p.liquidity_48h == null ? null : Number(p.liquidity_48h);
      const at7 = p.liquidity_7d == null ? null : Number(p.liquidity_7d);
      const at30 = p.liquidity_30d == null ? null : Number(p.liquidity_30d);
      return {...p,initial_liquidity_usd:initial,last_liquidity_usd:current,liquidity_24h:at24,liquidity_48h:at48,liquidity_7d:at7,liquidity_30d:at30,
        retention_24h:initial > 0 && at24 != null ? Number((at24/initial*100).toFixed(1)) : null,
        retention_48h:initial > 0 && at48 != null ? Number((at48/initial*100).toFixed(1)) : null,
        retention_7d:initial > 0 && at7 != null ? Number((at7/initial*100).toFixed(1)) : null,
        retention_30d:initial > 0 && at30 != null ? Number((at30/initial*100).toFixed(1)) : null};
    });
    res.json({summary:summary.rows[0],cohorts:cohorts.rows,dexComparisons:dexComparisons.rows,pools,methodology:"Retention compares each pool's first valid positive-liquidity baseline with the first saved snapshot at or after 24 hours, 48 hours, 7 days or 30 days from that baseline observation. Pools without a valid baseline are excluded until one is recorded. Snapshots are collected at most once every six hours while the service is running. Historical values before tracking began are not inferred; pending milestones mean the required observation has not yet been recorded.",updatedAt:new Date().toISOString()});
  } catch(error) {
    console.error("Survival query failed:",error.message);
    res.status(500).json({error:"Could not read pool survival data."});
  }
});



app.get("/api/solana/watchlist", async (req,res) => {
  if (!db) return res.status(503).json({error:"Research database is not connected."});
  const addresses=String(req.query.addresses||"").split(",").map(v=>v.trim()).filter(Boolean);
  if (!addresses.length) return res.json({pools:[],updatedAt:new Date().toISOString()});
  if (addresses.length>25 || addresses.some(v=>v.length>160)) return res.status(400).json({error:"Watchlist supports up to 25 valid pool addresses."});
  try {
    const result=await db.query(`
      SELECT r.pool_address,r.pool_name,r.dex_id,r.base_token_symbol,r.base_token_image_url,
        r.initial_liquidity_usd,r.last_liquidity_usd,r.last_seen_at,
        COALESCE((
          SELECT json_agg(json_build_object('observed_at',h.observed_at,'liquidity_usd',h.reserve_in_usd)
            ORDER BY h.observed_at ASC)
          FROM (
            SELECT observed_at,reserve_in_usd FROM solana_pool_snapshots
            WHERE pool_address=r.pool_address ORDER BY observed_at DESC LIMIT 30
          ) h
        ),'[]'::json) AS history
      FROM solana_pool_registry r
      WHERE r.pool_address=ANY($1::text[])
      ORDER BY r.last_seen_at DESC
    `,[addresses]);
    res.setHeader("Cache-Control","no-store");
    res.json({pools:result.rows,updatedAt:new Date().toISOString()});
  } catch(error) {
    console.error("Watchlist query failed:",error.message);
    res.status(500).json({error:"Could not load saved pool observations."});
  }
});

app.get("/api/solana/survival.csv", async (_req,res) => {
  if (!db) return res.status(503).json({error:"Survival tracking database is not connected yet."});
  try {
    const result = await db.query(`
      SELECT r.pool_address,r.pool_name,r.dex_id,r.base_token_symbol,
        r.pool_created_at,r.first_seen_at,r.baseline_observed_at,r.last_seen_at,
        r.initial_liquidity_usd,r.last_liquidity_usd,
        s24.reserve_in_usd AS liquidity_24h,s24.observed_at AS observed_24h,
        s48.reserve_in_usd AS liquidity_48h,s48.observed_at AS observed_48h,
        s7.reserve_in_usd AS liquidity_7d,s7.observed_at AS observed_7d,
        s30.reserve_in_usd AS liquidity_30d,s30.observed_at AS observed_30d,
        (SELECT COUNT(*)::int FROM solana_pool_snapshots sx WHERE sx.pool_address=r.pool_address) AS snapshots
      FROM solana_pool_registry r
      LEFT JOIN LATERAL (
        SELECT reserve_in_usd,observed_at FROM solana_pool_snapshots
        WHERE pool_address=r.pool_address AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + INTERVAL '24 hours'
        ORDER BY observed_at ASC LIMIT 1
      ) s24 ON TRUE
      LEFT JOIN LATERAL (
        SELECT reserve_in_usd,observed_at FROM solana_pool_snapshots
        WHERE pool_address=r.pool_address AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + INTERVAL '48 hours'
        ORDER BY observed_at ASC LIMIT 1
      ) s48 ON TRUE
      LEFT JOIN LATERAL (
        SELECT reserve_in_usd,observed_at FROM solana_pool_snapshots
        WHERE pool_address=r.pool_address AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + INTERVAL '7 days'
        ORDER BY observed_at ASC LIMIT 1
      ) s7 ON TRUE
      LEFT JOIN LATERAL (
        SELECT reserve_in_usd,observed_at FROM solana_pool_snapshots
        WHERE pool_address=r.pool_address AND observed_at >= COALESCE(r.baseline_observed_at,r.first_seen_at) + INTERVAL '30 days'
        ORDER BY observed_at ASC LIMIT 1
      ) s30 ON TRUE
      ORDER BY r.first_seen_at DESC
    `);
    const columns = [
      "pool_address","pool_name","dex_id","base_token_symbol","pool_created_at","first_seen_at","baseline_observed_at","last_seen_at",
      "baseline_liquidity_usd","last_observed_liquidity_usd","snapshots_count",
      "liquidity_24h_usd","observed_24h_at","retention_24h_pct",
      "liquidity_48h_usd","observed_48h_at","retention_48h_pct",
      "liquidity_7d_usd","observed_7d_at","retention_7d_pct",
      "liquidity_30d_usd","observed_30d_at","retention_30d_pct"
    ];
    const csvCell = value => {
      if (value === null || value === undefined) return "";
      const text = value instanceof Date ? value.toISOString() : String(value);
      return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g,'""') + '"' : text;
    };
    const retention = (liquidity, baseline) =>
      liquidity != null && baseline != null && Number(baseline) > 0
        ? Number((Number(liquidity) / Number(baseline) * 100).toFixed(1)) : null;
    const lines = [columns.join(",")];
    for (const p of result.rows) {
      const baseline = p.initial_liquidity_usd;
      const values = [
        p.pool_address,p.pool_name,p.dex_id,p.base_token_symbol,p.pool_created_at,p.first_seen_at,p.baseline_observed_at,p.last_seen_at,
        baseline,p.last_liquidity_usd,p.snapshots,
        p.liquidity_24h,p.observed_24h,retention(p.liquidity_24h,baseline),
        p.liquidity_48h,p.observed_48h,retention(p.liquidity_48h,baseline),
        p.liquidity_7d,p.observed_7d,retention(p.liquidity_7d,baseline),
        p.liquidity_30d,p.observed_30d,retention(p.liquidity_30d,baseline)
      ];
      lines.push(values.map(csvCell).join(","));
    }
    res.setHeader("Content-Type","text/csv; charset=utf-8");
    res.setHeader("Content-Disposition",'attachment; filename="solana-longtail-liquidity-research.csv"');
    res.send("\uFEFF" + lines.join("\r\n"));
  } catch(error) {
    console.error("Survival CSV export failed:",error.message);
    res.status(500).json({error:"Could not export the pool research dataset."});
  }
});

const TRACKED_POOL_REFRESH_BATCH = 100;
const POOL_SNAPSHOT_INTERVAL_MS = 6 * 60 * 60 * 1000;
const POOL_REFRESH_CONCURRENCY = 5;
let poolCollectionInProgress = false;
const collectorStatus = {
  running:false, startedAt:null, finishedAt:null, lastRun:null, lastError:null
};

async function refreshTrackedPools(limit = TRACKED_POOL_REFRESH_BATCH) {
  if (!db) return {attempted:0,refreshed:0,failed:0};
  const due = await db.query(`
    SELECT r.pool_address
    FROM solana_pool_registry r
    WHERE NOT EXISTS (
      SELECT 1 FROM solana_pool_snapshots s
      WHERE s.pool_address = r.pool_address
        AND s.observed_at > NOW() - ($2 * INTERVAL '1 millisecond')
    )
      AND (
        r.last_refresh_attempt_at IS NULL
        OR r.last_refresh_attempt_at <= NOW() -
          (LEAST(60, 5 * POWER(2, LEAST(COALESCE(r.refresh_failures,0),4)))::int * INTERVAL '1 minute')
      )
    ORDER BY COALESCE(
      (SELECT MAX(s2.observed_at) FROM solana_pool_snapshots s2 WHERE s2.pool_address = r.pool_address),
      '-infinity'::timestamptz
    ) ASC, r.first_seen_at ASC
    LIMIT $1
  `,[limit,POOL_SNAPSHOT_INTERVAL_MS]);

  let refreshed = 0;
  let failed = 0;
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= due.rows.length) return;
      const row = due.rows[index];
      try {
        await db.query(
          "UPDATE solana_pool_registry SET last_refresh_attempt_at=NOW() WHERE pool_address=$1",
          [row.pool_address]
        );
        const detail = await cg(`/onchain/networks/solana/pools/${encodeURIComponent(row.pool_address)}`);
        if (!detail.data) throw new Error("Pool detail response did not include pool data.");
        await recordPoolSnapshots([detail.data],detail.included || []);
        await db.query(
          "UPDATE solana_pool_registry SET refresh_failures=0,last_refresh_error=NULL WHERE pool_address=$1",
          [row.pool_address]
        );
        refreshed += 1;
      } catch (error) {
        failed += 1;
        const message = String(error.detail || error.message || "Unknown refresh error").slice(0,500);
        await db.query(
          "UPDATE solana_pool_registry SET last_refresh_attempt_at=NOW(),refresh_failures=COALESCE(refresh_failures,0)+1,last_refresh_error=$2 WHERE pool_address=$1",
          [row.pool_address,message]
        ).catch(updateError => console.error("Could not save pool refresh failure:",updateError.message));
        console.error(`Tracked pool refresh failed for ${row.pool_address}:`,message);
      }
    }
  }
  const workers = Math.min(POOL_REFRESH_CONCURRENCY,due.rows.length);
  await Promise.all(Array.from({length:workers},() => worker()));
  return {attempted:due.rows.length,refreshed,failed};
}

async function getCollectorDatabaseStatus() {
  if (!db) return null;
  const result = await db.query(`
    SELECT
      COUNT(*)::int AS tracked_pools,
      COUNT(*) FILTER (WHERE initial_liquidity_usd > 0)::int AS pools_with_valid_baseline,
      COUNT(*) FILTER (WHERE refresh_failures > 0)::int AS pools_with_refresh_errors,
      COUNT(*) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM solana_pool_snapshots s
        WHERE s.pool_address=r.pool_address
          AND s.observed_at > NOW() - (${POOL_SNAPSHOT_INTERVAL_MS} * INTERVAL '1 millisecond')
      ))::int AS due_total,
      COUNT(*) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM solana_pool_snapshots s
        WHERE s.pool_address=r.pool_address
          AND s.observed_at > NOW() - (${POOL_SNAPSHOT_INTERVAL_MS} * INTERVAL '1 millisecond')
      ) AND (last_refresh_attempt_at IS NULL OR last_refresh_attempt_at <= NOW() -
        (LEAST(60, 5 * POWER(2, LEAST(COALESCE(refresh_failures,0),4)))::int * INTERVAL '1 minute')
      ))::int AS due_ready,
      COUNT(*) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM solana_pool_snapshots s
        WHERE s.pool_address=r.pool_address
          AND s.observed_at > NOW() - (${POOL_SNAPSHOT_INTERVAL_MS} * INTERVAL '1 millisecond')
      ) AND last_refresh_attempt_at IS NOT NULL AND last_refresh_attempt_at > NOW() -
        (LEAST(60, 5 * POWER(2, LEAST(COALESCE(refresh_failures,0),4)))::int * INTERVAL '1 minute')
      ))::int AS retry_wait,
      (SELECT COUNT(*)::int FROM solana_pool_snapshots) AS total_snapshots,
      (SELECT MAX(observed_at) FROM solana_pool_snapshots) AS latest_snapshot_at
    FROM solana_pool_registry r
  `);
  return result.rows[0];
}

async function collectNewPools() {
  if (poolCollectionInProgress) {
    return {skipped:true,reason:"A pool collection run is already in progress.",count:0,recorded:Boolean(db)};
  }
  poolCollectionInProgress = true;
  collectorStatus.running = true;
  collectorStatus.startedAt = new Date().toISOString();
  collectorStatus.lastError = null;
  try {
    const data = await cg("/onchain/networks/solana/new_pools",{page:1});
    const pools = data.data || [];
    if (db && pools.length) await recordPoolSnapshots(pools,data.included || []);
    const refresh = await refreshTrackedPools();
    const run = {
      count:pools.length,refreshed:refresh.refreshed,refreshAttempted:refresh.attempted,
      refreshFailed:refresh.failed,updatedAt:new Date().toISOString()
    };
    collectorStatus.lastRun = run;
    collectorStatus.finishedAt = run.updatedAt;
    return {
      pools,included:data.included || [],recorded:Boolean(db),...run
    };
  } catch (error) {
    collectorStatus.lastError = String(error.detail || error.message || "Collection failed").slice(0,500);
    collectorStatus.finishedAt = new Date().toISOString();
    throw error;
  } finally {
    collectorStatus.running = false;
    poolCollectionInProgress = false;
  }
}

app.post("/api/solana/collector/run", async (req,res) => {
  const expected = process.env.COLLECTOR_TOKEN || "";
  const authorization = req.get("authorization") || "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  const authorized = expectedBuffer.length > 0 &&
    suppliedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(suppliedBuffer,expectedBuffer);
  if (!authorized) return res.status(401).json({error:"Unauthorized collector request."});
  if (!db) return res.status(503).json({error:"Collection database is not connected."});
  try {
    const result = await collectNewPools();
    if (result.skipped) {
      return res.status(409).json({error:"Collector is already running; retry shortly."});
    }
    res.setHeader("Cache-Control","no-store");
    res.json({
      skipped:Boolean(result.skipped),
      reason:result.reason || null,
      newPools:result.count || 0,
      refreshed:result.refreshed || 0,
      attempted:result.refreshAttempted || 0,
      failed:result.refreshFailed || 0,
      updatedAt:result.updatedAt || new Date().toISOString()
    });
  } catch (error) {
    console.error("Scheduled collector request failed:",error.message,error.detail || "");
    res.status(error.status || 502).json({error:"Scheduled collection failed."});
  }
});

app.get("/api/solana/data-confidence", async (_req,res) => {
  if (!db) return res.status(503).json({error:"Research database is not connected."});
  try {
    const result=await db.query(`
      WITH per_pool AS (
        SELECT r.pool_address,r.initial_liquidity_usd,r.baseline_observed_at,r.first_seen_at,
          r.refresh_failures,r.last_refresh_attempt_at,
          COUNT(s.id)::int AS snapshot_count,
          MAX(s.observed_at) AS latest_observation_at
        FROM solana_pool_registry r
        LEFT JOIN solana_pool_snapshots s ON s.pool_address=r.pool_address
        GROUP BY r.pool_address,r.initial_liquidity_usd,r.baseline_observed_at,r.first_seen_at,
          r.refresh_failures,r.last_refresh_attempt_at
      )
      SELECT COUNT(*)::int AS tracked_pools,
        COUNT(*) FILTER(WHERE initial_liquidity_usd>0)::int AS valid_baselines,
        COUNT(*) FILTER(WHERE snapshot_count>=2)::int AS pools_with_repeat_observations,
        COUNT(*) FILTER(WHERE latest_observation_at>=NOW()-INTERVAL '12 hours')::int AS fresh_12h,
        COUNT(*) FILTER(WHERE latest_observation_at>=NOW()-INTERVAL '24 hours')::int AS observed_24h,
        COUNT(*) FILTER(WHERE latest_observation_at IS NULL OR latest_observation_at<NOW()-INTERVAL '24 hours')::int AS stale_or_unobserved_24h,
        COUNT(*) FILTER(WHERE refresh_failures>0)::int AS pools_with_refresh_errors,
        COALESCE(SUM(snapshot_count),0)::int AS total_snapshots,
        MAX(latest_observation_at) AS latest_snapshot_at,
        MAX(last_refresh_attempt_at) AS latest_refresh_attempt_at,
        COUNT(*) FILTER(WHERE initial_liquidity_usd>0
          AND COALESCE(baseline_observed_at,first_seen_at)<=NOW()-INTERVAL '7 days')::int AS eligible_7d,
        COUNT(*) FILTER(WHERE initial_liquidity_usd>0
          AND COALESCE(baseline_observed_at,first_seen_at)<=NOW()-INTERVAL '30 days')::int AS eligible_30d
      FROM per_pool
    `);
    const d=result.rows[0];
    const pct=(n,total)=>total?Number((Number(n)/Number(total)*100).toFixed(1)):0;
    res.setHeader("Cache-Control","no-store");
    res.json({
      ...d,
      freshnessPercent:pct(d.fresh_12h,d.tracked_pools),
      repeatObservationPercent:pct(d.pools_with_repeat_observations,d.tracked_pools),
      baselinePercent:pct(d.valid_baselines,d.tracked_pools),
      freshnessBands:{freshHours:12,staleHours:24},
      maturity:{eligible7d:Number(d.eligible_7d||0),eligible30d:Number(d.eligible_30d||0)},
      methodology:"Freshness is based on the latest saved pool snapshot: fresh is within 12 hours, aging is 12–24 hours, and stale or unobserved is older than 24 hours or has no snapshot. Repeat-observation coverage counts pools with at least two saved snapshots. 7D and 30D maturity counts pools whose valid positive-liquidity baseline is old enough to qualify; these counts do not mean the milestone snapshot has been measured.",
      generatedAt:new Date().toISOString()
    });
  } catch(error) {
    console.error("Data confidence query failed:",error.message);
    res.status(500).json({error:"Could not calculate data confidence and coverage."});
  }
});

app.get("/api/solana/collector-status", async (_req,res) => {
  try {
    const database = await getCollectorDatabaseStatus();
    res.json({
      collector:{
        ...collectorStatus,
        batchSize:TRACKED_POOL_REFRESH_BATCH,
        concurrency:POOL_REFRESH_CONCURRENCY,
        snapshotIntervalHours:POOL_SNAPSHOT_INTERVAL_MS / 3_600_000,
        scheduleMinutes:15
      },
      database,
      coveragePercent:database && database.tracked_pools
        ? Number(((database.tracked_pools - database.due_total) / database.tracked_pools * 100).toFixed(1))
        : 0,
      updatedAt:new Date().toISOString()
    });
  } catch (error) {
    console.error("Collector status query failed:",error.message);
    res.status(500).json({error:"Could not read snapshot collection status."});
  }
});

app.get("/api/solana/new-pools", async (_req,res) => {
  try {
    res.json(await collectNewPools());
  } catch(error) {
    console.error("New pool collection failed:",error.message,error.detail || "");
    res.status(error.status || 502).json({error:"Could not collect new Solana pools.",hint:error.message});
  }
});



/* Research Report Generator: filtered, reproducible summaries from saved pool observations. */

const shareCreationWindow = new Map();
app.post("/api/research/share", express.json({limit:"200kb"}), async (req,res) => {
  if (!db) return res.status(503).json({error:"Research database is not connected."});
  const now=Date.now(), ip=req.ip||req.socket.remoteAddress||"unknown";
  const prior=shareCreationWindow.get(ip)||{start:now,count:0};
  if (now-prior.start>60_000) { prior.start=now; prior.count=0; }
  if (prior.count>=6) return res.status(429).json({error:"Too many share links created. Please wait a minute and try again."});
  prior.count++; shareCreationWindow.set(ip,prior);
  const report=req.body?.report;
  if (!report || typeof report!=="object" || typeof report.title!=="string" ||
      !report.summary || !Array.isArray(report.series) || !Array.isArray(report.topPools) ||
      !Array.isArray(report.limitations) || !report.filters || typeof report.methodology!=="string") {
    return res.status(400).json({error:"A complete generated research report is required."});
  }
  if (report.series.length>120 || report.topPools.length>10 || report.limitations.length>10 ||
      Buffer.byteLength(JSON.stringify(report),"utf8")>180_000) {
    return res.status(413).json({error:"This report is too large to publish."});
  }
  const id=crypto.randomBytes(9).toString("base64url");
  try {
    await db.query("INSERT INTO shared_research_reports(id,report) VALUES($1,$2::jsonb)",[id,JSON.stringify(report)]);
    res.setHeader("Cache-Control","no-store");
    res.status(201).json({id,path:"/research/share/"+id});
  } catch(error) {
    console.error("Share report creation failed:",error.message);
    res.status(500).json({error:"Could not publish this report."});
  }
});
app.get("/api/research/share/:id", async (req,res) => {
  if (!db) return res.status(503).json({error:"Research database is not connected."});
  const id=String(req.params.id||"");
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return res.status(404).json({error:"Shared report not found."});
  try {
    const result=await db.query("UPDATE shared_research_reports SET view_count=view_count+1 WHERE id=$1 RETURNING report,created_at,view_count",[id]);
    if (!result.rows.length) return res.status(404).json({error:"This shared report does not exist or is no longer available."});
    res.setHeader("Cache-Control","no-store");
    res.json({report:result.rows[0].report,createdAt:result.rows[0].created_at,views:Number(result.rows[0].view_count)});
  } catch(error) {
    console.error("Shared report retrieval failed:",error.message);
    res.status(500).json({error:"Could not load this shared report."});
  }
});
app.get("/research/share/:id", (req,res) => {
  if (!/^[A-Za-z0-9_-]{12}$/.test(String(req.params.id||""))) return res.status(404).send("Shared report not found.");
  res.sendFile(path.join(__dirname,"public","shared-report.html"));
});

app.get("/api/research/options", async (_req,res) => {
  if (!db) return res.status(503).json({error:"Research database is not connected."});
  try {
    const [dexes,pools]=await Promise.all([
      db.query("SELECT DISTINCT dex_id FROM solana_pool_registry WHERE dex_id IS NOT NULL ORDER BY dex_id LIMIT 100"),
      db.query("SELECT pool_address,pool_name,base_token_symbol,dex_id FROM solana_pool_registry ORDER BY last_seen_at DESC LIMIT 500")
    ]);
    res.setHeader("Cache-Control","no-store");
    res.json({dexes:dexes.rows.map(r=>r.dex_id),pools:pools.rows});
  } catch(error) {
    console.error("Research report options failed:",error.message);
    res.status(500).json({error:"Could not load report filters."});
  }
});
app.post("/api/research/report", express.json({limit:"8kb"}), async (req,res) => {
  if (!db) return res.status(503).json({error:"Research database is not connected."});
  const dex=String(req.body?.dex||"").trim().slice(0,100);
  const pool=String(req.body?.pool||"").trim().slice(0,120);
  const period=String(req.body?.period||"30").trim();
  const daysMap={"1":1,"7":7,"30":30,"90":90,"all":null};
  if (!(period in daysMap)) return res.status(400).json({error:"Choose a valid reporting period."});
  if (pool && !/^[A-Za-z0-9_-]{20,120}$/.test(pool)) return res.status(400).json({error:"The selected pool address is invalid."});
  const days=daysMap[period];
  try {
    const params=[dex||null,pool||null,days];
    const filter=`($1::text IS NULL OR r.dex_id=$1) AND ($2::text IS NULL OR r.pool_address=$2) AND ($3::int IS NULL OR s.observed_at>=NOW()-($3::int*INTERVAL '1 day'))`;
    const [summary,series,top]=await Promise.all([
      db.query(`WITH selected AS (
          SELECT r.* FROM solana_pool_registry r
          WHERE ($1::text IS NULL OR r.dex_id=$1) AND ($2::text IS NULL OR r.pool_address=$2)
        ), pool_stats AS (
          SELECT COUNT(*)::int pools,
            COUNT(*) FILTER(WHERE initial_liquidity_usd>0)::int baselined,
            ROUND(AVG(last_liquidity_usd)::numeric,2) avg_last_liquidity,
            percentile_cont(.5) WITHIN GROUP(ORDER BY last_liquidity_usd) median_last_liquidity,
            percentile_cont(.5) WITHIN GROUP(ORDER BY last_liquidity_usd/NULLIF(initial_liquidity_usd,0)*100)
              FILTER(WHERE initial_liquidity_usd>0 AND last_liquidity_usd IS NOT NULL) median_current_retention
          FROM selected
        ), snapshot_stats AS (
          SELECT COUNT(s.id)::int snapshots,MIN(s.observed_at) first_snapshot,MAX(s.observed_at) latest_snapshot
          FROM selected r LEFT JOIN solana_pool_snapshots s ON s.pool_address=r.pool_address
            AND ($3::int IS NULL OR s.observed_at>=NOW()-($3::int*INTERVAL '1 day'))
        )
        SELECT * FROM pool_stats CROSS JOIN snapshot_stats`,params),
      db.query(`SELECT date_trunc('day',s.observed_at) AS observation_date,
        percentile_cont(.5) WITHIN GROUP(ORDER BY s.reserve_in_usd) median_liquidity,
        COUNT(*)::int observations
        FROM solana_pool_snapshots s JOIN solana_pool_registry r ON r.pool_address=s.pool_address
        WHERE ${filter} AND s.reserve_in_usd IS NOT NULL
        GROUP BY 1 ORDER BY 1 LIMIT 120`,params),
      db.query(`SELECT r.pool_address,r.pool_name,r.base_token_symbol,r.dex_id,
        r.last_liquidity_usd,r.initial_liquidity_usd,r.last_seen_at,
        CASE WHEN r.initial_liquidity_usd>0 AND r.last_liquidity_usd IS NOT NULL
          THEN ROUND((r.last_liquidity_usd/r.initial_liquidity_usd*100)::numeric,1) END current_retention,
        (SELECT COUNT(*)::int FROM solana_pool_snapshots s WHERE s.pool_address=r.pool_address
          AND ($3::int IS NULL OR s.observed_at>=NOW()-($3::int*INTERVAL '1 day'))) snapshots
        FROM solana_pool_registry r WHERE ($1::text IS NULL OR r.dex_id=$1)
          AND ($2::text IS NULL OR r.pool_address=$2)
        ORDER BY r.last_liquidity_usd DESC NULLS LAST LIMIT 10`,params)
    ]);
    const row=summary.rows[0];
    const fmt=n=>n==null?null:Number(n);
    res.setHeader("Cache-Control","no-store");
    res.json({
      title:pool?"Pool research report":dex?dex+" DEX research report":"Solana tracked-pool research report",
      filters:{dex:dex||"All DEXs",pool:pool||"All tracked pools",period:period==="all"?"All available history":days+" days"},
      generatedAt:new Date().toISOString(),summary:{
        pools:Number(row.pools||0),snapshots:Number(row.snapshots||0),baselined:Number(row.baselined||0),
        avgLastLiquidity:fmt(row.avg_last_liquidity),medianLastLiquidity:fmt(row.median_last_liquidity),
        medianCurrentRetention:fmt(row.median_current_retention),firstSnapshot:row.first_snapshot,latestSnapshot:row.latest_snapshot
      },
      series:series.rows.map(x=>({date:x.observation_date,medianLiquidity:fmt(x.median_liquidity),observations:Number(x.observations)})),
      topPools:top.rows.map(x=>({address:x.pool_address,name:x.pool_name,symbol:x.base_token_symbol,dex:x.dex_id,
        lastLiquidity:fmt(x.last_liquidity_usd),retention:fmt(x.current_retention),snapshots:Number(x.snapshots),lastSeen:x.last_seen_at})),
      methodology:"Liquidity figures are saved snapshots. Current retention is last observed liquidity divided by the pool's first valid positive-liquidity baseline; it is not a milestone cohort result. Daily chart values are medians of saved observations in each calendar day.",
      limitations:["Tracking begins when Longtail Radar first records a pool; earlier history is not reconstructed.","Snapshots are collected on a schedule, so gaps and uneven observation counts are possible.","Last-observed liquidity is not a live quote or guaranteed executable depth.","Small samples and changing pool composition can affect medians.","This report is descriptive research, not a safety audit or investment recommendation."],
      source:"Longtail Radar PostgreSQL research database"
    });
  } catch(error) {
    console.error("Research report generation failed:",error.message);
    res.status(500).json({error:"Could not generate the research report from saved observations."});
  }
});


/* Launchpad Survival Leaderboard: only pools with a valid baseline and a saved post-milestone observation are measured. */
app.get("/api/solana/survival-leaderboard", async (_req,res) => {
  if (!db) return res.status(503).json({error:"Survival tracking database is not connected yet."});
  try {
    const result=await db.query(`
      WITH milestones AS (
        SELECT '7D'::text AS label,INTERVAL '7 days' AS age,1 AS sort_order
        UNION ALL SELECT '30D',INTERVAL '30 days',2
      ), cohort AS (
        SELECT COALESCE(r.dex_id,'Unknown DEX') AS dex_id,m.label,m.age,m.sort_order,
          r.pool_address,r.initial_liquidity_usd,s.reserve_in_usd
        FROM milestones m
        CROSS JOIN solana_pool_registry r
        LEFT JOIN LATERAL (
          SELECT reserve_in_usd
          FROM solana_pool_snapshots
          WHERE pool_address=r.pool_address
            AND observed_at>=COALESCE(r.baseline_observed_at,r.first_seen_at)+m.age
          ORDER BY observed_at ASC LIMIT 1
        ) s ON TRUE
        WHERE r.initial_liquidity_usd>0
          AND COALESCE(r.baseline_observed_at,r.first_seen_at)+m.age<=NOW()
      ), grouped AS (
        SELECT dex_id,label,sort_order,
          COUNT(*)::int AS eligible,
          COUNT(*) FILTER(WHERE reserve_in_usd IS NOT NULL)::int AS measured,
          COUNT(*) FILTER(WHERE reserve_in_usd>=initial_liquidity_usd)::int AS retained_or_grown,
          percentile_cont(.5) WITHIN GROUP(
            ORDER BY (reserve_in_usd/NULLIF(initial_liquidity_usd,0)*100)::double precision
          ) FILTER(WHERE reserve_in_usd IS NOT NULL) AS median_retention
        FROM cohort GROUP BY dex_id,label,sort_order
      ), scored AS (
        SELECT *,CASE WHEN measured>0 THEN ROUND(retained_or_grown::numeric/measured*100,1) END AS survival_rate
        FROM grouped
      ), ranked AS (
        SELECT *,CASE WHEN measured>=5 THEN RANK() OVER(
          PARTITION BY label ORDER BY survival_rate DESC NULLS LAST,median_retention DESC NULLS LAST
        )::int END AS rank
        FROM scored
      )
      SELECT dex_id,label,sort_order,eligible,measured,retained_or_grown,
        survival_rate,median_retention,rank,
        CASE WHEN measured>=5 THEN 'established' WHEN measured>0 THEN 'provisional' ELSE 'awaiting' END AS sample_status
      FROM ranked ORDER BY sort_order,rank NULLS LAST,measured DESC,dex_id
    `);
    res.setHeader("Cache-Control","no-store");
    res.json({
      rankings:result.rows.map(r=>({...r,
        eligible:Number(r.eligible),measured:Number(r.measured),retained_or_grown:Number(r.retained_or_grown),
        survival_rate:r.survival_rate==null?null:Number(r.survival_rate),
        median_retention:r.median_retention==null?null:Number(r.median_retention),
        rank:r.rank==null?null:Number(r.rank)
      })),
      minimumSampleForRank:5,
      generatedAt:new Date().toISOString(),
      methodology:"For each 7-day and 30-day milestone, eligible pools must have a positive first-observed liquidity baseline and have reached the milestone. Measured pools must also have a saved snapshot at or after that milestone. Survival rate is the share of measured pools whose observed liquidity is at least their baseline; median retention is the median observed liquidity divided by baseline. Ranks are assigned only when a DEX has at least five measured pools. Smaller samples are labelled provisional and excluded from ranked positions. These are tracked observations, not a causal assessment of DEX performance."
    });
  } catch(error) {
    console.error("Survival leaderboard query failed:",error.message);
    res.status(500).json({error:"Could not calculate DEX survival rankings."});
  }
});

/* Liquidity Shock Detector: compare consecutive positive saved observations; never label these as live changes. */
async function readLiquidityShocks(thresholdPct=20, days=30, minLiquidity=1000) {
  if (!db) throw new Error("Research database is not connected.");
  const cutoff=days==null?null:new Date(Date.now()-days*86400000).toISOString();
  const result=await db.query(`
    WITH ordered AS (
      SELECT s.pool_address,s.observed_at,s.reserve_in_usd,
        LAG(s.reserve_in_usd) OVER (PARTITION BY s.pool_address ORDER BY s.observed_at) AS previous_liquidity_usd,
        LAG(s.observed_at) OVER (PARTITION BY s.pool_address ORDER BY s.observed_at) AS previous_observed_at
      FROM solana_pool_snapshots s WHERE s.reserve_in_usd IS NOT NULL AND s.reserve_in_usd>=0
    ), changes AS (
      SELECT *,ROUND(((reserve_in_usd-previous_liquidity_usd)/NULLIF(previous_liquidity_usd,0)*100)::numeric,2) AS change_pct
      FROM ordered WHERE previous_liquidity_usd>0 AND reserve_in_usd>=0
    )
    SELECT c.pool_address,r.pool_name,r.base_token_symbol,r.dex_id,c.previous_liquidity_usd,
      c.reserve_in_usd AS observed_liquidity_usd,c.change_pct,c.previous_observed_at,c.observed_at,
      COUNT(*) OVER()::int AS event_count,
      COUNT(*) FILTER(WHERE c.change_pct<0) OVER()::int AS drop_count,
      COUNT(*) FILTER(WHERE c.change_pct>0) OVER()::int AS recovery_count
    FROM changes c JOIN solana_pool_registry r ON r.pool_address=c.pool_address
    WHERE ABS(c.change_pct)>=$1 AND c.previous_liquidity_usd >= $3
      AND ($2::timestamptz IS NULL OR c.observed_at>=$2::timestamptz)
    ORDER BY c.observed_at DESC,ABS(c.change_pct) DESC LIMIT 100
  `,[thresholdPct,cutoff,minLiquidity]);
  const first=result.rows[0];
  return {thresholdPct,periodDays:days,minLiquidity,totalEvents:first?.event_count||0,drops:first?.drop_count||0,recoveries:first?.recovery_count||0,events:result.rows};
}
app.get("/api/solana/liquidity-shocks",async(req,res)=>{
  if(!db)return res.status(503).json({error:"The research database is not connected yet."});
  const raw=Number(req.query.threshold||20),threshold=Number.isFinite(raw)?Math.min(90,Math.max(10,raw)):20;
  const floorRaw=Number(req.query.minLiquidity||1000),minLiquidity=Number.isFinite(floorRaw)?Math.min(1000000,Math.max(0,floorRaw)):1000;
  const period=String(req.query.period||"30"),daysMap={"7":7,"30":30,"90":90,"all":null};
  if(!(period in daysMap))return res.status(400).json({error:"Choose a valid observation period."});
  try{
    const data=await readLiquidityShocks(threshold,daysMap[period],minLiquidity);
    res.setHeader("Cache-Control","no-store");
    res.json({...data,generatedAt:new Date().toISOString(),methodology:"A shock is a change of at least the selected percentage between consecutive saved snapshots for the same pool, starting from a positive previous liquidity value; a later zero-liquidity observation is included. The event timestamp is the later snapshot. These are periodic observations, not real-time alerts; gaps between observations can hide intervening movements."});
  }catch(error){console.error("Liquidity shock analysis failed:",error.message);res.status(500).json({error:"Could not calculate liquidity changes from saved observations."});}
});

/* Radar Analyst: explain and analyse only figures actually present in the research database. */
app.post("/api/radar/analyze", express.json({limit:"8kb"}), async (req,res) => {
  if (!db) return res.status(503).json({error:"The research database is not connected yet."});
  const question=String(req.body?.question || "").trim().slice(0,500);
  if (!question) return res.status(400).json({error:"Ask a question about the dashboard or its pool data."});
  try {
    const [summary,cohorts,dex,pools,latest] = await Promise.all([
      db.query(`SELECT COUNT(*)::int AS tracked,
        COUNT(*) FILTER (WHERE initial_liquidity_usd>0)::int AS baselined,
        COUNT(*) FILTER (WHERE last_seen_at>=NOW()-INTERVAL '24 hours')::int AS seen_24h
        FROM solana_pool_registry`),
      db.query(`WITH m AS (SELECT '24H' label,INTERVAL '24 hours' age UNION ALL SELECT '48H',INTERVAL '48 hours' UNION ALL SELECT '7D',INTERVAL '7 days' UNION ALL SELECT '30D',INTERVAL '30 days'),
        c AS (SELECT m.label,m.age,r.first_seen_at,r.baseline_observed_at,r.initial_liquidity_usd,s.reserve_in_usd
        FROM m CROSS JOIN solana_pool_registry r LEFT JOIN LATERAL
        (SELECT reserve_in_usd FROM solana_pool_snapshots WHERE pool_address=r.pool_address AND observed_at>=COALESCE(r.baseline_observed_at,r.first_seen_at)+m.age ORDER BY observed_at LIMIT 1) s ON TRUE)
        SELECT label,COUNT(*) FILTER(WHERE COALESCE(baseline_observed_at,first_seen_at)+age<=NOW())::int eligible,
        COUNT(*) FILTER(WHERE COALESCE(baseline_observed_at,first_seen_at)+age<=NOW() AND initial_liquidity_usd>0 AND reserve_in_usd IS NOT NULL)::int measured,
        percentile_cont(.5) WITHIN GROUP(ORDER BY reserve_in_usd/NULLIF(initial_liquidity_usd,0)*100)
        FILTER(WHERE COALESCE(baseline_observed_at,first_seen_at)+age<=NOW() AND initial_liquidity_usd>0 AND reserve_in_usd IS NOT NULL) median
        FROM c GROUP BY label,age ORDER BY age`),
      db.query(`WITH m AS (SELECT '24H' label,INTERVAL '24 hours' age UNION ALL SELECT '48H',INTERVAL '48 hours' UNION ALL SELECT '7D',INTERVAL '7 days' UNION ALL SELECT '30D',INTERVAL '30 days'),
        c AS (SELECT COALESCE(r.dex_id,'Unknown DEX') dex,m.label,m.age,r.baseline_observed_at,r.first_seen_at,r.initial_liquidity_usd,s.reserve_in_usd
        FROM m CROSS JOIN solana_pool_registry r LEFT JOIN LATERAL
        (SELECT reserve_in_usd FROM solana_pool_snapshots WHERE pool_address=r.pool_address AND observed_at>=COALESCE(r.baseline_observed_at,r.first_seen_at)+m.age ORDER BY observed_at LIMIT 1) s ON TRUE)
        SELECT dex,label,COUNT(*) FILTER(WHERE COALESCE(baseline_observed_at,first_seen_at)+age<=NOW() AND initial_liquidity_usd>0 AND reserve_in_usd IS NOT NULL)::int measured,
        percentile_cont(.5) WITHIN GROUP(ORDER BY reserve_in_usd/NULLIF(initial_liquidity_usd,0)*100)
        FILTER(WHERE COALESCE(baseline_observed_at,first_seen_at)+age<=NOW() AND initial_liquidity_usd>0 AND reserve_in_usd IS NOT NULL) median
        FROM c GROUP BY dex,label ORDER BY dex,label`),
      db.query(`SELECT pool_name,base_token_symbol,dex_id,pool_address,initial_liquidity_usd,last_liquidity_usd,
        CASE WHEN initial_liquidity_usd>0 THEN ROUND((last_liquidity_usd/initial_liquidity_usd*100)::numeric,1) END current_ratio,
        (SELECT COUNT(*)::int FROM solana_pool_snapshots s WHERE s.pool_address=r.pool_address) snapshots,last_seen_at
        FROM solana_pool_registry r WHERE last_liquidity_usd IS NOT NULL ORDER BY last_liquidity_usd DESC NULLS LAST LIMIT 100`),
      db.query("SELECT MAX(observed_at) latest_snapshot FROM solana_pool_snapshots")
    ]);
    const s=summary.rows[0], c=cohorts.rows, d=dex.rows, p=pools.rows;
    const lower=question.toLowerCase();
    const fmt=n=>n==null?"not available":"$"+Number(n).toLocaleString("en-US",{maximumFractionDigits:0});
    const pct=n=>n==null?"not available":Number(n).toFixed(1)+"%";
    let answer="",facts=[];
    const milestone=lower.includes("30")?"30D":lower.includes("7")?"7D":lower.includes("48")?"48H":"24H";
    if(/liquidity shock|liquidity drop|liquidity change|large liquidity move|sharp drop|recovery/.test(lower)){
      const shockData=await readLiquidityShocks(20,30,1000),examples=shockData.events.slice(0,5);
      answer=shockData.totalEvents?`I found ${shockData.totalEvents} observation-to-observation liquidity changes of at least 20% in the last 30 days: ${shockData.drops} drops and ${shockData.recoveries} recoveries. The examples below are recent saved observations, not real-time alerts.`:"No changes of at least 20% were found between consecutive positive-liquidity snapshots in the last 30 days. Movements between collection times may still have occurred.";
      facts=examples.map(x=>({label:(x.base_token_symbol||x.pool_name||"Pool")+" · "+(x.dex_id||"Unknown DEX"),value:(Number(x.change_pct)>0?"+":"")+Number(x.change_pct).toFixed(1)+"%",detail:"$"+Number(x.previous_liquidity_usd).toLocaleString("en-US",{maximumFractionDigits:0})+" → $"+Number(x.observed_liquidity_usd).toLocaleString("en-US",{maximumFractionDigits:0})}));
    } else if(/dex|exchange|compare/.test(lower)){

      const rows=d.filter(x=>x.label===milestone&&x.median!=null).sort((a,b)=>Number(b.median)-Number(a.median));
      answer=rows.length?`For the ${milestone} checkpoint, ${rows[0].dex} has the highest median observed retention in this dataset at ${pct(rows[0].median)} (${rows[0].measured} measured pools). This is a descriptive comparison, not evidence that the exchange caused the result.`:`There are not enough measured pool observations for a ${milestone} DEX comparison yet.`;
      facts=rows.slice(0,5).map(x=>({label:x.dex,value:pct(x.median),detail:x.measured+" measured pools"}));
    } else if(/pool|highest|largest|liquid/.test(lower)&&!/retention|surviv|cohort/.test(lower)){
      const top=p.slice(0,5);
      answer=top.length?`These are the five highest last-observed liquidity values in the tracked registry. They are saved observations, not guaranteed live quotes or executable depth.`:"No pool liquidity observations are available yet.";
      facts=top.map(x=>({label:(x.base_token_symbol||x.pool_name||"Pool")+" · "+(x.dex_id||"Unknown DEX"),value:fmt(x.last_liquidity_usd),detail:"Last observed "+new Date(x.last_seen_at).toLocaleString()}));
    } else if(/surviv|retention|cohort|24h|48h|7d|30d/.test(lower)){
      const row=c.find(x=>x.label===milestone);
      answer=row&&Number(row.measured)>0?`At ${milestone}, the cohort median is ${pct(row.median)} across ${row.measured} measured pools out of ${row.eligible} eligible pools. The median compares each pool's first valid positive-liquidity baseline with its first saved snapshot at or after that milestone.`:`The ${milestone} cohort does not have measured observations yet. Pools need to reach the checkpoint and have a saved post-checkpoint snapshot before they can contribute.`;
      facts=c.map(x=>({label:x.label,value:pct(x.median),detail:x.measured+" measured / "+x.eligible+" eligible"}));
    } else if(/risk|warning|safe|recommend|buy|sell|invest/.test(lower)){
      answer="I can't determine whether a token or pool is safe or recommend buying or selling it. I can help inspect observable research signals: last-observed liquidity, snapshot coverage, retention milestones and the age of the latest observation. These indicators do not establish contract safety or future performance.";
      facts=[{label:"Tracked pools",value:Number(s.tracked).toLocaleString(),detail:"In the research registry"},{label:"Pools with valid baselines",value:Number(s.baselined).toLocaleString(),detail:"Eligible to build retention history"}];
    } else {
      answer=`Longtail Radar currently tracks ${Number(s.tracked).toLocaleString()} pools, including ${Number(s.baselined).toLocaleString()} with a valid positive-liquidity baseline. ${Number(s.seen_24h).toLocaleString()} were seen in the last 24 hours. Ask me about liquidity retention, a 24H/48H/7D/30D cohort, DEX comparisons or the largest last-observed pool liquidity values.`;
      facts=[{label:"Tracked pools",value:Number(s.tracked).toLocaleString(),detail:"Research registry"},{label:"Valid baselines",value:Number(s.baselined).toLocaleString(),detail:"Pools with positive baseline liquidity"},{label:"Seen in 24 hours",value:Number(s.seen_24h).toLocaleString(),detail:"Recently observed"}];
    }
    res.setHeader("Cache-Control","no-store");
    res.json({answer,facts,updatedAt:new Date().toISOString(),latestSnapshotAt:latest.rows[0].latest_snapshot,source:"Longtail Radar research database",mode:"data-grounded"});
  } catch(error) {
    console.error("Radar analysis failed:",error.message);
    res.status(500).json({error:"Radar Analyst could not read the research data right now."});
  }
});


/* Google OAuth identity sessions. Solana wallet sign-in is disabled. */
const authOrigin = process.env.APP_ORIGIN || "https://solana-longtail-radar.onrender.com";
const authDomain = new URL(authOrigin).host;
const authNonces = new Map();
const authRateLimits = new Map();
const AUTH_SESSION_SECONDS = 7 * 24 * 60 * 60;

function decodeBase58(value) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  if (typeof value !== "string" || !value || value.length > 100) throw new Error("Invalid base58 value");
  let number = 0n;
  for (const char of value) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) throw new Error("Invalid base58 value");
    number = number * 58n + BigInt(digit);
  }
  let hex = number === 0n ? "" : number.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const body = hex ? Buffer.from(hex, "hex") : Buffer.alloc(0);
  let leading = 0;
  while (leading < value.length && value[leading] === "1") leading++;
  return Buffer.concat([Buffer.alloc(leading), body]);
}
function verifySolanaMessage(address, message, signatureBase64) {
  const publicKeyBytes = decodeBase58(address);
  const signature = Buffer.from(signatureBase64, "base64");
  if (publicKeyBytes.length !== 32 || signature.length !== 64) return false;
  const derPrefix = Buffer.from("302a300506032b6570032100", "hex");
  const publicKey = crypto.createPublicKey({ key: Buffer.concat([derPrefix, publicKeyBytes]), format: "der", type: "spki" });
  return crypto.verify(null, Buffer.from(message, "utf8"), publicKey, signature);
}
function getCookie(req, name) {
  const raw = req.headers.cookie || "";
  const item = raw.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}
function sessionCookie(token, maxAge) {
  return "solana_longtail_session=" + encodeURIComponent(token) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAge;
}
function authOriginAllowed(req) {
  const origin = req.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(authOrigin).origin; }
  catch (_) { return false; }
}
function authRateLimited(req, key, limit, windowMs) {
  const now = Date.now();
  const id = key + ":" + (req.ip || req.socket.remoteAddress || "unknown");
  const item = authRateLimits.get(id) || { start: now, count: 0 };
  if (now - item.start > windowMs) { item.start = now; item.count = 0; }
  item.count++;
  authRateLimits.set(id, item);
  return item.count > limit;
}
async function getAuthenticatedWallet(req) {
  if (!db) return null;
  const token = getCookie(req, "solana_longtail_session");
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return null;
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const result = await db.query(
    "SELECT wallet_address FROM auth_sessions WHERE session_hash=$1 AND expires_at>NOW()",
    [hash]
  );
  return result.rows[0]?.wallet_address || null;
}
/* Google sign-in replaces wallet authentication. Wallet challenge endpoints are disabled. */
app.all(["/api/auth/nonce", "/api/auth/verify"], (_req, res) =>
  res.status(410).json({ error: "Wallet sign-in has been disabled. Use Google sign-in instead." })
);
app.get("/api/auth/google/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ clientId: process.env.GOOGLE_CLIENT_ID || null, enabled: Boolean(process.env.GOOGLE_CLIENT_ID) });
});
app.post("/api/auth/google/verify", express.json({ limit: "16kb" }), async (req, res) => {
  if (!authOriginAllowed(req)) return res.status(403).json({ error: "Google sign-in must be completed from the official app domain." });
  if (!db) return res.status(503).json({ error: "Account database is not connected." });
  if (!process.env.GOOGLE_CLIENT_ID) return res.status(503).json({ error: "Google sign-in has not been configured yet." });
  if (authRateLimited(req, "google-verify", 12, 60_000)) return res.status(429).json({ error: "Too many sign-in attempts. Please wait a minute." });
  const credential = String(req.body?.credential || "");
  if (!credential || credential.length > 12000) return res.status(400).json({ error: "Google sign-in credential is missing or invalid." });
  try {
    const response = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential), {
      headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return res.status(401).json({ error: "Google could not verify this sign-in. Please try again." });
    const claims = await response.json();
    const issuerOk = claims.iss === "accounts.google.com" || claims.iss === "https://accounts.google.com";
    const expiryOk = Number(claims.exp) * 1000 > Date.now();
    const emailVerified = claims.email_verified === true || claims.email_verified === "true";
    if (claims.aud !== process.env.GOOGLE_CLIENT_ID || !issuerOk || !expiryOk || !claims.sub || !claims.email || !emailVerified) {
      return res.status(401).json({ error: "Google account verification failed. Please use a verified Google account." });
    }
    await db.query(
      "INSERT INTO google_auth_users (google_sub,email,display_name,picture_url) VALUES ($1,$2,$3,$4) ON CONFLICT (google_sub) DO UPDATE SET email=EXCLUDED.email,display_name=EXCLUDED.display_name,picture_url=EXCLUDED.picture_url,last_login_at=NOW()",
      [claims.sub, claims.email, claims.name || null, claims.picture || null]
    );
    const token = crypto.randomBytes(32).toString("base64url");
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    await db.query("DELETE FROM google_auth_sessions WHERE expires_at<=NOW()");
    await db.query("INSERT INTO google_auth_sessions (session_hash,google_sub,expires_at) VALUES ($1,$2,NOW()+INTERVAL '7 days')", [hash,claims.sub]);
    res.setHeader("Set-Cookie", "longtail_google_session=" + encodeURIComponent(token) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + AUTH_SESSION_SECONDS);
    res.setHeader("Cache-Control", "no-store");
    return res.json({ authenticated: true, email: claims.email, name: claims.name || "", picture: claims.picture || "" });
  } catch (error) {
    console.error("Google sign-in verification failed:", error.message);
    return res.status(502).json({ error: "Google sign-in is temporarily unavailable. Please try again." });
  }
});
app.get("/api/auth/me", async (req, res) => {
  if (!db) return res.status(503).json({ error: "Account database is not connected." });
  try {
    const token = getCookie(req, "longtail_google_session");
    let user = null;
    if (/^[A-Za-z0-9_-]{40,100}$/.test(token)) {
      const hash = crypto.createHash("sha256").update(token).digest("hex");
      const result = await db.query(
        "SELECT u.email,u.display_name,u.picture_url FROM google_auth_sessions s JOIN google_auth_users u ON u.google_sub=s.google_sub WHERE s.session_hash=$1 AND s.expires_at>NOW()",
        [hash]
      );
      user = result.rows[0] || null;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ authenticated: Boolean(user), email: user?.email || null, name: user?.display_name || null, picture: user?.picture_url || null });
  } catch (error) {
    console.error("Google session lookup failed:", error.message);
    res.status(500).json({ error: "Could not check the sign-in session." });
  }
});
app.post("/api/auth/logout", express.json({ limit: "1kb" }), async (req, res) => {
  if (!db) return res.status(503).json({ error: "Account database is not connected." });
  try {
    const token = getCookie(req, "longtail_google_session");
    if (/^[A-Za-z0-9_-]{40,100}$/.test(token)) {
      const hash = crypto.createHash("sha256").update(token).digest("hex");
      await db.query("DELETE FROM google_auth_sessions WHERE session_hash=$1", [hash]);
    }
    res.setHeader("Set-Cookie", "longtail_google_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    res.json({ authenticated: false });
  } catch (error) {
    console.error("Google sign-out failed:", error.message);
    res.status(500).json({ error: "Could not end the sign-in session." });
  }
});

app.get("/health",(_req,res) => res.status(200).json({status:"ok"}));

app.get("*",(_req,res) => res.sendFile(path.join(__dirname,"public","index.html")));

initDatabase().then(() => {
  if (db) {
    collectNewPools()
      .then(result => console.log(`Startup pool collection complete: ${result.count} new-feed pools; refreshed ${result.refreshed || 0}/${result.refreshAttempted || 0} tracked pools; ${result.refreshFailed || 0} failed`))
      .catch(error => console.error("Startup pool collection failed:",error.message,error.detail || ""));
    const interval = 15 * 60 * 1000;
    setInterval(() => {
      collectNewPools()
        .then(result => console.log(`Scheduled pool collection complete: ${result.count} new-feed pools; refreshed ${result.refreshed || 0}/${result.refreshAttempted || 0} tracked pools; ${result.refreshFailed || 0} failed`))
        .catch(error => console.error("Scheduled pool collection failed:",error.message,error.detail || ""));
    }, interval);
    console.log(`Pool collection scheduled every 15 minutes while this service is running; up to ${TRACKED_POOL_REFRESH_BATCH} previously tracked pools are refreshed per run with ${POOL_REFRESH_CONCURRENCY} concurrent requests and a six-hour per-pool snapshot interval.`);
  }
  const server = app.listen(PORT,"0.0.0.0",() => console.log(`Solana Longtail Intelligence running on port ${PORT}; database ${db ? "ready" : "not configured"}`));
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 125000;
}).catch(error => {
  console.error("Database initialization failed:",error.message);
  const server = app.listen(PORT,"0.0.0.0",() => console.log(`Solana Longtail Intelligence running on port ${PORT}; database initialization failed`));
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 125000;
});
