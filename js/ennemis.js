"use strict";

/* =========================================================================
   ENGINE 2/2: players in action, turrets, allies, enemies, bosses, waves, battle flow
   ========================================================================= */
const ENEMY_FALL = 50;      // damage of the lava pit
const WALK_BOOST = 1.25;    // the arenas are twice as long as they were: the walkers run a little faster
const BURN_TIME = 2.2;      // seconds a burning enemy keeps taking fire damage

function liveEnemies() { return game.enemies.filter((e) => !e.dead); }
function liveMinions() { return game.enemies.filter((e) => !e.dead && !e.boss); }
function livePlayers() { return game.players.filter((p) => !p.down); }
function reactorCenters() { return REACTORS.map((rc) => centerOf(rc.c, rc.r)); }

/* ---------------------------------------------------------------- enemies */
function spawnEnemy(type, x, y) {
  const d = ENEMIES[type], sc = game.locus.scale, mul = diffMul();
  const f = 1.4 * (1 + (sc - 1) * 0.9) * (1 + Math.max(0, game.waveIdx) * (game.endless ? 0.16 : 0.12));
  const hp = d.hp * f * mul.hp;
  const e = {
    type: type, boss: false, x: x, y: y, r: d.r, hp: hp, maxHp: hp, spd: d.spd * (1 + (sc - 1) * 0.1) * WALK_BOOST, dmg: d.dmg * 1.25 * (0.85 + 0.15 * sc) * mul.dmg,
    def: d, cd: rand(0, 0.5), kx: 0, ky: 0, flash: 0, anim: rand(0, 6), stun: 0, frozen: 0, slow: 0, lavaT: 0, side: Math.random() < 0.5 ? 1 : -1,
    dead: false, armor: d.armor || 0, tgtT: 0, tgt: null, deadT: 0, blockT: 0, fx: -1
  };
  game.enemies.push(e);
  return e;
}

function spawnBoss(bid, x, y, hp) {
  const d = BOSSES[bid];
  const e = {
    type: "boss", bid: bid, boss: true, x: x, y: y, r: d.r, hp: hp, maxHp: hp, spd: d.spd, dmg: 20, def: d, cd: 0, kx: 0, ky: 0, flash: 0, anim: 0, stun: 0, frozen: 0, slow: 0,
    lavaT: 0, dead: false, armor: d.armor, moveT: 3.2, mi: 0, plan: null, ty: y, tyT: 0, phase: 0, deadT: 0, side: 1, fx: -1, name: d.name, baseX: x, intro: 1.6
  };
  game.enemies.push(e);
  planMove(e);
  return e;
}

function pickType(mix) {
  const keys = Object.keys(mix);
  let r = Math.random() * keys.reduce((a, k) => a + mix[k], 0);
  for (const k of keys) { r -= mix[k]; if (r <= 0) return k; }
  return keys[0];
}

function hurtEnemy(e, d, o) {
  o = o || {};
  if (e.dead) return 0;
  let dmg = d;
  if (e.armor && !o.ap) dmg *= (1 - e.armor);
  e.hp -= dmg;
  e.flash = 0.1;
  if (!o.quiet && game.texts.length < 40) addText(e.x + rand(-6, 6), e.y - e.r, Math.round(dmg), o.crit ? "#fde047" : "#ffffff");
  if (o.src && o.src.perks && o.src.perks.has("LIFESTEAL_CORE")) { game.lifesteal = (game.lifesteal || 0) + dmg * 0.25; if (game.lifesteal >= 1) { healCore(Math.floor(game.lifesteal)); game.lifesteal -= Math.floor(game.lifesteal); } }
  if (e.hp <= 0) killEnemy(e);
  return dmg;
}

function dropLoot(e) {
  const crit = game.players.length ? game.players.reduce((a, p) => a + p.stats.crit, 0) / game.players.length : 10;
  const greed = game.players.some((p) => playerHas(p, "GOLD_GREED")) ? 1.25 : 1;
  const luck = 1 + crit * 0.01;
  const gold = Math.round(rand(2, 5) * (1 + (game.locus.scale - 1) * 0.6) * greed);
  if (Math.random() < e.def.coin * luck * (game.locus.id === "cloaca" ? 1.3 : 1)) game.pickups.push({ kind: "gold", x: e.x, y: e.y, v: gold, t: 0, life: 14, vx: rand(-30, 30) });
  if (Math.random() < 0.3 * luck) game.pickups.push({ kind: "vis", x: e.x + rand(-10, 10), y: e.y + rand(-8, 8), v: 1, t: 0, life: 12, vx: rand(-30, 30) });
  if (Math.random() < 0.04) game.pickups.push({ kind: "heart", x: e.x, y: e.y, v: 25, t: 0, life: 12, vx: 0 });
}

function killEnemy(e) {
  if (e.dead) return;
  e.dead = true;
  e.hp = 0;
  e.deadT = e.boss ? 1.6 : 0.35;
  game.kills++;
  game.xpGain += e.boss ? 60 : e.def.xp;
  addFuror(e.boss ? 20 : 3);
  if (window.Salle) window.Salle.add("kills");
  burst(e.x, e.y, 10, e.boss ? 60 : 10, e.def.col || "#ef4444", e.boss ? 260 : 110);
  sound.sfxEnemyDie(e.boss);
  if (e.boss) {
    if (game.enemies.filter((b) => b.boss && !b.dead).length === 0) game.bossDead = true;
    shake(10);
    addText(e.x, e.y - 60, e.name + " TERRASSÉ", "#fde047", true);
    game.beams.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.9, col: "#fde68a" });
    for (let i = 0; i < 8; i++) game.pickups.push({ kind: "gold", x: e.x + rand(-50, 50), y: e.y + rand(-40, 40), v: Math.round(rand(6, 12)), t: 0, life: 20, vx: rand(-40, 40) });
    game.enemies.forEach((m) => { if (!m.dead && !m.boss) { m.dead = true; m.deadT = 0.3; burst(m.x, m.y, 8, 8, "#ef4444", 100); } });
  } else dropLoot(e);
}

function enemyTarget(e) {
  const rc = reactorCenters();
  let best = null, bd = 1e9;
  const consider = (o, kind, r) => { const d = dist(e.x, e.y, o.x, o.y); if (d < bd) { bd = d; best = { x: o.x, y: o.y, r: r, ref: o, kind: kind }; } };
  if (e.def.ranged) {
    game.structs.forEach((s) => consider(s, "struct", 30));
    livePlayers().forEach((p) => consider(p, "hero", p.r));
    game.allies.forEach((a) => consider(a, "ally", a.r));
    rc.forEach((c) => consider(c, "core", 38));
    return best;
  }
  livePlayers().forEach((p) => { if (dist(e.x, e.y, p.x, p.y) < 120) consider(p, "hero", p.r); });
  game.allies.forEach((a) => { if (dist(e.x, e.y, a.x, a.y) < 110) consider(a, "ally", a.r); });
  if (best) return best;
  rc.forEach((c) => consider(c, "core", 38));
  return best;
}

