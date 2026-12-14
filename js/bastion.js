"use strict";

/* =========================================================================
   CAMPAIGN MODE ("bastion"): strategy and action in one battle.
   Before the first wave, then every wave or every two waves, time stops for a preparation:
   a shop (weapon, more walls, sentinels, pylons, cannons, jelly allies), then a timer to place
   them with a cursor. Each hero has a kit that refills at every preparation. The waves are real time:
   run, shoot, and keep placing what is left of the kit in front of the hero.
   ========================================================================= */
const KIT_IDS = ["mur", "sentinelle", "pylone", "canon", "flammes", "gelee"];
const KIT = {
  mur: { id: "mur", name: "Mur", card: "vallum_ferratum", base: 4, price: 20, col: "#9ca3af", desc: "Rempart blindé : arrête les ennemis et forme le front d'un Organe Complet." },
  sentinelle: { id: "sentinelle", name: "Sentinelle", card: "ballista_gemina", base: 4, price: 35, col: "#38bdf8", desc: "Tourelle à double canon. Posée sur une autre sentinelle, elle monte de rang." },
  pylone: { id: "pylone", name: "Pylône", card: "amplificator", base: 3, price: 30, col: "#86efac", desc: "Accélère les tourelles voisines de 25 % et nourrit le Furor." },
  canon: { id: "canon", name: "Canon à plasma", short: "Canon", card: "pyro_tormentum", base: 0, price: 60, col: "#fb923c", desc: "Canon lourd : dégâts de zone autour de la cible." },
  flammes: { id: "flammes", name: "Lance-flammes", short: "Flammes", card: "flammifera", base: 0, price: 55, col: "#f97316", unlock: "flammes", desc: "Tour d'attaque : jet de feu en cône à courte portée, brûle les ennemis. Gagné en libérant une arène." },
  gelee: { id: "gelee", name: "Gelée de mana", slime: true, base: 2, price: 30, col: "#4ade80", desc: "Une gelée alliée qui court au combat et frappe au corps à corps." }
};
const WEAPON_SHOP = [
  { id: "pistol", name: "Pistolet laser", price: 30, desc: "Tir rapide et fiable." },
  { id: "bow", name: "Arbalète à plasma", price: 60, desc: "Tir lent qui perce les carapaces et traverse les ennemis (utile contre les boss)." },
  { id: "lute", name: "Luth-Canon", price: 70, desc: "Rafale de trois notes." }
];
const REPAIR_PRICE = 40;

// The items of the kit that the player has earned (the flamethrower comes with the first arena freed)
function kitList() { return KIT_IDS.filter((id) => hasUnlock(KIT[id].unlock)); }

function weaponKey(w) { return Object.keys(WEAPONS).find((k) => WEAPONS[k] === w) || "pistol"; }
function purseTotal() { return game.purse + game.gold; }
function spendPurse(n) {
  if (purseTotal() < n) return false;
  const a = Math.min(game.purse, n);
  game.purse -= a;
  game.gold -= n - a;
  sound.sfxCoin();
  return true;
}

/* ---------------------------------------------------------------- flow */
function bastionStart() {
  game.purse = game.players.length === 1 ? 140 : 80;
  game.pending = 0;
  game.phase = "shop";
  game.prepT = 0;
  game.waveWait = null;
  game.mode = "bastion";
  game.players.forEach((p) => {
    p.kit = {};
    p.kitBase = {};
    KIT_IDS.forEach((k) => { p.kitBase[k] = KIT[k].base; p.kit[k] = KIT[k].base; });
    p.kitSel = 0;
    p.owned = { [weaponKey(p.weapon)]: true };
    p.hand = [];
    p.ready = false;
    p.weaponId = weaponKey(p.weapon);
  });
  game.banner = null;
  if (typeof openShop === "function") openShop();
}

function needPrep(next) {
  const total = game.locus.waves.length;
  return next >= total || next % Math.max(1, saveData.opts.every) === 0;
}

