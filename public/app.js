const $ = (id) => document.getElementById(id);
const money = (value, digits = 2) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: digits }).format(Number(value));
};
const compact = (value) => {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(value);
};
const pct = (value) => value == null ? "—" : `${Number(value) >= 0 ? "+" : ""}${Number(value).toFixed(2)}%`;
const short = (value, n = 5) => value ? `${value.slice(0,n)}…${value.slice(-4)}` : "—";
const toast = (message) => { $("toast").textContent = message; $("toast").classList.add("show"); setTimeout(() => $("toast").classList.remove("show"), 2600); };
async function api(path) {
  const response = await fetch(path);
  const body = await response.json();
  if (!response.ok) throw new Error(body.hint || body.error || "Request failed");
  return body;
}
function drawSparkline(points, positive) {
  if (!Array.isArray(points) || points.length < 2) return "";
  const min = Math.min(...points), max = Math.max(...points), range = max - min || 1;
  const coords = points.map((p,i) => `${(i/(points.length-1))*86},${23-((p-min)/range)*21}`).join(" ");
  return `<svg class="spark" viewBox="0 0 86 25" aria-label="7 day price trend"><polyline points="${coords}" fill="none" stroke="${positive ? "#a5f36b" : "#ff777e"}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
async function loadOverview() {
  try {
    const data = await api("/api/overview");
    const g = data.global;
    $("market-cap").textContent = money(g.total_market_cap.usd, 0);
    $("market-volume").textContent = money(g.total_volume.usd, 0);
    $("btc-dominance").textContent = `${g.market_cap_percentage.btc.toFixed(1)}%`;
    $("market-cap-change").textContent = `${pct(g.market_cap_change_percentage_24h_usd)} over 24 hours`;
    const sol = data.markets.find(c => c.id === "solana");
    if (sol) {
      $("sol-price").textContent = money(sol.current_price, sol.current_price < 1 ? 4 : 2);
      $("sol-change").innerHTML = `Solana · <span class="${sol.price_change_percentage_24h >= 0 ? "positive" : "negative"}">${pct(sol.price_change_percentage_24h)}</span> in 24h`;
    }
    $("market-table").innerHTML = data.markets.slice(0,15).map((coin) => {
      const change = coin.price_change_percentage_24h;
      const seven = coin.price_change_percentage_7d_in_currency;
      return `<tr><td><div class="asset-cell"><img src="${coin.image}" alt="" loading="lazy"><span>${coin.name}<span class="asset-symbol">${coin.symbol.toUpperCase()}</span></span></div></td><td>${money(coin.current_price, coin.current_price < 1 ? 5 : 2)}</td><td class="${change >= 0 ? "positive" : "negative"}">${pct(change)}</td><td>$${compact(coin.market_cap)}</td><td>${drawSparkline(coin.sparkline_in_7d?.price, seven >= 0)}</td></tr>`;
    }).join("");
    $("last-updated").textContent = "UPDATED " + new Date(data.updatedAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
  } catch (error) {
    $("market-table").innerHTML = `<tr><td colspan="5" class="table-loading">${error.message}</td></tr>`;
    $("last-updated").textContent = "DATA CONNECTION ISSUE";
    toast(error.message);
  }
}
function poolCard(pool) {
  const a = pool.attributes || {};
  const base = a.base_token_price_usd ? money(a.base_token_price_usd, Number(a.base_token_price_usd) < 1 ? 6 : 3) : "—";
  const name = a.name || "Unnamed pool";
  const address = a.address || pool.id?.split("_").slice(1).join("_") || "";
  const txns = a.transactions?.h24;
  const buys = txns?.buys ?? 0, sells = txns?.sells ?? 0;
  return `<article class="pool-card"><div class="pool-card-top"><div><div class="pool-name">${name}</div><div class="pool-pair">${a.pool_created_at ? "CREATED " + new Date(a.pool_created_at).toLocaleDateString() : "SOLANA DEX POOL"}</div></div><span class="pool-chain">SOLANA</span></div><div class="pool-stats"><div class="pool-stat"><label>BASE PRICE</label><strong>${base}</strong></div><div class="pool-stat"><label>24H VOLUME</label><strong>${a.volume_usd?.h24 ? "$"+compact(Number(a.volume_usd.h24)) : "—"}</strong></div><div class="pool-stat"><label>LIQUIDITY</label><strong>${a.reserve_in_usd ? "$"+compact(Number(a.reserve_in_usd)) : "—"}</strong></div></div><a class="pool-address" href="https://www.geckoterminal.com/solana/pools/${encodeURIComponent(address)}" target="_blank" rel="noreferrer">${short(address,9)} · VIEW ON GECKOTERMINAL ↗</a></article>`;
}
async function loadPools(path = "/api/solana/trending-pools") {
  $("pool-grid").innerHTML = '<div class="loading-card">Loading Solana pool data<span class="loading-bar"></span></div>';
  try {
    const data = await api(path);
    const pools = data.pools || [];
    $("pool-grid").innerHTML = pools.length ? pools.slice(0,12).map(poolCard).join("") : '<div class="empty-card">No pools found. Try another search.</div>';
  } catch (error) {
    $("pool-grid").innerHTML = `<div class="empty-card">${error.message}<br><br>Check your API plan access and try again.</div>`;
  }
}
$("refresh-btn").addEventListener("click", async () => { await Promise.all([loadOverview(), loadPools()]); toast("Market data refreshed"); });
$("pool-search").addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = $("pool-query").value.trim();
  if (!query) return toast("Enter a token or pool to search");
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.poolTab === "search"));
  await loadPools("/api/solana/pools?q=" + encodeURIComponent(query));
});
document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
  if (tab.dataset.poolTab === "trending") { $("pool-query").value = ""; loadPools(); }
  else $("pool-query").focus();
}));
Promise.all([loadOverview(), loadPools()]);
