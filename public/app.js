
/* User-selectable, persistent light/dark appearance */
function applyTheme(theme) {
  const selected = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = selected;
  try { localStorage.setItem("longtail-theme", selected); } catch (error) {}
  const dark = selected === "dark";
  const button = document.getElementById("theme-toggle");
  if (button) {
    button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    button.setAttribute("title", dark ? "Switch to light theme" : "Switch to dark theme");
    button.innerHTML = '<span class="theme-toggle-icon" aria-hidden="true">' + (dark ? "☀" : "☾") + '</span><span class="theme-toggle-label">' + (dark ? "Light" : "Dark") + '</span>';
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#101119" : "#F7F8FC");
}
{
  const saved = document.documentElement.dataset.theme || "light";
  applyTheme(saved);
  const button = document.getElementById("theme-toggle");
  if (button) button.addEventListener("click", () => {
    const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme);
  });
}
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
async function loadNetwork() {
  try {
    const data = await api("/api/solana/network");
    const cards = [
      ["CURRENT SLOT", compact(data.slot), "Confirmed slot"],
      ["BLOCK HEIGHT", compact(data.blockHeight), "Confirmed block height"],
      ["EPOCH PROGRESS", data.epochProgress == null ? "—" : data.epochProgress.toFixed(1) + "%", "Epoch " + data.epoch],
      ["RECENT AVG. TPS", data.averageTps == null ? "—" : compact(data.averageTps), "Average across " + data.sampleCount + " recent samples"]
    ];
    $("network-stats").innerHTML = cards.map(([label,value,foot]) => `<article class="metric-card"><div class="metric-top">${label}</div><div class="metric-value">${value}</div><div class="metric-foot">${foot}</div></article>`).join("");
    $("network-updated").textContent = "RPC UPDATED " + new Date(data.updatedAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
    $("network-method").textContent = "Live read-only data from Solana mainnet-beta JSON-RPC. Average TPS is calculated from the latest " + data.sampleCount + " performance samples (" + Number(data.recentTransactions).toLocaleString() + " transactions observed); it is not a theoretical network capacity figure.";
  } catch (error) {
    $("network-method").textContent = error.message + " The dashboard will retry on the next refresh.";
  }
}
function renderNarratives(categories) {
  const usable = categories.filter(c => Number.isFinite(Number(c.market_cap_change_24h)) && c.market_cap_change_24h !== null);
  if (!usable.length) {
    $("narrative-grid").innerHTML = '<div class="empty-card">Sector data is not available from the API right now.</div>';
    $("narrative-note").textContent = "No sector comparison is available for this refresh.";
    return;
  }
  const leaders = usable.slice(0, 6);
  const top = leaders[0];
  const bottom = [...usable].sort((a,b) => Number(a.market_cap_change_24h) - Number(b.market_cap_change_24h))[0];
  const direction = Number(top.market_cap_change_24h) >= 0 ? "leading the sector table" : "falling least among the tracked sectors";
  $("narrative-note").innerHTML = `<span class="note-kicker">RADAR READ · 24H MARKET-CAP CHANGE</span><strong>${top.name}</strong> is ${direction} at <b class="${Number(top.market_cap_change_24h) >= 0 ? "positive" : "negative"}">${pct(top.market_cap_change_24h)}</b>. The weakest tracked category is <strong>${bottom.name}</strong> at <b class="${Number(bottom.market_cap_change_24h) >= 0 ? "positive" : "negative"}">${pct(bottom.market_cap_change_24h)}</b>. This is a snapshot of sector market-cap movement, not proof of capital rotation or a causal explanation.`;
  $("narrative-grid").innerHTML = leaders.map((c,i) => {
    const change = Number(c.market_cap_change_24h);
    const cap = c.market_cap == null ? "—" : "$" + compact(Number(c.market_cap));
    const volume = c.volume_24h == null ? "—" : "$" + compact(Number(c.volume_24h));
    const sectorName = String(c.name || "Sector");
    const sectorKey = sectorName.toLowerCase();
    const sectorBrands = [
      ["solana","solana","9945FF"],["ethereum","ethereum","627EEA"],["bitcoin","bitcoin","F7931A"],
      ["binance","binance","F0B90B"],["chainlink","chainlink","375BD2"],["uniswap","uniswap","FF007A"],
      ["avalanche","avalanche","E84142"],["polygon","polygon","8247E5"],["arbitrum","arbitrum","28A0F0"],
      ["optimism","optimism","FF0420"],["base","coinbase","0052FF"],["xrp","xrp","23292F"]
    ];
    const brand = sectorBrands.find(([key]) => sectorKey.includes(key));
    const icon = brand ? '<img class="sector-logo" src="https://cdn.simpleicons.org/'+brand[1]+'/'+brand[2]+'" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '<span class="sector-logo-fallback">✦</span>';
    return `<article class="narrative-card"><div class="narrative-rank">0${i+1} <span>SECTOR PULSE</span></div><div class="narrative-title-row">${icon}<h3>${sectorName}</h3></div><div class="narrative-change ${change >= 0 ? "positive" : "negative"}">${pct(change)}</div><div class="narrative-meta"><span>MARKET CAP <b>${cap}</b></span><span>24H VOLUME <b>${volume}</b></span></div></article>`;
  }).join("");
}
async function loadNarratives() {
  try {
    const data = await api("/api/narratives");
    renderNarratives(data.categories || []);
  } catch (error) {
    $("narrative-grid").innerHTML = `<div class="empty-card">${error.message}</div>`;
    $("narrative-note").textContent = "Sector analysis is temporarily unavailable.";
  }
}
async function loadOverview() {
  try {
    const data = await api("/api/overview");
    const g = data.global;
    const compactUsd = (value) => new Intl.NumberFormat("en-US", {
      style: "currency", currency: "USD", notation: "compact",
      maximumFractionDigits: 2, minimumFractionDigits: 0
    }).format(Number(value));
    $("market-cap").textContent = compactUsd(g.total_market_cap.usd);
    $("market-cap").title = money(g.total_market_cap.usd, 0);
    $("market-volume").textContent = compactUsd(g.total_volume.usd);
    $("market-volume").title = money(g.total_volume.usd, 0);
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
      const initials = (coin.symbol || "?").slice(0,2).toUpperCase();
      return `<tr><td><div class="asset-cell market-asset"><span class="coin-logo-wrap"><img src="${coin.image}" alt="${coin.name} logo" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><span class="coin-logo-fallback">${initials}</span></span><span>${coin.name}<span class="asset-symbol">${coin.symbol.toUpperCase()}</span></span></div></td><td>${money(coin.current_price, coin.current_price < 1 ? 5 : 2)}</td><td class="${change >= 0 ? "positive" : "negative"}">${pct(change)}</td><td>${compact(coin.market_cap)}</td><td>${drawSparkline(coin.sparkline_in_7d?.price, seven >= 0)}</td></tr>`;
    }).join("");
    $("last-updated").textContent = "UPDATED " + new Date(data.updatedAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
  } catch (error) {
    $("market-table").innerHTML = `<tr><td colspan="5" class="table-loading">${error.message}</td></tr>`;
    $("last-updated").textContent = "DATA CONNECTION ISSUE";
    toast(error.message);
  }
}