function prepDuration() {
  const o = saveData.opts.prep;
  return game.pending === 0 ? o : Math.max(15, Math.round(o * 0.6));
}

function beginPrep(next) {
  game.pending = next;
  game.phase = "shop";
  game.purse += game.players.length === 1 ? 50 : 30;
  game.bullets = []; game.ebullets = []; game.zones = [];
  game.players.forEach((p) => {
    KIT_IDS.forEach((k) => { p.kit[k] = Math.max(p.kit[k], p.kitBase[k]); });
    p.ready = false;
    if (p.down) respawnPlayer(p, 0.6);
    else p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.25);
  });
  game.reinforce = Math.min(3, game.reinforce + 1);
  if (typeof openShop === "function") openShop();
}

function closeShop() {
  game.phase = "prep";
  game.prepT = prepDuration();
  game.players.forEach((p) => {
    p.ready = false;
    p.cur.c = clamp(tileC(p.x), 0, COLS - 1);
    p.cur.r = clamp(Math.floor(p.y / TILE), 0, ROWS - 1);
    p.zoneIdx = 0;
  });
  game.banner = { txt: game.pending >= game.locus.waves.length ? "PRÉPARATION AVANT LE BOSS" : "PRÉPARATION", t: 0, life: 2.2, sub: "C pose, V change d'objet, ESQ. reprend un objet, TIR quand vous êtes prêt" };
  sound.sfxPhase();
  if (typeof hideAllOverlays === "function") hideAllOverlays();
}

function endPrep() {
  game.phase = "wave";
  game.waveWait = null;
  if (game.pending >= game.locus.waves.length) startBoss(); else startWave(game.pending);
}

/* ---------------------------------------------------------------- kit */
function kitIdOf(p) { const l = kitList(); return l[(p.kitSel || 0) % l.length]; }
function kitOf(p) { return KIT[kitIdOf(p)]; }

function cycleKit(p, d) {
  const n = kitList().length;
  p.kitSel = (((p.kitSel || 0) + d) % n + n) % n;
  sound.sfxCardSelect();
}

function placeKit(p, id, x, y) {
  const kit = KIT[id];
  if (!kit) return false;
  if (!(p.kit[id] > 0)) { addText(p.x, p.y, "Plus de " + kit.name.toLowerCase(), "#fca5a5"); sound.sfxDeny(); return false; }
  if (kit.slime) {
    if (game.allies.length >= 8) { addText(p.x, p.y, "8 alliés au plus", "#fca5a5"); sound.sfxDeny(); return false; }
    const sp = nearestFreeSpot(x, y, 12, false);
    const hp = Math.round(90 * (1 + p.stats.tech * 0.05));
    game.allies.push({ x: sp.x, y: sp.y, r: 12, hp: hp, maxHp: hp, dmg: 13 * (1 + p.stats.atk * 0.03), cd: 0, life: 9999, anim: rand(0, 5), flash: 0, fx: 1, slime: true });
    burst(sp.x, sp.y, 8, 12, "#4ade80", 90);
    sound.sfxDeploy();
  } else {
    const strict = strictPlacing();
    const pad = padTarget(x, y, kit.card, strict);
    if (!pad) {
      const why = strict ? buildProblem(tileC(x), Math.floor(y / TILE), kit.card, true) : (game.dissonance[Math.floor(y / TILE) * COLS + tileC(x)] > 0 ? "Dissonantia" : "Pas de place libre");
      addText(strict ? x : p.x, strict ? y : p.y, why || "Pas de place libre", "#fca5a5");
      sound.sfxDeny();
      return false;
    }
    const ex = structAtCR(pad.c, pad.r);
    if (ex) {
      ex.rank++;
      ex.dmg *= 1.4; ex.maxHp = Math.round(ex.maxHp * 1.3); ex.hp = ex.maxHp; ex.rate *= 0.92;
      addText(ex.x, ex.y, "RANG " + ["", "I", "II", "III"][ex.rank], "#7dd3fc", true);
      sound.sfxRank();
      burst(ex.x, ex.y, 20, 20, "#fde68a", 120);
    } else {
      const s = placeStruct(p, { id: kit.card, forge: 1 }, pad.c, pad.r);
      s.kit = id;
      sound.sfxDeploy();
    }
    computeOrganic();
  }
  p.kit[id]--;
  return true;
}