function steer(e, tx, ty, speed, dt) {
  const base = Math.atan2(ty - e.y, tx - e.x);
  const offs = e.side > 0 ? [0, 0.55, -0.55, 1.1, -1.1, 1.7, -1.7] : [0, -0.55, 0.55, -1.1, 1.1, -1.7, 1.7];
  const inside = bodyBlocked(e.x, e.y, e.r, true);
  let hit = null;
  for (let i = 0; i < offs.length; i++) {
    const a = base + offs[i];
    const dx = Math.cos(a) * speed * dt, dy = Math.sin(a) * speed * dt;
    const nb = inside ? null : bodyBlocked(e.x + dx, e.y + dy, e.r, false);
    if (!nb) {
      e.x += dx; e.y += dy;
      if (i > 0) e.side = offs[i] > 0 ? 1 : -1;
      e.fx = Math.cos(a) >= 0 ? 1 : -1;
      return { moved: true, hit: hit };
    }
    if (i === 0 && nb.s) hit = nb.s;
  }
  return { moved: false, hit: hit };
}

function updateEnemy(e, dt) {
  e.anim += dt;
  if (e.flash > 0) e.flash -= dt;
  if (e.dead) { e.deadT -= dt; return; }
  e.cd -= dt;
  if (e.lavaT > 0) e.lavaT -= dt;
  // knockback (velocity in px per second, damped); a pushed enemy may be thrown into the lava
  if (e.kx || e.ky) {
    const lava = Math.hypot(e.kx, e.ky) > 40;
    moveBody(e, e.kx * dt, e.ky * dt, lava);
    const damp = Math.max(0, 1 - 3.6 * dt);
    e.kx *= damp; e.ky *= damp;
    if (Math.abs(e.kx) < 4 && Math.abs(e.ky) < 4) { e.kx = 0; e.ky = 0; }
  }
  e.y = clamp(e.y, 12, WORLD_H - 12);
  if (e.burnT > 0) {
    e.burnT -= dt; e.burnTick = (e.burnTick || 0) - dt;
    if (e.burnTick <= 0) {
      e.burnTick = 0.25;
      hurtEnemy(e, e.burnDps * 0.25, { ap: true, quiet: true });
      if (!e.dead) burst(e.x, e.y - e.r * 0.5, 1, 6, Math.random() < 0.5 ? "#fb923c" : "#fde047", 50);
      e.burnShow = (e.burnShow || 0) + e.burnDps * 0.25;
      if (e.burnShow >= 6 && game.texts.length < 40) { addText(e.x, e.y - e.r, Math.round(e.burnShow), "#fb923c"); e.burnShow = 0; }
    }
  }
  if (!e.boss && tileAtXY(e.x, e.y) === 3 && e.lavaT <= 0) {
    e.lavaT = 1.4;
    hurtEnemy(e, ENEMY_FALL, { ap: true });
    burst(e.x, e.y, 6, 12, "#fb923c", 110);
    sound.sfxLava();
    addText(e.x, e.y - 14, "LAVE", "#fb923c");
  }
  if (e.stun > 0) { e.stun -= dt; return; }
  if (e.frozen > 0) { e.frozen -= dt; return; }
  if (e.slow > 0) e.slow -= dt;
  if (e.boss) { updateBoss(e, dt); return; }
  const sp = e.spd * (e.slow > 0 ? 0.5 : 1) * (tileAtXY(e.x, e.y) === 5 ? 0.6 : 1);
  e.tgtT -= dt;
  if (!e.tgt || e.tgtT <= 0) { e.tgt = enemyTarget(e); e.tgtT = 0.4; }
  const t = e.tgt;
  if (!t) return;
  if (t.ref && t.kind !== "core") { t.x = t.ref.x; t.y = t.ref.y; if (t.ref.down || t.ref.hp <= 0 && t.kind !== "struct") { e.tgtT = 0; } }
  const d = dist(e.x, e.y, t.x, t.y);
  if (e.def.ranged) {
    if (d > e.def.range * 0.92) steer(e, t.x, t.y, sp, dt);
    else if (d < e.def.range * 0.5) steer(e, e.x + (e.x - t.x), e.y + (e.y - t.y), sp * 0.6, dt);
    e.fx = t.x < e.x ? -1 : 1;
    if (e.cd <= 0 && d < e.def.range + 40) {
      e.cd = e.def.rate;
      const a = Math.atan2(t.y - e.y, t.x - e.x);
      game.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, dmg: e.dmg, r: 7, life: 3, col: "#fb7185", big: false });
      sound.sfxFireball();
    }
    return;
  }
  const reach = e.r + t.r + 8;
  if (d > reach) {
    const res = steer(e, t.x, t.y, sp, dt);
    if (!res.moved || (res.hit && !e.def.bypass)) e.blockT += dt; else e.blockT = Math.max(0, e.blockT - dt);
    if (res.hit && (e.def.smash || (e.blockT > 0.7 && !e.def.bypass) || e.blockT > 2.2)) {
      if (e.cd <= 0 && dist(e.x, e.y, res.hit.x, res.hit.y) < e.r + 52) { e.cd = 0.85; hurtStruct(res.hit, e.dmg * (e.def.smash ? 1.6 : 1)); burst(res.hit.x, res.hit.y, 14, 4, "#cbd5e1", 60); }
    }
  } else if (e.cd <= 0) {
    e.cd = 0.9;
    if (t.kind === "core") damageCore(e.dmg * 0.5, t.x + 20, t.y);
    else if (t.kind === "hero") hurtPlayer(t.ref, e.dmg);
    else if (t.kind === "ally") { t.ref.hp -= e.dmg; t.ref.flash = 0.12; }
    else if (t.kind === "struct") hurtStruct(t.ref, e.dmg);
  }
}

/* ---------------------------------------------------------------- bosses */
function bossPhase(e) { const f = e.hp / e.maxHp; return f > 0.66 ? 0 : f > 0.33 ? 1 : 2; }

function planMove(e) {
  const def = e.def;
  const move = def.moves[e.mi++ % def.moves.length];
  const specs = [];
  const ph = e.phase;
  if (move === "rain") {
    const n = 4 + ph + (game.numPlayers > 1 ? 1 : 0);
    const alive = livePlayers();
    for (let i = 0; i < n; i++) {
      let x, y;
      if (i === 0 && alive.length) { const p = alive[Math.floor(Math.random() * alive.length)]; x = p.x + rand(-60, 60); y = p.y + rand(-50, 50); }
      else if (i === 1 && game.structs.length) { const s = game.structs[Math.floor(Math.random() * game.structs.length)]; x = s.x + rand(-30, 30); y = s.y + rand(-30, 30); }
      else if (i === 2) { const rc = reactorCenters()[Math.floor(Math.random() * 2)]; x = rc.x + rand(40, 110); y = rc.y + rand(-60, 60); }
      else { const c0 = alive.length ? alive[Math.floor(Math.random() * alive.length)] : { x: WORLD_W / 2, y: WORLD_H / 2 }; x = c0.x + rand(-380, 380); y = c0.y + rand(-260, 260); }
      specs.push({ type: "circle", x: clamp(x, 120, WORLD_W - 40), y: clamp(y, 40, WORLD_H - 40), r: 62, dmg: 30 * game.locus.scale * 0.8 + 10 });
    }
  } else if (move === "sweep") {
    const al = livePlayers(), pk = al.length ? al[Math.floor(Math.random() * al.length)] : null;
    const r = clamp((pk ? Math.floor(pk.y / TILE) : 1 + Math.floor(Math.random() * (ROWS - 2))) + Math.floor(Math.random() * 3) - 1, 0, ROWS - 2);
    specs.push({ type: "band", y0: r * TILE, y1: (r + 2) * TILE, dmg: 40 + 6 * game.locusIdx });
  } else if (move === "rift") {
    const al = livePlayers(), pk = al.length ? al[Math.floor(Math.random() * al.length)] : null;
    const c = clamp((pk ? tileC(pk.x) : Math.floor(COLS / 2)) + Math.floor(Math.random() * 5) - 2, 2, COLS - 2);
    specs.push({ type: "col", c: c, dmg: 24 + 4 * game.locusIdx });
  }
  e.plan = { move: move, specs: specs };
}

