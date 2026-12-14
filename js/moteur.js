"use strict";

/* =========================================================================
   ENGINE 1/2: world, players, structures, cards, items, resources
   Coordinates: the arena is COLS x ROWS tiles of 80 units (set per arena by setWorld, 20 to 24 tiles wide).
   Terrain codes: 0 floor (buildable), 1 floor (same), 2 wall, 3 lava, 4 golden echo slab (buildable, bonus), 5 acid, 6 reactor
   ========================================================================= */
const game = {
  state: "title", mode: "action", numPlayers: 1, locusIdx: 0, locus: null,
  players: [], enemies: [], bullets: [], ebullets: [], structs: [], structMap: [], allies: [], pickups: [], parts: [], texts: [], zones: [], beams: [],
  grid: [], core: 200, coreMax: 200, vis: 6, furor: 0, t: 0, phase: "resol", turn: 1, resolT: 0, scramble: 0, reinforce: 3, shake: 0,
  kills: 0, gold: 0, xpGain: 0, synergies: 0, banner: null, freeze: 0, drawPile: [], discard: [], waveIdx: -1, spawnQ: [], waveTimer: 0,
  bossStarted: false, dissonance: {}, endless: false, battleTime: 0, visAcc: 0, organicT: 0, ordoMsg: 0, lastResult: null, compass: false
};

const WEAPONS = {
  pistol: { rate: 0.2, mul: 0.85, speed: 560, pierce: 0, n: 1, spacing: 0, ap: false },
  bow: { rate: 0.56, mul: 2.3, speed: 650, pierce: 3, n: 1, spacing: 0, ap: true },
  lute: { rate: 0.72, mul: 0.8, speed: 520, pierce: 0, n: 3, spacing: 0.07, ap: false }
};

function rand(a, b) { return a + Math.random() * (b - a); }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function tileC(x) { return Math.floor(x / TILE); }
function centerOf(c, r) { return { x: c * TILE + TILE / 2, y: r * TILE + TILE / 2 }; }

function diffMul() {
  const d = (window.Salle && window.Salle.difficulty && window.Salle.difficulty()) || "normal";
  if (d === "facile") return { hp: 0.8, dmg: 0.75, core: 260, vis: 1.25 };
  if (d === "difficile") return { hp: 1.3, dmg: 1.3, core: 160, vis: 0.9 };
  return { hp: 1, dmg: 1, core: 200, vis: 1 };
}

/* ---------------------------------------------------------------- effects */
function addText(x, y, txt, col, big) { game.texts.push({ x: x, y: y, z: 30, txt: String(txt), col: col || "#ffe08a", t: 0, life: big ? 1.5 : 0.9, big: !!big }); }
function burst(x, y, z, n, col, speed, life) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(0.3, 1) * (speed || 90);
    game.parts.push({ x: x, y: y, z: z || 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: rand(20, 120), t: 0, life: rand(0.3, 0.7) * (life || 1), col: col, size: rand(1.5, 3.5) });
  }
}
function shake(n) { game.shake = Math.max(game.shake, n); }

/* ---------------------------------------------------------------- terrain */
function buildGrid(locus) {
  setWorld(locus);
  const g = [];
  for (let r = 0; r < ROWS; r++) { const row = []; for (let c = 0; c < COLS; c++) row.push(0); g.push(row); }
  const fill = (list, t) => (list || []).forEach((b) => {
    for (let r = b[1]; r < b[1] + (b[3] || 1); r++) for (let c = b[0]; c < b[0] + (b[2] || 1); c++) if (r >= 0 && r < ROWS && c >= 0 && c < COLS) g[r][c] = t;
  });
  fill(locus.walls, 2); fill(locus.lava, 3); fill(locus.acid, 5); fill(locus.gold, 4);
  REACTORS.forEach((rc) => { g[rc.r][rc.c] = 6; });
  return g;
}

// Where a hero starts (and comes back after a fall): in front of the reactors
function heroSpawn(idx) { return { x: 200 + idx * 34, y: WORLD_H / 2 + (idx ? 70 : -70) }; }

