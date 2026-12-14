(() => {
  "use strict";
  const dialog=document.getElementById("wallet-connect-dialog");
  const button=document.getElementById("wallet-connect-button");
  const list=document.getElementById("wallet-connect-list");
  const picker=document.getElementById("wallet-connect-picker");
  const active=document.getElementById("wallet-connect-active");
  const addressEl=document.getElementById("wallet-connected-address");
  const statusEl=document.getElementById("wallet-connect-status");
  if(!dialog||!button||!list)return;
  const SESSION_KEY="sli_wallet_access_until";
  const WALLET_KEY="sli_wallet_access_identity";
  const standardWallets=[];
  let connected=null,busy=false;
  try {
    const expires=Number(sessionStorage.getItem(SESSION_KEY)||0);
    const identity=JSON.parse(sessionStorage.getItem(WALLET_KEY)||"null");
    if(expires>Date.now()&&identity?.address&&identity?.name)connected=identity;
  } catch {}
  const ACCESS_MS=60*60*1000;

  function walletName(name){
    const n=String(name||"").toLowerCase();
    if(n.includes("phantom"))return "Phantom";
    if(n.includes("solflare"))return "Solflare";
    if(n==="jupiter"||n.startsWith("jupiter "))return "Jupiter";
    return null;
  }
  function register(wallet){
    if(wallet&&walletName(wallet.name)&&!standardWallets.includes(wallet)){standardWallets.push(wallet);render();}
  }
  window.addEventListener("wallet-standard:register-wallet",e=>{if(typeof e.detail==="function")e.detail(register);});
  window.dispatchEvent(new CustomEvent("wallet-standard:app-ready",{detail:{register}}));
  function injected(){
    return [
      {name:"Phantom",provider:window.phantom?.solana||(window.solana?.isPhantom?window.solana:null)},
      {name:"Solflare",provider:window.solflare||null},
      {name:"Jupiter",provider:window.jupiter?.solana||window.jupiter||(window.solana?.isJupiter?window.solana:null)}
    ].filter(x=>x.provider);
  }
  function available(){
    const items=[
      ...standardWallets.map(wallet=>({name:walletName(wallet.name),kind:"standard",wallet})),
      ...injected().map(x=>({...x,kind:"injected"}))
    ];
    return ["Phantom","Solflare","Jupiter"].map(name=>items.find(x=>x.name===name)).filter(Boolean);
  }
  function status(msg,error=false){statusEl.textContent=msg;statusEl.dataset.state=error?"error":"info";}
  function render(){
    list.replaceChildren();
    for(const item of available()){
      const row=document.createElement("button");row.type="button";row.className="wallet-connect-option";row.disabled=busy;
      const mark=document.createElement("span");mark.className="wallet-connect-option-mark";mark.textContent=item.name[0];
      const copy=document.createElement("span");copy.className="wallet-connect-option-copy";
      const strong=document.createElement("strong");strong.textContent=item.name;
      const small=document.createElement("small");small.textContent="Connect with "+item.name;
      copy.append(strong,small);row.append(mark,copy);row.addEventListener("click",()=>connect(item));list.append(row);
    }
    if(!list.children.length){const p=document.createElement("p");p.className="wallet-connect-empty";p.textContent="No supported wallet detected. Install Phantom, Solflare or Jupiter Wallet, then refresh.";list.append(p);}
  }
  function update(){
    const ok=!!connected?.address;
    picker.hidden=ok;active.hidden=!ok;
    if(ok){
      addressEl.textContent=connected.address;
      button.textContent=connected.name+" · "+connected.address.slice(0,5)+"…"+connected.address.slice(-4);
      button.setAttribute("aria-label","Wallet connected; one-hour access session");
      status("Connected. Research access is active for one hour.");
    }else{
      button.textContent="Connect wallet";button.setAttribute("aria-label","Connect wallet");
    }
  }
  async function connect(item){
    if(busy)return;busy=true;render();status("Waiting for wallet approval…");
    try{
      let address="";
      if(item.kind==="standard"){
        const feature=item.wallet.features?.["standard:connect"];
        if(!feature?.connect)throw new Error("Wallet connection is unavailable.");
        const result=await feature.connect();
        address=(result?.accounts?.[0]||item.wallet.accounts?.[0])?.address||"";
      }else{
        const result=await item.provider.connect();
        const key=result?.publicKey||item.provider.publicKey||result?.address;
        address=typeof key==="string"?key:key?.toBase58?.()||"";
      }
      if(!address)throw new Error("The wallet did not return a public address.");
      connected={name:item.name,address};
      const expiresAt=Date.now()+ACCESS_MS;
      sessionStorage.setItem(SESSION_KEY,String(expiresAt));
      sessionStorage.setItem(WALLET_KEY,JSON.stringify({name:item.name,address}));
      update();
      window.dispatchEvent(new CustomEvent("wallet-access-granted",{detail:{wallet:item.name,address,expiresAt}}));
      dialog.close();
    }catch(error){status(error?.message||"Wallet connection failed or was cancelled.",true);}
    finally{busy=false;render();}
  }
  button.addEventListener("click",()=>{
    if(typeof dialog.showModal==="function"){update();render();dialog.showModal();}
    else status("This browser does not support the wallet dialog.",true);
  });
  dialog.querySelector("[data-wallet-dialog-close]")?.addEventListener("click",()=>dialog.close());
  dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close();});
  window.addEventListener("wallet-access-expired",()=>{
    connected=null;sessionStorage.removeItem(SESSION_KEY);sessionStorage.removeItem(WALLET_KEY);update();status("Your one-hour access session expired. Reconnect to continue.");
  });
  update();render();
})();