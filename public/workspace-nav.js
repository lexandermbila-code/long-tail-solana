(() => {
  const pageNames={overview:"Overview",network:"Network pulse",analytics:"Market analytics",survival:"Launchpad survival",pools:"Pool discovery",reports:"Research reports","radar-ai":"Radar AI","data-confidence":"Data confidence",shocks:"Liquidity shocks",watchlist:"My watchlist"};
  const legacy={overview:"overview",network:"network",narratives:"analytics",markets:"analytics",survival:"survival","liquidity-shocks":"shocks","pool-watchlist":"watchlist","data-confidence":"data-confidence",reports:"reports",pools:"pools",shocks:"shocks",watchlist:"watchlist"};
  const valid=new Set(Object.keys(pageNames));
  const protectedPages=new Set(["network","analytics","survival","pools","reports","radar-ai","data-confidence","shocks","watchlist"]);
  const links=[...document.querySelectorAll("[data-page-target]")],views=[...document.querySelectorAll("[data-page-view]")],crumb=document.getElementById("page-breadcrumb");
  let authenticated=false,requestedPage="overview";
  const originals=new Map();
  function resolve(hash){const key=(hash||"").replace(/^#/,"");if(key.startsWith("page-")&&valid.has(key.slice(5)))return{page:key.slice(5)};if(legacy[key])return{page:legacy[key],target:key};const el=key&&document.getElementById(key),owner=el?.closest("[data-page-view]");return owner?{page:owner.dataset.pageView,target:key}:{page:"overview"};}
  function ensureGate(view){
    if(originals.has(view))return;
    const nodes=[...view.childNodes];
    originals.set(view,nodes);
    const gate=document.createElement("section");
    gate.className="wallet-feature-gate";
    gate.innerHTML='<div class="wallet-feature-gate-mark">◎</div><div class="eyebrow">MEMBER ACCESS</div><h2>Connect your Solana wallet to continue</h2><p>This research workspace is available after wallet verification. Connecting only requires a signed message — no transaction, SOL transfer or network fee.</p><button type="button" class="report-generate wallet-feature-connect">Connect wallet ↗</button><small>Your wallet address is used to establish your member session.</small>';
    gate.querySelector("button").addEventListener("click",()=>document.getElementById("wallet-auth-button")?.click());
    view.replaceChildren(gate);
  }
  function restore(view){
    if(!originals.has(view))return;
    view.replaceChildren(...originals.get(view));
    originals.delete(view);
  }
  function show(page,target,push=false){
    if(!valid.has(page))page="overview";
    requestedPage=page;
    if(protectedPages.has(page)&&!authenticated){
      ensureGate(views.find(v=>v.dataset.pageView===page));
      page="overview";
      if(push)history.replaceState({page:"overview"},"","#page-overview");
      else if(location.hash!=="#page-overview")history.replaceState({page:"overview"},"","#page-overview");
      target=null;
    }
    views.forEach(v=>{const on=v.dataset.pageView===page;v.classList.toggle("active",on);v.hidden=!on;v.setAttribute("aria-hidden",String(!on));});
    links.forEach(a=>{const on=a.dataset.pageTarget===page;a.classList.toggle("active",on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");if(protectedPages.has(a.dataset.pageTarget)){a.setAttribute("aria-label",authenticated?pageNames[a.dataset.pageTarget]:"Connect wallet to access "+pageNames[a.dataset.pageTarget]);a.classList.toggle("requires-wallet",!authenticated);}});
    if(crumb)crumb.innerHTML='WORKSPACE <span>/</span> '+pageNames[page].toUpperCase();
    document.title=pageNames[page]+" · Solana Longtail Intelligence";
    if(push)history.pushState({page},"","#page-"+page);
    window.scrollTo({top:0,behavior:"instant"});
    if(target)requestAnimationFrame(()=>{const el=document.getElementById(target);if(el?.closest("[data-page-view]")?.dataset.pageView===page)el.scrollIntoView({behavior:"smooth",block:"start"});});
  }
  links.forEach(a=>a.addEventListener("click",e=>{e.preventDefault();const page=a.dataset.pageTarget;if(protectedPages.has(page)&&!authenticated){show(page,null,true);return;}show(page,null,true);}));
  window.addEventListener("hashchange",()=>{const r=resolve(location.hash);show(r.page,r.target);});
  window.addEventListener("popstate",()=>{const r=resolve(location.hash);show(r.page,r.target);});
  window.addEventListener("wallet-auth-state",event=>{
    authenticated=Boolean(event.detail?.authenticated);
    if(authenticated){views.forEach(restore);if(protectedPages.has(requestedPage)){show(requestedPage,null,true);} }
    else{
      document.getElementById("radar-ai-panel")?.setAttribute("hidden","");
      document.getElementById("radar-guide-panel")?.setAttribute("hidden","");
      const active=resolve(location.hash).page;
      if(protectedPages.has(active)||protectedPages.has(requestedPage)){requestedPage="overview";show("overview",null,true);}
      views.forEach(v=>{if(protectedPages.has(v.dataset.pageView))ensureGate(v);});
    }
  });
  document.getElementById("radar-ai-toggle")?.addEventListener("click",event=>{if(!authenticated){event.stopImmediatePropagation();event.preventDefault();show("radar-ai",null,true);}});
  document.getElementById("open-radar-ai-page")?.addEventListener("click",()=>{if(!authenticated){show("radar-ai",null,true);return;}document.getElementById("radar-ai-toggle")?.click();});
  const first=resolve(location.hash);
  show(first.page,first.target);
  views.forEach(v=>{if(protectedPages.has(v.dataset.pageView))ensureGate(v);});
})();