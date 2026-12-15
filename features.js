"use strict";

function copyWithFallback(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  fallbackCopy(text);
  return Promise.resolve();
}

function fallbackCopy(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function notify(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(notify.timeout);
  notify.timeout = setTimeout(() => toast.classList.remove("visible"), 1800);
}

/* Lazy-load heavy per-server details (resources, players, versions) from sharded JSON. */
const detailShardCache = new Map();
const baseOpenDrawer = openDrawer;

function detailShardKey(endpoint) {
  const first = String(endpoint).charAt(0).toLowerCase();
  return /[a-z0-9]/.test(first) ? first : "_";
}

async function loadServerDetails(server) {
  if (server.detailsLoaded) return false;

  const edition = server.enhanced ? "enhanced" : "legacy";
  const url = `data/details/${edition}/${detailShardKey(server.endpoint)}.json`;

  if (!detailShardCache.has(url)) {
    const generatedAt = state.meta?.generatedAt || "";
    detailShardCache.set(
      url,
      fetch(`${url}?v=${encodeURIComponent(generatedAt)}`)
        .then((response) => (response.ok ? response.json() : {}))
        .catch(() => ({}))
    );
  }

  const shard = await detailShardCache.get(url);
  const detail = shard[server.endpoint];
  server.detailsLoaded = true;

  if (!detail) return false;
  Object.assign(server, detail);
  return true;
}

openDrawer = function openDrawerWithDetails(server, options) {
  baseOpenDrawer(server, options);

  if (!server || server.detailsLoaded) return;

  loadServerDetails(server).then((changed) => {
    if (changed && state.openEndpoint === server.endpoint) {
      baseOpenDrawer(server, { updateUrl: false });
    }
  });
};

function enhanceServerDrawer() {
  const content = document.getElementById("drawerContent");
  if (!content) return;

  const copyButton = content.querySelector("#copyConnect");
  const command = copyButton?.dataset.command || "";
  const endpoint = command.match(/join\/(.+)$/)?.[1] || "";

  if (endpoint && !content.querySelector(".extra-connect-actions")) {
    const connectBlock = content.querySelector(".connect-block");
    if (connectBlock) {
      const actions = document.createElement("div");
      actions.className = "extra-connect-actions";

      const copyJoin = document.createElement("button");
      copyJoin.type = "button";
      copyJoin.className = "secondary-button";
      copyJoin.textContent = "Copy join link";
      copyJoin.addEventListener("click", async () => { await copyWithFallback(`https://cfx.re/join/${endpoint}`); notify("Join link copied"); });

      const copyEndpoint = document.createElement("button");
      copyEndpoint.type = "button";
      copyEndpoint.className = "secondary-button";
      copyEndpoint.textContent = "Copy endpoint";
      copyEndpoint.addEventListener("click", async () => { await copyWithFallback(endpoint); notify("Endpoint copied"); });

      actions.append(copyJoin, copyEndpoint);
      connectBlock.append(actions);
    }
  }

  const playerSection = [...content.querySelectorAll(".detail-section")].find((section) => section.querySelector("h3")?.textContent.trim().startsWith("Players online"));
  if (playerSection && !playerSection.querySelector(".player-search")) {
    const list = playerSection.querySelector(".scroll-list");
    if (list) {
      const search = document.createElement("input");
      search.type = "search";
      search.className = "player-search";
      search.placeholder = "Search player names…";
      search.autocomplete = "off";
      search.addEventListener("input", () => {
        const query = search.value.trim().toLowerCase();
        for (const item of list.querySelectorAll(".player-item")) item.hidden = query.length > 0 && !item.textContent.toLowerCase().includes(query);
      });
      playerSection.insertBefore(search, list);
    }
  }

  const title = content.querySelector("#drawerTitle")?.textContent?.trim();
  if (title) document.title = `${title} — FiveM Server Browser`;
}

const drawerContent = document.getElementById("drawerContent");
if (drawerContent) {
  new MutationObserver(enhanceServerDrawer).observe(drawerContent, { childList: true, subtree: true });
  enhanceServerDrawer();
}

const drawer = document.getElementById("serverDrawer");
if (drawer) {
  new MutationObserver(() => { if (!drawer.classList.contains("open")) document.title = "FiveM Server Browser"; }).observe(drawer, { attributes: true, attributeFilter: ["class"] });
}

/* Paste a cfx.re/join link (or a connect command) into search to find that server. */
const searchField = document.getElementById("searchInput");

if (searchField) {
  searchField.addEventListener("input", () => {
    const match = searchField.value.match(/cfx\.re\/join\/([a-z0-9]+)/i);
    if (match && searchField.value.trim() !== match[1]) searchField.value = match[1];
  });

  searchField.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && searchField.value) {
      event.stopPropagation();
      searchField.value = "";
      searchField.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
}

/* Friendly language names as tooltips on locale filter chips. */
let languageNames = null;
try { languageNames = new Intl.DisplayNames(["en"], { type: "language" }); } catch { languageNames = null; }

function labelLocaleChips() {
  if (!languageNames) return;
  for (const chip of document.querySelectorAll("[data-locale]")) {
    if (chip.title) continue;
    try {
      const name = languageNames.of(chip.dataset.locale.replace("_", "-"));
      if (name && name !== chip.dataset.locale) chip.title = name;
    } catch { /* unknown locale code */ }
  }
}

const localeList = document.getElementById("localeFilters");
if (localeList) {
  new MutationObserver(labelLocaleChips).observe(localeList, { childList: true });
  labelLocaleChips();
}

function buildShortcutDialog() {
  if (document.getElementById("shortcutOverlay")) return null;

  const overlay = document.createElement("div");
  overlay.id = "shortcutOverlay";
  overlay.className = "shortcut-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="shortcut-dialog" role="dialog" aria-modal="true" aria-labelledby="shortcutTitle">
      <div class="shortcut-heading">
        <strong id="shortcutTitle">Keyboard shortcuts</strong>
        <button class="icon-button" type="button" data-close-shortcuts aria-label="Close shortcuts">✕</button>
      </div>
      <dl class="shortcut-list">
        <dt>Focus search</dt><dd>/ or Ctrl K</dd>
        <dt>Clear search</dt><dd>Esc (in search)</dd>
        <dt>Move through servers</dt><dd>↑ / ↓</dd>
        <dt>Open selected server</dt><dd>Enter</dd>
        <dt>Toggle grid view</dt><dd>G</dd>
        <dt>Close drawer or dialog</dt><dd>Esc</dd>
        <dt>Show this help</dt><dd>?</dd>
      </dl>
      <p class="shortcut-hint">Tip: paste a cfx.re/join link into search to find that server.</p>
    </div>`;
  document.body.append(overlay);

  const open = () => { overlay.hidden = false; overlay.querySelector("[data-close-shortcuts]")?.focus(); };
  const close = () => { overlay.hidden = true; };

  overlay.addEventListener("click", (event) => { if (event.target === overlay || event.target.closest("[data-close-shortcuts]")) close(); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !overlay.hidden) close(); });

  const actions = document.querySelector(".quick-actions");
  if (actions && !document.getElementById("shortcutButton")) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = "shortcutButton";
    button.className = "toolbar-button";
    button.textContent = "Shortcuts";
    button.title = "Show keyboard shortcuts";
    button.addEventListener("click", open);
    actions.append(button);
  }

  return { open, close };
}

const shortcuts = buildShortcutDialog();

document.addEventListener("keydown", (event) => {
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (event.key === "?" && !typing) { event.preventDefault(); shortcuts?.open(); }
});

function checkFreshness() {
  if (typeof state === "undefined" || !state.meta?.generatedAt) return;
  const badge = document.getElementById("lastUpdated")?.parentElement;
  if (!badge) return;
  const ageHours = (Date.now() - new Date(state.meta.generatedAt).getTime()) / 3600000;
  badge.classList.toggle("stale", ageHours >= 2);
  if (ageHours >= 2) badge.title = "Server data is more than two hours old. Check the GitHub Action.";
}

setInterval(checkFreshness, 30000);
checkFreshness();
