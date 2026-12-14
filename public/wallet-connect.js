(() => {
  "use strict";

  const allowedNames = new Set(["phantom", "solflare", "jupiter"]);
  const dialog = document.getElementById("wallet-connect-dialog");
  const button = document.getElementById("wallet-connect-button");
  const list = document.getElementById("wallet-connect-list");
  const picker = document.getElementById("wallet-connect-picker");
  const active = document.getElementById("wallet-connect-active");
  const addressEl = document.getElementById("wallet-connected-address");
  const statusEl = document.getElementById("wallet-connect-status");
  if (!dialog || !button || !list) return;

  const standardWallets = [];
  let connected = null;
  let busy = false;
  let accessExpiryTimer = null;
  const ACCESS_DURATION_MS = 60 * 60 * 1000;

  function normalName(name) {
    const value = String(name || "").trim().toLowerCase();
    if (value.includes("phantom")) return "Phantom";
    if (value.includes("solflare")) return "Solflare";
    if (value === "jupiter" || value.startsWith("jupiter ")) return "Jupiter";
    return null;
  }

  function registerWallet(wallet) {
    if (!wallet || !normalName(wallet.name)) return;
    if (!standardWallets.some(item => item === wallet)) standardWallets.push(wallet);
    renderWallets();
  }

  // Wallet Standard discovery: only the three explicitly supported wallet names are accepted.
  window.addEventListener("wallet-standard:register-wallet", event => {
    if (typeof event.detail === "function") event.detail(registerWallet);
  });
  window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", {
    detail: { register: registerWallet }
  }));

  function injectedWallets() {
    const candidates = [
      { name: "Phantom", provider: window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null) },
      { name: "Solflare", provider: window.solflare || null },
      { name: "Jupiter", provider: window.jupiter?.solana || window.jupiter || (window.solana?.isJupiter ? window.solana : null) }
    ];
    return candidates.filter(item => item.provider);
  }

  function availableWallets() {
    const standard = standardWallets.map(wallet => ({
      name: normalName(wallet.name),
      kind: "standard",
      wallet
    }));
    const injected = injectedWallets().map(item => ({
      name: item.name,
      kind: "injected",
      provider: item.provider
    }));
    const combined = [...standard, ...injected];
    return ["Phantom", "Solflare", "Jupiter"].map(name =>
      combined.find(item => item.name === name)
    ).filter(Boolean);
  }

  function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.dataset.state = isError ? "error" : "info";
  }

  function shortAddress(value) {
    return value.length > 14 ? value.slice(0, 6) + "…" + value.slice(-5) : value;
  }

  function updateConnectedUI() {
    const isConnected = Boolean(connected?.address);
    picker.hidden = isConnected;
    active.hidden = !isConnected;
    if (isConnected) {
      addressEl.textContent = connected.address;
      button.textContent = connected.name + " · " + shortAddress(connected.address);
      button.setAttribute("aria-label", "Connected to " + connected.name + ". Manage wallet connection");
      setStatus("Connected to " + connected.name + ".", false);
    } else {
      button.textContent = "Connect wallet";
      button.setAttribute("aria-label", "Connect wallet");
    }
  }

  function renderWallets() {
    const wallets = availableWallets();
    list.replaceChildren();
    for (const item of wallets) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "wallet-connect-option";
      row.innerHTML = '<span class="wallet-connect-option-mark" aria-hidden="true">' +
        (item.name === "Phantom" ? "P" : item.name === "Solflare" ? "S" : "J") +
        '</span><span class="wallet-connect-option-copy"><strong></strong><small>Connect with ' +
        item.name + '</small></span><span class="wallet-connect-option-arrow" aria-hidden="true">↗</span>';
      row.querySelector("strong").textContent = item.name;
      row.disabled = busy;
      row.addEventListener("click", () => connectWallet(item));
      list.appendChild(row);
    }
    if (!wallets.length) {
      const empty = document.createElement("p");
      empty.className = "wallet-connect-empty";
      empty.textContent = "No supported wallet detected. Install Phantom, Solflare or Jupiter Wallet, then refresh this page.";
      list.appendChild(empty);
    }
  }

  async function connectWallet(item) {
    if (busy) return;
    busy = true;
    renderWallets();
    setStatus("Waiting for wallet approval…");
    try {
      let address = "";
      let disconnect = null;
      if (item.kind === "standard") {
        const connectFeature = item.wallet.features?.["standard:connect"];
        if (!connectFeature?.connect) throw new Error("This wallet does not support standard connection.");
        const result = await connectFeature.connect();
        const account = result?.accounts?.[0] || item.wallet.accounts?.[0];
        address = account?.address || "";
        const disconnectFeature = item.wallet.features?.["standard:disconnect"];
        disconnect = disconnectFeature?.disconnect ? () => disconnectFeature.disconnect() : null;
      } else {
        const provider = item.provider;
        if (typeof provider.connect !== "function") throw new Error("The wallet connection method is unavailable.");
        const result = await provider.connect();
        const key = result?.publicKey || provider.publicKey || result?.address;
        address = typeof key === "string" ? key : key?.toBase58?.() || "";
        disconnect = typeof provider.disconnect === "function" ? () => provider.disconnect() : null;
      }
      if (!address) throw new Error("The wallet did not return a public address. No account was connected.");
      connected = { name: item.name, address, disconnect };
      updateConnectedUI();
    } catch (error) {
      setStatus(error?.message || "Wallet connection was cancelled or failed.", true);
    } finally {
      busy = false;
      renderWallets();
    }
  }

  async function disconnectWallet() {
    if (!connected) return;
    const current = connected;
    connected = null;
    updateConnectedUI();
    try {
      if (current.disconnect) await current.disconnect();
      setStatus("Wallet disconnected.");
    } catch {
      setStatus("Disconnected from this page. The wallet may still show this site in its connected-app list.");
    }
  }

  button.addEventListener("click", () => {
    if (typeof dialog.showModal === "function") {
      updateConnectedUI();
      renderWallets();
      dialog.showModal();
    } else {
      setStatus("This browser does not support the wallet dialog.");
    }
  });
  dialog.querySelector("[data-wallet-dialog-close]")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  disconnectButton?.addEventListener("click", disconnectWallet);
  updateConnectedUI();
  renderWallets();
})();
