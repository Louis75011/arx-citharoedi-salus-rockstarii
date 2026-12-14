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
  if (where === "partie" && game.mode === "bastion") {
    return [
      { title: "Préparation", text: "Avant les vagues, le temps s'arrête : achetez à la boutique, puis posez vos murs, sentinelles, pylônes, canons et gelées avec le curseur (C pose, V change d'objet, ESQ. reprend un objet, TIR = prêt).", at: "#stage" },
      { title: "Les vagues", text: "Ensuite tout se joue en temps réel : courez, tirez, esquivez (Maj). Il vous reste ce que vous n'avez pas posé : C le pose devant vous, même en plein combat.", at: "#stage" },
      { title: "Organe Complet", text: "Une sentinelle entre un mur et un pylône forme un Organe Complet : +30 % de dégâts et du Furor. Posez une deuxième sentinelle dessus pour la faire monter de rang." },
      { title: "Boutique et boss", text: "Entre les vagues, la boutique vend des armes, des objets à poser et la réparation des réacteurs. Quatre arènes, puis le Sanctum et la Massa Informis. Les boss annoncent leurs coups : fuyez les zones rouges." }
    ];
  }
  if (where === "partie") {
    return [
      { title: "Courir et tirer", text: "ZQSD ou les flèches pour courir. Le héros vise tout seul l'ennemi le plus proche : maintenez E (ou Espace) pour tirer. Maj esquive, avec un court instant d'invulnérabilité.", at: "#stage" },
      { title: "Cartes et Vis Organica", text: "La Vis (cellules vertes) se régénère. C joue la carte choisie devant vous, V passe à la suivante. Tourelles et remparts se posent sur le sol libre devant vous ; la même carte sur une tourelle la fait monter de rang." },
      { title: "Organe Complet", text: "Une tourelle entourée d'un rempart (FRONT) et d'un pylône (SUPPORT) forme un Organe Complet : +30 % de dégâts et du Furor. Isolée, elle s'atrophie." },
      { title: "Furor et boss", text: "La jauge se remplit en combattant. X déclenche le RAMPAGE : tirs doublés, invulnérabilité aux petits coups. Les boss annoncent leurs attaques : fuyez les zones rouges. Les armes perforantes brisent leur armure." }
    ];
  }
  return [
    { title: "La Campagne", text: "Le mode principal mêle stratégie et action : une préparation à temps suspendu (boutique, murs, sentinelles, gelées), puis des vagues en temps réel. Un ou deux héros, même écran.", at: "#screen-title .btn-grid" },
    { title: "Modes bonus", text: "Le menu Modes bonus garde les modes séparés : Action (tout en temps réel, avec des cartes), Stratégie (le temps s'arrête pour jouer ses cartes) et l'Assaut sans fin.", at: '[data-action="bonus"]' },
    { title: "Le Castrum", text: "Entre deux batailles : répartissez les points des héros, équipez-les, forgez le deck et préparez la réserve d'objets.", at: '[data-action="camp"]' },
    { title: "Quatre arènes et un boss final", text: "Forges de Vulcanus, Basilique de l'Écho, Cloaque Technocratique, Scène de l'Arx Maxima : chacune ouvre la suivante. La cinquième est le Sanctum, où attend la Massa Informis. Les arènes sont plus grandes que l'écran : la caméra suit les héros et le petit radar en haut à droite montre les ennemis, les réacteurs et les portes d'où ils entrent." },
    { title: "Poser partout", text: "Pendant la préparation, murs, sentinelles, pylônes, canons et lance-flammes se posent sur tout le sol libre, sauf sur un mur, la lave, l'acide, les réacteurs, près d'une porte ou sous un ennemi. Une case rouge explique le refus. Le lance-flammes se gagne en libérant une première arène." },
    { title: "Réglages", text: "Visée automatique ou manuelle, tir ami, durée de la préparation, écran d'ouverture : tout est dans Réglages de partie.", at: '[data-action="opts"]' },
    { title: "Pause et réglages", text: "Échap (ou Start) ouvre le menu : volumes, difficulté à trois niveaux, plein écran, retour à la salle de jeux." }
  ];
}

// Opening screens: the item of the pause menu that turns them on or off (the intro itself plays once, at launch)
window.SalleIntro = { enabled: () => !!saveData.opts.intro, set: (v) => { saveData.opts.intro = !!v; persistSave(); } };

