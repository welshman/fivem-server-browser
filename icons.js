"use strict";

/* Coloured initials for servers whose icon cannot be loaded. */
function placeholderFor(name) {
  const clean = String(name || "").replace(/\^[0-9]/g, "").trim();
  const letters = clean.match(/[\p{L}\p{N}]/gu) || [];
  const initials = (letters.slice(0, 2).join("") || "FX").toUpperCase();

  let hash = 0;
  for (const character of clean) hash = (hash * 31 + character.codePointAt(0)) >>> 0;

  return { initials, hue: hash % 360 };
}

function decoratePlaceholders(root) {
  for (const fallback of root.querySelectorAll(".server-icon-fallback:not([data-decorated])")) {
    const container = fallback.closest(".server-row, .drawer-hero");
    const name = container?.querySelector(".server-name, #drawerTitle")?.textContent;
    const { initials, hue } = placeholderFor(name);

    fallback.dataset.decorated = "1";
    fallback.textContent = initials;
    fallback.style.color = `hsl(${hue} 80% 72%)`;
    fallback.style.background = `linear-gradient(145deg, hsl(${hue} 55% 24%), hsl(${hue} 45% 14%))`;
  }
}

for (const id of ["serverList", "drawerContent"]) {
  const target = document.getElementById(id);
  if (!target) continue;
  new MutationObserver(() => decoratePlaceholders(target)).observe(target, { childList: true, subtree: true });
}

/* If the Cfx icon CDN refuses a direct browser request, retry once through a public image proxy. */
document.addEventListener(
  "error",
  (event) => {
    const image = event.target;

    if (!(image instanceof HTMLImageElement) || !image.classList.contains("server-icon")) return;
    if (image.dataset.proxied) return;

    image.dataset.proxied = "1";
    const original = image.currentSrc || image.src;
    image.src = `https://wsrv.nl/?url=${encodeURIComponent(original)}&w=96&h=96&fit=cover&output=png`;

    /* The inline onerror hides the image; undo that for this first retry. */
    setTimeout(() => image.classList.remove("broken"), 0);
  },
  true
);