const MOVE_LABEL = { rain: "PLUVIA IGNIS", sweep: "CHARGE D'ÉCRASEMENT", rift: "FAILLE DE DISSONANCE", ring: "SALVE RADIALE", aimed: "TIRS VISÉS", summon: "INVOCATION", scramble: "BROUILLAGE" };

function bossAct(e) {
  const plan = e.plan;
  const def = e.def;
  const tele = def.tele * (e.phase === 2 ? 0.85 : 1);
  sound.sfxTelegraph();
  const mul = diffMul();
  if (plan.specs.length) {
    plan.specs.forEach((s) => game.zones.push(Object.assign({}, s, { t: tele, tele: tele, fired: false, sweepX: null, hit: [], dmg: s.dmg * mul.dmg })));
  } else if (plan.move === "ring") {
    const n = 12 + 4 * e.phase, off = Math.random() * 6;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2;
      game.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, dmg: 13 * mul.dmg, r: 7, life: 5, col: "#fb7185", big: false });
    }
    sound.sfxFireball();
  } else if (plan.move === "aimed") {
    const alive = livePlayers();
    const n = 3 + e.phase;
    for (let i = 0; i < n; i++) {
      const tg = alive.length ? alive[i % alive.length] : { x: 60, y: WORLD_H / 2 };
      const a = Math.atan2(tg.y - e.y, tg.x - e.x) + (i - (n - 1) / 2) * 0.16;
      game.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 215, vy: Math.sin(a) * 215, dmg: 16 * mul.dmg, r: 9, life: 5, col: "#f97316", big: true });
    }
    sound.sfxFireball();
  } else if (plan.move === "summon") {
    const n = 3 + e.phase;
    const typ = e.bid === "leviathan" ? "parasite" : e.bid === "imperator" ? (Math.random() < 0.5 ? "molosse" : "inquisitor") : "molosse";
    for (let i = 0; i < n; i++) spawnEnemy(typ === "inquisitor" && i > 1 ? "molosse" : typ, e.x - 40 + rand(-30, 30), clamp(e.y + rand(-80, 80), 40, WORLD_H - 40));
    burst(e.x, e.y, 20, 20, "#ef4444", 120);
    sound.sfxRoar();
    addText(e.x, e.y - e.r - 20, "INVOCATION", "#fca5a5", true);
  } else if (plan.move === "scramble") {
    game.scramble = 10;
    sound.sfxScramble();
    addText(cam.x, cam.y - 110, "BROUILLAGE : COÛTS INVERSÉS", "#e9d5ff", true);
  }
  e.moveT = def.gap * (e.phase === 2 ? 0.65 : e.phase === 1 ? 0.82 : 1) * (game.mode === "strategy" ? 1.7 : 1) + (plan.specs.length ? tele : 0);
  planMove(e);
}

function updateBoss(e, dt) {
  const ph = bossPhase(e);
  if (ph > e.phase) {
    e.phase = ph;
    sound.sfxRoar();
    shake(8);
    addText(e.x, e.y - e.r - 24, "PHASE " + ["I", "II", "III"][ph], "#fde68a", true);
    burst(e.x, e.y, 16, 30, "#fde047", 200);
  }
  if (e.intro > 0) { e.intro -= dt; return; }
  e.tyT -= dt;
  if (e.tyT <= 0) {
    e.tyT = rand(3, 5);
    const H = WORLD_H;
    if (e.bid === "crux") e.ty = rand(H * 0.16, H * 0.45);
    else if (e.bid === "hillardum") e.ty = rand(H * 0.55, H * 0.84);
    else e.ty = rand(H * 0.2, H * 0.8);
    // the boss walks toward the heroes, but stays well east of them
    const al = livePlayers();
    const mx = al.length ? al.reduce((a, p) => a + p.x, 0) / al.length : WORLD_W / 2;
    e.tx = clamp(mx + 430, WORLD_W * 0.45, e.baseX);
  }
  const sp = e.spd * (e.slow > 0 ? 0.5 : 1);
  const dy = e.ty - e.y;
  if (Math.abs(dy) > 3) e.y += Math.sign(dy) * Math.min(Math.abs(dy), sp * dt);
  if (e.tx != null && Math.abs(e.tx - e.x) > 4) e.x += Math.sign(e.tx - e.x) * Math.min(Math.abs(e.tx - e.x), sp * 0.8 * dt);
  e.moveT -= dt * (e.slow > 0 ? 0.6 : 1);
  if (e.moveT <= 0) bossAct(e);
}

function applyZoneHit(z) {
  const rc = reactorCenters();
  if (z.type === "circle") {
    livePlayers().forEach((p) => { if (dist(p.x, p.y, z.x, z.y) < z.r + p.r) hurtPlayer(p, z.dmg); });
    game.allies.forEach((a) => { if (dist(a.x, a.y, z.x, z.y) < z.r + a.r) { a.hp -= z.dmg; a.flash = 0.12; } });
    game.structs.slice().forEach((s) => { if (dist(s.x, s.y, z.x, z.y) < z.r + 20) hurtStruct(s, z.dmg * 1.8); });
    rc.forEach((c) => { if (dist(c.x, c.y, z.x, z.y) < z.r + 36) damageCore(12, c.x + 20, c.y); });
    markDissonance(Math.floor(z.y / TILE), tileC(z.x));
    burst(z.x, z.y, 6, 26, "#fb923c", 170);
    game.beams.push({ kind: "ring", x: z.x, y: z.y, t: 0, life: 0.35, col: "#fb923c" });
    sound.sfxExplosion(false);
    shake(4);
  } else if (z.type === "col") {
    const x0 = z.c * TILE;
    livePlayers().forEach((p) => { if (p.x > x0 && p.x < x0 + TILE) hurtPlayer(p, z.dmg); });
    for (let r = 0; r < ROWS; r++) { markDissonance(r, z.c); }
    burst(x0 + 40, WORLD_H / 2, 6, 30, "#c084fc", 150);
    sound.sfxExplosion(false);
    shake(4);
  }
}

