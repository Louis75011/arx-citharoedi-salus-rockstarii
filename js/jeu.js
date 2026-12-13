"use strict";

/* =========================================================================
   MAIN: loop, fit, common pause menu (socle.js), touch controls
   ========================================================================= */
function fitCanvas() {
  const stage = document.getElementById("stage");
  const availW = stage.clientWidth;
  const availH = stage.clientHeight;
  const scale = Math.min(availW / VIEW_W, availH / VIEW_H);
  canvas.style.width = Math.floor(VIEW_W * scale) + "px";
  canvas.style.height = Math.floor(VIEW_H * scale) + "px";
}
window.addEventListener("resize", fitCanvas);
document.addEventListener("fullscreenchange", () => setTimeout(fitCanvas, 60));

// Fixed 60 Hz step: the same game on a 60 Hz or 144 Hz screen
let lastTime = performance.now();
let acc = 0;
const fps = { frames: 0, t: 0, value: 60 };

function mainLoop(now) {
  const frame = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  fps.frames++; fps.t += frame;
  if (fps.t >= 1) { fps.value = fps.frames / fps.t; fps.frames = 0; fps.t = 0; }
  const inputs = pollInputs().list;
  if (game.state === "playing") {
    acc += frame;
    let first = true;
    let guard = 0;
    while (acc >= STEP && guard++ < 6) {
      acc -= STEP;
      if (first) { updateGame(STEP, inputs); first = false; }
      else {
        // edge flags only count once per drawn frame
        const flat = inputs.map((i) => Object.assign({}, i, { fireP: false, dashP: false, cardP: false, cycleP: false, cycleBP: false, furorP: false, item: 0 }));
        updateGame(STEP, flat);
      }
    }
    if (guard >= 6) acc = 0;
  } else {
    acc = 0;
  }
  renderGame();
  requestAnimationFrame(mainLoop);
}

/* ---------------------------------------------------------------- common pause menu */
let pausedByMenu = false;

function guideSteps(screen) {
  const where = screen || (game.state === "playing" || game.state === "paused" ? "partie" : "titre");
  if (where === "partie") {
    return [
      { title: "Courir et tirer", text: "ZQSD ou les flèches pour courir. Le héros vise tout seul l'ennemi le plus proche : maintenez E (ou Espace) pour tirer. Maj esquive, avec un court instant d'invulnérabilité.", at: "#stage" },
      { title: "Cartes et Vis Organica", text: "La Vis (cellules vertes) se régénère. C joue la carte choisie devant vous, V passe à la suivante. Tourelles et remparts se posent sur les dalles blanches ; la même carte sur une tourelle la fait monter de rang." },
      { title: "Organe Complet", text: "Une tourelle entourée d'un rempart (FRONT) et d'un pylône (SUPPORT) forme un Organe Complet : +30 % de dégâts et du Furor. Isolée, elle s'atrophie." },
      { title: "Furor et boss", text: "La jauge se remplit en combattant. X déclenche le RAMPAGE : tirs doublés, invulnérabilité aux petits coups. Les boss annoncent leurs attaques : fuyez les zones rouges. Les armes perforantes brisent leur armure." }
    ];
  }
  return [
    { title: "Deux façons de jouer", text: "Mode Action : tout en temps réel. Mode Stratégie : le temps s'arrête pour jouer vos cartes (curseur), puis neuf secondes d'assaut. Un ou deux héros, même écran.", at: "#screen-title .btn-grid" },
    { title: "Le Castrum", text: "Entre deux batailles : répartissez les points des héros, équipez-les, forgez le deck et préparez la réserve d'objets.", at: '[data-action="camp"]' },
    { title: "Les quatre arènes", text: "Forges de Vulcanus, Basilique de l'Écho, Cloaque Technocratique, Scène de l'Arx Maxima : chacune ouvre la suivante. L'Assaut sans fin sert au score." },
    { title: "Pause et réglages", text: "Échap (ou Start) ouvre le menu : volumes, difficulté à trois niveaux, plein écran, retour à la salle de jeux." }
  ];
}

