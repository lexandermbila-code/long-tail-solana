/* Radar AI interactions, isolated from dashboard initialisation so other UI errors cannot disable it. */
(() => {
  "use strict";
  const init = () => {
    const panel=document.getElementById("radar-ai-panel");
    const toggle=document.getElementById("radar-ai-toggle");
    if(!panel||!toggle||panel.dataset.initialized==="1")return;
    panel.dataset.initialized="1";
    const chat=document.getElementById("radar-ai-chat");
    const analysis=document.getElementById("radar-ai-analysis");
    const messages=document.getElementById("radar-ai-messages");
    const report=document.getElementById("radar-ai-report");
    const form=document.getElementById("radar-ai-form");
    const input=document.getElementById("radar-ai-input");
    const close=document.getElementById("radar-ai-close");
    const tabs=[...document.querySelectorAll("[data-ai-tab]")];
    let busy=false;
    const escapeHtml=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const setOpen=open=>{panel.hidden=!open;toggle.setAttribute("aria-expanded",String(open));toggle.classList.toggle("is-open",open);};
    const setTab=tab=>{
      const isChat=tab==="chat";
      chat.hidden=!isChat;analysis.hidden=isChat;
      tabs.forEach(b=>{const active=b.dataset.aiTab===tab;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active));});
    };
    const showAnswer=(target,data)=>{
      const facts=(data.facts||[]).map(f=>'<div><span>'+escapeHtml(f.label)+'</span><strong>'+escapeHtml(f.value)+'</strong><small>'+escapeHtml(f.detail)+'</small></div>').join("");
      target.innerHTML='<div class="radar-ai-answer">'+escapeHtml(data.answer).replace(/\n/g,"<br>")+'</div>'+(facts?'<div class="radar-ai-facts">'+facts+'</div>':"")+'<small class="radar-ai-source">Source: '+escapeHtml(data.source||"Longtail Radar research database")+' · '+(data.latestSnapshotAt?"Latest snapshot "+escapeHtml(new Date(data.latestSnapshotAt).toLocaleString()):"No snapshot timestamp returned")+'</small>';
    };
    const runAnalysis=async(question,mode)=>{
      if(busy)return;
      busy=true;
      const target=mode==="analysis"?report:messages;
      let pending=null;
      if(mode==="analysis"){
        target.innerHTML='<p class="radar-ai-loading">Analysing saved observations…</p>';
        const buttons=[...document.querySelectorAll("[data-ai-question]")];
        buttons.forEach(b=>b.disabled=true);
      } else {
        const user=document.createElement("div");user.className="radar-ai-message user";user.textContent=question;messages.appendChild(user);
        pending=document.createElement("div");pending.className="radar-ai-message assistant";pending.textContent="Checking the research database…";messages.appendChild(pending);messages.scrollTop=messages.scrollHeight;
        form.querySelector("button").disabled=true;
      }
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),30000);
      try{
        const response=await fetch("/api/radar/analyze",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({question}),signal:controller.signal,cache:"no-store"});
        const data=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
        if(!response.ok)throw new Error(data.error||"Analysis request failed (HTTP "+response.status+").");
        if(mode==="analysis")showAnswer(target,data);
        else {
          pending.textContent=data.answer||"No explanation was returned.";
          if(data.facts?.length){const facts=document.createElement("div");facts.className="radar-ai-inline-facts";facts.innerHTML=data.facts.map(f=>'<span><b>'+escapeHtml(f.label)+'</b> '+escapeHtml(f.value)+'</span>').join("");pending.appendChild(facts);}
          const source=document.createElement("small");source.textContent="Source: "+(data.source||"Research database")+" · "+(data.latestSnapshotAt?new Date(data.latestSnapshotAt).toLocaleString():"No snapshot timestamp");pending.appendChild(source);messages.scrollTop=messages.scrollHeight;
        }
      }catch(error){
        const message=error.name==="AbortError"?"The analysis timed out. Please try again.":error.message||"Could not reach Radar AI.";
        if(mode==="analysis")target.innerHTML='<p class="radar-ai-error">'+escapeHtml(message)+'</p>';
        else if(pending)pending.textContent=message;
      }finally{
        clearTimeout(timeout);busy=false;
        if(mode==="analysis")document.querySelectorAll("[data-ai-question]").forEach(b=>b.disabled=false);
        else form.querySelector("button").disabled=false;
      }
    };
    toggle.addEventListener("click",()=>setOpen(panel.hidden));
    close?.addEventListener("click",()=>setOpen(false));
    tabs.forEach(button=>button.addEventListener("click",()=>setTab(button.dataset.aiTab)));
    document.querySelectorAll("[data-ai-question]").forEach(button=>button.addEventListener("click",()=>{
      setOpen(true);
      const mode=button.closest("#radar-ai-analysis")?"analysis":"chat";
      setTab(mode);
      runAnalysis(button.dataset.aiQuestion,mode);
    }));
    form?.addEventListener("submit",event=>{event.preventDefault();const q=input.value.trim();if(!q)return;input.value="";runAnalysis(q,"chat");});
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!panel.hidden)setOpen(false);});
    setTab("chat");
  };
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