function renderRetentionChart(cohorts) {
  const target = $("retention-chart");
  const rows = ["24H","48H","7D","30D"].map(label => cohorts.find(c => c.label === label) || {label,median_retention:null,measured:0});
  const values = rows.map(r => r.median_retention == null ? null : Number(r.median_retention));
  if (!values.some(v => v !== null)) {
    target.innerHTML = '<div class="chart-empty">No matured cohorts yet. The chart will populate as pools reach each observation milestone.</div>';
    return;
  }
  const width=760,height=260,left=54,right=24,top=18,bottom=42,plotW=width-left-right,plotH=height-top-bottom;
  const finite=values.filter(v=>v!==null), max=Math.max(150,Math.ceil(Math.max(...finite,100)/25)*25);
  const y=value=>top+plotH-(value/max)*plotH, x=index=>left+(index/3)*plotW;
  const ticks=[0,Math.round(max/2),max];
  const grid=ticks.map(t=>'<line x1="'+left+'" y1="'+y(t)+'" x2="'+(width-right)+'" y2="'+y(t)+'" class="chart-gridline"/><text x="'+(left-10)+'" y="'+(y(t)+4)+'" text-anchor="end" class="chart-axis-label">'+t+'%</text>').join("");
  const baseline=100<=max?'<line x1="'+left+'" y1="'+y(100)+'" x2="'+(width-right)+'" y2="'+y(100)+'" class="chart-baseline"/><text x="'+(width-right)+'" y="'+(y(100)-7)+'" text-anchor="end" class="chart-baseline-label">BASELINE 100%</text>':"";
  const points=values.map((v,i)=>v===null?null:[x(i),y(v)]).filter(Boolean);
  const line=points.length>1?'<polyline points="'+points.map(p=>p.join(",")).join(" ")+'" class="chart-line"/>':"";
  const marks=rows.map((r,i)=>{
    const v=values[i],xx=x(i);
    const mark=v===null?'<circle cx="'+xx+'" cy="'+(top+plotH)+'" r="5" class="chart-missing"/><text x="'+xx+'" y="'+(top+plotH-13)+'" text-anchor="middle" class="chart-missing-label">PENDING</text>':'<circle cx="'+xx+'" cy="'+y(v)+'" r="5.5" class="chart-point"/><text x="'+xx+'" y="'+(y(v)-13)+'" text-anchor="middle" class="chart-value-label">'+v.toFixed(1)+'%</text>';
    return mark+'<text x="'+xx+'" y="'+(height-13)+'" text-anchor="middle" class="chart-axis-label">'+r.label+'</text>';
  }).join("");
  target.innerHTML='<svg viewBox="0 0 '+width+' '+height+'" class="retention-svg" role="img" aria-label="Median liquidity retention across 24 hours, 48 hours, 7 days and 30 days">'+grid+baseline+line+marks+'</svg>';
}

let researchPools = [];
function renderResearchTable() {
  const query = ($("research-query").value || "").trim().toLowerCase();
  const dex = $("research-dex").value;
  const minLiquidity = Number($("research-min-liquidity").value || 0);
  const sort = $("research-sort").value;
  let filtered = researchPools.filter(p => {
    const haystack = [p.pool_name,p.base_token_name,p.base_token_symbol,p.pool_address,p.dex_id].filter(Boolean).join(" ").toLowerCase();
    return (!query || haystack.includes(query)) && (!dex || (p.dex_id || "") === dex) && Number(p.last_liquidity_usd || 0) >= minLiquidity;
  });
  const n = v => v == null ? -Infinity : Number(v);
  filtered.sort((a,b) => {
    if (sort === "liquidity") return n(b.last_liquidity_usd)-n(a.last_liquidity_usd);
    if (sort === "retention24") return n(b.retention_24h)-n(a.retention_24h);
    if (sort === "retention7") return n(b.retention_7d)-n(a.retention_7d);
    if (sort === "snapshots") return n(b.snapshots)-n(a.snapshots);
    return new Date(b.last_seen_at || b.first_seen_at || 0)-new Date(a.last_seen_at || a.first_seen_at || 0);
  });
  $("research-result-count").textContent = "SHOWING " + filtered.length + " OF " + researchPools.length + " TRACKED POOLS";
  $("survival-table").innerHTML = filtered.length ? filtered.map(p => {
    const name = p.pool_name || p.base_token_symbol || short(p.pool_address,6);
    const seen = p.first_seen_at ? new Date(p.first_seen_at).toLocaleDateString() : "—";
    const lastSeen = p.last_seen_at ? new Date(p.last_seen_at).toLocaleString([], {dateStyle:"medium",timeStyle:"short"}) : "—";
    const initial = p.initial_liquidity_usd == null ? "—" : "$" + compact(Number(p.initial_liquidity_usd));
    const current = p.last_liquidity_usd == null ? "—" : "$" + compact(Number(p.last_liquidity_usd));
    const retention = (v,period) => v == null ? '<span class="retention-pending">Awaiting '+period+' snapshot</span>' : '<span class="'+(v >= 100 ? "positive" : "negative")+'">'+Number(v).toFixed(1)+'%</span>';
    const address = p.pool_address || "";
    const poolUrl = "https://www.geckoterminal.com/solana/pools/" + encodeURIComponent(address);
    const tokenLogo = p.base_token_image_url ? '<img class="token-logo" src="'+p.base_token_image_url+'" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '<span class="token-logo-fallback">◎</span>';
    const isSaved = getWatchlistAddresses().includes(address);
    const watchButton = '<button type="button" class="watchlist-save-btn" data-watch-pool="' + address + '" aria-pressed="' + isSaved + '">' + (isSaved ? "SAVED ✓" : "＋ SAVE") + '</button>';
    const dexLogo = p.dex_image_url ? '<img class="dex-logo" src="'+p.dex_image_url+'" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '';
    return '<tr><td><div class="asset-cell">'+tokenLogo+name+'</div><div class="tracked-pool-links"><code title="'+address+'">'+short(address,7)+'</code><button type="button" class="copy-address-btn" data-copy-address="'+address+'" aria-label="Copy pool contract address">COPY CA</button><a href="'+poolUrl+'" target="_blank" rel="noopener noreferrer" class="pool-explorer-link">VIEW ON GECKOTERMINAL ↗</a>'+watchButton+'</div></td><td><span class="dex-cell">'+dexLogo+(p.dex_id || "—")+'</span></td><td>'+seen+'</td><td>'+initial+'</td><td>'+current+'</td><td>'+retention(p.retention_24h,"24H")+'</td><td>'+retention(p.retention_48h,"48H")+'</td><td>'+retention(p.retention_7d,"7D")+'</td><td>'+retention(p.retention_30d,"30D")+'</td><td>'+lastSeen+'</td><td>'+Number(p.snapshots || 0)+'</td></tr>';
  }).join("") : '<tr><td colspan="11" class="table-loading">No pools match these filters. Try a broader search or reset the filters.</td></tr>';
}
function renderDexComparison(rows = []) {
  const target = $("dex-comparison-table");
  const labels = ["24H","48H","7D","30D"];
  const groups = new Map();
  rows.forEach(row => {
    if (!groups.has(row.dex_id)) groups.set(row.dex_id, new Map());
    groups.get(row.dex_id).set(row.label, row);
  });
  if (!groups.size) {
    target.innerHTML = '<tr><td colspan="5" class="table-loading">No DEX observations are available yet.</td></tr>';
    return;
  }
  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  target.innerHTML = [...groups.entries()].sort((a,b) => a[0].localeCompare(b[0])).map(([dex, milestones]) => {
    const cells = labels.map(label => {
      const row = milestones.get(label);
      if (!row) return '<td><span class="dex-no-data">—</span><small>No mature sample</small></td>';
      const measured = Number(row.measured || 0), eligible = Number(row.eligible || 0);
      const median = row.median_retention == null ? "—" : Number(row.median_retention).toFixed(1) + "%";
      const detail = measured ? measured + " / " + eligible + " measured" : "0 / " + eligible + " measured";
      const retained = measured ? Number(row.retained_or_grown || 0) + " retained / grew" : "Awaiting observations";
      return '<td><strong class="dex-median">'+median+'</strong><small>'+detail+'</small><small>'+retained+'</small></td>';
    }).join("");
    return '<tr><td class="dex-name">'+escapeHtml(dex)+'</td>'+cells+'</tr>';
  }).join("");
}

