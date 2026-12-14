/* Optional Solana wallet authentication.
   Wallet Standard discovery + injected-provider fallback.
   Authentication signs a short-lived server challenge only; no transactions. */
(() => {
  "use strict";
  const button = document.getElementById("wallet-auth-button");
  if (!button) return;
  const registry = new Map();
  const walletListeners = new Set();
  let selectedWallet = null;
  let selectedAccount = null;
  let authenticatedAddress = null;
  let busy = false;

  function notifyWallets() { walletListeners.forEach((listener) => listener(listWallets())); }
  function registerWallets(...wallets) {
    for (const wallet of wallets) {
      if (wallet && typeof wallet.name === "string" && wallet.features) registry.set(wallet, wallet);
    }
    notifyWallets();
    return () => { for (const wallet of wallets) registry.delete(wallet); notifyWallets(); };
  }
  const walletApi = Object.freeze({ register: registerWallets });
  class AppReadyEvent extends Event {
    constructor(api) { super("wallet-standard:app-ready"); this.detail = api; }
  }
  window.addEventListener("wallet-standard:register-wallet", (event) => {
    if (typeof event.detail === "function") event.detail(walletApi);
  });
  window.dispatchEvent(new AppReadyEvent(walletApi));

  function listWallets() {
    const standard = [...registry.keys()].filter((wallet) =>
      Array.isArray(wallet.chains) &&
      wallet.chains.some((chain) => chain.startsWith("solana:")) &&
      wallet.features["standard:connect"] &&
      wallet.features["solana:signMessage"]
    );
    const legacy = [
      ["Phantom", window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null)],
      ["Solflare", window.solflare],
      ["Backpack", window.backpack?.solana || window.backpack],
      ["OKX Wallet", window.okxwallet?.solana || window.okxwallet]
    ].filter(([, provider]) => provider && typeof provider.connect === "function" && typeof provider.signMessage === "function")
      .map(([name, provider]) => ({ name, provider, legacy: true }));
    const seen = new Set(standard.map((wallet) => wallet.name.toLowerCase()));
    return [...standard, ...legacy.filter((wallet) => !seen.has(wallet.name.toLowerCase()))];
  }

  function showToast(message, isError = false) {
    let toast = document.getElementById("wallet-auth-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "wallet-auth-toast";
      toast.className = "wallet-auth-toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.dataset.error = isError ? "true" : "false";
    toast.classList.add("show");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 4200);
  }

  function setButton(address) {
    authenticatedAddress = address || null;
    button.classList.toggle("is-connected", Boolean(address));
    button.setAttribute("aria-label", address ? "Signed in with wallet " + address + ". Click to sign out." : "Sign in with a Solana wallet");
    button.title = address ? "Signed in: " + address + " — click to sign out" : "Sign in with a Solana wallet";
    const label = button.querySelector(".wallet-auth-label");
    if (label) label.textContent = address ? address.slice(0, 4) + "…" + address.slice(-4) : "Connect wallet";
    window.dispatchEvent(new CustomEvent("wallet-auth-state", { detail: { authenticated: Boolean(address), walletAddress: address || null } }));
  }

  function closeModal() {
    document.getElementById("wallet-auth-overlay")?.remove();
    document.removeEventListener("keydown", onEscape);
  }
  function onEscape(event) { if (event.key === "Escape") closeModal(); }
  function openModal() {
    closeModal();
    const overlay = document.createElement("div");
    overlay.id = "wallet-auth-overlay";
    overlay.className = "wallet-auth-overlay";
    overlay.innerHTML =
      '<section class="wallet-auth-dialog" role="dialog" aria-modal="true" aria-labelledby="wallet-auth-title">' +
      '<button class="wallet-auth-close" type="button" aria-label="Close">×</button>' +
      '<div class="wallet-auth-kicker">SOLANA LONGTAIL INTELLIGENCE</div>' +
      '<h2 id="wallet-auth-title">Connect your wallet</h2>' +
      '<p class="wallet-auth-description">Sign a one-time message to verify wallet ownership. No transaction, network fee or transfer is involved.</p>' +
      '<div class="wallet-auth-list" id="wallet-auth-list"></div>' +
      '<p class="wallet-auth-footnote">Your private key and recovery phrase stay in your wallet. We never ask for either.</p>' +
      '<div class="wallet-auth-status" id="wallet-auth-status" role="status" aria-live="polite"></div>' +
      '</section>';
    overlay.addEventListener("click", (event) => { if (event.target === overlay) closeModal(); });
    overlay.querySelector(".wallet-auth-close").addEventListener("click", closeModal);
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onEscape);
    renderWalletList();
  }

  function renderWalletList() {
    const list = document.getElementById("wallet-auth-list");
    if (!list) return;
    list.replaceChildren();
    const wallets = listWallets();
    if (!wallets.length) {
      const empty = document.createElement("div");
      empty.className = "wallet-auth-empty";
      empty.appendChild(document.createTextNode("No compatible Solana wallet was detected in this browser."));
      const links = document.createElement("div");
      links.className = "wallet-auth-install-links";
      [["Get Phantom", "https://phantom.com/download"], ["Get Solflare", "https://solflare.com/download"], ["Get Backpack", "https://backpack.app/download"]].forEach(([label, href]) => {
        const link = document.createElement("a");
        link.href = href; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = label;
        links.appendChild(link);
      });
      empty.appendChild(links);
      list.appendChild(empty);
      return;
    }
    for (const wallet of wallets) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "wallet-auth-option";
      const icon = document.createElement("span");
      icon.className = "wallet-auth-option-icon";
      icon.textContent = wallet.name.slice(0, 1).toUpperCase();
      const label = document.createElement("span");
      label.className = "wallet-auth-option-name";
      label.textContent = wallet.name;
      const detail = document.createElement("span");
      detail.className = "wallet-auth-option-detail";
      detail.textContent = "Connect";
      item.append(icon, label, detail);
      item.addEventListener("click", () => authenticate(wallet, item));
      list.appendChild(item);
    }
  }

  function toBase64(bytes) {
    const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let binary = "";
    for (let i = 0; i < array.length; i += 0x8000) binary += String.fromCharCode(...array.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  async function jsonRequest(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin", cache: "no-store", ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Wallet authentication request failed.");
    return data;
  }

  async function authenticate(wallet, item) {
    if (busy) return;
    busy = true;
    const status = document.getElementById("wallet-auth-status");
    const options = [...document.querySelectorAll(".wallet-auth-option")];
    options.forEach((option) => { option.disabled = true; });
    item?.classList.add("is-loading");
    if (status) status.textContent = "Waiting for wallet approval…";
    try {
      let address;
      if (wallet.legacy) {
        const connection = await wallet.provider.connect();
        address = connection?.publicKey?.toString() || wallet.provider.publicKey?.toString();
        if (!address) throw new Error("The wallet did not return a Solana account.");
        selectedWallet = wallet;
      } else {
        const connected = await wallet.features["standard:connect"].connect();
        const accounts = connected.accounts || [];
        selectedAccount = accounts.find((account) => account.chains?.some((chain) => chain.startsWith("solana:"))) || accounts[0];
        address = selectedAccount?.address;
        if (!address) throw new Error("The wallet did not return a Solana account.");
        selectedWallet = wallet;
      }
      if (status) status.textContent = "Preparing a secure sign-in message…";
      const challenge = await jsonRequest("/api/auth/nonce?address=" + encodeURIComponent(address), { method: "GET", headers: {} });
      if (status) status.textContent = "Approve the sign-in message in your wallet…";
      let signature;
      if (wallet.legacy) {
        const result = await wallet.provider.signMessage(new TextEncoder().encode(challenge.message), "utf8");
        signature = result?.signature || result;
      } else {
        const [result] = await wallet.features["solana:signMessage"].signMessage({
          account: selectedAccount, message: new TextEncoder().encode(challenge.message)
        });
        signature = result?.signature;
      }
      if (!signature) throw new Error("The wallet did not return a signature.");
      if (status) status.textContent = "Verifying your wallet securely…";
      const verified = await jsonRequest("/api/auth/verify", {
        method: "POST",
        body: JSON.stringify({ address, nonce: challenge.nonce, signature: toBase64(signature) })
      });
      if (!verified.authenticated || verified.walletAddress !== address) throw new Error("The server could not confirm this wallet session.");
      setButton(address);
      closeModal();
      showToast("Wallet connected. You are signed in.");
    } catch (error) {
      const message = error?.message || "Wallet sign-in failed.";
      if (status) status.textContent = message;
      showToast(message, true);
      options.forEach((option) => { option.disabled = false; });
      item?.classList.remove("is-loading");
    } finally { busy = false; }
  }

  async function logout() {
    if (busy) return;
    busy = true;
    try {
      await jsonRequest("/api/auth/logout", { method: "POST", body: "{}" });
      selectedWallet = null; selectedAccount = null; setButton(null);
      showToast("You have been signed out.");
    } catch (error) { showToast(error.message || "Could not sign out.", true); }
    finally { busy = false; }
  }

  button.addEventListener("click", () => authenticatedAddress ? logout() : openModal());
  jsonRequest("/api/auth/me", { method: "GET", headers: {} })
    .then((session) => { if (session.authenticated && session.walletAddress) setButton(session.walletAddress); })
    .catch(() => {});
  walletListeners.add(() => { if (document.getElementById("wallet-auth-overlay")) renderWalletList(); });
})();