// Takes back a structure placed from the kit (during the preparation only): the kit gets its items back
function removeKitAt(p, c, r) {
  let s = structAtCR(c, r);
  if (!s || !s.kit) {
    // nothing under the cursor: the nearest kit structure within one tile
    s = null; let bd = 1e9;
    game.structs.forEach((q) => { if (q.kit && Math.abs(q.c - c) <= 1 && Math.abs(q.r - r) <= 1) { const d = Math.abs(q.c - c) + Math.abs(q.r - r); if (d < bd) { bd = d; s = q; } } });
    if (!s) return false;
  }
  p.kit[s.kit] = (p.kit[s.kit] || 0) + s.rank;
  s.dead = true;
  const i = game.structs.indexOf(s);
  if (i >= 0) game.structs.splice(i, 1);
  game.structMap[s.r * COLS + s.c] = null;
  burst(s.x, s.y, 10, 10, "#cbd5e1", 80);
  sound.sfxClick();
  computeOrganic();
  return true;
}

// During a wave: C places the selected kit item in front of the hero, V changes the item
function bastionPlayerInput(p, inp) {
  if (inp.cycleP) cycleKit(p, 1);
  if (inp.cycleBP) cycleKit(p, -1);
  if (inp.cardP) { const t = aimPoint(p); placeKit(p, kitIdOf(p), t.x, t.y); }
}

/* ---------------------------------------------------------------- the preparation (time frozen) */
function updatePrep(dt, inputs) {
  game.prepT -= dt;
  game.players.forEach((p, i) => {
    const inp = inputs[i] || NO_INPUT;
    p.anim += dt;
    if (p.down) return;
    updateCursor(p, inp, dt);
    if (inp.cursorTo) { p.cur.c = clamp(inp.cursorTo.c, 0, COLS - 1); p.cur.r = clamp(inp.cursorTo.r, 0, ROWS - 1); }
    if (inp.cycleP) cycleKit(p, 1);
    if (inp.cycleBP) cycleKit(p, -1);
    const c = centerOf(p.cur.c, p.cur.r);
    p.fx = c.x - p.x; p.fy = c.y - p.y;
    const l = Math.hypot(p.fx, p.fy) || 1; p.fx /= l; p.fy /= l;
    if (inp.cardP) placeKit(p, kitIdOf(p), c.x, c.y);
    if (inp.item) useConsumable(p, inp.item);
    if (inp.furorP) tryFuror(p);
    if (inp.fireP) { p.ready = !p.ready; sound.sfxClick(); }
    if (inp.dashP) { if (!removeKitAt(p, p.cur.c, p.cur.r)) p.ready = false; }
  });
  game.structs.forEach((s) => { s.anim += dt; if (s.rise > 0) s.rise -= dt; if (s.flash > 0) s.flash -= dt; });
  updateFx(dt);
  if (game.banner) { game.banner.t += dt; if (game.banner.t >= game.banner.life) game.banner = null; }
  game.compTick = (game.compTick || 0) + dt;
  if (game.compTick > 0.4) { game.compTick = 0; computeOrganic(); }
  const alive = livePlayers();
  if (game.prepT <= 0 || (alive.length && alive.every((p) => p.ready))) endPrep();
}

/* ---------------------------------------------------------------- friendly fire and manual aim */
// sx, sy: the mouse on the screen; wx, wy: the same point on the ground (redone every step, since the camera moves)
const mouseAim = { t: -99999, sx: 480, sy: 280, wx: 0, wy: 0, down: false };