function tileAtXY(x, y) {
  const c = Math.floor(x / TILE), r = Math.floor(y / TILE);
  if (r < 0 || r >= ROWS || c < 0) return 2;
  if (c >= COLS) return 0;
  return game.grid[r][c];
}

function structAtCR(c, r) { return c >= 0 && c < COLS && r >= 0 && r < ROWS ? game.structMap[r * COLS + c] || null : null; }

function blockedPoint(x, y, lavaOk) {
  const t = tileAtXY(x, y);
  if (t === 2 || t === 6) return { solid: true, s: null };
  if (t === 3 && !lavaOk) return { solid: true, s: null };
  const s = structAtCR(Math.floor(x / TILE), Math.floor(y / TILE));
  if (s) return { solid: true, s: s };
  return null;
}

function bodyBlocked(x, y, rad, lavaOk) {
  const q = rad * 0.72;
  return blockedPoint(x - q, y - q, lavaOk) || blockedPoint(x + q, y - q, lavaOk) || blockedPoint(x - q, y + q, lavaOk) || blockedPoint(x + q, y + q, lavaOk);
}

// Moves a body along each axis; a body that is already inside an obstacle may walk out. Returns the structure that blocked it.
function moveBody(b, dx, dy, lavaOk) {
  let hit = null;
  const inside = bodyBlocked(b.x, b.y, b.r, lavaOk);
  if (dx) { const nb = inside ? null : bodyBlocked(b.x + dx, b.y, b.r, lavaOk); if (!nb) b.x += dx; else if (nb.s) hit = nb.s; }
  if (dy) { const nb = inside ? null : bodyBlocked(b.x, b.y + dy, b.r, lavaOk); if (!nb) b.y += dy; else if (nb.s) hit = nb.s; }
  return hit;
}

function nearestFreeSpot(x, y, rad, lavaOk) {
  if (!bodyBlocked(x, y, rad, lavaOk)) return { x: x, y: y };
  for (let ring = 1; ring < 10; ring++) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, px = x + Math.cos(a) * ring * 24, py = y + Math.sin(a) * ring * 24;
      if (px > 20 && px < WORLD_W - 20 && py > 20 && py < WORLD_H - 20 && !bodyBlocked(px, py, rad, lavaOk)) return { x: px, y: py };
    }
  }
  return { x: 200, y: 280 };
}

/* ---------------------------------------------------------------- heroes */
function heroStats(id) {
  const sv = saveData.heroes[id], s = Object.assign({}, HEROES[id].base);
  STAT_KEYS.forEach((k) => { s[k] += (sv.add[k] || 0) * (k === "maxHp" ? 6 : 1); });
  s.maxHp += (sv.level - 1) * 5;
  s.atk += (sv.level - 1);
  s.def += Math.floor((sv.level - 1) / 3);
  SLOTS.forEach((sl) => { const e = EQUIP_BY_ID[sv.equip[sl]]; if (e) Object.keys(e.bonus).forEach((k) => { s[k] = (s[k] || 0) + e.bonus[k]; }); });
  if (id === "marius") s.maxHp += 25;
  if (id === "emilius") s.crit += 20;
  return s;
}

function heroPerks(id) {
  const set = new Set(), sv = saveData.heroes[id];
  SLOTS.forEach((sl) => { const e = EQUIP_BY_ID[sv.equip[sl]]; if (e && e.perk) set.add(e.perk); });
  return set;
}

function heroWeapon(id) {
  const e = EQUIP_BY_ID[saveData.heroes[id].equip.weapon];
  return WEAPONS[(e && e.wt) || "pistol"];
}

function makePlayer(idx, id) {
  const st = heroStats(id);
  const mul = diffMul();
  const hs = heroSpawn(idx), sp = nearestFreeSpot(hs.x, hs.y, 12, false);
  return {
    idx: idx, id: id, hero: HEROES[id], stats: st, perks: heroPerks(id), weapon: heroWeapon(id),
    x: sp.x, y: sp.y, r: 12, hp: st.maxHp, maxHp: st.maxHp, fx: 1, fy: 0, cd: 0, burst: 0, burstT: 0, burstDx: 1, burstDy: 0,
    dash: 0, dashCd: 0, dvx: 0, dvy: 0, invul: 0, down: false, respawn: 0, reviveT: 0, rampage: 0, hand: [], sel: 0, cur: { c: tileC(sp.x), r: Math.floor(sp.y / TILE) }, zoneIdx: 0, curHold: 0,
    ready: false, anim: 0, flash: 0, disc: 0, jetFree: 0, moving: false, target: null, curT: 0, curKey: "", lavaT: 0, acidT: 0, dmgTaken: 0, shotsCrit: 0, diff: mul
  };
}

