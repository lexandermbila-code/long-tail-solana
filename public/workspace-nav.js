(() => {
  "use strict";
  const pageNames={overview:"Overview",network:"Network pulse",analytics:"Market analytics",survival:"Launchpad survival",pools:"Pool discovery",reports:"Research reports","radar-ai":"Radar AI","data-confidence":"Data confidence",shocks:"Liquidity shocks",watchlist:"My watchlist"};
  const legacy={overview:"overview",network:"network",narratives:"analytics",markets:"analytics",survival:"survival","liquidity-shocks":"shocks","pool-watchlist":"watchlist","data-confidence":"data-confidence",reports:"reports",pools:"pools",shocks:"shocks",watchlist:"watchlist"};
  const valid=new Set(Object.keys(pageNames));
  const links=[...document.querySelectorAll("[data-page-target]")];
  const views=[...document.querySelectorAll("[data-page-view]")];
  const crumb=document.getElementById("page-breadcrumb");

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
      link.classList.remove("requires-wallet");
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
  show(resolve(location.hash).page,resolve(location.hash).target);
})();
