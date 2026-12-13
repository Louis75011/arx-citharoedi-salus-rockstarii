"use strict";

/* Version label, service worker. */
const GAME_VERSION = "1.0.0";
(function () {
  const label = document.getElementById("app-version");
  if (label) label.textContent = "Arx Citharoedi v" + GAME_VERSION + " : simili de Rogue Star Rescue";
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