function playerHas(p, perk) { return p.perks.has(perk); }

function hurtPlayer(p, d, kind) {
  if (p.down || p.invul > 0 || p.dash > 0) return false;
  if (p.rampage > 0 && d <= 15 && kind !== "lava") { addText(p.x, p.y, "FUROR", "#fde68a"); return false; }
  const real = Math.max(1, d - p.stats.def * 0.35) * (p.id === "marius" ? 0.9 : 1);
  p.hp -= real;
  p.flash = 0.18;
  p.invul = kind === "lava" ? 0.4 : 0.55;
  addText(p.x, p.y, "-" + Math.round(real), "#fb7185");
  burst(p.x, p.y, 14, 6, "#fb7185", 80);
  sound.sfxHurt();
  shake(3);
  if (p.hp <= 0) {
    p.hp = 0; p.down = true; p.respawn = 6; p.rampage = 0;
    sound.sfxKO();
    burst(p.x, p.y, 14, 18, p.hero.col, 140);
    addText(p.x, p.y, "TOMBÉ", "#fb7185", true);
  }
  return true;
}

function respawnPlayer(p, pct) {
  const hs = heroSpawn(p.idx), sp = nearestFreeSpot(hs.x, hs.y, p.r, false);
  p.x = sp.x; p.y = sp.y; p.down = false; p.hp = Math.max(1, Math.round(p.maxHp * pct)); p.invul = 1.6; p.reviveT = 0;
  sound.sfxRespawn();
  burst(p.x, p.y, 10, 14, "#a7f3d0", 110);
  addText(p.x, p.y, "RELEVÉ", "#a7f3d0", true);
}

function healCore(n) {
  const before = game.core;
  game.core = Math.min(game.coreMax, game.core + n);
  const g = game.core - before;
  if (g > 0) { REACTORS.forEach((rc) => { const c = centerOf(rc.c, rc.r); addText(c.x + 16, c.y, "+" + Math.round(g / 2), "#7dd3fc"); }); }
}

function damageCore(d, x, y) {
  game.core -= d;
  game.coreHitT = 0.7;
  game.shake = Math.max(game.shake, 4);
  sound.sfxCoreHit();
  const rc0 = reactorCenters()[0];
  addText(x == null ? rc0.x : x, y == null ? rc0.y : y, "-" + Math.round(d), "#7dd3fc");
  if (game.core <= 0) { game.core = 0; }
}

function addFuror(n) {
  const gain = n * (1 + (game.players.length ? game.players.reduce((a, p) => a + p.stats.syn, 0) / game.players.length : 10) / 60);
  game.furor = Math.min(100, game.furor + gain);
}

function addVis(n) { game.vis = Math.min(VIS_MAX, game.vis + n); }

/* ---------------------------------------------------------------- cards and hands */
function copyDeck() { return saveData.deck.map((c) => ({ uid: c.uid, id: c.id, forge: c.forge })); }

function drawCard() {
  if (!game.drawPile.length) { game.drawPile = shuffle(game.discard); game.discard = []; }
  return game.drawPile.length ? game.drawPile.pop() : null;
}

function fillHand(p, size) {
  while (p.hand.length < size) { const c = drawCard(); if (!c) break; p.hand.push(c); }
  p.sel = clamp(p.sel, 0, Math.max(0, p.hand.length - 1));
}

function discardHand(p) { p.hand.forEach((c) => { if (c) game.discard.push(c); }); p.hand = []; }

function cardCost(p, def) {
  let c = def.cost;
  if (game.scramble > 0) c = Math.max(0, 4 - c);
  if (p.id === "guillaumus" && def.cat === "TURRIS" && p.disc <= 0) c = Math.max(0, c - 1);
  if (p.id === "emilius" && def.id === "motus_jetpack" && p.jetFree <= 0) c = 0;
  if (def.cat === "HEROICA" && game.structs.length === 0) c += 1;
  return c;
}

