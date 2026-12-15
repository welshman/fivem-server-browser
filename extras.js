"use strict";

/* Final feature pack: themes, random pick, compare, insights, exports, recents. */
(function () {
  if (typeof state === "undefined" || typeof elements === "undefined") return;

  const THEME_KEY = "fivem-theme";
  const DENSITY_KEY = "fivem-density";
  const RECENT_KEY = "fivem-recent";
  const RECENT_LIMIT = 6;
  const COMPARE_LIMIT = 4;

  const cleanName = (server) => String(server?.name || server?.rawName || "Unknown").replace(/\^[0-9]/g, "").trim();
  const serverByEndpoint = (endpoint) => state.servers.find((server) => server.endpoint === endpoint) || null;
  const pct = (server) => (server.maxPlayers ? Math.min(100, Math.round((server.players / server.maxPlayers) * 100)) : 0);

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
    const button = document.getElementById("themeButton");
    if (button) button.textContent = theme === "light" ? "\u263e Dark" : "\u2600 Light";
  }

  function applyDensity(density) {
    document.body.dataset.density = density;
    localStorage.setItem(DENSITY_KEY, density);
  }

  applyTheme(localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark");
  applyDensity(localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "comfortable");

  function openDialog({ id, title, html, onMount }) {
    document.getElementById(id)?.remove();

    const overlay = document.createElement("div");
    overlay.className = "x-overlay";
    overlay.id = id;
    overlay.innerHTML = `
      <div class="x-dialog" role="dialog" aria-modal="true" aria-labelledby="${id}Title">
        <div class="x-dialog-head">
          <strong id="${id}Title">${title}</strong>
          <button class="icon-button" type="button" data-dialog-close aria-label="Close">\u2715</button>
        </div>
        <div class="x-dialog-body">${html}</div>
      </div>`;

    const close = () => {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
    };
    const onKey = (event) => { if (event.key === "Escape") close(); };

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-dialog-close]")) close();
    });
    document.addEventListener("keydown", onKey);
    document.body.append(overlay);
    onMount?.(overlay.querySelector(".x-dialog-body"), close);
    return overlay;
  }

  const quickActions = document.querySelector(".quick-actions");

  if (quickActions) {
    const randomButton = document.createElement("button");
    randomButton.type = "button";
    randomButton.className = "toolbar-button";
    randomButton.id = "randomButton";
    randomButton.textContent = "Surprise me";
    randomButton.title = "Open a random server from the current results";
    randomButton.addEventListener("click", openRandomServer);

    const joinableButton = document.createElement("button");
    joinableButton.type = "button";
    joinableButton.className = "toolbar-button";
    joinableButton.id = "joinableButton";
    joinableButton.textContent = "Joinable now";
    joinableButton.title = "Show servers with free slots and players online";
    joinableButton.addEventListener("click", () => {
      const active = elements.hideEmpty.checked && elements.hideFull.checked;
      elements.hideEmpty.checked = !active;
      elements.hideFull.checked = !active;
      state.hideEmpty = !active;
      state.hideFull = !active;
      state.page = 1;
      applyFilters();
      notify(active ? "Showing every server again" : "Showing servers you can join right now");
    });

    quickActions.append(randomButton, joinableButton);
  }

  const themeButton = document.createElement("button");
  themeButton.type = "button";
  themeButton.className = "theme-button";
  themeButton.id = "themeButton";
  themeButton.title = "Switch between dark and light theme (T)";
  themeButton.textContent = document.documentElement.dataset.theme === "light" ? "\u263e Dark" : "\u2600 Light";
  themeButton.addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
  });

  document.querySelector(".global-stats")?.append(themeButton);

  const resultsActions = document.querySelector(".results-actions");

  if (resultsActions) {
    const wrap = document.createElement("div");
    wrap.className = "menu-wrap";
    wrap.innerHTML = `
      <button class="toolbar-menu-button" id="toolsButton" type="button" aria-expanded="false" aria-haspopup="menu">Tools <span class="value">\u25be</span></button>
      <div class="dropdown-menu" id="toolsMenu" role="menu" hidden>
        <button type="button" data-tool="compare">Compare servers <span class="hint">${COMPARE_LIMIT} max</span></button>
        <button type="button" data-tool="insights">Data insights</button>
        <button type="button" data-tool="csv">Download results as CSV</button>
        <button type="button" data-tool="favorites-export">Export favourites</button>
        <label>Import favourites <input type="file" accept="application/json" id="favoritesImport" hidden></label>
        <button type="button" data-tool="density">Toggle compact rows</button>
      </div>`;
    resultsActions.prepend(wrap);

    const menu = wrap.querySelector("#toolsMenu");
    const button = wrap.querySelector("#toolsButton");

    const closeMenu = () => { menu.hidden = true; button.setAttribute("aria-expanded", "false"); };
    const toggleMenu = () => {
      menu.hidden = !menu.hidden;
      button.setAttribute("aria-expanded", String(!menu.hidden));
    };

    button.addEventListener("click", (event) => { event.stopPropagation(); toggleMenu(); });
    menu.addEventListener("click", (event) => {
      const action = event.target.closest("[data-tool]")?.dataset.tool;
      if (!action) return;
      closeMenu();
      if (action === "compare") openComparePicker();
      if (action === "insights") openInsights();
      if (action === "csv") downloadCsv();
      if (action === "favorites-export") exportFavorites();
      if (action === "density") {
        applyDensity(document.body.dataset.density === "compact" ? "comfortable" : "compact");
        notify(document.body.dataset.density === "compact" ? "Compact rows on" : "Comfortable rows on");
      }
    });
    document.addEventListener("click", (event) => { if (!wrap.contains(event.target)) closeMenu(); });

    wrap.querySelector("#favoritesImport").addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) importFavorites(file);
      event.target.value = "";
    });
  }

  function openRandomServer() {
    const pool = state.filtered.length ? state.filtered : state.servers;
    if (!pool.length) { notify("No servers to pick from"); return; }
    const server = pool[Math.floor(Math.random() * pool.length)];
    window.openDrawer(server);
  }

  const compareSet = new Set();

  function openComparePicker() {
    const pool = (state.filtered.length ? state.filtered : state.servers).slice(0, 400);

    const rows = pool.map((server) => `
      <label>
        <input type="checkbox" value="${escapeHtml(server.endpoint)}" ${compareSet.has(server.endpoint) ? "checked" : ""}>
        <span>${escapeHtml(cleanName(server))}</span>
        <span class="meta">${server.players}/${server.maxPlayers}</span>
      </label>`).join("");

    openDialog({
      id: "comparePicker",
      title: "Compare servers",
      html: `<p>Pick up to ${COMPARE_LIMIT} servers from the current results.</p>
        <div class="compare-picker" id="comparePickerList">${rows || '<div class="fallback-note">No servers in the current results.</div>'}</div>
        <div class="button-row" style="margin-top:14px"><button class="primary-button" type="button" id="runCompare">Compare selection</button></div>`,
      onMount(body, close) {
        body.addEventListener("change", (event) => {
          const input = event.target.closest("input[type=checkbox]");
          if (!input) return;
          if (input.checked && compareSet.size >= COMPARE_LIMIT) {
            input.checked = false;
            notify(`You can compare ${COMPARE_LIMIT} servers at once`);
            return;
          }
          if (input.checked) compareSet.add(input.value); else compareSet.delete(input.value);
        });
        body.querySelector("#runCompare").addEventListener("click", () => {
          const chosen = [...compareSet].map(serverByEndpoint).filter(Boolean);
          if (chosen.length < 2) { notify("Pick at least two servers"); return; }
          close();
          openCompareTable(chosen);
        });
      }
    });
  }

  function openCompareTable(servers) {
    const best = Math.max(...servers.map((server) => server.players));
    const mostSlots = Math.max(...servers.map((server) => server.maxPlayers));

    const head = servers.map((server) => `<th>${escapeHtml(cleanName(server))}<br><span style="color:var(--muted);font-weight:500">${escapeHtml(server.endpoint)}</span></th>`).join("");
    const row = (label, cells) => `<tr><th>${label}</th>${cells.join("")}</tr>`;

    const table = `
      <table class="compare-table">
        <thead><tr><th>Metric</th>${head}</tr></thead>
        <tbody>
          ${row("Players", servers.map((server) => `<td class="${server.players === best ? "best" : ""}">${formatNumber(server.players)}</td>`))}
          ${row("Slots", servers.map((server) => `<td class="${server.maxPlayers === mostSlots ? "best" : ""}">${formatNumber(server.maxPlayers)}</td>`))}
          ${row("Fill", servers.map((server) => `<td>${pct(server)}%</td>`))}
          ${row("Locale", servers.map((server) => `<td>${escapeHtml(server.locale || "unknown")}</td>`))}
          ${row("Game build", servers.map((server) => `<td>${escapeHtml(server.gameBuild || "\u2014")}</td>`))}
          ${row("OneSync", servers.map((server) => `<td>${server.oneSync ? "Yes" : "No"}</td>`))}
          ${row("Pure mode", servers.map((server) => `<td>${server.pureMode ? "Yes" : "No"}</td>`))}
          ${row("Edition", servers.map((server) => `<td>${server.enhanced ? "Enhanced" : "Legacy"}</td>`))}
          ${row("Tags", servers.map((server) => `<td>${escapeHtml((server.tags || []).slice(0, 5).join(", ") || "\u2014")}</td>`))}
          ${row("Resources", servers.map((server) => `<td>${server.resources ? formatNumber(server.resources.length) : "\u2014"}</td>`))}
          ${row("Join", servers.map((server) => `<td><a href="https://cfx.re/join/${encodeURIComponent(server.endpoint)}" target="_blank" rel="noopener">Open</a></td>`))}
        </tbody>
      </table>`;

    openDialog({ id: "compareTable", title: `Comparing ${servers.length} servers`, html: table });
  }

  function openInsights() {
    const servers = state.filtered.length ? state.filtered : state.servers;

    if (!servers.length) { notify("No data to summarise"); return; }

    const totalPlayers = servers.reduce((sum, server) => sum + server.players, 0);
    const capacity = servers.reduce((sum, server) => sum + server.maxPlayers, 0);
    const full = servers.filter((server) => server.maxPlayers && server.players >= server.maxPlayers).length;
    const empty = servers.filter((server) => server.players === 0).length;
    const oneSync = servers.filter((server) => server.oneSync).length;
    const average = servers.length ? Math.round(totalPlayers / servers.length) : 0;

    const tally = (keyAccessor) => {
      const map = new Map();
      for (const server of servers) {
        for (const key of [].concat(keyAccessor(server)).filter(Boolean)) map.set(key, (map.get(key) || 0) + 1);
      }
      return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    };

    const bars = (entries) => {
      const max = Math.max(...entries.map((entry) => entry[1]), 1);
      return entries.map(([label, count]) => `
        <div class="bar-row">
          <span class="label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
          <span class="track"><span class="fill" style="width:${Math.round((count / max) * 100)}%"></span></span>
          <span class="value">${formatNumber(count)}</span>
        </div>`).join("");
    };

    const bands = [
      ["Empty", empty],
      ["1-25%", servers.filter((server) => pct(server) > 0 && pct(server) <= 25).length],
      ["26-50%", servers.filter((server) => pct(server) > 25 && pct(server) <= 50).length],
      ["51-75%", servers.filter((server) => pct(server) > 50 && pct(server) <= 75).length],
      ["76-99%", servers.filter((server) => pct(server) > 75 && pct(server) < 100).length],
      ["Full", full]
    ];

    const html = `
      <div class="insight-grid">
        <div class="insight-card"><span>Servers</span><strong>${formatNumber(servers.length)}</strong></div>
        <div class="insight-card"><span>Players</span><strong>${formatNumber(totalPlayers)}</strong></div>
        <div class="insight-card"><span>Total slots</span><strong>${formatNumber(capacity)}</strong></div>
        <div class="insight-card"><span>Average players</span><strong>${formatNumber(average)}</strong></div>
        <div class="insight-card"><span>Full servers</span><strong>${formatNumber(full)}</strong></div>
        <div class="insight-card"><span>Empty servers</span><strong>${formatNumber(empty)}</strong></div>
        <div class="insight-card"><span>OneSync</span><strong>${Math.round((oneSync / servers.length) * 100)}%</strong></div>
      </div>
      <h3 class="insight-section-title">Capacity spread</h3>
      <div class="bar-list">${bars(bands)}</div>
      <h3 class="insight-section-title">Top tags</h3>
      <div class="bar-list">${bars(tally((server) => server.tags))}</div>
      <h3 class="insight-section-title">Top locales</h3>
      <div class="bar-list">${bars(tally((server) => server.locale || "unknown"))}</div>`;

    openDialog({ id: "insightsDialog", title: "Data insights", html });
  }

  function download(filename, content, type = "text/plain") {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function csvCell(value) {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }

  function downloadCsv() {
    const servers = state.filtered.length ? state.filtered : state.servers;
    const header = ["endpoint", "name", "players", "maxPlayers", "locale", "gameBuild", "oneSync", "pureMode", "edition", "tags", "description"];
    const lines = [header.join(",")];

    for (const server of servers) {
      lines.push([
        server.endpoint, cleanName(server), server.players, server.maxPlayers, server.locale,
        server.gameBuild, server.oneSync ? "yes" : "no", server.pureMode ? "yes" : "no",
        server.enhanced ? "enhanced" : "legacy", (server.tags || []).join("|"), server.description
      ].map(csvCell).join(","));
    }

    download(`fivem-servers-${state.edition}-${new Date().toISOString().slice(0, 10)}.csv`, lines.join("\n"), "text/csv");
    notify(`Exported ${formatNumber(servers.length)} servers`);
  }

  function exportFavorites() {
    if (!state.favorites.size) { notify("No favourites saved yet"); return; }
    const payload = [...state.favorites].map((endpoint) => {
      const server = serverByEndpoint(endpoint);
      return { endpoint, name: server ? cleanName(server) : "" };
    });
    download("fivem-favourites.json", JSON.stringify({ version: 1, favourites: payload }, null, 2), "application/json");
    notify("Favourites exported");
  }

  async function importFavorites(file) {
    try {
      const parsed = JSON.parse(await file.text());
      const entries = Array.isArray(parsed) ? parsed : parsed.favourites || [];
      let added = 0;
      for (const entry of entries) {
        const endpoint = typeof entry === "string" ? entry : entry?.endpoint;
        if (endpoint && !state.favorites.has(endpoint)) { state.favorites.add(endpoint); added += 1; }
      }
      saveFavorites();
      if (elements.favoriteCount) elements.favoriteCount.textContent = String(state.favorites.size);
      applyFilters();
      notify(`${added} favourite${added === 1 ? "" : "s"} imported`);
    } catch {
      notify("That file was not a valid favourites export");
    }
  }

  function readRecent() {
    try {
      const stored = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      return Array.isArray(stored) ? stored.filter((entry) => entry?.endpoint).slice(0, RECENT_LIMIT) : [];
    } catch { return []; }
  }

  let recent = readRecent();

  function recordRecent(endpoint) {
    const server = serverByEndpoint(endpoint);
    if (!server) return;
    recent = [{ endpoint, name: cleanName(server) }, ...recent.filter((entry) => entry.endpoint !== endpoint)].slice(0, RECENT_LIMIT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    renderRecent();
  }

  const recentStrip = document.createElement("div");
  recentStrip.className = "recent-strip";
  recentStrip.id = "recentStrip";
  recentStrip.hidden = true;

  document.querySelector(".browser-header")?.insertAdjacentElement("afterend", recentStrip);

  function renderRecent() {
    if (!recent.length) { recentStrip.hidden = true; recentStrip.replaceChildren(); return; }
    recentStrip.hidden = false;
    recentStrip.replaceChildren();

    const label = document.createElement("span");
    label.className = "strip-label";
    label.textContent = "Recently viewed";
    recentStrip.append(label);

    for (const entry of recent) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "recent-chip";
      chip.textContent = entry.name || entry.endpoint;
      chip.title = entry.endpoint;
      chip.addEventListener("click", () => {
        const server = serverByEndpoint(entry.endpoint);
        if (server) window.openDrawer(server);
        else notify("That server is not in the current list");
      });
      recentStrip.append(chip);
    }

    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "recent-chip";
    clear.textContent = "Clear";
    clear.addEventListener("click", () => {
      recent = [];
      localStorage.removeItem(RECENT_KEY);
      renderRecent();
    });
    recentStrip.append(clear);
  }

  renderRecent();

  const baseOpen = window.openDrawer;

  window.openDrawer = function openDrawerWithRecent(server, options) {
    baseOpen(server, options);
    if (server?.endpoint) recordRecent(server.endpoint);
  };

  const shell = document.querySelector(".page-shell");

  if (shell && !document.querySelector(".site-footer")) {
    const footer = document.createElement("footer");
    footer.className = "site-footer";
    footer.innerHTML = `
      <span>Data from the public Cfx.re server list, refreshed hourly.</span>
      <a href="https://cfx.re/join" target="_blank" rel="noopener">cfx.re</a>
      <a href="https://github.com/welshman/fivem-server-browser" target="_blank" rel="noopener">Source on GitHub</a>
      <a href="#" data-keyboard-help>Keyboard shortcuts (?)</a>`;
    shell.append(footer);
    footer.querySelector("[data-keyboard-help]").addEventListener("click", (event) => {
      event.preventDefault();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "?" }));
    });
  }

  document.addEventListener("keydown", (event) => {
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
    const dialogOpen = Boolean(document.querySelector(".x-overlay"));

    if (typing || dialogOpen || event.metaKey || event.ctrlKey) return;
    if (event.key === "r") { event.preventDefault(); openRandomServer(); }
    if (event.key === "t") { event.preventDefault(); themeButton.click(); }
  });
})();