window.Salle.init({
  id: "arx-citharoedi-salus-rockstarii",
  music: true,
  sfx: true,
  onVolume: ({ music, sfx }) => { volume.music = music; volume.sfx = sfx; },
  difficulty: true,
  onDifficulty: () => { updateHud(); },
  controls: [
    ["Déplacement", "ZQSD, WASD ou flèches (solo)", "Stick gauche ou croix"],
    ["Tir (visée automatique)", "E, G ou Espace", "X ou gâchette droite (stick droit : viser)"],
    ["Jouer la carte choisie", "C", "A"],
    ["Carte suivante, précédente", "V, B", "Bumpers"],
    ["Esquive", "Maj gauche ou R", "B"],
    ["Furor (RAMPAGE)", "X", "Y"],
    ["Objets de la réserve", "1, 2, 3", "Gâchette gauche"],
    ["Joueur 2", "Flèches, K, J, I, L, U", "Seconde manette"],
    ["Mode Stratégie : curseur, prêt", "Déplacement, TIR = prêt", ""],
    ["Plein écran", "F", ""],
    ["Sur téléphone ou tablette", "Croix glissante, boutons TIR, CARTE, SUIV., ESQ., FUROR ; toucher une carte ou un objet", ""],
    ["Pause", "Échap", "Start"]
  ],
  onPause: () => {
    if (game.state === "playing") { game.state = "paused"; pausedByMenu = true; }
  },
  onResume: () => {
    if (pausedByMenu && game.state === "paused") game.state = "playing";
    pausedByMenu = false;
  },
  onTitle: () => {
    pausedByMenu = false;
    sound.stopMusic();
    game.state = "title";
    updateHud();
    showOverlay("screen-title");
  },
  canTitle: () => game.state !== "title",
  leaveWarning: "La bataille en cours sera perdue.",
  saveKeys: [SAVE_KEY],
  records: () => [
    ["Arènes libérées", window.Salle.stat("loci")],
    ["Campagnes achevées", window.Salle.stat("campaigns")],
    ["Ennemis vaincus", window.Salle.stat("kills")],
    ["Meilleure vague de l'assaut sans fin", window.Salle.stat("endless_wave")],
    ["Bourse", saveData.denarii + " denarii"]
  ],
  guide: () => guideSteps(),
  canOpenByKey: () => game.state === "playing" || game.state === "paused" || game.state === "title" || game.state === "over",
  button: { top: "6px", left: "6px" }
});

try { volume.muted = localStorage.getItem("citharoedi_muted") === "1"; } catch (e) { volume.muted = false; }

// Touch screens: sliding cross plus five buttons, turned into the keys of player 1
if (window.Tactile) {
  window.Tactile.init({
    keys: { l: "KeyA", r: "KeyD", u: "KeyW", d: "KeyS" },
    cols: 3,
    buttons: [
      { id: "a", label: "TIR", code: "KeyE", at: "2/3" },
      { id: "b", label: "CARTE", code: "KeyC", at: "2/2" },
      { id: "c", label: "SUIV.", code: "KeyV", at: "1/2" },
      { id: "d", label: "ESQ.", code: "ShiftLeft", at: "2/1" },
      { id: "e", label: "FUROR", code: "KeyX", at: "1/3" }
    ],
    active: () => game.state === "playing" || game.state === "paused",
    hud: () => {
      const p1 = game.players[0];
      const parts = [];
      if (game.locus) parts.push(game.locus.name);
      parts.push("Réacteurs " + Math.ceil(game.core), "Vis " + Math.floor(game.vis), "Furor " + Math.floor(game.furor));
      if (game.mode === "strategy") parts.push(game.phase === "ordo" ? "Ordo : TIR = prêt" : "Assaut");
      if (p1) parts.push("PV " + Math.ceil(p1.hp));
      return parts.join("  ·  ");
    }
  });
}

// Touch and mouse on the canvas: pick a card, play the selected one, use an object of the belt
canvas.addEventListener("pointerdown", (e) => {
  if (game.state !== "playing") return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * VIEW_W, y = (e.clientY - r.top) / r.height * VIEW_H;
  const p1 = game.players[0];
  for (let i = 0; i < 3; i++) {
    const b = beltRect(i);
    if (x >= b.x && x <= b.x + b.w && y >= b.y - 4 && y <= b.y + b.h + 4 && p1) { useConsumable(p1, i + 1); return; }
  }
  game.players.forEach((p, idx) => {
    const px = idx === 0 ? 6 : 486, n = game.mode === "strategy" ? HAND_STRATEGY : HAND_ACTION;
    const cw = Math.floor((468 - 116) / n) - 4;
    for (let i = 0; i < n; i++) {
      const cx = px + 112 + i * (cw + 4);
      if (x >= cx && x <= cx + cw && y >= 476 && y <= 534 && p.hand[i]) {
        if (p.sel === i) playCard(p, i); else { p.sel = i; sound.sfxCardSelect(); }
      }
    }
  });
});

bindMenus();
fitCanvas();
updateHud();
showOverlay("screen-title");
requestAnimationFrame(mainLoop);

// Hook for the automated checks (outils/*.mjs)
window.__citharoedi = {
  game, saveData: () => saveData, LOCI, CARDS, ENEMIES, BOSSES, HEROES, fps, NO_INPUT,
  startBattle, beginBattle, updateGame, playCard, tryFuror, useConsumable, spawnEnemy, spawnBoss, placeStruct, computeOrganic, hurtEnemy, killEnemy,
  heroStats, endBattle, showOverlay, openCamp, launch, tileAtXY, padTarget, aimPoint, startResol, startOrdo, liveMinions, grantXp, moveBody, buildGrid, renderGame
};
