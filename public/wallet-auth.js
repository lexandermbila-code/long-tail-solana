/* Google sign-in for Solana Longtail Intelligence. No wallet connection or transaction permissions. */
(() => {
  "use strict";
  const button = document.getElementById("wallet-auth-button");
  if (!button) return;
  let busy = false;
  let googleClientId = null;
  let userEmail = null;
  const label = button.querySelector(".wallet-auth-label");
  const toast = (message, isError=false) => {
    let node=document.getElementById("wallet-auth-toast");
    if(!node){node=document.createElement("div");node.id="wallet-auth-toast";node.className="wallet-auth-toast";node.setAttribute("role","status");document.body.appendChild(node);}
    node.textContent=message;node.dataset.error=isError?"true":"false";node.classList.add("show");
    window.clearTimeout(toast.timer);toast.timer=window.setTimeout(()=>node.classList.remove("show"),4200);
  };
  function setUser(user) {
    userEmail=user?.email||null;
    button.classList.toggle("is-connected",Boolean(userEmail));
    button.setAttribute("aria-label",userEmail?"Signed in as "+userEmail+". Click to sign out.":"Sign in with Google");
    button.title=userEmail?"Signed in as "+userEmail+" — click to sign out":"Sign in with Google";
    if(label)label.textContent=userEmail?userEmail:"Sign in with Google";
    window.dispatchEvent(new CustomEvent("wallet-auth-state",{detail:{authenticated:Boolean(userEmail),email:userEmail}}));
  }
  function closeModal(){document.getElementById("wallet-auth-overlay")?.remove();document.removeEventListener("keydown",onEscape);}
  function onEscape(e){if(e.key==="Escape")closeModal();}
  function openModal(){
    closeModal();
    const overlay=document.createElement("div");overlay.id="wallet-auth-overlay";overlay.className="wallet-auth-overlay";
    overlay.innerHTML='<section class="wallet-auth-dialog" role="dialog" aria-modal="true" aria-labelledby="wallet-auth-title"><button class="wallet-auth-close" type="button" aria-label="Close">×</button><div class="wallet-auth-kicker">SOLANA LONGTAIL INTELLIGENCE</div><h2 id="wallet-auth-title">Sign in with Google</h2><p class="wallet-auth-description">Use your Google account to unlock the research workspace. No wallet connection, crypto transaction or recovery phrase is required.</p><div class="wallet-auth-list" id="google-auth-button"><p>Loading secure Google sign-in…</p></div><p class="wallet-auth-footnote">Your Google identity is used only to create and maintain your member session.</p><div class="wallet-auth-status" id="google-auth-status" role="status" aria-live="polite"></div></section>';
    overlay.addEventListener("click",e=>{if(e.target===overlay)closeModal();});
    overlay.querySelector(".wallet-auth-close").addEventListener("click",closeModal);
    document.body.appendChild(overlay);document.addEventListener("keydown",onEscape);
    if(!googleClientId){document.getElementById("google-auth-button").textContent="Google sign-in is not configured yet. Please try again shortly.";return;}
    loadGoogleIdentity();
  }
  function loadGoogleIdentity(){
    if(window.google?.accounts?.id){renderGoogleButton();return;}
    if(document.getElementById("google-identity-script"))return;
    const script=document.createElement("script");script.id="google-identity-script";script.src="https://accounts.google.com/gsi/client";script.async=true;script.defer=true;
    script.onload=renderGoogleButton;script.onerror=()=>{const n=document.getElementById("google-auth-button");if(n)n.textContent="Google sign-in could not load. Check your connection and try again.";};
    document.head.appendChild(script);
  }
  function renderGoogleButton(){
    const target=document.getElementById("google-auth-button");
    if(!target||!window.google?.accounts?.id)return;
    target.replaceChildren();
    window.google.accounts.id.initialize({client_id:googleClientId,callback:handleGoogleCredential,auto_select:false,cancel_on_tap_outside:true});
    window.google.accounts.id.renderButton(target,{type:"standard",theme:"outline",size:"large",shape:"pill",text:"continue_with",width:280,logo_alignment:"left"});
  }
  async function handleGoogleCredential(response){
    if(busy)return;busy=true;
    const status=document.getElementById("google-auth-status");if(status)status.textContent="Verifying your Google account securely…";
    try{
      const result=await fetch("/api/auth/google/verify",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({credential:response.credential})});
      const data=await result.json().catch(()=>({}));
      if(!result.ok)throw new Error(data.error||"Google sign-in failed.");
      setUser(data);closeModal();toast("Google sign-in successful. Welcome!");
    }catch(error){if(status)status.textContent=error.message;toast(error.message,true);}
    finally{busy=false;}
  }
  async function logout(){
    if(busy)return;busy=true;
    try{const response=await fetch("/api/auth/logout",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:"{}"});if(!response.ok)throw new Error("Could not sign out. Please try again.");setUser(null);toast("You have been signed out.");}
    catch(error){toast(error.message,true);}finally{busy=false;}
  }
  button.addEventListener("click",()=>userEmail?logout():openModal());
  fetch("/api/auth/google/config",{credentials:"same-origin",cache:"no-store"}).then(r=>r.json()).then(config=>{googleClientId=config.clientId||null;}).catch(()=>{googleClientId=null;});
  fetch("/api/auth/me",{credentials:"same-origin",cache:"no-store"}).then(r=>r.json()).then(session=>{if(session.authenticated&&session.email)setUser(session);else setUser(null);}).catch(()=>setUser(null));
})();