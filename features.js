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