function renderSurvival(data) {
  const s = data.summary || {};
  const cards = [
    ["POOLS TRACKED", s.tracked_pools ?? 0, "In the research registry"],
    ["ADDED IN 7 DAYS", s.added_7d ?? 0, "Newly observed pools"],
    ["ADDED IN 30 DAYS", s.added_30d ?? 0, "Newly observed pools"],
    ["SEEN IN 24 HOURS", s.seen_24h ?? 0, "Recently refreshed pools"]
  ];
  $("survival-stats").innerHTML = cards.map(([label,value,foot]) => `<article class="metric-card"><div class="metric-top">${label}</div><div class="metric-value">${Number(value).toLocaleString()}</div><div class="metric-foot">${foot}</div></article>`).join("");
  $("survival-method").textContent = data.methodology || "Retention is calculated from observed liquidity snapshots.";
  const cohorts = data.cohorts || [];
  renderRetentionChart(cohorts);
  renderDexComparison(data.dexComparisons || []);
  $("cohort-grid").innerHTML = cohorts.map(c => {
    const median = c.median_retention == null ? "—" : Number(c.median_retention).toFixed(1) + "%";
    const measured = Number(c.measured || 0), eligible = Number(c.eligible || 0);
    const above = Number(c.retained_or_grown || 0), below = Number(c.below_baseline || 0);
    const share = measured ? (above / measured * 100).toFixed(1) + "% retained/grown" : "No measured pools yet";
    return `<article class="metric-card"><div class="metric-top">${c.label} COHORT</div><div class="metric-value">${median}</div><div class="metric-foot">Median liquidity retained · ${measured}/${eligible} eligible measured</div><div class="cohort-detail"><span class="positive">${above} retained / grew</span><span class="negative">${below} below baseline</span></div><div class="cohort-share">${share}</div></article>`;
  }).join("");
  researchPools = data.pools || [];
  const dexSelect = $("research-dex");
  const previousDex = dexSelect.value;
  const dexValues = [...new Set(researchPools.map(p => p.dex_id).filter(Boolean))].sort();
  dexSelect.innerHTML = '<option value="">All DEXs</option>' + dexValues.map(d => '<option value="'+d.replace(/"/g,"&quot;")+'">'+d+'</option>').join("");
  if (dexValues.includes(previousDex)) dexSelect.value = previousDex;
  renderResearchTable();
}

function renderLiquidityShocks(data){
 const summary=$("shock-summary"),table=$("shock-table");
 const fmt=v=>v==null?"—":"$"+Number(v).toLocaleString("en-US",{maximumFractionDigits:0});
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 summary.innerHTML=[["QUALIFYING CHANGES",data.totalEvents||0],["LIQUIDITY DROPS",data.drops||0],["RECOVERIES",data.recoveries||0]].map(([label,value])=>'<article><span>'+label+'</span><strong>'+Number(value).toLocaleString()+'</strong></article>').join("");
 table.innerHTML=data.events?.length?data.events.map(e=>{
  const change=Number(e.change_pct),down=change<0,name=e.base_token_symbol||e.pool_name||e.pool_address;
  const at=new Date(e.observed_at).toLocaleString([],{dateStyle:"medium",timeStyle:"short"}),previousAt=new Date(e.previous_observed_at).toLocaleString([],{dateStyle:"medium",timeStyle:"short"});
  return '<tr><td><strong>'+esc(name)+'</strong><small class="shock-address">'+esc(e.pool_name||e.pool_address)+'</small></td><td>'+esc(e.dex_id||"Unknown DEX")+'</td><td class="'+(down?"negative":"positive")+'">'+(change>0?"+":"")+change.toFixed(2)+'%</td><td>'+fmt(e.previous_liquidity_usd)+'</td><td>'+fmt(e.observed_liquidity_usd)+'</td><td>'+esc(previousAt)+'</td><td>'+esc(at)+'</td></tr>';
 }).join(""):'<tr><td colspan="7" class="table-loading">No changes meet this threshold in the selected period. Movements between saved observations may still have occurred.</td></tr>';
 $("shock-method").textContent=data.methodology||"Changes are calculated between consecutive saved snapshots; a zero-liquidity later observation is included.";
}
async function loadLiquidityShocks(){
 const threshold=$("shock-threshold"),period=$("shock-period"),floor=$("shock-min-liquidity");if(!threshold||!period||!floor)return;
 $("shock-table").innerHTML='<tr><td colspan="7" class="table-loading">Analysing saved observations…</td></tr>';
 try{const params=new URLSearchParams({threshold:threshold.value,period:period.value,minLiquidity:floor.value});renderLiquidityShocks(await api("/api/solana/liquidity-shocks?"+params.toString()));}
 catch(error){const msg=String(error.message).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));$("shock-table").innerHTML='<tr><td colspan="7" class="table-loading">'+msg+'</td></tr>';}
}
$("shock-threshold")?.addEventListener("change",loadLiquidityShocks);
$("shock-period")?.addEventListener("change",loadLiquidityShocks);
$("shock-min-liquidity")?.addEventListener("change",loadLiquidityShocks);

