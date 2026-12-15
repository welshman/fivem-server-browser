"use strict";

/* Keep the theme toggle in its own group, visually apart from the edition switcher. */
(function () {
  const style = document.createElement("style");
  style.textContent = `
    .topbar-right { display: flex; align-items: center; gap: 18px; justify-self: end; }
    .topbar-right .theme-button { height: 40px; padding: 0 14px; border-radius: 999px; }
    @media (max-width: 1180px) {
      .topbar-right { grid-column: 1 / -1; justify-self: stretch; }
      .topbar-right .edition-switcher { flex: 1; }
    }
    @media (max-width: 820px) {
      .topbar-right { flex-wrap: wrap; gap: 10px; }
    }
  `;
  document.head.append(style);

  const arrange = () => {
    const button = document.getElementById("themeButton");
    const switcher = document.querySelector(".edition-switcher");
    if (!button || !switcher) return;

    let group = document.querySelector(".topbar-right");

    if (!group) {
      group = document.createElement("div");
      group.className = "topbar-right";
      switcher.before(group);
      group.append(switcher);
    }

    if (button.parentElement !== group) group.prepend(button);
  };

  arrange();
  new MutationObserver(arrange).observe(document.body, { childList: true, subtree: true });
})();
