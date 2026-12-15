"use strict";

/* Live updates: poll Cfx for the open server and the servers on the current page. */
(function () {
  if (typeof state === "undefined" || typeof elements === "undefined") return;

  const API = "https://frontend.cfx-services.net/api/servers/single/";
  const LIVE_KEY = "fivem-live";
  const DRAWER_INTERVAL = 20000;
  const PAGE_INTERVAL = 90000;
  const CONCURRENCY = 6;
  const REQUEST_TIMEOUT = 8000;

  let enabled = localStorage.getItem(LIVE_KEY) !== "off";
  let supported = null;
  let warned = false;
  let drawerTimer = null;
  let pageTimer = null;
  let pageBusy = false;
  let lastLive = 0;

  const style = document.createElement("style");
  style.textContent = `
    .live-pill { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid var(--border); border-radius: 999px; background: var(--surface); color: var(--muted); font-size: 10px; font-weight: 700; cursor: pointer; }
    .live-pill:hover { border-color: var(--border-strong); color: var(--text); }
    .live-pill .live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted-2); }
    .live-pill.on { color: var(--text); border-color: rgba(61, 220, 151, 0.4); }
    .live-pill.on .live-dot { background: var(--success); box-shadow: 0 0 10px rgba(61, 220, 151, 0.75); animation: livePulse 1.8s ease-in-out infinite; }
    .live-pill[hidden] { display: none; }
    .live-note { margin-left: 8px; color: var(--muted-2); font-size: 10px; font-weight: 600; }
    @keyframes livePulse { 50% { opacity: 0.35; } }
  `;
  document.head.append(style);

  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = "live-pill";
  pill.id = "livePill";
  pill.innerHTML = '<span class="live-dot"></span><span class="live-label">Live</span>';
  pill.title = "Toggle live player counts";

  const actions = document.querySelector(".results-actions");
  actions?.prepend(pill);

  const viewNote = document.querySelector(".view-note");
  if (viewNote) viewNote.textContent = "Snapshot every 15 min";

  const footerNote = document.querySelector(".site-footer span");
  if (footerNote) footerNote.textContent = "Data from the public Cfx.re server list. Snapshot every 15 minutes, live counts for what you are viewing.";

  function renderPill() {
    pill.hidden = supported === false;
    pill.classList.toggle("on", enabled && supported !== false);
    pill.querySelector(".live-label").textContent = enabled ? "Live" : "Live off";
  }

  pill.addEventListener("click", () => {
    enabled = !enabled;
    localStorage.setItem(LIVE_KEY, enabled ? "on" : "off");
    renderPill();
    notify(enabled ? "Live updates on" : "Live updates off");
    if (enabled) { refreshPage(); restartDrawerPolling(); } else stopDrawerPolling();
  });

  renderPill();

  async function fetchLive(endpoint) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

    try {
      const response = await fetch(`${API}${encodeURIComponent(endpoint)}`, { signal: controller.signal, cache: "no-store", referrerPolicy: "no-referrer" });
      if (!response.ok) return null;
      supported = true;
      const json = await response.json();
      return json.Data || json;
    } catch (error) {
      if (error.name !== "AbortError" && supported === null) {
        supported = false;
        renderPill();
        if (!warned) {
          warned = true;
          notify("Live lookups are blocked by your browser, showing the latest snapshot");
        }
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function applyLive(server, data) {
    if (!data) return false;

    const clients = Number(data.clients);
    const maxClients = Number(data.sv_maxclients ?? data.svMaxclients);

    if (Number.isFinite(clients)) server.players = Math.max(0, clients);
    if (Number.isFinite(maxClients) && maxClients > 0) server.maxPlayers = maxClients;

    if (Array.isArray(data.players)) {
      server.playersList = data.players.slice(0, 1024).map((player) => ({
        name: stripColorCodes(player.name || "") || "Unknown player",
        ping: Math.max(0, Number(player.ping) || 0)
      }));
    }

    server.liveAt = Date.now();
    return true;
  }

  function updateDrawerLive(server) {
    if (!elements.drawer.classList.contains("open") || state.openEndpoint !== server.endpoint) return;

    const tags = elements.drawerContent.querySelectorAll(".drawer-badges .tag");
    const countTag = tags[tags.length - 1];
    if (countTag) countTag.textContent = `${formatNumber(server.players)} / ${formatNumber(server.maxPlayers)}`;

    const section = [...elements.drawerContent.querySelectorAll(".detail-section")].find((item) => item.querySelector("h3")?.textContent.trim().startsWith("Players online"));
    if (!section) return;

    const players = server.playersList || [];
    const query = section.querySelector(".player-search")?.value.trim().toLowerCase() || "";
    const scroll = section.querySelector(".scroll-list")?.scrollTop || 0;

    section.querySelector("h3").textContent = `Players online (${formatNumber(players.length)})`;

    const existing = section.querySelector(".scroll-list") || section.querySelector(".fallback-note");
    const replacement = document.createElement("div");

    if (players.length) {
      replacement.className = "scroll-list";
      replacement.innerHTML = players.map((player) => `<div class="player-item"${query && !player.name.toLowerCase().includes(query) ? " hidden" : ""}><span>${escapeHtml(player.name)}</span><span class="player-ping">${formatNumber(player.ping)} ms</span></div>`).join("");
      existing?.replaceWith(replacement);
      replacement.scrollTop = scroll;
    } else {
      replacement.className = "fallback-note";
      replacement.textContent = "Player names are private, anonymized, or unavailable for this server.";
      existing?.replaceWith(replacement);
    }

    let note = section.querySelector(".live-note");
    if (!note) {
      note = document.createElement("span");
      note.className = "live-note";
      section.querySelector("h3").append(note);
    }
    note.textContent = "live";
  }

  async function pollDrawer() {
    if (!enabled || supported === false || document.hidden) return;
    if (!elements.drawer.classList.contains("open") || !state.openEndpoint) return;

    const server = state.servers.find((item) => item.endpoint === state.openEndpoint);
    if (!server) return;

    const data = await fetchLive(server.endpoint);
    if (applyLive(server, data)) {
      updateDrawerLive(server);
      patchRow(server);
    }
  }

  function stopDrawerPolling() {
    clearInterval(drawerTimer);
    drawerTimer = null;
  }

  function restartDrawerPolling() {
    stopDrawerPolling();
    if (!enabled || supported === false) return;
    pollDrawer();
    drawerTimer = setInterval(pollDrawer, DRAWER_INTERVAL);
  }

  function patchRow(server) {
    const row = document.querySelector(`.server-row[data-endpoint="${CSS.escape(server.endpoint)}"]`);
    if (!row) return;

    const value = row.querySelector(".population-value");
    if (value) value.innerHTML = `<strong>${formatNumber(server.players)}</strong><span>/ ${formatNumber(server.maxPlayers)}</span>`;

    const fill = row.querySelector(".capacity-fill");
    if (fill) fill.style.width = `${capacityPercentage(server)}%`;

    const dot = row.querySelector(".status-dot");
    const label = row.querySelector(".status-line");
    const full = server.maxPlayers > 0 && server.players >= server.maxPlayers;
    const status = server.players === 0 ? "empty" : full ? "full" : "";

    if (dot) dot.className = `status-dot ${status}`;
    if (label && label.lastChild) label.lastChild.textContent = server.players === 0 ? "Empty" : full ? "Full" : "Online";
  }

  async function refreshPage() {
    if (!enabled || supported === false || pageBusy || document.hidden || state.loading) return;

    const start = (state.page - 1) * PAGE_SIZE;
    const visible = state.filtered.slice(start, start + PAGE_SIZE);
    if (!visible.length) return;

    pageBusy = true;
    let index = 0;

    async function worker() {
      while (index < visible.length && enabled && supported !== false) {
        const server = visible[index];
        index += 1;
        const data = await fetchLive(server.endpoint);
        if (applyLive(server, data)) patchRow(server);
      }
    }

    try {
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      lastLive = Date.now();
      if (supported) updateResultCount();
    } finally {
      pageBusy = false;
    }
  }

  pageTimer = setInterval(refreshPage, PAGE_INTERVAL);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && enabled && Date.now() - lastLive > PAGE_INTERVAL) refreshPage();
  });

  const baseOpen = window.openDrawer;

  window.openDrawer = function openDrawerLive(server, options) {
    baseOpen(server, options);
    restartDrawerPolling();
  };

  new MutationObserver(() => {
    if (!elements.drawer.classList.contains("open")) stopDrawerPolling();
  }).observe(elements.drawer, { attributes: true, attributeFilter: ["class"] });

  const pagination = document.getElementById("pagination");
  let pageDebounce = null;

  if (pagination) {
    new MutationObserver(() => {
      clearTimeout(pageDebounce);
      pageDebounce = setTimeout(refreshPage, 1200);
    }).observe(pagination, { childList: true, subtree: true });
  }

  const resultCount = document.getElementById("resultCount");

  if (resultCount) {
    new MutationObserver(() => {
      clearTimeout(pageDebounce);
      pageDebounce = setTimeout(refreshPage, 1500);
    }).observe(resultCount, { childList: true, characterData: true, subtree: true });
  }
})();