function markDissonance(r, c) {
  if (!isBuildable(c, r)) return;
  game.dissonance[r * COLS + c] = 14;
}

function updateZones(dt) {
  for (let i = game.zones.length - 1; i >= 0; i--) {
    const z = game.zones[i];
    if (!z.fired) {
      z.t -= dt;
      if (z.t <= 0) {
        z.fired = true;
        if (z.type === "band") { z.sweepX = WORLD_W + 40; z.speed = Math.max(600, WORLD_W / 1.7); sound.sfxRoar(); shake(6); }
        else { applyZoneHit(z); game.zones.splice(i, 1); }
      }
    } else if (z.type === "band") {
      z.sweepX -= (z.speed || 600) * dt;
      const x = z.sweepX;
      livePlayers().forEach((p) => { if (z.hit.indexOf(p) < 0 && p.y > z.y0 - 10 && p.y < z.y1 + 10 && Math.abs(p.x - x) < 30) { z.hit.push(p); hurtPlayer(p, z.dmg); } });
      game.structs.slice().forEach((s) => { if (z.hit.indexOf(s) < 0 && s.y > z.y0 && s.y < z.y1 && Math.abs(s.x - x) < 40) { z.hit.push(s); hurtStruct(s, z.dmg * 2.2); burst(s.x, s.y, 14, 12, "#fb923c", 120); } });
      game.allies.forEach((a) => { if (z.hit.indexOf(a) < 0 && a.y > z.y0 && a.y < z.y1 && Math.abs(a.x - x) < 40) { z.hit.push(a); a.hp -= z.dmg; } });
      if (x < 90 && z.hit.indexOf("core") < 0) { z.hit.push("core"); damageCore(22, 60, (z.y0 + z.y1) / 2); }
      if (Math.random() < 0.7) burst(x, rand(z.y0, z.y1), 6, 1, "#fb923c", 60, 0.8);
      if (x < -40) game.zones.splice(i, 1);
    }
  }
  Object.keys(game.dissonance).forEach((k) => { game.dissonance[k] -= dt; if (game.dissonance[k] <= 0) delete game.dissonance[k]; });
}

/* ---------------------------------------------------------------- players in action */
function pickAim(p, inp) {
  if (inp.hasAim) { const l = Math.hypot(inp.ax, inp.ay) || 1; return { dx: inp.ax / l, dy: inp.ay / l, e: null }; }
  if (!saveData.opts.autoAim) {
    // manual aim: the mouse (player 1) while it has moved lately, otherwise the direction of the last move
    if (p.idx === 0 && performance.now() - mouseAim.t < 5000) {
      const d = dist(p.x, p.y, mouseAim.wx, mouseAim.wy) || 1;
      return { dx: (mouseAim.wx - p.x) / d, dy: (mouseAim.wy - p.y) / d, e: null };
    }
    return null;
  }
  let best = null, bs = 1e9;
  const mvx = inp.mx, mvy = inp.my;
  game.enemies.forEach((e) => {
    if (e.dead || e.x > WORLD_W + 20) return;
    const d = dist(p.x, p.y, e.x, e.y);
    if (d > 470) return;
    let sc = d - (e.boss ? 40 : 0);
    if (mvx || mvy) { const l = Math.hypot(mvx, mvy); sc -= ((e.x - p.x) * mvx / l + (e.y - p.y) * mvy / l) / (d || 1) * 60; }
    if (sc < bs) { bs = sc; best = e; }
  });
  if (!best) return null;
  const d = dist(p.x, p.y, best.x, best.y) || 1;
  return { dx: (best.x - p.x) / d, dy: (best.y - p.y) / d, e: best };
}

function shootHero(p, dx, dy) {
  const w = p.weapon;
  const ramp = p.rampage > 0;
  const crit = p.stats.crit / 100;
  const n = ramp && playerHas(p, "JET_STEP") ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const sp = k === 0 ? 0 : 0.14;
    const a = Math.atan2(dy, dx) + (n === 2 ? (k === 0 ? -0.07 : 0.07) : 0) + rand(-0.025, 0.025);
    const isCrit = Math.random() < crit;
    const dmg = p.stats.atk * w.mul * (isCrit ? 1.75 : 1) * (ramp ? 1.25 : 1);
    game.bullets.push({
      x: p.x + Math.cos(a) * 16, y: p.y + Math.sin(a) * 16 - 0, vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed, dmg: dmg, r: 5, life: 0.85, from: "hero", owner: p,
      pierce: w.pierce, ap: w.ap, crit: isCrit, knock: p.id === "marius" ? 130 : 0, hit: [], col: p.hero.acc, splash: 0
    });
  }
  sound.sfxLaser(w === WEAPONS.bow);
  p.flash2 = 0.06;
}

function playerBurstOrFire(p, dx, dy) {
  const w = p.weapon;
  p.cd = w.rate / (1 + p.stats.spd / 70) * (p.rampage > 0 ? 0.5 : 1);
  if (w.n > 1) { p.burst = w.n - 1; p.burstT = w.spacing; p.burstDx = dx; p.burstDy = dy; }
  shootHero(p, dx, dy);
}

function updatePlayer(p, inp, dt) {
  p.anim += dt;
  ["cd", "dashCd", "invul", "flash", "disc", "jetFree", "rampage", "lavaT", "acidT"].forEach((k) => { if (p[k] > 0) p[k] = Math.max(0, p[k] - dt); });
  if (p.rampage > 0 && p.rampage - dt <= 0) addText(p.x, p.y, "Furor retombé", "#fde68a");
  if (p.down) {
    p.respawn -= dt;
    const mate = game.players.find((q) => q !== p && !q.down && dist(q.x, q.y, p.x, p.y) < 50);
    if (mate) { p.reviveT += dt; if (p.reviveT >= 1.8) respawnPlayer(p, 0.5); } else p.reviveT = Math.max(0, p.reviveT - dt);
    if (p.respawn <= 0 && game.reinforce > 0 && p.down) { game.reinforce--; respawnPlayer(p, 0.6); }
    return;
  }
  if (game.mode === "bastion") bastionPlayerInput(p, inp);
  else {
    if (inp.cycleP && p.hand.length) { p.sel = (p.sel + 1) % p.hand.length; sound.sfxCardSelect(); }
    if (inp.cycleBP && p.hand.length) { p.sel = (p.sel - 1 + p.hand.length) % p.hand.length; sound.sfxCardSelect(); }
    if (inp.cardP) playCard(p, p.sel);
  }
  if (inp.furorP) tryFuror(p);
  if (inp.item) useConsumable(p, inp.item);
  let mx = inp.mx, my = inp.my;
  const ml = Math.hypot(mx, my);
  if (ml > 0) { mx /= ml; my /= ml; }
  p.moving = ml > 0;
  const aim = pickAim(p, inp);
  if (aim) { p.fx = aim.dx; p.fy = aim.dy; } else if (ml > 0) { p.fx = mx; p.fy = my; }
  // dash
  if (inp.dashP && p.dashCd <= 0 && p.dash <= 0) {
    const dx = ml > 0 ? mx : p.fx, dy = ml > 0 ? my : p.fy;
    p.dash = 0.17; p.dvx = dx; p.dvy = dy;
    p.dashCd = (p.id === "emilius" ? 0.7 : 1.05) / (1 + p.stats.spd / 100);
    p.invul = Math.max(p.invul, 0.28);
    sound.sfxDash();
    burst(p.x, p.y, 4, 8, "#e2e8f0", 70);
  }
  const lavaOk = p.dash > 0 && playerHas(p, "JET_STEP");
  if (p.dash > 0) {
    p.dash -= dt;
    moveBody(p, p.dvx * 430 * dt, p.dvy * 430 * dt, lavaOk);
  } else {
    let sp = (128 + p.stats.spd * 2.4) * (p.rampage > 0 ? 1.25 : 1);
    if (tileAtXY(p.x, p.y) === 5) sp *= 0.6;
    moveBody(p, mx * sp * dt, my * sp * dt, false);
  }
  p.x = clamp(p.x, 14, WORLD_W - 14); p.y = clamp(p.y, 14, WORLD_H - 14);
  tetherHeroes(p);
  // terrain damage
  const t = tileAtXY(p.x, p.y);
  if ((t === 3 || t === 5) && !playerHas(p, "LAVA_IMMUNE") && p.dash <= 0) {
    if (p.lavaT <= 0) { p.lavaT = 0.5; hurtPlayer(p, t === 3 ? 12 : 4, "lava"); }
  }
  // fire
  if (p.burst > 0) { p.burstT -= dt; if (p.burstT <= 0) { p.burst--; p.burstT = p.weapon.spacing; shootHero(p, p.burstDx, p.burstDy); } }
  if (inp.fire && p.cd <= 0 && p.dash <= 0) playerBurstOrFire(p, p.fx, p.fy);
}