function cardPower(p, card, def) { return def.dmg * (1 + 0.2 * (card.forge - 1)) * (1 + p.stats.atk * 0.04); }

// The tile aimed at: the cursor in strategy mode, a point in front of the hero in real time
function aimPoint(p) {
  if (game.mode === "strategy" || (game.mode === "bastion" && game.phase === "prep")) { const c = centerOf(p.cur.c, p.cur.r); return { x: c.x, y: c.y }; }
  return { x: clamp(p.x + p.fx * 66, 10, WORLD_W - 10), y: clamp(p.y + p.fy * 66, 10, WORLD_H - 10) };
}

// Any open floor of the arena can take a structure, except the tiles around the enemy doors (kept clear)
function gateNear(c, r) { return GATES.some((g) => Math.abs(g.c - c) <= 1 && Math.abs(g.r - r) <= 1); }
function isBuildable(c, r) {
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS || !game.grid.length) return false;
  const t = game.grid[r][c];
  return (t === 0 || t === 1 || t === 4) && !gateNear(c, r);
}

function tileHasEntity(c, r, ignoreHeroes) {
  const x0 = c * TILE, y0 = r * TILE;
  const inside = (e) => e.x > x0 - e.r * 0.5 && e.x < x0 + TILE + e.r * 0.5 && e.y > y0 - e.r * 0.5 && e.y < y0 + TILE + e.r * 0.5;
  return (!ignoreHeroes && game.players.some((p) => !p.down && inside(p))) || game.enemies.some((e) => !e.dead && !e.boss && inside(e)) || game.allies.some(inside);
}

// Why a structure cannot go on a tile (a short sentence), or null when it can. During a preparation the heroes may stand on the tile.
function buildProblem(c, r, cardId, ignoreHeroes) {
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return "Hors de l'arène";
  const t = game.grid[r][c];
  if (t === 2) return "Impossible : un mur";
  if (t === 6) return "Impossible : le réacteur";
  if (t === 3) return "Impossible : de la lave";
  if (t === 5) return "Impossible : de l'acide";
  if (gateNear(c, r)) return "Impossible : trop près d'une porte";
  const s = structAtCR(c, r);
  if (s) {
    if (s.id !== cardId) return "Impossible : case occupée";
    if (s.rank >= 3) return "Rang maximum atteint";
  } else if (tileHasEntity(c, r, ignoreHeroes)) return "Impossible : un ennemi ou un allié";
  if (game.dissonance[r * COLS + c] > 0) return "Impossible : Dissonantia";
  return null;
}

// True when the cursor chooses the tile exactly (preparation, strategy order phase): no guessing of a neighbour tile
function strictPlacing() { return (game.mode === "bastion" && game.phase === "prep") || (game.mode === "strategy" && game.phase === "ordo"); }

// Finds the tile a structure would go on: the exact tile when strict (cursor), otherwise the aimed tile or the nearest free tile around it
function padTarget(tx, ty, cardId, strict) {
  const c0 = tileC(tx), r0 = Math.floor(ty / TILE);
  if (strict) return buildProblem(c0, r0, cardId, true) ? null : { c: c0, r: r0 };
  let best = null, bd = 1e9;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const c = c0 + dc, r = r0 + dr;
    if (buildProblem(c, r, cardId, false)) continue;
    const s = structAtCR(c, r);
    const ct = centerOf(c, r), d = dist(ct.x, ct.y, tx, ty) + (s ? -10 : 0);
    if (d < bd) { bd = d; best = { c: c, r: r }; }
  }
  return best;
}