function renderSurvivalLeaderboard(data){
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const rows=data.rankings||[];
 for(const label of ["7D","30D"]){
  const target=$(label==="7D"?"leaderboard-7d":"leaderboard-30d");
  const selected=rows.filter(r=>r.label===label);
  target.innerHTML=selected.length?selected.map(r=>{
   const established=r.sample_status==="established",rank=established?"#"+r.rank:"—";
   const rate=r.survival_rate==null?"—":Number(r.survival_rate).toFixed(1)+"%";
   const median=r.median_retention==null?"—":Number(r.median_retention).toFixed(1)+"%";
   const status=established?"Ranked":r.sample_status==="provisional"?"Provisional · small sample":"Awaiting observations";
   return '<tr><td><strong>'+rank+'</strong><small class="leaderboard-status">'+status+'</small></td><td class="leaderboard-dex">'+esc(r.dex_id)+'</td><td><strong class="leaderboard-rate">'+rate+'</strong></td><td>'+median+'</td><td>'+Number(r.measured).toLocaleString()+' / '+Number(r.eligible).toLocaleString()+'</td><td>'+Number(r.retained_or_grown).toLocaleString()+'</td></tr>';
  }).join(""):'<tr><td colspan="6" class="table-loading">No eligible DEX cohorts have reached this milestone yet.</td></tr>';
 }
 $("leaderboard-method").textContent=data.methodology||"Ranks require at least five measured pools per DEX; smaller samples are provisional.";
}
async function loadSurvivalLeaderboard(){
 const targets=[$("leaderboard-7d"),$("leaderboard-30d")];
 if(!targets[0]||!targets[1])return;
 try{renderSurvivalLeaderboard(await api("/api/solana/survival-leaderboard"));}
 catch(error){const msg=String(error.message).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));targets.forEach(t=>t.innerHTML='<tr><td colspan="6" class="table-loading">'+msg+'</td></tr>');}
}

async function loadSurvival() {
  try { renderSurvival(await api("/api/solana/survival")); }
  catch (error) { $("survival-table").innerHTML = `<tr><td colspan="11" class="table-loading">${error.message}</td></tr>`; }
  await Promise.all([loadLiquidityShocks(),loadSurvivalLeaderboard(),loadDataConfidence()]);
}

function renderDataConfidence(data) {
  const total=Number(data.tracked_pools||0);
  const fresh=Number(data.fresh_12h||0);
  const aging=Math.max(0,Number(data.observed_24h||0)-fresh);
  const stale=Number(data.stale_or_unobserved_24h||0);
  const repeat=Number(data.pools_with_repeat_observations||0);
  const baselines=Number(data.valid_baselines||0);
  const pct=n=>total?((n/total)*100).toFixed(1)+"%":"0.0%";
  const metrics=[
    ["FRESH WITHIN 12H",pct(fresh),fresh.toLocaleString()+" pools"],
    ["REPEAT OBSERVATIONS",pct(repeat),repeat.toLocaleString()+" pools · 2+ snapshots"],
    ["VALID BASELINES",pct(baselines),baselines.toLocaleString()+" pools"],
    ["STALE / UNOBSERVED",pct(stale),stale.toLocaleString()+" pools"]
  ];
  $("confidence-metrics").innerHTML=metrics.map(([label,value,note])=>'<article><span>'+label+'</span><strong>'+value+'</strong><small>'+note+'</small></article>').join("");
  const latest=data.latest_snapshot_at?new Date(data.latest_snapshot_at).toLocaleString():"No saved snapshots";
  const attempt=data.latest_refresh_attempt_at?new Date(data.latest_refresh_attempt_at).toLocaleString():"No refresh attempt recorded";
  $("confidence-updated").textContent="UPDATED "+new Date(data.generatedAt||Date.now()).toLocaleTimeString();
  $("confidence-detail").textContent=
    total.toLocaleString()+" tracked pools · "+Number(data.total_snapshots||0).toLocaleString()+" saved snapshots · "+
    aging.toLocaleString()+" aging (12–24h) · "+Number(data.pools_with_refresh_errors||0).toLocaleString()+
    " pools with refresh errors. Latest snapshot: "+latest+". Latest refresh attempt: "+attempt+
    ". Mature enough for 7D: "+Number(data.eligible_7d||0).toLocaleString()+
    " · mature enough for 30D: "+Number(data.eligible_30d||0).toLocaleString()+".";
}
async function loadDataConfidence() {
  try { renderDataConfidence(await api("/api/solana/data-confidence")); }
  catch(error) {
    const target=$("confidence-detail");
    if(target) target.textContent="Data confidence is temporarily unavailable: "+error.message;
    const stamp=$("confidence-updated");
    if(stamp) stamp.textContent="UNAVAILABLE";
  }
}