/* ---------------------------------------------------------------- structures, allies, bullets */
function queueVolley(s, mul) {
  const n = s.def.shots + (s.rank >= 2 && s.perkMulti ? 1 : 0);
  for (let i = 0; i < n; i++) s.shotQ.push(mul);
  if (s.gold) s.shotQ.push(mul * 0.6);
}

function turretTarget(s) {
  let best = null, bd = s.range;
  game.enemies.forEach((e) => {
    if (e.dead || e.x > WORLD_W + 10) return;
    const d = dist(s.x, s.y, e.x, e.y) - e.r;
    if (d < bd) { bd = d; best = e; }
  });
  return best;
}

function fireTurret(s, mul) {
  const t = s.tgt && !s.tgt.dead ? s.tgt : turretTarget(s);
  if (!t) return;
  const a = Math.atan2(t.y - s.y, t.x - s.x) + rand(-0.03, 0.03);
  s.ang = a;
  const big = s.def.splash;
  const dmg = s.dmg * mul * (s.atrophia ? 0.85 : 1) * (s.organic ? 1.3 : 1);
  game.bullets.push({
    x: s.x + Math.cos(a) * 22, y: s.y + Math.sin(a) * 22, vx: Math.cos(a) * 470, vy: Math.sin(a) * 470, dmg: dmg, r: big ? 8 : 5, life: s.range / 470 + 0.25, from: "turret", owner: s,
    pierce: 0, ap: !!big, crit: false, knock: 0, hit: [], col: big ? "#fb923c" : s.tag === "SUPPORT" ? "#86efac" : "#38bdf8", splash: big ? s.def.splash : 0
  });
  s.flash = 0.06;
  sound.sfxTurret(!!big);
}

// The flamethrower: a cone of fire in front of the tower, ticking ten times a second, and a burn on everything it touches
const FLAME_HALF = 0.5;     // half angle of the cone, in radians
function flameHits(s) {
  const out = [];
  game.enemies.forEach((e) => {
    if (e.dead || e.x > WORLD_W + 10) return;
    const dx = e.x - s.x, dy = e.y - s.y, d = Math.hypot(dx, dy);
    if (d > s.range + e.r) return;
    if (d > e.r + 8) {
      let da = Math.atan2(dy, dx) - s.ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > FLAME_HALF + Math.atan2(e.r, d)) return;
    }
    out.push(e);
  });
  return out;
}

function updateFlame(s, dt) {
  s.scanT -= dt;
  if (s.scanT <= 0) { s.scanT = 0.12; s.tgt = turretTarget(s); }
  if (s.tgt && s.tgt.dead) s.tgt = null;
  const wasOn = s.fireOn;
  s.fireOn = !!s.tgt && !game.won;
  if (!s.fireOn) { s.tickT = 0; return; }
  const want = Math.atan2(s.tgt.y - s.y, s.tgt.x - s.x);
  let da = want - s.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
  s.ang += da * Math.min(1, dt * 10);
  if (!wasOn) s.tickT = 0;
  s.tickT -= dt * s.boost;
  if (s.tickT <= 0) {
    s.tickT = 0.1;
    const dmg = s.dmg * 0.1 * (s.atrophia ? 0.85 : 1) * (s.organic ? 1.3 : 1);
    flameHits(s).forEach((e) => {
      hurtEnemy(e, dmg, { quiet: true });
      e.burnT = BURN_TIME; e.burnDps = Math.max(e.burnDps || 0, s.dmg * 0.3 * (s.organic ? 1.3 : 1));
    });
    for (let i = 0; i < 3; i++) {
      const a = s.ang + rand(-FLAME_HALF * 0.6, FLAME_HALF * 0.6), d = rand(24, s.range);
      game.parts.push({ x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d, z: 16 + rand(0, 14), vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, vz: rand(10, 60), t: 0, life: rand(0.25, 0.5), size: rand(3, 6), col: ["#fde047", "#fb923c", "#ef4444"][Math.floor(Math.random() * 3)] });
    }
    s.flameSnd = (s.flameSnd || 0) - 0.1;
    if (s.flameSnd <= 0) { s.flameSnd = 0.28; sound.sfxFlame(); }
  }
}

function updateStruct(s, dt) {
  s.anim += dt;
  if (s.flash > 0) s.flash -= dt;
  if (s.rise > 0) s.rise -= dt;
  if (s.def.flame) updateFlame(s, dt);
  else if (s.def.shots) {
    s.cd -= dt * s.boost;
    if (s.cd <= 0 && !s.shotQ.length) {
      s.tgt = turretTarget(s);
      if (s.tgt) { queueVolley(s, 1); s.cd = s.rate; }
      else s.cd = 0.2;
    }
    if (s.shotQ.length) {
      s.shotT -= dt;
      if (s.shotT <= 0) { fireTurret(s, s.shotQ.shift()); s.shotT = 0.11; }
    }
  }
  if ((s.organic || (s.tag === "SUPPORT" && s.links && s.links.length)) && game.enemies.some((e) => !e.dead)) {
    s.furT += dt;
    if (s.furT >= 4) { s.furT = 0; addFuror(1); }
  }
}