function placeStruct(p, card, c, r) {
  const def = CARDS[card.id];
  const ct = centerOf(c, r);
  const tech = 1 + p.stats.tech * 0.05;
  const forgeHp = 1 + 0.15 * (card.forge - 1), forgeDmg = 1 + 0.2 * (card.forge - 1);
  const vul = game.locus.id === "vulcanus";
  const maxHp = Math.round(def.hp * tech * forgeHp * (vul ? 0.9 : 1));
  const s = {
    kind: "struct", id: def.id, def: def, tag: def.tag, c: c, r: r, x: ct.x, y: ct.y, r2: 30, hp: maxHp, maxHp: maxHp, rank: 1,
    dmg: def.dmg * tech * forgeDmg * (vul ? 1.15 : 1), rate: def.rate, range: def.range, cd: rand(0.1, 0.5), shotQ: [], shotT: 0, shield: playerHas(p, "TURRET_SHIELD") ? 25 : 0,
    flash: 0, organic: false, atrophia: false, boost: 1, gold: game.grid[r][c] === 4, forge: card.forge, owner: p.idx, ang: 0, anim: 0, furT: 0, rise: 0.4, perkMulti: playerHas(p, "RANK2_MULTISHOT"),
    fireOn: false, tickT: 0, scanT: 0, tgt: null
  };
  game.structs.push(s);
  game.structMap[r * COLS + c] = s;
  burst(ct.x, ct.y, 6, 14, "#7dd3fc", 90);
  return s;
}

function removeStruct(s) {
  s.dead = true;
  const i = game.structs.indexOf(s);
  if (i >= 0) game.structs.splice(i, 1);
  if (game.structMap[s.r * COLS + s.c] === s) game.structMap[s.r * COLS + s.c] = null;
  burst(s.x, s.y, 14, 22, "#cbd5e1", 140);
  sound.sfxExplosion(false);
  shake(3);
}

function hurtStruct(s, d) {
  if (s.dead) return;
  if (s.shield > 0) { const a = Math.min(s.shield, d); s.shield -= a; d -= a; }
  s.hp -= d;
  s.flash = 0.12;
  if (s.hp <= 0) removeStruct(s);
}

function computeOrganic() {
  const diag = game.players.some((p) => p.id === "luigus");
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (diag) dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  let aristote = false;
  game.players.forEach((p) => { if (playerHas(p, "ARISTOTLE_VIS")) aristote = true; });
  game.structs.forEach((s) => {
    let front = false, support = false, any = false;
    s.links = [];
    dirs.forEach((d) => {
      const n = structAtCR(s.c + d[0], s.r + d[1]);
      if (!n) return;
      any = true;
      if (n.tag === "FRONT") front = true;
      if (n.tag === "SUPPORT") support = true;
      s.links.push(n);
    });
    s.boost = 1;
    if (s.tag === "ARTILLERY") {
      const was = s.organic;
      s.organic = front && support;
      s.atrophia = !any;
      if (s.organic && !was) {
        game.synergies++;
        addText(s.x, s.y, "ORGANE COMPLET", "#ffd36a", true);
        sound.sfxSynergy();
        addFuror(10);
        if (aristote && game.organicT <= 0) { addVis(1); game.organicT = 10; addText(s.x, s.y - 14, "+1 Vis", "#86efac"); }
      }
    } else { s.organic = false; s.atrophia = false; }
    if (s.tag !== "SUPPORT") dirs.forEach((d) => { const n = structAtCR(s.c + d[0], s.r + d[1]); if (n && n.tag === "SUPPORT") s.boost = 1.25; });
  });
}