function renderCollectorStatus(data) {
  const c = data.collector || {};
  const d = data.database || {};
  const coverage = Number(data.coveragePercent || 0);
  const state = $("collector-state");
  state.textContent = c.running ? "COLLECTING" : c.lastError ? "ATTENTION" : "MONITORING";
  state.classList.toggle("is-running", Boolean(c.running));
  state.classList.toggle("has-error", Boolean(c.lastError));
  const metrics = [
    ["REFRESH COVERAGE", coverage.toFixed(1) + "%"],
    ["WAITING IN QUEUE", Number(d.due_ready || 0).toLocaleString()],
    ["RETRY BACKOFF", Number(d.retry_wait || 0).toLocaleString()],
    ["SAVED SNAPSHOTS", Number(d.total_snapshots || 0).toLocaleString()]
  ];
  $("collector-metrics").innerHTML = metrics.map(([label,value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join("");
  const latest = d.latest_snapshot_at ? new Date(d.latest_snapshot_at).toLocaleString() : "No snapshots yet";
  const lastRun = c.lastRun?.updatedAt ? new Date(c.lastRun.updatedAt).toLocaleString() : "No completed run in this process";
  const runSummary = c.lastRun ? `Last run: ${c.lastRun.refreshed}/${c.lastRun.refreshAttempted} refreshed · ${c.lastRun.refreshFailed} failed · ${c.lastRun.count} new-feed pools.` : "No completed run recorded in this process.";
  const errorText = c.lastError ? ` Latest error: ${c.lastError}` : "";
  $("collector-detail").textContent = `Tracked: ${Number(d.tracked_pools || 0).toLocaleString()} · Valid baselines: ${Number(d.pools_with_valid_baseline || 0).toLocaleString()} · Pools with refresh errors: ${Number(d.pools_with_refresh_errors || 0).toLocaleString()} · ${Number(d.due_total || 0).toLocaleString()} due overall. Latest snapshot: ${latest}. ${runSummary} Last run finished: ${lastRun}. Batch ${c.batchSize || 0}, ${c.concurrency || 0} concurrent requests, six-hour snapshot interval; scheduled every ${c.scheduleMinutes || 0} minutes while service is awake.${errorText}`;
}
async function loadCollectorStatus() {
  try { renderCollectorStatus(await api("/api/solana/collector-status")); }
  catch (error) { $("collector-detail").textContent = "Collector status unavailable: " + error.message; }
}
async function collectNewPools() {
  const button = $("collect-pools-btn");
  button.disabled = true; button.textContent = "Collecting…";
  try {
    const result = await api("/api/solana/new-pools");
    await Promise.all([loadSurvival(),loadCollectorStatus()]);
    toast(`Collected ${result.count} new-pool records · refreshed ${result.refreshed || 0}/${result.refreshAttempted || 0} tracked pools · ${result.refreshFailed || 0} failed`);
  } catch (error) { toast(error.message); }
  finally { button.disabled = false; button.textContent = "＋ Collect new pools"; }
}

function poolCard(pool, includedMap = new Map()) {
  const a = pool.attributes || {};
  const baseId = pool.relationships?.base_token?.data?.id;
  const token = includedMap.get(baseId) || {};
  const tokenLogo = token.image_url || token.image?.thumb || token.image?.small || "";
  const base = a.base_token_price_usd ? money(a.base_token_price_usd, Number(a.base_token_price_usd) < 1 ? 6 : 3) : "—";
  const name = a.name || "Unnamed pool";
  const address = a.address || pool.id?.split("_").slice(1).join("_") || "";
  const txns = a.transactions?.h24;
  const buys = txns?.buys ?? 0, sells = txns?.sells ?? 0;
  return `<article class="pool-card"><div class="pool-card-top"><div class="pool-title-wrap">${tokenLogo ? '<img class="pool-token-logo" src="'+tokenLogo+'" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span class="pool-token-logo-fallback">◎</span>'}<div><div class="pool-name">${name}</div><div class="pool-pair">${a.pool_created_at ? "CREATED " + new Date(a.pool_created_at).toLocaleDateString() : "SOLANA DEX POOL"}</div></div></div><span class="pool-chain"><img src="https://cdn.simpleicons.org/solana/9945FF" alt="Solana" loading="lazy"> SOLANA</span></div><div class="pool-stats"><div class="pool-stat"><label>BASE PRICE</label><strong>${base}</strong></div><div class="pool-stat"><label>24H VOLUME</label><strong>${a.volume_usd?.h24 ? "$"+compact(Number(a.volume_usd.h24)) : "—"}</strong></div><div class="pool-stat"><label>LIQUIDITY</label><strong>${a.reserve_in_usd ? "$"+compact(Number(a.reserve_in_usd)) : "—"}</strong></div></div><a class="pool-address" href="https://www.geckoterminal.com/solana/pools/${encodeURIComponent(address)}" target="_blank" rel="noreferrer">${short(address,9)} · VIEW ON GECKOTERMINAL ↗</a></article>`;
}
async function loadPools(path = "/api/solana/trending-pools") {
  $("pool-grid").innerHTML = '<div class="loading-card">Loading Solana pool data<span class="loading-bar"></span></div>';
  try {
    const data = await api(path);
    const pools = data.pools || [];
    $("pool-grid").innerHTML = pools.length ? pools.slice(0,12).map(pool => poolCard(pool, new Map((data.included || []).map(item => [item.id,item.attributes || {}])))).join("") : '<div class="empty-card">No pools found. Try another search.</div>';
  } catch (error) {
    $("pool-grid").innerHTML = `<div class="empty-card">${error.message}<br><br>Check your API plan access and try again.</div>`;
  }
}
$("refresh-btn").addEventListener("click", async () => { await Promise.all([loadOverview(), loadPools(), loadNarratives(), loadSurvival(), loadNetwork(), loadCollectorStatus()]);
setInterval(loadCollectorStatus, 60_000); loadDataConfidence(); toast("Market data refreshed"); });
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
$("collect-pools-btn").addEventListener("click", collectNewPools);
$("survival-table").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-copy-address]");
  if (!button) return;
  const address = button.dataset.copyAddress;
  try {
    await navigator.clipboard.writeText(address);
    toast("Pool contract address copied");
    button.textContent = "COPIED";
    setTimeout(() => { if (button.isConnected) button.textContent = "COPY CA"; }, 1600);
  } catch (error) {
    toast("Copy failed. Select the address and copy it manually.");
  }
});
["research-query","research-dex","research-min-liquidity","research-sort"].forEach(id => $(id).addEventListener(id === "research-query" ? "input" : "change", renderResearchTable));
$("research-reset").addEventListener("click", () => { $("research-query").value=""; $("research-dex").value=""; $("research-min-liquidity").value="0"; $("research-sort").value="newest"; renderResearchTable(); });