function updateAlly(a, dt) {
  a.anim += dt; a.cd -= dt; a.life -= dt;
  if (a.flash > 0) a.flash -= dt;
  let best = null, bd = 380;
  game.enemies.forEach((e) => { if (e.dead || e.x > WORLD_W) return; const d = dist(a.x, a.y, e.x, e.y); if (d < bd) { bd = d; best = e; } });
  let tx, ty;
  if (best) { tx = best.x; ty = best.y; }
  else {
    const pk = game.pickups.find((q) => q.kind !== "heart");
    if (pk) { tx = pk.x; ty = pk.y; }
    else { const p = livePlayers()[0]; tx = p ? p.x : 200; ty = p ? p.y : 280; }
  }
  const d = dist(a.x, a.y, tx, ty);
  if (best && d < a.r + best.r + 10) {
    if (a.cd <= 0) { a.cd = CARDS.custos_legionis.rate; hurtEnemy(best, a.dmg, { src: null }); burst(best.x, best.y, 12, 4, "#fde68a", 70); sound.sfxHit(); }
  } else if (d > 20) {
    const sp = 96;
    const dx = (tx - a.x) / d * sp * dt, dy = (ty - a.y) / d * sp * dt;
    if (!moveBody(a, dx, dy, false)) { /* slid */ }
    a.fx = dx >= 0 ? 1 : -1;
  }
}

function updateBullets(dt) {
  for (let i = game.bullets.length - 1; i >= 0; i--) {
    const b = game.bullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    let dead = b.life <= 0 || b.x < -10 || b.x > WORLD_W + 60 || b.y < -10 || b.y > WORLD_H + 10;
    if (!dead) {
      const t = tileAtXY(b.x, b.y);
      if (t === 2 || t === 6) { dead = true; burst(b.x, b.y, 10, 3, "#cbd5e1", 50); }
    }
    if (!dead) {
      for (let j = 0; j < game.enemies.length; j++) {
        const e = game.enemies[j];
        if (e.dead || b.hit.indexOf(e) >= 0 || e.x > WORLD_W + 30) continue;
        if (dist(b.x, b.y, e.x, e.y) < e.r + b.r) {
          b.hit.push(e);
          if (b.splash) {
            game.enemies.forEach((m) => { if (!m.dead && dist(m.x, m.y, b.x, b.y) < b.splash + m.r) hurtEnemy(m, b.dmg * (m === e ? 1 : 0.6), { ap: true, src: b.from === "hero" ? b.owner : null }); });
            burst(b.x, b.y, 8, 18, "#fb923c", 140);
            game.beams.push({ kind: "ring", x: b.x, y: b.y, t: 0, life: 0.25, col: "#fb923c" });
            sound.sfxExplosion(false);
            dead = true;
          } else {
            hurtEnemy(e, b.dmg, { ap: b.ap, crit: b.crit, src: b.from === "hero" ? b.owner : null });
            if (b.crit && b.from === "hero") sound.sfxCrit(); else sound.sfxHit();
            if (b.knock && !e.boss) { const l = Math.hypot(b.vx, b.vy) || 1; e.kx += b.vx / l * b.knock * 3; e.ky += b.vy / l * b.knock * 3; }
            burst(b.x, b.y, 8, 3, b.col, 60);
            if (b.pierce > 0) b.pierce--; else dead = true;
          }
          break;
        }
      }
    }
    if (!dead && b.from === "hero" && saveData.opts.friendly) {
      for (const q of game.players) {
        if (q !== b.owner && !q.down && dist(b.x, b.y, q.x, q.y) < q.r + b.r) { hurtPlayer(q, Math.max(2, b.dmg * 0.4), "ff"); dead = true; break; }
      }
    }
    if (dead) game.bullets.splice(i, 1);
  }
  for (let i = game.ebullets.length - 1; i >= 0; i--) {
    const b = game.ebullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    let dead = b.life <= 0 || b.x < -20 || b.x > WORLD_W + 80 || b.y < -20 || b.y > WORLD_H + 20;
    if (!dead) {
      const t = tileAtXY(b.x, b.y);
      if (t === 6) { dead = true; damageCore(b.dmg * 0.6, b.x + 20, b.y); burst(b.x, b.y, 10, 12, "#7dd3fc", 90); }
      else if (t === 2) { dead = true; burst(b.x, b.y, 8, 4, "#cbd5e1", 50); }
    }
    if (!dead) {
      const s = structAtCR(Math.floor(b.x / TILE), Math.floor(b.y / TILE));
      if (s) { dead = true; hurtStruct(s, b.dmg); burst(b.x, b.y, 10, 6, "#fb923c", 70); }
    }
    if (!dead) {
      for (const p of game.players) {
        if (!p.down && dist(b.x, b.y, p.x, p.y) < p.r + b.r) { hurtPlayer(p, b.dmg); dead = true; break; }
      }
    }
    if (!dead) {
      for (const a of game.allies) { if (dist(b.x, b.y, a.x, a.y) < a.r + b.r) { a.hp -= b.dmg; a.flash = 0.12; dead = true; break; } }
    }
    if (dead) game.ebullets.splice(i, 1);
  }
}

function updatePickups(dt) {
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const k = game.pickups[i];
    k.t += dt; k.life -= dt;
    k.x += (k.vx || 0) * dt; k.vx = (k.vx || 0) * (1 - 3 * dt);
    let taken = false;
    const grabbers = livePlayers().concat(game.allies);
    for (const g of grabbers) {
      const d = dist(g.x, g.y, k.x, k.y);
      if (d < 90 && g.stats) { k.x += (g.x - k.x) * Math.min(1, 5 * dt); k.y += (g.y - k.y) * Math.min(1, 5 * dt); }
      if (d < (g.r || 12) + 12) {
        if (k.kind === "gold") { game.gold += k.v; sound.sfxCoin(); addText(k.x, k.y, "+" + k.v, "#fde68a"); }
        else if (k.kind === "vis") { addVis(1); sound.sfxVis(); addText(k.x, k.y, "+1 Vis", "#86efac"); }
        else if (k.kind === "heart") { if (!g.stats) continue; g.hp = Math.min(g.maxHp, g.hp + k.v); sound.sfxHeal(); addText(k.x, k.y, "+" + k.v + " PV", "#fda4af"); }
        taken = true;
        break;
      }
    }
    if (taken || k.life <= 0) game.pickups.splice(i, 1);
  }
}

function updateFx(dt) {
  for (let i = game.parts.length - 1; i >= 0; i--) {
    const q = game.parts[i];
    q.t += dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 340 * dt;
    if (q.z < 0) { q.z = 0; q.vz *= -0.3; q.vx *= 0.6; q.vy *= 0.6; }
    if (q.t >= q.life) game.parts.splice(i, 1);
  }
  for (let i = game.texts.length - 1; i >= 0; i--) { const t = game.texts[i]; t.t += dt; t.z += 28 * dt; if (t.t >= t.life) game.texts.splice(i, 1); }
  for (let i = game.beams.length - 1; i >= 0; i--) { const b = game.beams[i]; b.t += dt; if (b.t >= b.life) game.beams.splice(i, 1); }
  game.shake = Math.max(0, game.shake - 22 * dt);
}

