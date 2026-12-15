"use strict";

/* Move the theme toggle next to the edition switcher once extras.js has created it. */
(function () {
  const placeThemeButton = () => {
    const button = document.getElementById("themeButton");
    const switcher = document.querySelector(".edition-switcher");
    if (!button || !switcher) return;
    if (button.parentElement === switcher) return;
    switcher.prepend(button);
  };

  placeThemeButton();
  new MutationObserver(placeThemeButton).observe(document.body, { childList: true, subtree: true });
})();
