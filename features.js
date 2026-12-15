"use strict";

function copyWithFallback(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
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
      copyJoin.addEventListener("click", async () => {
        await copyWithFallback(`https://cfx.re/join/${endpoint}`);
        notify("Join link copied");
      });

      const copyEndpoint = document.createElement("button");
      copyEndpoint.type = "button";
      copyEndpoint.className = "secondary-button";
      copyEndpoint.textContent = "Copy endpoint";
      copyEndpoint.addEventListener("click", async () => {
        await copyWithFallback(endpoint);
        notify("Endpoint copied");
      });

      actions.append(copyJoin, copyEndpoint);
      connectBlock.append(actions);
    }
  }

  const sections = [...content.querySelectorAll(".detail-section")];
  const playerSection = sections.find((section) =>
    section.querySelector("h3")?.textContent.trim().startsWith("Players online")
  );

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
        for (const item of list.querySelectorAll(".player-item")) {
          item.hidden = query.length > 0 && !item.textContent.toLowerCase().includes(query);
        }
      });
      playerSection.insertBefore(search, list);
    }
  }

  const title = content.querySelector("#drawerTitle")?.textContent?.trim();
  if (title) document.title = `${title} — FiveM Server Browser`;
}

const drawerContent = document.getElementById("drawerContent");

if (drawerContent) {
  new MutationObserver(enhanceServerDrawer).observe(drawerContent, {
    childList: true,
    subtree: true
  });
  enhanceServerDrawer();
}

const drawer = document.getElementById("serverDrawer");

if (drawer) {
  new MutationObserver(() => {
    if (!drawer.classList.contains("open")) {
      document.title = "FiveM Server Browser";
    }
  }).observe(drawer, { attributes: true, attributeFilter: ["class"] });
}

function favoriteCount() {
  try {
    const stored = JSON.parse(localStorage.getItem("fivem-favorites") || "[]");
    return Array.isArray(stored) ? stored.length : 0;
  } catch {
    return 0;
  }
}

function addFavoritesShortcut() {
  const actions = document.querySelector(".quick-actions");
  if (!actions || document.getElementById("quickFavorites")) return;

  const button = document.createElement("button");
  button.type = "button";
  button.id = "quickFavorites";
  button.className = "toolbar-button quick-favorites";
  button.title = "Show only favourite servers";
  button.innerHTML = `Favourites <span class="favorite-total">${favoriteCount()}</span>`;
  button.addEventListener("click", () => {
    const checkbox = document.getElementById("favoritesOnly");
    if (!checkbox) return;
    checkbox.checked = !checkbox.checked;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    button.classList.toggle("active", checkbox.checked);
    document.querySelector(".results-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  actions.prepend(button);
  setInterval(() => {
    const total = button.querySelector(".favorite-total");
    if (total) total.textContent = String(favoriteCount());
  }, 1500);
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
        <dt>Move through servers</dt><dd>↑ / ↓</dd>
        <dt>Open selected server</dt><dd>Enter</dd>
        <dt>Random server</dt><dd>R</dd>
        <dt>Toggle grid view</dt><dd>G</dd>
        <dt>Close drawer or dialog</dt><dd>Esc</dd>
        <dt>Show this help</dt><dd>?</dd>
      </dl>
      <p class="shortcut-hint">Shortcuts are disabled while typing in a search field.</p>
    </div>`;
  document.body.append(overlay);

  const open = () => {
    overlay.hidden = false;
    overlay.querySelector("[data-close-shortcuts]")?.focus();
  };

  const close = () => {
    overlay.hidden = true;
  };

  overlay.addEventListener("click", (event) => {
    if (event.target === overlay || event.target.closest("[data-close-shortcuts]")) close();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !overlay.hidden) close();
  });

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

addFavoritesShortcut();
const shortcuts = buildShortcutDialog();

document.addEventListener("keydown", (event) => {
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (event.key === "?" && !typing) {
    event.preventDefault();
    shortcuts?.open();
  }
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