/* ---------------------------------------------------------------- waves */
function waveSpec(i) {
  if (!game.endless) {
    const w = game.locus.waves[i];
    // the campaign has the preparations and the shop, but the heroes bring fewer cards: the waves are a little lighter
    return game.mode === "bastion" ? Object.assign({}, w, { n: Math.max(8, Math.round(w.n * (game.players.length === 1 ? 0.7 : 0.85))) }) : w;
  }
  const k = i;
  const n = Math.min(60, 10 + 3 * k);
  const mix = { parasite: Math.max(0.2, 1 - 0.08 * k), molosse: Math.min(0.5, 0.1 + 0.06 * k) };
  if (k >= 2) mix.inquisitor = Math.min(0.35, 0.05 * k);
  if (k >= 4) mix.brute = Math.min(0.3, 0.04 * k);
  return { n: n, mix: mix, span: 16 + Math.min(10, k) };
}

// An enemy comes in through one of the doors of the arena (the molosses like the side doors)
function pickGate(type) {
  const side = GATES.filter((g) => g.side !== "E");
  const pool = type === "molosse" && side.length && Math.random() < 0.5 ? side : GATES;
  return pool[Math.floor(Math.random() * pool.length)];
}

function spawnAtGate(type, gate) {
  const g = gate || pickGate(type);
  let x, y;
  if (g.side === "E") { x = WORLD_W + 30 + rand(0, 30); y = clamp(g.y + rand(-36, 36), 30, WORLD_H - 30); }
  else { x = g.x + rand(-24, 24); y = g.y; }
  g.flash = 0.8;
  return spawnEnemy(type, x, y);
}

function startWave(i) {
  const w = waveSpec(i);
  game.waveIdx = i;
  game.waveTimer = 0;
  game.spawnQ = [];
  for (let k = 0; k < w.n; k++) game.spawnQ.push({ t: (w.span * k) / w.n + rand(0, 0.8), type: pickType(w.mix) });
  game.spawnQ.sort((a, b) => a.t - b.t);
  game.waveSpan = w.span;
  game.banner = { txt: "VAGUE " + (i + 1) + (game.endless ? "" : " SUR " + game.locus.waves.length), t: 0, life: 2.2 };
  sound.sfxPhase();
}

function startBoss() {
  game.bossStarted = true;
  const ids = game.locus.boss;
  const mul = diffMul();
  const total = game.locus.bossHp * mul.hp;
  ids.forEach((id, i) => {
    const y = ids.length === 1 ? WORLD_H / 2 : (i === 0 ? WORLD_H * 0.32 : WORLD_H * 0.68);
    spawnBoss(id, WORLD_W - 220, y, total / ids.length * (ids.length === 2 ? 1.1 : 1));
  });
  game.banner = { txt: ids.length === 2 ? "DEUX INQUISITEURS" : BOSSES[ids[0]].name, t: 0, life: 2.8, sub: "Les boss exigent des armes perforantes : arbalète, Fulmen Citharae, Pyro-Tormentum" };
  sound.sfxRoar();
  shake(8);
}

function updateWaves(dt) {
  if (game.waveIdx < 0) { game.waveWait = (game.waveWait == null ? 2.5 : game.waveWait) - dt; if (game.waveWait <= 0) startWave(0); return; }
  game.waveTimer += dt;
  while (game.spawnQ.length && game.spawnQ[0].t <= game.waveTimer) {
    const q = game.spawnQ.shift();
    spawnAtGate(q.type);
  }
  if (game.spawnQ.length) return;
  const alive = liveMinions().length;
  const total = game.endless ? 999 : game.locus.waves.length;
  if (game.bossStarted) return;
  if (alive <= 2 || game.waveTimer > game.waveSpan + 40) {
    game.waveWait = (game.waveWait == null ? 2.2 : game.waveWait) - dt;
    if (game.waveWait <= 0) {
      game.waveWait = null;
      if (game.mode === "bastion" && needPrep(game.waveIdx + 1)) { beginPrep(game.waveIdx + 1); return; }
      if (game.endless) {
        const bonus = 6 + game.waveIdx * 2;
        game.gold += bonus;
        addText(cam.x, cam.y - 80, "Vague franchie : +" + bonus + " denarii", "#fde68a", true);
        startWave(game.waveIdx + 1);
      } else if (game.waveIdx + 1 < total) startWave(game.waveIdx + 1);
      else startBoss();
    }
  } else game.waveWait = null;
}

/* ---------------------------------------------------------------- strategy mode phases */
function startOrdo() {
  game.phase = "ordo";
  game.turn++;
  addVis(4);
  game.players.forEach((p) => {
    discardHand(p);
    fillHand(p, HAND_STRATEGY);
    p.ready = false;
    p.sel = 0;
    if (!p.down) { p.cur.c = clamp(tileC(p.x), 0, COLS - 1); p.cur.r = clamp(Math.floor(p.y / TILE), 0, ROWS - 1); }
  });
  game.banner = { txt: "TOUR " + game.turn + " : PHASE D'ORDO", t: 0, life: 2, sub: "Jouez vos cartes (C), changez de carte (V), puis TIR pour lancer l'assaut" };
  sound.sfxPhase();
}

function startResol() {
  game.phase = "resol";
  game.resolT = RESOL_TIME;
  game.enemies.forEach((e) => { if (e.boss && e.moveT > 1.2) e.moveT = 1.2; });
  game.banner = { txt: "PHASE DE RÉSOLUTION", t: 0, life: 1.4 };
  sound.sfxRiff();
}

function updateOrdo(dt, inputs) {
  game.players.forEach((p, i) => {
    const inp = inputs[i] || NO_INPUT;
    if (p.down) return;
    if (p.rampage > 0) p.rampage = Math.max(0, p.rampage - dt);
    updateCursor(p, inp, dt);
    if (inp.cursorTo) { p.cur.c = clamp(inp.cursorTo.c, 0, COLS - 1); p.cur.r = clamp(inp.cursorTo.r, 0, ROWS - 1); }
    if (inp.cycleP && p.hand.length) { p.sel = (p.sel + 1) % p.hand.length; sound.sfxCardSelect(); }
    if (inp.cycleBP && p.hand.length) { p.sel = (p.sel - 1 + p.hand.length) % p.hand.length; sound.sfxCardSelect(); }
    const c = centerOf(p.cur.c, p.cur.r);
    p.fx = c.x - p.x; p.fy = c.y - p.y;
    const l = Math.hypot(p.fx, p.fy) || 1; p.fx /= l; p.fy /= l;
    if (inp.cardP) playCard(p, p.sel);
    if (inp.furorP) tryFuror(p);
    if (inp.item) useConsumable(p, inp.item);
    if (inp.fireP) { p.ready = !p.ready; sound.sfxClick(); }
    if (inp.dashP) p.ready = false;
  });
  const alive = livePlayers();
  if (alive.length && alive.every((p) => p.ready)) startResol();
  else if (!alive.length) startResol();
  if (game.banner) { game.banner.t += dt; if (game.banner.t >= game.banner.life) game.banner = null; }
  updateFx(dt);
}