window.Salle.init({
  id: "arx-citharoedi-salus-rockstarii",
  music: true,
  sfx: true,
  onVolume: ({ music, sfx }) => { volume.music = music; volume.sfx = sfx; },
  difficulty: true,
  onDifficulty: () => { updateHud(); },
  toggles: [{ label: "Radar", get: () => !!saveData.opts.radar, set: (v) => { saveData.opts.radar = !!v; persistSave(); } }],
  controls: [
    ["Déplacement", "ZQSD, WASD ou flèches (solo)", "Stick gauche ou croix"],
    ["Tir (visée automatique, ou manuelle dans les réglages)", "E, G, Espace ou clic de souris (la souris vise)", "X ou gâchette droite (stick droit : viser)"],
    ["Jouer la carte, poser l'objet choisi", "C", "A"],
    ["Carte ou objet suivant, précédent", "V, B", "Bumpers"],
    ["Esquive", "Maj gauche ou R", "B"],
    ["Furor (RAMPAGE)", "X", "Y"],
    ["Objets de la réserve", "1, 2, 3", "Gâchette gauche"],
    ["Joueur 2", "Flèches, K, J, I, L, U", "Seconde manette"],
    ["Préparation et mode Stratégie : curseur (reste appuyé : il accélère), prêt", "Déplacement, TIR = prêt, ESQ. reprend un objet", "Croix ou stick, X = prêt, B reprend"],
    ["Préparation : saut de zone (héros, réacteurs, portes, centre)", "T (joueur 1), O (joueur 2)", "Select ou clic du stick droit"],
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
  canOpenByKey: () => game.state === "playing" || game.state === "paused" || game.state === "title" || game.state === "over" || game.state === "shop",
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
      { id: "b", label: "POSER", code: "KeyC", at: "2/2" },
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
      if (game.mode === "bastion") parts.push(game.phase === "prep" ? "Préparation " + Math.ceil(game.prepT) + " s : TIR = prêt" : "Vague " + Math.max(1, game.waveIdx + 1));
      if (p1) parts.push("PV " + Math.ceil(p1.hp));
      return parts.join("  ·  ");
    }
  });
}

// Touch and mouse on the canvas: pick a card, play the selected one, use an object of the belt
function viewPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * VIEW_W, y: (e.clientY - r.top) / r.height * VIEW_H };
}
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || game.state !== "playing") return;
  const v = viewPoint(e);
  if (v.y < BOT && !radarPoint(v.x, v.y)) { mouseAim.sx = v.x; mouseAim.sy = v.y; const w = unproject(v.x, v.y); mouseAim.wx = w.x; mouseAim.wy = w.y; mouseAim.t = performance.now(); }
});
window.addEventListener("pointerup", () => { mouseAim.down = false; });
canvas.addEventListener("pointerleave", () => { mouseAim.down = false; });
canvas.addEventListener("pointerdown", (e) => {
  if (game.state !== "playing") return;
  const v = viewPoint(e), x = v.x, y = v.y;
  const p1 = game.players[0];
  // the radar: during the preparation a tap sends the cursor there
  const rp = radarPoint(x, y);
  if (rp && game.mode === "bastion" && game.phase === "prep" && p1 && !p1.down) { p1.cur.c = clamp(tileC(rp.x), 0, COLS - 1); p1.cur.r = clamp(Math.floor(rp.y / TILE), 0, ROWS - 1); sound.sfxClick(); return; }
  if (rp) return;
  if (game.mode === "bastion") {
    // the arena: during the preparation a tap moves the cursor (a second tap on the same tile places), the mouse fires in a wave
    if (y > 66 && y < BOT) {
      if (game.phase === "prep") {
        const w = unproject(x, y), c = clamp(tileC(w.x), 0, COLS - 1), r = clamp(Math.floor(w.y / TILE), 0, ROWS - 1);
        if (p1 && !p1.down) {
          if (p1.cur.c === c && p1.cur.r === r) { const ct = centerOf(c, r); placeKit(p1, kitIdOf(p1), ct.x, ct.y); }
          else { p1.cur.c = c; p1.cur.r = r; sound.sfxClick(); }
        }
      } else if (e.pointerType === "mouse") { mouseAim.down = true; mouseAim.sx = x; mouseAim.sy = y; const w = unproject(x, y); mouseAim.wx = w.x; mouseAim.wy = w.y; mouseAim.t = performance.now(); }
      return;
    }
    game.players.forEach((p, idx) => {
      const px = idx === 0 ? 6 : 486;
      kitList().forEach((id, i) => {
        const k = kitSlotRect(px, i);
        if (x >= k.x && x <= k.x + k.w && y >= k.y - 8 && y <= k.y + k.h) {
          if ((p.kitSel || 0) === i) { const t = game.phase === "prep" ? centerOf(p.cur.c, p.cur.r) : aimPoint(p); placeKit(p, id, t.x, t.y); }
          else { p.kitSel = i; sound.sfxCardSelect(); }
        }
      });
    });
  }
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
startIntro();

// Hook for the automated checks (outils/*.mjs)
window.__citharoedi = {
  game, saveData: () => saveData, LOCI, CARDS, ENEMIES, BOSSES, HEROES, fps, NO_INPUT,
  startBattle, beginBattle, updateGame, KIT, KIT_IDS, kitList, kitIdOf, cam, world: () => ({ COLS, ROWS, WORLD_W, WORLD_H, GATES, REACTORS }), proj: (x, y, z) => { P(x, y, z); return { x: _x, y: _y, k: _k }; }, inPlacing, zoneTargets, TETHER_X, TETHER_Y, setWorld, updateCamera, updateCursor, jumpZone, buildProblem, isBuildable, radarRect, radarPoint, spawnAtGate, hasUnlock, updateFlame, flameHits, spendPurse, purseTotal, placeKit, closeShop, endPrep, beginPrep, bastionStart, kitOf, unproject, mouseAim, playCard, tryFuror, useConsumable, spawnEnemy, spawnBoss, placeStruct, computeOrganic, hurtEnemy, killEnemy,
  heroStats, endBattle, showOverlay, openCamp, launch, tileAtXY, padTarget, aimPoint, startResol, startOrdo, liveMinions, grantXp, moveBody, buildGrid, renderGame
};
