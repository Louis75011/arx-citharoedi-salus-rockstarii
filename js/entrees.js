"use strict";

/* =========================================================================
   INPUT: keyboard (J1 on ZQSD, J2 on the arrows) and gamepads, one per player
   ========================================================================= */
const keysDown = new Set();
const keysJustPressed = new Set();
let prevPadButtons = [[], []];
const NO_INPUT = { mx: 0, my: 0, fire: false, fireP: false, dashP: false, cardP: false, cycleP: false, cycleBP: false, furorP: false, zoneP: false, item: 0, ax: 0, ay: 0, hasAim: false };

window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  if (!keysDown.has(e.code)) keysJustPressed.add(e.code);
  keysDown.add(e.code);
  if (e.code === "KeyF" && !e.repeat && !e.ctrlKey && !e.metaKey) toggleFullscreen();
  if (e.code.startsWith("Arrow") && menuOpen() && !(window.Salle && window.Salle.isOpen())) {
    moveMenuFocus(e.code === "ArrowUp" || e.code === "ArrowLeft" ? -1 : 1);
  }
});
window.addEventListener("keyup", (e) => { keysDown.delete(e.code); });
window.addEventListener("blur", () => { keysDown.clear(); });

// A menu (title, setup, shop, camp, end) is on the screen: the arrows and the pads move its focus
function menuOpen() { return !!document.querySelector(".overlay:not(.hidden)") && game.state !== "paused"; }

function getConnectedGamepads() {
  if (!navigator.getGamepads) return [];
  const raw = Array.from(navigator.getGamepads());
  const real = raw.filter((p) => p && p.connected);
  // the Steam Deck also exposes virtual pads (Steam Input): keep the real ones when there are some
  const physical = real.filter((p) => !/virtual/i.test(p.id || ""));
  return physical.length ? physical : real.slice(0, 2);
}

function pollInputs() {
  const pads = getConnectedGamepads();
  const padsEl = document.getElementById("hud-pads");
  if (padsEl) padsEl.textContent = String(pads.length);
  if (window.Salle && window.Salle.isOpen()) {
    pads.forEach((pad, idx) => { prevPadButtons[idx] = pad.buttons.map((b) => b.pressed); });
    keysJustPressed.clear();
    return { list: [NO_INPUT, NO_INPUT] };
  }
  const solo = game.numPlayers === 1;
  const p1 = buildPlayerInput(1, solo, pads[0] || null, 0);
  const p2 = buildPlayerInput(2, false, pads[1] || null, 1);
  // every pad can drive the menus: the two players choose their hero, shop, and validate
  if (menuOpen()) pads.forEach((pad, idx) => handleMenuGamepadNav(pad, idx));
  pads.forEach((pad, idx) => { prevPadButtons[idx] = pad.buttons.map((b) => b.pressed); });
  keysJustPressed.clear();
  return { list: [p1, p2] };
}

