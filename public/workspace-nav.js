(() => {
  "use strict";
  const pageNames={overview:"Overview",network:"Network pulse",analytics:"Market analytics",survival:"Launchpad survival",pools:"Pool discovery",reports:"Research reports","radar-ai":"Radar AI","data-confidence":"Data confidence",shocks:"Liquidity shocks",watchlist:"My watchlist"};
  const legacy={overview:"overview",network:"network",narratives:"analytics",markets:"analytics",survival:"survival","liquidity-shocks":"shocks","pool-watchlist":"watchlist","data-confidence":"data-confidence",reports:"reports",pools:"pools",shocks:"shocks",watchlist:"watchlist"};
  const valid=new Set(Object.keys(pageNames));
  const links=[...document.querySelectorAll("[data-page-target]")];
  const views=[...document.querySelectorAll("[data-page-view]")];
  const crumb=document.getElementById("page-breadcrumb");
  let walletAccessUntil = 0;
  let pendingPage = null;
  let accessTimer = null;
  const protectedPages = new Set([...valid].filter(page => page !== "overview"));
  const walletButton = document.getElementById("wallet-connect-button");

  function hasWalletAccess() {
    return Date.now() < walletAccessUntil;
  }
  function requestWallet(page) {
    pendingPage = page;
    show("overview");
    if (walletButton) walletButton.click();
  }
  function expireWalletAccess() {
    walletAccessUntil = 0;
    pendingPage = null;
    if (accessTimer) clearTimeout(accessTimer);
    accessTimer = null;
    const route = resolve(location.hash);
    if (route.page !== "overview") {
      history.replaceState({page:"overview"},"","#page-overview");
      show("overview");
    }
    window.dispatchEvent(new CustomEvent("wallet-access-expired"));
  }
  window.addEventListener("wallet-access-granted", event => {
    walletAccessUntil = Number(event.detail?.expiresAt) || (Date.now() + 60 * 60 * 1000);
    if (accessTimer) clearTimeout(accessTimer);
    accessTimer = setTimeout(expireWalletAccess, Math.max(0, walletAccessUntil - Date.now()));
    const next = pendingPage;
    pendingPage = null;
    if (next && protectedPages.has(next)) show(next, null, true);
  });
  window.addEventListener("wallet-access-revoked", expireWalletAccess);

  function resolve(hash){
    const key=(hash||"").replace(/^#/,"");
    if(key.startsWith("page-")&&valid.has(key.slice(5)))return{page:key.slice(5)};
    if(legacy[key])return{page:legacy[key],target:key};
    const el=key&&document.getElementById(key);
    const owner=el?.closest("[data-page-view]");
    return owner?{page:owner.dataset.pageView,target:key}:{page:"overview"};
  }

  function show(page,target,push=false){
    if(!valid.has(page))page="overview";
    views.forEach(view=>{
      const active=view.dataset.pageView===page;
      view.classList.toggle("active",active);
      view.hidden=!active;
      view.setAttribute("aria-hidden",String(!active));
    });
    links.forEach(link=>{
      const active=link.dataset.pageTarget===page;
      link.classList.toggle("active",active);
      if(active)link.setAttribute("aria-current","page");
      else link.removeAttribute("aria-current");
      link.removeAttribute("aria-label");
    });
    if(crumb)crumb.innerHTML='WORKSPACE <span>/</span> '+pageNames[page].toUpperCase();
    document.title=pageNames[page]+" · Solana Longtail Intelligence";
    if(push)history.pushState({page},"","#page-"+page);
    window.scrollTo({top:0,behavior:"instant"});
    if(target)requestAnimationFrame(()=>{
      const el=document.getElementById(target);
      if(el?.closest("[data-page-view]")?.dataset.pageView===page)el.scrollIntoView({behavior:"smooth",block:"start"});
    });
  }

  links.forEach(link=>link.addEventListener("click",event=>{
    const page=link.dataset.pageTarget;
    if(!valid.has(page))return;
    event.preventDefault();
    show(page,null,true);
  }));
  window.addEventListener("hashchange",()=>{const route=resolve(location.hash);show(route.page,route.target);});
  window.addEventListener("popstate",()=>{const route=resolve(location.hash);show(route.page,route.target);});
  const initialRoute = resolve(location.hash);
  if (protectedPages.has(initialRoute.page)) {
    history.replaceState({page:"overview"},"","#page-overview");
    show("overview");
    pendingPage = initialRoute.page;
    if (walletButton) setTimeout(() => walletButton.click(), 0);
  } else {
    show(initialRoute.page,initialRoute.target);
  }
})();