const WATCHLIST_KEY = "longtail-pool-watchlist-v1";
function getWatchlistAddresses() {
  try {
    const values=JSON.parse(localStorage.getItem(WATCHLIST_KEY)||"[]");
    return Array.isArray(values)?[...new Set(values.filter(v=>typeof v==="string"&&v.length>0))].slice(0,25):[];
  } catch(error) { return []; }
}
function setWatchlistAddresses(values) {
  try { localStorage.setItem(WATCHLIST_KEY,JSON.stringify([...new Set(values)].slice(0,25))); }
  catch(error) { toast("This browser could not save your watchlist."); }
}
function escapeWatchlist(value) {
  return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
async function loadPoolWatchlist() {
  const target=$("watchlist-grid"),count=$("watchlist-count");
  if(!target||!count)return;
  const addresses=getWatchlistAddresses();
  count.textContent=addresses.length+" SAVED";
  if(!addresses.length){target.innerHTML='<div class="watchlist-empty">Save a pool from the research table to start your watchlist.</div>';return;}
  target.innerHTML='<div class="watchlist-empty">Loading saved pool observations…</div>';
  try {
    const data=await api("/api/solana/watchlist?addresses="+encodeURIComponent(addresses.join(",")));
    const pools=data.pools||[];
    const found=new Set(pools.map(p=>p.pool_address));
    const missing=addresses.filter(a=>!found.has(a));
    if(missing.length) target.innerHTML='<div class="watchlist-empty">'+missing.length+' saved pool(s) are not currently in the research registry. They remain saved in this browser.</div>';
    if(!pools.length)return;
    target.innerHTML=pools.map(p=>{
      const history=Array.isArray(p.history)?p.history:[];
      const latest=history.length?history[history.length-1]:null;
      const previous=history.length>1?history[history.length-2]:null;
      const current=latest?.liquidity_usd==null?null:Number(latest.liquidity_usd);
      const prior=previous?.liquidity_usd==null?null:Number(previous.liquidity_usd);
      const change=current!=null&&prior>0?(current/prior-1)*100:null;
      const values=history.map(h=>Number(h.liquidity_usd)).filter(Number.isFinite);
      const spark=values.length>1?'<svg viewBox="0 0 120 28" class="watchlist-spark" role="img" aria-label="Saved liquidity trend"><polyline points="'+values.map((v,i)=>{const min=Math.min(...values),range=Math.max(...values)-min||1;return (i/(values.length-1)*116+2)+","+(25-(v-min)/range*22)}).join(" ")+'" /></svg>':'<span class="watchlist-spark-empty">More observations needed for a trend</span>';
      const observed=latest?.observed_at?new Date(latest.observed_at).toLocaleString([],{dateStyle:"medium",timeStyle:"short"}):"No saved snapshot";
      const name=p.base_token_symbol||p.pool_name||short(p.pool_address,7);
      return '<article class="watchlist-card"><div class="watchlist-card-top"><div><strong>'+escapeWatchlist(name)+'</strong><small>'+escapeWatchlist(p.dex_id||"Unknown DEX")+'</small></div><button type="button" class="watchlist-remove-btn" data-unwatch-pool="'+escapeWatchlist(p.pool_address)+'" aria-label="Remove '+escapeWatchlist(name)+' from watchlist">Remove</button></div><div class="watchlist-liquidity"><span>LAST OBSERVED LIQUIDITY</span><strong>'+(current==null?"—":money(current,0))+'</strong><em class="'+(change==null?"":change>=0?"positive":"negative")+'">'+(change==null?"No interval change":(change>=0?"+":"")+change.toFixed(1)+"% since previous snapshot")+'</em></div>'+spark+'<div class="watchlist-card-foot"><span>'+history.length+' saved observations</span><span>'+escapeWatchlist(observed)+'</span></div><a href="https://www.geckoterminal.com/solana/pools/'+encodeURIComponent(p.pool_address)+'" target="_blank" rel="noopener noreferrer">Open pool ↗</a></article>';
    }).join("")+(missing.length?'<div class="watchlist-empty">'+missing.length+' saved pool(s) are not yet in the research registry.</div>':"");
  } catch(error) {
    target.innerHTML='<div class="watchlist-empty">Watchlist temporarily unavailable: '+escapeWatchlist(error.message)+'</div>';
  }
}
document.addEventListener("click",event=>{
  const save=event.target.closest("[data-watch-pool]");
  const remove=event.target.closest("[data-unwatch-pool]");
  if(save){
    const address=save.dataset.watchPool,items=getWatchlistAddresses();
    if(items.includes(address)){setWatchlistAddresses(items.filter(v=>v!==address));toast("Pool removed from watchlist");}
    else if(items.length>=25){toast("Watchlist limit reached (25 pools)");return;}
    else {setWatchlistAddresses([...items,address]);toast("Pool saved to your watchlist");}
    renderResearchTable();loadPoolWatchlist();
  }
  if(remove){
    setWatchlistAddresses(getWatchlistAddresses().filter(v=>v!==remove.dataset.unwatchPool));
    renderResearchTable();loadPoolWatchlist();toast("Pool removed from watchlist");
  }
});

Promise.all([loadOverview(), loadPools(), loadNarratives(), loadSurvival(), loadNetwork(), loadCollectorStatus(), loadDataConfidence()]);
loadPoolWatchlist();



/* Compact contextual Radar Guide: explains the section currently in view. */
(() => {
  const sections = [
    {id:"overview",label:"OVERVIEW",title:"Your Solana market dashboard",text:"This is your starting point. Use the headline cards to understand the wider market, then move into Solana-specific network and pool research.",tip:"Start with the market snapshot before comparing individual pools."},
    {id:"network",label:"NETWORK PULSE",title:"How the Solana network is performing",text:"This section shows read-only Solana mainnet telemetry, including slot, block height, epoch progress and recent average TPS. It describes network activity, not token performance.",tip:"A higher TPS reading is network activity—not a guarantee of a token or pool's health."},
    {id:"narratives",label:"MARKET NARRATIVES",title:"Themes and ecosystem context",text:"Use these themes to discover what is attracting attention across the ecosystem. They are context for further research, not verified trading signals.",tip:"Open the underlying pool and verify its liquidity and activity before drawing conclusions."},
    {id:"survival",label:"POOL SURVIVAL",title:"Understand liquidity retention",text:"The survival study follows tracked pools from their first valid liquidity baseline and checks how much liquidity remains at later intervals. A pool needs enough elapsed time and observations before its retention result is meaningful.",tip:"Check the sample count and observation dates. A small or immature sample can be misleading."},
    {id:"pools",label:"POOL DISCOVERY",title:"Find and inspect Solana pools",text:"Browse trending pools or search by token, symbol or pool address. Compare observed price, 24-hour volume and liquidity, then open the pool on GeckoTerminal for more detail.",tip:"A pool's displayed liquidity is an observation, not a promise that the same amount can be traded."},
    {id:"markets",label:"MARKET WATCH",title:"Compare the wider crypto market",text:"This table provides broader market context with price, 24-hour movement, market capitalisation and seven-day trend for major assets.",tip:"Use this as context around Solana—not as a substitute for pool-level research."}
  ];
  const panel=document.getElementById("radar-guide-panel");
  const toggle=document.getElementById("radar-guide-toggle");
  if(!panel||!toggle)return;
  const title=document.getElementById("radar-guide-title");
  const textNode=document.getElementById("radar-guide-text");
  const context=document.getElementById("radar-guide-context");
  const tip=document.getElementById("radar-guide-tip");
  const count=document.getElementById("radar-guide-count");
  const prev=document.getElementById("radar-guide-prev");
  const next=document.getElementById("radar-guide-next");
  let active=0;
  const render=(index)=>{
    active=Math.max(0,Math.min(index,sections.length-1));
    const s=sections[active];
    context.textContent=s.label;title.textContent=s.title;textNode.textContent=s.text;
    tip.textContent=s.tip;count.textContent=(active+1)+" / "+sections.length;
    prev.disabled=active===0;next.disabled=active===sections.length-1;
    next.textContent=active===sections.length-1?"Last section":"Next section →";
  };
  const setOpen=(open)=>{
    panel.hidden=!open;toggle.setAttribute("aria-expanded",String(open));
    toggle.classList.toggle("is-open",open);
    toggle.querySelector(".radar-guide-toggle-label").textContent=open?"Close guide":"Ask the guide";
  };
  toggle.addEventListener("click",()=>setOpen(panel.hidden));
  document.getElementById("radar-guide-close")?.addEventListener("click",()=>setOpen(false));
  prev.addEventListener("click",()=>render(active-1));
  next.addEventListener("click",()=>render(active+1));
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!panel.hidden)setOpen(false);});
  const detectSection=()=>{
    let best=0,bestDistance=Infinity;
    sections.forEach((s,i)=>{
      const el=document.getElementById(s.id);if(!el)return;
      const rect=el.getBoundingClientRect();
      const distance=rect.top<=window.innerHeight*.55&&rect.bottom>100?Math.abs(rect.top-130):Infinity;
      if(distance<bestDistance){bestDistance=distance;best=i;}
    });
    if(bestDistance!==Infinity&&best!==active)render(best);
  };
  window.addEventListener("scroll",detectSection,{passive:true});
  render(0);
  try{if(localStorage.getItem("longtail-guide-open")==="1")setOpen(true);}catch(e){}
  toggle.addEventListener("click",()=>{try{localStorage.setItem("longtail-guide-open",panel.hidden?"0":"1");}catch(e){}});
})();


