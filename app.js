"use strict";

const DATA_PATHS = {
  meta: "data/meta.json",
  legacy: "data/legacy.json",
  enhanced: "data/enhanced.json"
};

const PAGE_SIZE = 60;
const MAX_PLAYER_SLIDER = 2048;
const FIVEM_COLORS = {
  0: "#ffffff", 1: "#ff4141", 2: "#53d769", 3: "#ffd84d", 4: "#6f9cff",
  5: "#5ee7ff", 6: "#ff6ee7", 7: "#ffffff", 8: "#ff4141", 9: "#8f98a8"
};

const state = {
  edition: localStorage.getItem("fivem-edition") === "enhanced" ? "enhanced" : "legacy",
  meta: null,
  datasets: { legacy: [], enhanced: [] },
  servers: [],
  filtered: [],
  page: 1,
  query: "",
  selectedLocales: new Set(),
  selectedTags: new Set(),
  hideEmpty: false,
  hideFull: false,
  minPlayers: 0,
  maxPlayers: MAX_PLAYER_SLIDER,
  sort: "players-desc",
  loading: true
};

const elements = {
  totalPlayers: document.getElementById("totalPlayers"),
  totalServers: document.getElementById("totalServers"),
  lastUpdated: document.getElementById("lastUpdated"),
  refreshButton: document.getElementById("refreshButton"),
  refreshIcon: document.querySelector(".refresh-icon"),
  editionButtons: [...document.querySelectorAll(".edition-button")],
  editionEyebrow: document.getElementById("editionEyebrow"),
  editionFilterLabel: document.getElementById("editionFilterLabel"),
  searchInput: document.getElementById("searchInput"),
  sortSelect: document.getElementById("sortSelect"),
  hideEmpty: document.getElementById("hideEmpty"),
  hideFull: document.getElementById("hideFull"),
  minPlayers: document.getElementById("minPlayers"),
  maxPlayers: document.getElementById("maxPlayers"),
  minPlayersValue: document.getElementById("minPlayersValue"),
  maxPlayersValue: document.getElementById("maxPlayersValue"),
  localeFilters: document.getElementById("localeFilters"),
  tagFilters: document.getElementById("tagFilters"),
  clearFilters: document.getElementById("clearFilters"),
  mobileFilterButton: document.getElementById("mobileFilterButton"),
  mobileResultCount: document.getElementById("mobileResultCount"),
  filterPanel: document.getElementById("filterPanel"),
  activeFilterCount: document.getElementById("activeFilterCount"),
  resultCount: document.getElementById("resultCount"),
  resultSummary: document.getElementById("resultSummary"),
  serverList: document.getElementById("serverList"),
  pagination: document.getElementById("pagination"),
  errorBanner: document.getElementById("errorBanner"),
  drawer: document.getElementById("serverDrawer"),
  drawerOverlay: document.getElementById("drawerOverlay"),
  drawerContent: document.getElementById("drawerContent"),
  closeDrawer: document.getElementById("closeDrawer"),
  toast: document.getElementById("toast")
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function stripColorCodes(value) {
  return String(value || "").replace(/\^[0-9]/g, "");
}

function renderColorCodes(value) {
  const source = String(value || "");
  const parts = source.split(/(\^\d)/g);
  let output = "";
  let color = "#ffffff";
  let spanOpen = false;

  for (const part of parts) {
    if (/^\^\d$/.test(part)) {
      if (spanOpen) output += "</span>";
      color = FIVEM_COLORS[part[1]] || "#ffffff";
      output += `<span style="color:${color}">`;
      spanOpen = true;
      continue;
    }
    if (!part) continue;
    if (!spanOpen) {
      output += `<span style="color:${color}">`;
      spanOpen = true;
    }
    output += escapeHtml(part);
  }

  if (spanOpen) output += "</span>";
  return output;
}

function normalizeSearch(value) {
  return stripColorCodes(value).toLowerCase().replace(/\s+/g, " ").trim();
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-GB").format(Number(value) || 0);
}

function relativeTime(dateString) {
  const timestamp = new Date(dateString).getTime();
  if (!Number.isFinite(timestamp)) return "Unknown refresh time";
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "Updated just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Updated ${minutes} min${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours} hr${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `Updated ${days} day${days === 1 ? "" : "s"} ago`;
}

function localeFlag(locale) {
  const match = String(locale || "").match(/(?:^|[-_])([A-Za-z]{2})$/);
  if (!match) return "🌐";
  const country = match[1].toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return "🌐";
  return String.fromCodePoint(...[...country].map((character) => 127397 + character.charCodeAt(0)));
}

function capacityPercentage(server) {
  if (!server.maxPlayers) return 0;
  return Math.min(100, Math.round((server.players / server.maxPlayers) * 100));
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => elements.toast.classList.remove("visible"), 1800);
}

