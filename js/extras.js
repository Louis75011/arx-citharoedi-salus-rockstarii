"use strict";

/* Version label, service worker. */
const GAME_VERSION = "1.1.1";
(function () {
  const label = document.getElementById("app-version");
  if (label) label.textContent = "Arx Citharoedi v" + GAME_VERSION + " : simili de Rogue Star Rescue";
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    // a new service worker takes over an old one: reload once so the page and its scripts are all of the same version
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