/* Research Report Generator */
(() => {
  const form=document.getElementById("research-report-form");if(!form)return;
  const dexSelect=document.getElementById("report-dex"),poolSelect=document.getElementById("report-pool"),periodSelect=document.getElementById("report-period"),output=document.getElementById("research-report-output");
  let poolOptions=[];
  let latestReport=null;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money=n=>n==null?"—":"$"+Number(n).toLocaleString("en-US",{maximumFractionDigits:0});
  const date=v=>v?new Date(v).toLocaleString():"Not available";
  const loadOptions=async()=>{try{const r=await fetch("/api/research/options");const d=await r.json();if(!r.ok)throw new Error(d.error);(d.dexes||[]).forEach(x=>dexSelect.add(new Option(x,x)));poolOptions=d.pools||[];poolOptions.forEach(p=>poolSelect.add(new Option([p.base_token_symbol||p.pool_name||"Pool",p.dex_id||"Unknown DEX",p.pool_address.slice(0,7)+"…"+p.pool_address.slice(-5)].join(" · "),p.pool_address)));}catch(e){output.innerHTML='<div class="report-error">'+esc(e.message)+'</div>';}};
  const updatePools=()=>{const dex=dexSelect.value;poolSelect.innerHTML='<option value="">All pools for selected DEX</option>';poolOptions.filter(p=>!dex||p.dex_id===dex).forEach(p=>poolSelect.add(new Option([p.base_token_symbol||p.pool_name||"Pool",p.dex_id||"Unknown DEX",p.pool_address.slice(0,7)+"…"+p.pool_address.slice(-5)].join(" · "),p.pool_address)));};
  dexSelect.addEventListener("change",updatePools);
  const downloadText=(filename,content,type="text/plain;charset=utf-8")=>{const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const shareReport=async()=>{if(!latestReport)throw new Error("Generate a report first.");const response=await fetch("/api/research/share",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({report:latestReport})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Could not create share link.");const url=window.location.origin+result.path;try{await navigator.clipboard.writeText(url);}catch(e){window.prompt("Copy this public research link:",url);}return url;};
  const reportSummary=d=>[
    d.title,
    "Generated: "+date(d.generatedAt),
    "Filters: "+d.filters.dex+" · "+d.filters.pool+" · "+d.filters.period,
    "",
    "KEY FIGURES",
    "Pools included: "+d.summary.pools,
    "Saved snapshots: "+d.summary.snapshots,
    "Pools with valid baselines: "+d.summary.baselined,
    "Median last-observed liquidity: "+money(d.summary.medianLastLiquidity),
    "Average last-observed liquidity: "+money(d.summary.avgLastLiquidity),
    "Median current retention: "+(d.summary.medianCurrentRetention==null?"Not available":Number(d.summary.medianCurrentRetention).toFixed(1)+"%"),
    "First snapshot: "+date(d.summary.firstSnapshot),
    "Latest snapshot: "+date(d.summary.latestSnapshot),
    "",
    "METHODOLOGY",
    d.methodology,
    "",
    "LARGEST POOLS",
    ...d.topPools.map((p,i)=>(i+1)+". "+(p.symbol||p.name||"Pool")+" | "+p.dex+" | "+money(p.lastLiquidity)+" | Retention: "+(p.retention==null?"—":p.retention+"%")+" | Snapshots: "+p.snapshots+" | "+p.address),
    "",
    "LIMITATIONS",
    ...d.limitations.map(v=>"- "+v),
    "",
    "Source: "+d.source,
    "Liquidity values are saved observations, not live market quotes."
  ].join("\n");
  const svgChart=series=>{if(!series.length)return '<div class="report-chart-empty">No snapshots in this period. Try a longer reporting window.</div>';const values=series.map(x=>Number(x.medianLiquidity)).filter(Number.isFinite);if(!values.length)return '<div class="report-chart-empty">No valid liquidity values available.</div>';const w=720,h=190,pad=24,min=Math.min(...values),max=Math.max(...values),range=max-min||1;const pts=series.map((x,i)=>{const v=Number(x.medianLiquidity);return (pad+i*(w-2*pad)/Math.max(1,series.length-1))+","+(h-pad-(v-min)/range*(h-2*pad));}).join(" ");return '<svg class="report-chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Daily median observed liquidity chart"><line x1="'+pad+'" y1="'+(h-pad)+'" x2="'+(w-pad)+'" y2="'+(h-pad)+'" stroke="currentColor" opacity=".18"/><polyline points="'+pts+'" fill="none" stroke="#8A56D9" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+series.map((x,i)=>{const v=Number(x.medianLiquidity);const cx=pad+i*(w-2*pad)/Math.max(1,series.length-1),cy=h-pad-(v-min)/range*(h-2*pad);return '<circle cx="'+cx+'" cy="'+cy+'" r="3.5" fill="#14B879"><title>'+esc(new Date(x.date).toLocaleDateString())+': '+money(v)+' · '+x.observations+' observations</title></circle>';}).join("")+'</svg><div class="report-chart-range"><span>'+esc(new Date(series[0].date).toLocaleDateString())+'</span><span>'+esc(new Date(series[series.length-1].date).toLocaleDateString())+'</span></div>';};
  const render=d=>{latestReport=d;["export-summary","export-json","export-share","export-print"].forEach(id=>{const el=document.getElementById(id);if(el)el.disabled=false;});const s=d.summary;output.innerHTML='<div class="report-result-head"><div><span class="eyebrow">GENERATED RESEARCH</span><h3>'+esc(d.title)+'</h3><p>'+esc(d.filters.dex)+' · '+esc(d.filters.period)+(d.filters.pool!=="All tracked pools"?" · Selected pool":"")+'</p></div><div class="report-actions"><button type="button" id="report-share">Create share link ↗</button><button type="button" id="report-print">Print / Save PDF</button><button type="button" id="report-csv">Download CSV</button></div></div><div class="report-kpis"><article><span>POOLS INCLUDED</span><strong>'+s.pools.toLocaleString()+'</strong></article><article><span>SAVED SNAPSHOTS</span><strong>'+s.snapshots.toLocaleString()+'</strong></article><article><span>MEDIAN LAST LIQUIDITY</span><strong>'+money(s.medianLastLiquidity)+'</strong></article><article><span>MEDIAN CURRENT RETENTION</span><strong>'+(s.medianCurrentRetention==null?"—":Number(s.medianCurrentRetention).toFixed(1)+"%")+'</strong></article></div><div class="report-chart-card"><div><strong>Daily median observed liquidity</strong><span>USD · based on saved snapshots, not live prices</span></div>'+svgChart(d.series)+'</div><div class="report-subgrid"><section class="report-detail"><h4>Coverage & freshness</h4><dl><dt>Pools with valid baselines</dt><dd>'+s.baselined+'</dd><dt>Average last-observed liquidity</dt><dd>'+money(s.avgLastLiquidity)+'</dd><dt>First snapshot in period</dt><dd>'+esc(date(s.firstSnapshot))+'</dd><dt>Latest snapshot in period</dt><dd>'+esc(date(s.latestSnapshot))+'</dd><dt>Report generated</dt><dd>'+esc(date(d.generatedAt))+'</dd></dl></section><section class="report-detail"><h4>Methodology</h4><p>'+esc(d.methodology)+'</p></section></div><section class="report-detail report-top-pools"><h4>Largest last-observed pools in this selection</h4><div class="table-wrap"><table><thead><tr><th>POOL</th><th>DEX</th><th>LAST OBSERVED LIQUIDITY</th><th>CURRENT RETENTION</th><th>SNAPSHOTS</th></tr></thead><tbody>'+(d.topPools.length?d.topPools.map(p=>'<tr><td>'+esc(p.symbol||p.name||"Pool")+'<small>'+esc(p.address)+'</small></td><td>'+esc(p.dex)+'</td><td>'+money(p.lastLiquidity)+'</td><td>'+(p.retention==null?"—":Number(p.retention).toFixed(1)+"%")+'</td><td>'+p.snapshots+'</td></tr>').join(""):'<tr><td colspan="5">No matching pools found.</td></tr>')+'</tbody></table></div></section><section class="report-limitations"><h4>Limitations & interpretation</h4><ul>'+d.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></section><div class="report-source">Source: '+esc(d.source)+' · Latest saved observation: '+esc(date(s.latestSnapshot))+'</div>';
    document.getElementById("report-share").addEventListener("click",async event=>{const button=event.currentTarget,original=button.textContent;button.disabled=true;button.textContent="Publishing…";try{await shareReport();button.textContent="Link copied ✓";}catch(error){button.textContent="Share failed";output.insertAdjacentHTML("afterbegin",'<div class="report-error">'+esc(error.message)+'</div>');}finally{setTimeout(()=>{button.disabled=false;button.textContent=original;},2200);}});
    document.getElementById("report-print").addEventListener("click",()=>window.print());
    document.getElementById("report-csv").addEventListener("click",()=>{const rows=[["date","daily_median_liquidity_usd","observations"],...d.series.map(x=>[x.date,x.medianLiquidity,x.observations])];const csv=rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="longtail-radar-research-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(url);});
  };
  const fullCsv=document.getElementById("export-full-dataset");
  fullCsv?.addEventListener("click",()=>{window.location.href="/api/solana/survival.csv";});
  document.getElementById("export-summary")?.addEventListener("click",()=>{if(latestReport)downloadText("longtail-radar-research-summary-"+new Date().toISOString().slice(0,10)+".txt",reportSummary(latestReport));});
  document.getElementById("export-json")?.addEventListener("click",()=>{if(latestReport)downloadText("longtail-radar-research-report-"+new Date().toISOString().slice(0,10)+".json",JSON.stringify(latestReport,null,2),"application/json;charset=utf-8");});
  document.getElementById("export-share")?.addEventListener("click",async e=>{const b=e.currentTarget,old=b.textContent;b.disabled=true;b.textContent="Publishing…";try{await shareReport();b.textContent="Link copied ✓";}catch(error){b.textContent="Share failed";output.insertAdjacentHTML("afterbegin",'<div class="report-error">'+esc(error.message)+'</div>');}finally{setTimeout(()=>{b.disabled=false;b.textContent=old;},2200);}});
  document.getElementById("export-print")?.addEventListener("click",()=>{if(latestReport)window.print();});
  form.addEventListener("submit",async e=>{e.preventDefault();const button=form.querySelector("button[type=submit]");button.disabled=true;button.textContent="Generating…";output.innerHTML='<div class="report-empty"><strong>Building your report…</strong><p>Reading saved pool observations and calculating summary statistics.</p></div>';try{const r=await fetch("/api/research/report",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({dex:dexSelect.value,pool:poolSelect.value,period:periodSelect.value})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Report generation failed");render(d);}catch(err){output.innerHTML='<div class="report-error">'+esc(err.message)+'</div>';}finally{button.disabled=false;button.textContent="Generate report ↗";}});
  loadOptions();
})();