/* ---------------------------------------------------------------- playing a card */
function playCard(p, idx, tx, ty) {
  const card = p.hand[idx];
  if (!card) return false;
  const def = CARDS[card.id];
  const cost = cardCost(p, def);
  if (game.vis < cost) { addText(p.x, p.y, "Vis insuffisante", "#fca5a5"); sound.sfxDeny(); return false; }
  const tgt = tx == null ? aimPoint(p) : { x: tx, y: ty };
  let ok = false;
  if (def.cat === "TURRIS") {
    const strict = strictPlacing();
    const pad = padTarget(tgt.x, tgt.y, def.id, strict);
    if (!pad) {
      const why = strict ? buildProblem(tileC(tgt.x), Math.floor(tgt.y / TILE), def.id, true) : (game.dissonance[Math.floor(tgt.y / TILE) * COLS + tileC(tgt.x)] > 0 ? "Dissonantia" : "Pas de place libre");
      addText(p.x, p.y, why || "Pas de place libre", "#fca5a5");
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
      placeStruct(p, card, pad.c, pad.r);
      sound.sfxDeploy();
    }
    if (p.id === "guillaumus" && def.cat === "TURRIS" && p.disc <= 0) p.disc = 10;
    ok = true;
    computeOrganic();
  } else if (def.cat === "MILES") {
    if (game.allies.length >= 4) { addText(p.x, p.y, "4 légionnaires au plus", "#fca5a5"); sound.sfxDeny(); return false; }
    const sp = nearestFreeSpot(p.x + p.fx * 30, p.y + p.fy * 30, 11, false);
    game.allies.push({ x: sp.x, y: sp.y, r: 11, hp: Math.round(def.hp * (1 + p.stats.tech * 0.05)), maxHp: Math.round(def.hp * (1 + p.stats.tech * 0.05)), dmg: def.dmg * (1 + 0.2 * (card.forge - 1)) * (1 + p.stats.atk * 0.03), cd: 0, life: 25, anim: 0, flash: 0, fx: 1 });
    burst(sp.x, sp.y, 8, 12, "#6ee7b7", 90);
    sound.sfxDeploy();
    ok = true;
  } else if (def.cat === "STRATAGEMA") {
    ok = castStratagem(p, card, def, tgt);
  } else {
    ok = castHeroica(p, card, def, tgt);
  }
  if (!ok) return false;
  game.vis -= cost;
  if (p.id === "emilius" && def.id === "motus_jetpack") p.jetFree = 10;
  p.hand.splice(idx, 1);
  game.discard.push(card);
  if (game.mode !== "strategy") fillHand(p, HAND_ACTION);
  p.sel = clamp(p.sel, 0, Math.max(0, p.hand.length - 1));
  return true;
}

function castStratagem(p, card, def, tgt) {
  const pw = cardPower(p, card, def);
  if (def.id === "repulsio") {
    const cx = tgt.x, cy = tgt.y;
    burst(cx, cy, 8, 30, "#c084fc", 200);
    game.beams.push({ kind: "ring", x: cx, y: cy, t: 0, life: 0.5, col: "#c084fc" });
    game.enemies.forEach((e) => {
      if (e.dead || dist(e.x, e.y, cx, cy) > 140 + e.r) return;
      hurtEnemy(e, pw, { src: p });
      const k = e.boss ? 90 : 620;
      e.kx += k * 0.95; e.ky += k * (e.y < cy ? -0.35 : 0.3);
    });
    sound.sfxExplosion(false);
    shake(5);
    return true;
  }
  if (def.id === "refectio") {
    healCore(def.dmg);
    game.dissonance = {};
    game.players.forEach((q) => { if (!q.down) { q.hp = Math.min(q.maxHp, q.hp + 20); } });
    reactorCenters().forEach((c) => game.beams.push({ kind: "ring", x: c.x, y: c.y, t: 0, life: 0.7, col: "#7dd3fc" }));
    sound.sfxHeal();
    addText(p.x, p.y, "LUSTRATIO", "#a7f3d0", true);
    return true;
  }
  if (def.id === "surcharge") {
    if (!game.structs.length) { addText(p.x, p.y, "Aucune tourelle", "#fca5a5"); sound.sfxDeny(); return false; }
    game.structs.forEach((s) => {
      if (!s.def.shots) return;
      s.cd = 0;
      const n = s.organic ? 2 : 1;
      for (let i = 0; i < n; i++) queueVolley(s, 1.0);
      burst(s.x, s.y, 20, 10, "#fde68a", 90);
    });
    sound.sfxRiff();
    addText(p.x, p.y, "SURCHARGE", "#fde68a", true);
    return true;
  }
  return false;
}