async function fetchJson(url) {
  const response = await fetch(`${url}?v=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return response.json();
}

async function refreshAll({ silent = false } = {}) {
  if (!silent) {
    state.loading = true;
    renderServerList();
  }

  elements.refreshIcon.classList.add("spinning");
  elements.errorBanner.hidden = true;

  try {
    const [meta, legacy, enhanced] = await Promise.all([
      fetchJson(DATA_PATHS.meta),
      fetchJson(DATA_PATHS.legacy),
      fetchJson(DATA_PATHS.enhanced)
    ]);

    state.meta = meta;
    state.datasets.legacy = Array.isArray(legacy) ? legacy : [];
    state.datasets.enhanced = Array.isArray(enhanced) ? enhanced : [];
    state.servers = state.datasets[state.edition] || [];
    state.loading = false;

    updateEditionUi();
    renderFilterOptions();
    updateLastUpdated();
    applyFilters();
  } catch (error) {
    state.loading = false;
    elements.errorBanner.hidden = false;
    elements.errorBanner.textContent = `Could not load server data: ${error.message}`;
    elements.lastUpdated.textContent = "Data unavailable";
    renderServerList();
    console.error(error);
  } finally {
    elements.refreshIcon.classList.remove("spinning");
  }
}

async function checkForUpdates() {
  try {
    const latestMeta = await fetchJson(DATA_PATHS.meta);
    if (!state.meta || latestMeta.generatedAt !== state.meta.generatedAt) {
      await refreshAll({ silent: true });
      showToast("Fresh server data loaded");
    } else {
      updateLastUpdated();
    }
  } catch (error) {
    console.warn("Automatic update check failed:", error);
  }
}

function updateLastUpdated() {
  if (!state.meta?.generatedAt) {
    elements.lastUpdated.textContent = "Last updated unknown";
    return;
  }
  elements.lastUpdated.textContent = relativeTime(state.meta.generatedAt);
  elements.lastUpdated.parentElement.title = new Date(state.meta.generatedAt).toLocaleString("en-GB");
}

function updateEditionUi() {
  document.body.dataset.edition = state.edition;
  document.documentElement.dataset.edition = state.edition;
  for (const button of elements.editionButtons) button.classList.toggle("active", button.dataset.edition === state.edition);

  const enhanced = state.edition === "enhanced";
  elements.editionEyebrow.textContent = enhanced ? "FiveM Enhanced ecosystem" : "FiveM Legacy ecosystem";
  elements.editionFilterLabel.textContent = enhanced ? "Enhanced servers only" : "Legacy servers only";

  const editionStats = state.meta?.editions?.[state.edition];
  const servers = state.servers || [];
  const players = editionStats?.players ?? servers.reduce((total, server) => total + server.players, 0);
  elements.totalPlayers.textContent = formatNumber(players);
  elements.totalServers.textContent = formatNumber(servers.length);
}

function renderFilterOptions() {
  const localeCounts = new Map();
  const tagCounts = new Map();

  for (const server of state.servers) {
    const locale = server.locale || "unknown";
    localeCounts.set(locale, (localeCounts.get(locale) || 0) + 1);
    for (const tag of server.tags || []) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  }

  const locales = [...localeCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 18);
  const tags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 26);

  elements.localeFilters.replaceChildren();
  elements.tagFilters.replaceChildren();
  if (!locales.length) elements.localeFilters.innerHTML = '<span class="fallback-note">No locale data</span>';

  for (const [locale, count] of locales) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `filter-chip${state.selectedLocales.has(locale) ? " active" : ""}`;
    button.dataset.locale = locale;
    button.innerHTML = `<span class="flag">${localeFlag(locale)}</span><span>${escapeHtml(locale)}</span><span class="chip-count">${count}</span>`;
    elements.localeFilters.append(button);
  }

  if (!tags.length) elements.tagFilters.innerHTML = '<span class="fallback-note">No tags available</span>';
  for (const [tag, count] of tags) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `filter-chip${state.selectedTags.has(tag) ? " active" : ""}`;
    button.dataset.tag = tag;
    button.innerHTML = `<span>${escapeHtml(tag)}</span><span class="chip-count">${count}</span>`;
    elements.tagFilters.append(button);
  }
}

function applyFilters() {
  const query = normalizeSearch(state.query);
  let filtered = state.servers.slice();

  if (query) {
    filtered = filtered.filter((server) => {
      const searchable = normalizeSearch([
        server.name, server.description, server.endpoint, server.locale,
        server.gametype, server.mapname, ...(server.tags || [])
      ].join(" "));
      return searchable.includes(query);
    });
  }

  if (state.selectedLocales.size) filtered = filtered.filter((s) => state.selectedLocales.has(s.locale));
  if (state.selectedTags.size) filtered = filtered.filter((s) => (s.tags || []).some((tag) => state.selectedTags.has(tag)));
  if (state.hideEmpty) filtered = filtered.filter((s) => s.players > 0);
  if (state.hideFull) filtered = filtered.filter((s) => !s.maxPlayers || s.players < s.maxPlayers);

  filtered = filtered.filter((s) => s.players >= state.minPlayers && s.players <= state.maxPlayers);

  switch (state.sort) {
    case "players-asc": filtered.sort((a, b) => a.players - b.players || a.name.localeCompare(b.name)); break;
    case "name-asc": filtered.sort((a, b) => a.name.localeCompare(b.name)); break;
    case "slots-desc": filtered.sort((a, b) => b.maxPlayers - a.maxPlayers || b.players - a.players); break;
    default: filtered.sort((a, b) => b.players - a.players || a.name.localeCompare(b.name)); break;
  }

  state.filtered = filtered;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (state.page > totalPages) state.page = totalPages;

  updateActiveFilterCount();
  renderServerList();
  renderPagination();
  updateResultCount();
}

function updateActiveFilterCount() {
  const count = (state.query ? 1 : 0) + state.selectedLocales.size + state.selectedTags.size
    + (state.hideEmpty ? 1 : 0) + (state.hideFull ? 1 : 0)
    + (state.minPlayers > 0 ? 1 : 0) + (state.maxPlayers < MAX_PLAYER_SLIDER ? 1 : 0);
  elements.activeFilterCount.textContent = String(count);
}

function updateResultCount() {
  const count = state.filtered.length;
  elements.resultCount.textContent = `${formatNumber(count)} server${count === 1 ? "" : "s"}`;
  elements.mobileResultCount.textContent = `${formatNumber(count)} servers`;
  const online = state.filtered.reduce((total, server) => total + server.players, 0);
  elements.resultSummary.textContent = `${formatNumber(online)} players shown`;
}

function serverRowTemplate(server) {
  const tags = (server.tags || []).slice(0, 3);
  const percentage = capacityPercentage(server);
  const statusClass = server.players === 0 ? "empty" : server.maxPlayers > 0 && server.players >= server.maxPlayers ? "full" : "";
  const statusLabel = server.players === 0 ? "Empty" : statusClass === "full" ? "Full" : "Online";

  return `
    <article class="server-row" data-endpoint="${escapeHtml(server.endpoint)}" tabindex="0" role="button" aria-label="Inspect ${escapeHtml(server.name)}">
      <div class="server-icon-wrap">
        <div class="server-icon-fallback">FX</div>
        ${server.icon ? `<img class="server-icon" src="${escapeHtml(server.icon)}" alt="" loading="lazy" onerror="this.classList.add('broken')">` : ""}
      </div>
      <div class="server-main">
        <h2 class="server-name">${renderColorCodes(server.rawName || server.name)}</h2>
        <p class="server-description">${escapeHtml(server.description || "No server description provided.")}</p>
        ${tags.length ? `<div class="server-tags">${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
      </div>
      <div class="server-locale"><span class="flag">${localeFlag(server.locale)}</span><span>${escapeHtml(server.locale || "unknown")}</span></div>
      <div class="server-population">
        <div class="population-value"><strong>${formatNumber(server.players)}</strong><span>/ ${formatNumber(server.maxPlayers)}</span></div>
        <div class="capacity-track"><div class="capacity-fill" style="width:${percentage}%"></div></div>
      </div>
      <div class="server-status">
        <span class="status-line"><span class="status-dot ${statusClass}"></span>${statusLabel}</span>
        <span>${server.oneSync ? "OneSync" : "Standard"}</span>
      </div>
      <a class="quick-connect" href="https://cfx.re/join/${encodeURIComponent(server.endpoint)}" target="_blank" rel="noopener">Connect</a>
    </article>`;
}

function renderServerList() {
  if (state.loading) {
    elements.serverList.innerHTML = Array.from({ length: 6 }, () => '<div class="server-row skeleton-row"></div>').join("");
    return;
  }

  if (!state.filtered.length) {
    elements.serverList.innerHTML = '<div class="empty-state"><strong>No servers match your filters</strong><p>Try clearing the search or selecting fewer filters.</p></div>';
    return;
  }

  const start = (state.page - 1) * PAGE_SIZE;
  elements.serverList.innerHTML = state.filtered.slice(start, start + PAGE_SIZE).map(serverRowTemplate).join("");
}

function paginationItems(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  if (current <= 3) { pages.add(2); pages.add(3); pages.add(4); }
  if (current >= total - 2) { pages.add(total - 1); pages.add(total - 2); pages.add(total - 3); }
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result = [];
  for (let index = 0; index < sorted.length; index += 1) {
    if (index > 0 && sorted[index] - sorted[index - 1] > 1) result.push("…");
    result.push(sorted[index]);
  }
  return result;
}

function renderPagination() {
  const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
  if (state.filtered.length <= PAGE_SIZE) { elements.pagination.replaceChildren(); return; }
  const parts = [`<button class="page-button" type="button" data-page="${state.page - 1}" ${state.page <= 1 ? "disabled" : ""} aria-label="Previous page">←</button>`];

  for (const item of paginationItems(state.page, totalPages)) {
    if (item === "…") { parts.push('<span class="page-ellipsis">…</span>'); continue; }
    parts.push(`<button class="page-button${item === state.page ? " active" : ""}" type="button" data-page="${item}" ${item === state.page ? 'aria-current="page"' : ""}>${item}</button>`);
  }

  parts.push(`<button class="page-button" type="button" data-page="${state.page + 1}" ${state.page >= totalPages ? "disabled" : ""} aria-label="Next page">→</button>`);
  elements.pagination.innerHTML = parts.join("");
}

function goToPage(page) {
  const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
  state.page = Math.min(totalPages, Math.max(1, page));
  renderServerList();
  renderPagination();
  document.querySelector(".results-panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

function findServer(endpoint) {
  return state.filtered.find((server) => server.endpoint === endpoint) || state.servers.find((server) => server.endpoint === endpoint);
}

function metadataRow(label, value) {
  if (value === undefined || value === null || value === "") return "";
  return `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`;
}

function openDrawer(server) {
  if (!server) return;
  const resources = server.resources || [];
  const players = server.playersList || [];
  const connectCommand = `connect cfx.re/join/${server.endpoint}`;

  elements.drawerContent.innerHTML = `
    <div class="drawer-hero">
      <div class="server-icon-wrap drawer-icon-wrap">
        <div class="server-icon-fallback">FX</div>
        ${server.icon ? `<img class="server-icon" src="${escapeHtml(server.icon)}" alt="" onerror="this.classList.add('broken')">` : ""}
      </div>
      <div class="drawer-title-wrap">
        <h2 id="drawerTitle">${renderColorCodes(server.rawName || server.name)}</h2>
        <div class="drawer-badges">
          <span class="edition-badge">${server.enhanced ? "Enhanced" : "Legacy"}</span>
          <span class="tag">${localeFlag(server.locale)} ${escapeHtml(server.locale)}</span>
          <span class="tag">${formatNumber(server.players)} / ${formatNumber(server.maxPlayers)}</span>
        </div>
        <p class="drawer-description">${escapeHtml(server.description || "No description provided.")}</p>
      </div>
    </div>
    <div class="connect-block">
      <code>${escapeHtml(connectCommand)}</code>
      <div class="button-row">
        <button class="primary-button" id="copyConnect" type="button" data-command="${escapeHtml(connectCommand)}">Copy command</button>
        <a class="secondary-button" href="fivem://connect/${encodeURIComponent(server.endpoint)}">Launch FiveM</a>
        <a class="secondary-button" href="https://cfx.re/join/${encodeURIComponent(server.endpoint)}" target="_blank" rel="noopener">Join page</a>
      </div>
    </div>
    <section class="detail-section">
      <h3>Server metadata</h3>
      <table class="metadata-table"><tbody>
        ${metadataRow("Endpoint", server.endpoint)}
        ${metadataRow("Game build", server.gameBuild)}
        ${metadataRow("OneSync", server.oneSync ? "Enabled" : "Disabled / unknown")}
        ${metadataRow("Pure mode", server.pureMode ? "Enabled" : "Disabled / unknown")}
        ${metadataRow("Locale", server.locale)}
        ${metadataRow("Gametype", server.gametype)}
        ${metadataRow("Map", server.mapname)}
        ${metadataRow("Server version", server.serverVersion)}
        ${metadataRow("Upvote power", server.upvotePower)}
        ${metadataRow("Burst power", server.burstPower)}
        ${metadataRow("Protocol", server.protocol)}
      </tbody></table>
    </section>
    <section class="detail-section">
      <h3>Active tags</h3>
      ${(server.tags || []).length ? `<div class="server-tags">${server.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>` : '<div class="fallback-note">This server did not expose any tags.</div>'}
    </section>
    <section class="detail-section">
      <h3>Installed resources (${formatNumber(resources.length)})</h3>
      ${resources.length ? `<input class="drawer-search" id="resourceSearch" type="search" placeholder="Filter resources…" autocomplete="off"><div class="scroll-list" id="resourceList">${resources.map((resource) => `<div class="resource-item" data-resource="${escapeHtml(resource.toLowerCase())}"><span>${escapeHtml(resource)}</span></div>`).join("")}</div>` : '<div class="fallback-note">The server did not expose its resource list.</div>'}
    </section>
    <section class="detail-section">
      <h3>Players online (${formatNumber(players.length)})</h3>
      ${players.length ? `<div class="scroll-list">${players.map((player) => `<div class="player-item"><span>${escapeHtml(player.name)}</span><span class="player-ping">${formatNumber(player.ping)} ms</span></div>`).join("")}</div>` : '<div class="fallback-note">Player names are private, anonymized, or unavailable for this server.</div>'}
    </section>`;

  elements.drawer.classList.add("open");
  elements.drawer.setAttribute("aria-hidden", "false");
  elements.drawerOverlay.hidden = false;
  requestAnimationFrame(() => elements.drawerOverlay.classList.add("visible"));
  document.body.classList.add("drawer-open");
  elements.closeDrawer.focus();

  const resourceSearch = document.getElementById("resourceSearch");
  if (resourceSearch) {
    resourceSearch.addEventListener("input", (event) => {
      const query = event.target.value.trim().toLowerCase();
      for (const item of document.querySelectorAll(".resource-item")) item.hidden = query.length > 0 && !item.dataset.resource.includes(query);
    });
  }
}

function closeDrawer() {
  elements.drawer.classList.remove("open");
  elements.drawer.setAttribute("aria-hidden", "true");
  elements.drawerOverlay.classList.remove("visible");
  document.body.classList.remove("drawer-open");
  setTimeout(() => { elements.drawerOverlay.hidden = true; }, 180);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
}

function clearAllFilters() {
  state.query = "";
  state.selectedLocales.clear();
  state.selectedTags.clear();
  state.hideEmpty = false;
  state.hideFull = false;
  state.minPlayers = 0;
  state.maxPlayers = MAX_PLAYER_SLIDER;
  state.sort = "players-desc";
  state.page = 1;
  elements.searchInput.value = "";
  elements.sortSelect.value = "players-desc";
  elements.hideEmpty.checked = false;
  elements.hideFull.checked = false;
  elements.minPlayers.value = "0";
  elements.maxPlayers.value = String(MAX_PLAYER_SLIDER);
  elements.minPlayersValue.textContent = "0";
  elements.maxPlayersValue.textContent = String(MAX_PLAYER_SLIDER);
  renderFilterOptions();
  applyFilters();
}

function switchEdition(edition) {
  if (edition === state.edition) return;
  state.edition = edition;
  state.page = 1;
  state.selectedLocales.clear();
  state.selectedTags.clear();
  state.servers = state.datasets[edition] || [];
  localStorage.setItem("fivem-edition", edition);
  updateEditionUi();
  renderFilterOptions();
  applyFilters();
}

function debounce(callback, delay) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => callback(...args), delay);
  };
}

elements.searchInput.addEventListener("input", debounce((event) => {
  state.query = event.target.value;
  state.page = 1;
  applyFilters();
}, 120));

elements.sortSelect.addEventListener("change", (event) => { state.sort = event.target.value; state.page = 1; applyFilters(); });
elements.hideEmpty.addEventListener("change", (event) => { state.hideEmpty = event.target.checked; state.page = 1; applyFilters(); });
elements.hideFull.addEventListener("change", (event) => { state.hideFull = event.target.checked; state.page = 1; applyFilters(); });

elements.minPlayers.addEventListener("input", (event) => {
  const value = Number(event.target.value);
  if (value > state.maxPlayers) { state.maxPlayers = value; elements.maxPlayers.value = String(value); elements.maxPlayersValue.textContent = String(value); }
  state.minPlayers = value;
  elements.minPlayersValue.textContent = String(value);
  state.page = 1;
  applyFilters();
});

elements.maxPlayers.addEventListener("input", (event) => {
  const value = Number(event.target.value);
  if (value < state.minPlayers) { state.minPlayers = value; elements.minPlayers.value = String(value); elements.minPlayersValue.textContent = String(value); }
  state.maxPlayers = value;
  elements.maxPlayersValue.textContent = String(value);
  state.page = 1;
  applyFilters();
});

elements.localeFilters.addEventListener("click", (event) => {
  const button = event.target.closest("[data-locale]");
  if (!button) return;
  const locale = button.dataset.locale;
  if (state.selectedLocales.has(locale)) state.selectedLocales.delete(locale); else state.selectedLocales.add(locale);
  button.classList.toggle("active", state.selectedLocales.has(locale));
  state.page = 1;
  applyFilters();
});

elements.tagFilters.addEventListener("click", (event) => {
  const button = event.target.closest("[data-tag]");
  if (!button) return;
  const tag = button.dataset.tag;
  if (state.selectedTags.has(tag)) state.selectedTags.delete(tag); else state.selectedTags.add(tag);
  button.classList.toggle("active", state.selectedTags.has(tag));
  state.page = 1;
  applyFilters();
});

elements.clearFilters.addEventListener("click", clearAllFilters);
elements.mobileFilterButton.addEventListener("click", () => elements.filterPanel.classList.toggle("open"));

elements.serverList.addEventListener("click", (event) => {
  if (event.target.closest(".quick-connect")) return;
  const row = event.target.closest("[data-endpoint]");
  if (row) openDrawer(findServer(row.dataset.endpoint));
});

elements.serverList.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const row = event.target.closest("[data-endpoint]");
  if (row) { event.preventDefault(); openDrawer(findServer(row.dataset.endpoint)); }
});

elements.pagination.addEventListener("click", (event) => {
  const button = event.target.closest("[data-page]");
  if (button && !button.disabled) goToPage(Number(button.dataset.page));
});

elements.editionButtons.forEach((button) => button.addEventListener("click", () => switchEdition(button.dataset.edition)));
elements.refreshButton.addEventListener("click", () => refreshAll());
elements.closeDrawer.addEventListener("click", closeDrawer);
elements.drawerOverlay.addEventListener("click", closeDrawer);

elements.drawerContent.addEventListener("click", async (event) => {
  const copyButton = event.target.closest("#copyConnect");
  if (!copyButton) return;
  await copyText(copyButton.dataset.command);
  const original = copyButton.textContent;
  copyButton.textContent = "Copied";
  showToast("Connect command copied");
  setTimeout(() => { copyButton.textContent = original; }, 1400);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeDrawer();
  if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    elements.searchInput.focus();
  }
});

document.body.dataset.edition = state.edition;
document.documentElement.dataset.edition = state.edition;

refreshAll();
setInterval(checkForUpdates, 5 * 60 * 1000);
setInterval(updateLastUpdated, 30 * 1000);