/* ---------------------------------------------------------------- battle flow */
function startBattle(opts) {
  const locus = LOCI[opts.locusIdx];
  const mul = diffMul();
  setWorld(locus);
  Object.assign(game, {
    state: "playing", mode: opts.mode, numPlayers: opts.numPlayers, locusIdx: opts.locusIdx, locus: locus, endless: !!opts.endless,
    enemies: [], bullets: [], ebullets: [], structs: [], structMap: new Array(COLS * ROWS).fill(null), allies: [], pickups: [], parts: [], texts: [], zones: [], beams: [],
    grid: buildGrid(locus), core: mul.core, coreMax: mul.core, vis: opts.mode === "strategy" ? 6 : 4, furor: 0, t: 0, phase: opts.mode === "strategy" ? "ordo" : "resol", turn: 1,
    resolT: 0, scramble: 0, reinforce: 3, shake: 0, kills: 0, gold: 0, xpGain: 0, synergies: 0, banner: null, freeze: 0, waveIdx: -1, waveWait: 2.5, spawnQ: [],
    waveTimer: 0, bossStarted: false, won: false, bossDead: false, winAt: null, dissonance: {}, battleTime: 0, organicT: 0, lastResult: null, lifesteal: 0, visAcc: 0
  });
  game.drawPile = shuffle(copyDeck());
  game.discard = [];
  game.players = [makePlayer(0, opts.ids[0])];
  if (opts.numPlayers === 2) game.players.push(makePlayer(1, opts.ids[1]));
  game.players.forEach((p) => { fillHand(p, opts.mode === "strategy" ? HAND_STRATEGY : HAND_ACTION); });
  game.banner = { txt: locus.name.toUpperCase(), t: 0, life: 2.6, sub: opts.mode === "strategy" ? "Mode Stratégie : le temps ne passe que pendant l'assaut" : locus.sub };
  computeOrganic();
  updateCamera(0, true);
  if (opts.mode === "bastion") bastionStart();
}

function grantXp(id, amount) {
  const sv = saveData.heroes[id];
  let ups = 0;
  if (sv.level >= MAX_LEVEL) return 0;
  sv.xp += amount;
  while (sv.level < MAX_LEVEL && sv.xp >= xpForNext(sv.level)) { sv.xp -= xpForNext(sv.level); sv.level++; sv.points++; ups++; }
  if (sv.level >= MAX_LEVEL) sv.xp = 0;
  return ups;
}

function endBattle(won) {
  if (game.state !== "playing") return;
  game.state = "over";
  sound.stopMusic();
  const greed = game.players.some((p) => playerHas(p, "GOLD_GREED")) ? 1.25 : 1;
  const bonus = won && !game.endless ? Math.round(game.locus.denarii * greed) : 0;
  const synXp = game.synergies * 4;
  let xp = game.xpGain + synXp + (won && !game.endless ? game.locus.xp : 0);
  if (!won) xp = Math.round(xp * 0.5);
  const levels = [];
  game.players.forEach((p) => { const ups = grantXp(p.id, xp); levels.push({ name: p.hero.name, level: saveData.heroes[p.id].level, ups: ups }); });
  saveData.denarii += game.gold + bonus;
  let unlocked = null;
  let newFlame = false;
  if (won && !game.endless) {
    if (!saveData.unlocks.flammes) { saveData.unlocks.flammes = true; newFlame = true; }
    if (game.locusIdx + 1 >= saveData.unlocked && game.locusIdx + 1 < LOCI.length) { saveData.unlocked = game.locusIdx + 2; unlocked = LOCI[game.locusIdx + 1].name; }
    saveData.locus = Math.min(LOCI.length - 1, game.locusIdx + 1);
    if (game.locusIdx === LOCI.length - 1) { saveData.completed++; if (window.Salle) window.Salle.add("campaigns"); }
    if (window.Salle) window.Salle.add("loci");
  }
  if (game.endless && window.Salle) window.Salle.best("endless_wave", game.waveIdx + 1, "max");
  persistSave();
  game.lastResult = { won: won, denarii: game.gold + bonus, coins: game.gold, bonus: bonus, xp: xp, levels: levels, kills: game.kills, synergies: game.synergies, unlocked: unlocked, final: won && !game.endless && game.locusIdx === LOCI.length - 1, wave: game.waveIdx + 1, time: game.battleTime, newFlame: newFlame };
  if (won) sound.sfxVictory(); else sound.sfxDefeat();
  if (typeof showBattleEnd === "function") setTimeout(showBattleEnd, won ? 1400 : 900);
}

function checkEnd() {
  if (game.state !== "playing") return;
  if (game.core <= 0) { endBattle(false); return; }
  if (game.players.every((p) => p.down) && game.reinforce <= 0) { endBattle(false); return; }
  if (!game.endless && game.bossDead) {
    if (game.winAt == null) game.winAt = game.t + 1.4;
    if (game.t >= game.winAt) endBattle(true);
  }
}

/* ---------------------------------------------------------------- main step */
function simulate(dt, inputs) {
  game.t += dt;
  if (game.scramble > 0) game.scramble -= dt;
  if (game.organicT > 0) game.organicT -= dt;
  if (game.mode !== "strategy") {
    const avgTech = game.players.reduce((a, p) => a + p.stats.tech, 0) / game.players.length;
    addVis(dt * (0.5 + avgTech * 0.012) * diffMul().vis);
  }
  game.players.forEach((p, i) => updatePlayer(p, inputs[i] || NO_INPUT, dt));
  game.structs.slice().forEach((s) => updateStruct(s, dt));
  for (let i = game.allies.length - 1; i >= 0; i--) {
    const a = game.allies[i];
    updateAlly(a, dt);
    if (a.hp <= 0 || a.life <= 0) { burst(a.x, a.y, 8, 10, "#6ee7b7", 80); game.allies.splice(i, 1); }
  }
  game.enemies.forEach((e) => updateEnemy(e, dt));
  for (let i = game.enemies.length - 1; i >= 0; i--) { if (game.enemies[i].dead && game.enemies[i].deadT <= 0) game.enemies.splice(i, 1); }
  updateBullets(dt);
  updateZones(dt);
  updatePickups(dt);
  updateFx(dt);
  if (game.banner) { game.banner.t += dt; if (game.banner.t >= game.banner.life) game.banner = null; }
  game.compTick = (game.compTick || 0) + dt;
  if (game.compTick > 0.4) { game.compTick = 0; computeOrganic(); }
  if (!game.won) updateWaves(dt);
  checkEnd();
}

function updateGame(dt, inputs) {
  if (game.state !== "playing") return;
  game.battleTime += dt;
  updateCamera(dt, false);
  if (game.mode === "strategy" && game.phase === "ordo") { updateOrdo(dt, inputs); checkEnd(); return; }
  if (game.mode === "bastion" && game.phase === "prep") { updatePrep(dt, inputs); checkEnd(); return; }
  if (game.mode === "bastion" && game.phase === "shop") return;
  simulate(dt, inputs);
  if (game.mode === "strategy" && game.state === "playing") {
    game.resolT -= dt;
    if (game.resolT <= 0 && game.phase === "resol") startOrdo();
  }
}