function buildPlayerInput(num, allowArrowsForP1, pad, padIdx) {
  const i = { mx: 0, my: 0, fire: false, fireP: false, dashP: false, cardP: false, cycleP: false, cycleBP: false, furorP: false, zoneP: false, item: 0, ax: 0, ay: 0, hasAim: false };
  const down = (c) => keysDown.has(c);
  const just = (c) => keysJustPressed.has(c);
  if (num === 1) {
    if (down("KeyA") || down("KeyQ") || (allowArrowsForP1 && down("ArrowLeft"))) i.mx -= 1;
    if (down("KeyD") || (allowArrowsForP1 && down("ArrowRight"))) i.mx += 1;
    if (down("KeyW") || down("KeyZ") || (allowArrowsForP1 && down("ArrowUp"))) i.my -= 1;
    if (down("KeyS") || (allowArrowsForP1 && down("ArrowDown"))) i.my += 1;
    i.fire = down("KeyE") || down("KeyG") || down("Space") || mouseAim.down;
    i.fireP = just("KeyE") || just("KeyG") || just("Space");
    i.dashP = just("ShiftLeft") || just("KeyR");
    i.cardP = just("KeyC");
    i.cycleP = just("KeyV");
    i.cycleBP = just("KeyB");
    i.furorP = just("KeyX");
    i.zoneP = just("KeyT");
    if (just("Digit1") || just("Numpad7")) i.item = 1;
    else if (just("Digit2") || just("Numpad8")) i.item = 2;
    else if (just("Digit3") || just("Numpad9")) i.item = 3;
  } else {
    if (down("ArrowLeft")) i.mx -= 1;
    if (down("ArrowRight")) i.mx += 1;
    if (down("ArrowUp")) i.my -= 1;
    if (down("ArrowDown")) i.my += 1;
    i.fire = down("KeyK") || down("ControlRight") || down("Enter");
    i.fireP = just("KeyK") || just("ControlRight") || just("Enter");
    i.dashP = just("KeyL") || just("Numpad0");
    i.cardP = just("KeyJ") || just("Numpad1");
    i.cycleP = just("KeyI") || just("Numpad2");
    i.furorP = just("KeyU") || just("Numpad3");
    i.zoneP = just("KeyO") || just("Numpad4");
  }
  if (pad) {
    const axX = pad.axes[0] || 0, axY = pad.axes[1] || 0;
    if (Math.abs(axX) > 0.28) i.mx = axX > 0 ? 1 : -1;
    if (Math.abs(axY) > 0.28) i.my = axY > 0 ? 1 : -1;
    const b = (n) => !!(pad.buttons[n] && pad.buttons[n].pressed);
    if (b(14)) i.mx = -1;
    if (b(15)) i.mx = 1;
    if (b(12)) i.my = -1;
    if (b(13)) i.my = 1;
    const rx = pad.axes[2] || 0, ry = pad.axes[3] || 0;
    if (Math.hypot(rx, ry) > 0.4) { i.ax = rx; i.ay = ry; i.hasAim = true; }
    const prev = prevPadButtons[padIdx] || [];
    const edge = (...ns) => ns.some((n) => b(n)) && !ns.some((n) => prev[n]);
    // X or RT fire, A play the card, B dash, Y Furor, LB / RB change card, LT use an item
    if (b(2) || b(7)) i.fire = true;
    if (edge(2, 7)) i.fireP = true;
    if (edge(0)) i.cardP = true;
    if (edge(1)) i.dashP = true;
    if (edge(3)) i.furorP = true;
    if (edge(5)) i.cycleP = true;
    if (edge(4)) i.cycleBP = true;
    if (edge(6)) i.item = -1;   // -1: first available item
    if (edge(8, 11)) i.zoneP = true;   // Select or a click of the right stick: jump of the placing cursor
  }
  return i;
}

let lastMenuNavTime = 0;
// Moves the focus of the open menu, and validates (A) or goes back (B). Called for every connected pad.
function handleMenuGamepadNav(pad, padIdx) {
  const now = performance.now();
  const prev = prevPadButtons[padIdx] || [];
  const bt = (n) => pad.buttons[n] && pad.buttons[n].pressed;
  const edge = (n) => bt(n) && !prev[n];
  const visibleOverlay = document.querySelector(".overlay:not(.hidden)");
  if (!visibleOverlay) return;
  const focusables = Array.from(visibleOverlay.querySelectorAll("button:not(:disabled)"));
  if (!focusables.length) return;
  if (edge(0)) {   // A validates, whatever the repeat delay
    let idx = focusables.findIndex((el) => el.classList.contains("focused"));
    if (idx === -1) idx = 0;
    focusables[idx].click();
    lastMenuNavTime = now;
    return;
  }
  if (edge(1)) {   // B: the back button of the screen, when there is one
    const back = visibleOverlay.querySelector("button[id$='-back']");
    if (back && !back.disabled) { back.click(); lastMenuNavTime = now; }
    return;
  }
  if (now - lastMenuNavTime < 180) return;
  let idx = focusables.findIndex((el) => el.classList.contains("focused"));
  if (idx === -1) idx = 0;
  const up = bt(12) || (pad.axes[1] || 0) < -0.5;
  const down = bt(13) || (pad.axes[1] || 0) > 0.5;
  const left = bt(14) || (pad.axes[0] || 0) < -0.5;
  const right = bt(15) || (pad.axes[0] || 0) > 0.5;
  // on a hero selector (< name >), left and right change the hero instead of moving the focus
  const row = focusables[idx].closest(".selector-row");
  if (row && (left || right) && !up && !down) {
    const b = row.querySelector(left ? "button[id$='-prev']" : "button[id$='-next']");
    if (b && !b.disabled) { b.click(); lastMenuNavTime = now; return; }
  }
  if (up || left || down || right) {
    focusables[idx].classList.remove("focused");
    idx = (idx + (up || left ? -1 : 1) + focusables.length) % focusables.length;
    focusables[idx].classList.add("focused");
    focusables[idx].scrollIntoView({ block: "nearest" });
    lastMenuNavTime = now;
  }
}