function castHeroica(p, card, def, tgt) {
  const pw = cardPower(p, card, def);
  if (def.id === "motus_jetpack") {
    const sp = nearestFreeSpot(tgt.x, tgt.y, p.r, true);
    burst(p.x, p.y, 8, 16, "#fbbf24", 100);
    p.x = clamp(sp.x, 20, WORLD_W - 20); p.y = clamp(sp.y, 20, WORLD_H - 20);
    p.invul = Math.max(p.invul, 0.5);
    burst(p.x, p.y, 4, 24, "#fb923c", 160);
    game.beams.push({ kind: "ring", x: p.x, y: p.y, t: 0, life: 0.4, col: "#fbbf24" });
    game.enemies.forEach((e) => { if (!e.dead && dist(e.x, e.y, p.x, p.y) < 95 + e.r) hurtEnemy(e, pw, { src: p }); });
    sound.sfxJet();
    shake(4);
    return true;
  }
  if (def.id === "salve_laser") {
    let dx = tgt.x - p.x, dy = tgt.y - p.y;
    if (game.mode !== "strategy") { dx = p.fx; dy = p.fy; }
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    p.fx = dx; p.fy = dy;
    const x2 = p.x + dx * 760, y2 = p.y + dy * 760;
    game.beams.push({ kind: "beam", x: p.x, y: p.y, x2: x2, y2: y2, t: 0, life: 0.35, col: "#fde68a" });
    game.enemies.forEach((e) => {
      if (e.dead) return;
      const t = clamp(((e.x - p.x) * dx + (e.y - p.y) * dy), 0, 760);
      const qx = p.x + dx * t, qy = p.y + dy * t;
      if (dist(e.x, e.y, qx, qy) < 28 + e.r) hurtEnemy(e, pw, { src: p, ap: true, crit: true });
    });
    addFuror(15);
    sound.sfxLaser(true);
    sound.sfxRiff();
    shake(5);
    return true;
  }
  return false;
}

/* ---------------------------------------------------------------- rampage and items */
function tryFuror(p) {
  if (p.down || p.rampage > 0) return false;
  const th = playerHas(p, "RAMPAGE_DISCOUNT") ? 80 : 100;
  if (game.furor < th) { addText(p.x, p.y, "Furor " + Math.floor(game.furor) + "/" + th, "#fcd34d"); sound.sfxDeny(); return false; }
  game.furor = 0;
  p.rampage = 8;
  p.invul = Math.max(p.invul, 0.4);
  sound.sfxRampage();
  addText(p.x, p.y, "RAMPAGE !!!", "#fde047", true);
  burst(p.x, p.y, 10, 40, "#fde047", 220);
  game.beams.push({ kind: "ring", x: p.x, y: p.y, t: 0, life: 0.6, col: "#fde047" });
  shake(7);
  if (game.locus.id === "arx_maxima") {
    game.enemies.forEach((e) => { if (!e.dead && !e.boss) e.stun = 3; });
    sound.sfxRiff();
    addText(cam.x, cam.y - 100, "RIFF CÉLESTE : sbires étourdis", "#fde68a", true);
  }
  return true;
}

function ownedConsumables() { return CONSUMABLES.filter((c) => (saveData.cons[c.id] || 0) > 0).slice(0, 3); }

function useConsumable(p, slot) {
  const list = ownedConsumables();
  const it = slot < 0 ? list[0] : list[slot - 1];
  if (!it) { addText(p.x, p.y, "Rien à utiliser", "#fca5a5"); return false; }
  let ok = true;
  if (it.id === "amphore_huile") { healCore(Math.round(game.coreMax * 0.3)); sound.sfxHeal(); }
  else if (it.id === "cartouche_ether") { addVis(3); sound.sfxVis(); addText(p.x, p.y, "+3 Vis", "#86efac"); }
  else if (it.id === "fiole_furor") { addFuror(50); sound.sfxVis(); addText(p.x, p.y, "+50 Furor", "#fde047"); }
  else if (it.id === "bombe_meduse") { game.enemies.forEach((e) => { if (e.dead) return; if (e.boss) e.slow = 5; else e.frozen = 4; }); sound.sfxFreeze(); addText(cam.x, cam.y - 90, "PÉTRIFIÉS", "#cbd5e1", true); }
  else if (it.id === "plume_phoenix") {
    const d = game.players.find((q) => q.down);
    if (!d) { addText(p.x, p.y, "Personne à relever", "#fca5a5"); sound.sfxDeny(); return false; }
    respawnPlayer(d, 1);
  }
  if (ok) { saveData.cons[it.id] = (saveData.cons[it.id] || 1) - 1; persistSave(); }
  return ok;
}
