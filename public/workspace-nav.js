(() => {
  "use strict";
  const pageNames={overview:"Overview",network:"Network pulse",analytics:"Market analytics",survival:"Launchpad survival",pools:"Pool discovery",reports:"Research reports","radar-ai":"Radar AI","data-confidence":"Data confidence",shocks:"Liquidity shocks",watchlist:"My watchlist"};
  const legacy={overview:"overview",network:"network",narratives:"analytics",markets:"analytics",survival:"survival","liquidity-shocks":"shocks","pool-watchlist":"watchlist","data-confidence":"data-confidence",reports:"reports",pools:"pools",shocks:"shocks",watchlist:"watchlist"};
  const valid=new Set(Object.keys(pageNames));
  const protectedPages=new Set([...valid].filter(page=>page!=="overview"));
  const links=[...document.querySelectorAll("[data-page-target]")];
  const views=[...document.querySelectorAll("[data-page-view]")];
  const crumb=document.getElementById("page-breadcrumb");
  const walletButton=document.getElementById("wallet-connect-button");
  const SESSION_KEY="sli_wallet_access_until";
  let walletAccessUntil=Number(sessionStorage.getItem(SESSION_KEY)||0);
  let pendingPage=null;
  let timer=null;

  function hasAccess(){return Date.now()<walletAccessUntil;}
  function resolve(hash){
    const key=(hash||"").replace(/^#/,"");
    if(key.startsWith("page-")&&valid.has(key.slice(5)))return{page:key.slice(5)};
    if(legacy[key])return{page:legacy[key],target:key};
    const el=key&&document.getElementById(key);
    const owner=el?.closest("[data-page-view]");
    return owner?{page:owner.dataset.pageView,target:key}:{page:"overview"};
  }
  function expire(){
    walletAccessUntil=0;
    sessionStorage.removeItem(SESSION_KEY);
    if(timer)clearTimeout(timer);
    timer=null;
    pendingPage=null;
    history.replaceState({page:"overview"},"","#page-overview");
    show("overview");
    window.dispatchEvent(new CustomEvent("wallet-access-expired"));
  }
  function grant(expiresAt){
    walletAccessUntil=Number(expiresAt)||Date.now()+3600000;
    sessionStorage.setItem(SESSION_KEY,String(walletAccessUntil));
    if(timer)clearTimeout(timer);
    timer=setTimeout(expire,Math.max(0,walletAccessUntil-Date.now()));
    const next=pendingPage;
    pendingPage=null;
    if(next&&protectedPages.has(next))show(next,null,true);
  }
  window.addEventListener("wallet-access-granted",e=>grant(e.detail?.expiresAt));
  window.addEventListener("wallet-access-expired",expire);
  function show(page,target,push=false){
    if(!valid.has(page))page="overview";
    if(protectedPages.has(page)&&!hasAccess()){
      pendingPage=page;
      history.replaceState({page:"overview"},"","#page-overview");
      page="overview";target=null;
      if(walletButton)walletButton.click();
    }
    views.forEach(view=>{
      const active=view.dataset.pageView===page;
      view.classList.toggle("active",active);view.hidden=!active;
      view.setAttribute("aria-hidden",String(!active));
    });
    links.forEach(link=>{
      const active=link.dataset.pageTarget===page;
      link.classList.toggle("active",active);
      if(active)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
    });
    if(crumb)crumb.innerHTML='WORKSPACE <span>/</span> '+pageNames[page].toUpperCase();
    document.title=pageNames[page]+" · Solana Longtail Intelligence";
    if(push)history.pushState({page},"","#page-"+page);
    window.scrollTo({top:0,behavior:"instant"});
    if(target)requestAnimationFrame(()=>document.getElementById(target)?.scrollIntoView({behavior:"smooth",block:"start"}));
  }
  links.forEach(link=>link.addEventListener("click",e=>{
    const page=link.dataset.pageTarget;
    if(!valid.has(page))return;
    e.preventDefault();show(page,null,true);
  }));
  window.addEventListener("hashchange",()=>{const r=resolve(location.hash);show(r.page,r.target);});
  window.addEventListener("popstate",()=>{const r=resolve(location.hash);show(r.page,r.target);});
  if(hasAccess())timer=setTimeout(expire,walletAccessUntil-Date.now());
  const initial=resolve(location.hash);
  show(initial.page,initial.target);
})();