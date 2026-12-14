"use strict";

/* =========================================================================
   CAMERA, MINI-MAP (radar), CURSOR MOVES AND ZONE JUMPS
   The arenas are larger than the screen. The camera follows the heroes (the midpoint of the two heroes, with a zoom
   that goes out as they move apart), or the preparation cursors. Everything is drawn through P() (rendu.js), which
   subtracts the camera position and applies its zoom before the perspective.
   ========================================================================= */
const cam = { x: 480, y: 280, z: 1 };

// Most that two heroes (or two cursors) may be apart, so that both always stay on the screen
const TETHER_X = 1100, TETHER_Y = 600;
const CUR_TETHER_C = 18, CUR_TETHER_R = 9;

function camClamp(z) {
  const hw = 480 / z, hh = 280 / z;
  cam.x = WORLD_W <= 2 * hw ? WORLD_W / 2 : clamp(cam.x, hw, WORLD_W - hw);
  cam.y = WORLD_H <= 2 * hh ? WORLD_H / 2 : clamp(cam.y, hh, WORLD_H - hh);
}

function inPlacing() { return (game.mode === "bastion" && game.phase === "prep") || (game.mode === "strategy" && game.phase === "ordo"); }

// Where the camera wants to be: on the heroes, or on the cursors while placing
function camTarget() {
  const prep = inPlacing();
  const live = game.players.filter((p) => !p.down);
  const who = live.length ? live : game.players;
  if (!who.length) return { x: WORLD_W / 2, y: WORLD_H / 2, z: 1 };
  const pts = who.map((p) => (prep ? centerOf(p.cur.c, p.cur.r) : { x: p.x, y: p.y }));
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  pts.forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); });
  const mx = prep ? 150 : 130, my = prep ? 160 : 150;
  const fit = Math.min(960 / (x1 - x0 + 2 * mx), 500 / (y1 - y0 + 2 * my));
  const z = prep ? clamp(fit, 0.55, 0.85) : clamp(fit, 0.72, 1);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z };
}

function updateCamera(dt, snap) {
  const t = camTarget();
  const k = snap ? 1 : 1 - Math.exp(-dt * 7), kz = snap ? 1 : 1 - Math.exp(-dt * 3.5);
  cam.z += (t.z - cam.z) * kz;
  cam.x += (t.x - cam.x) * k;
  cam.y += (t.y - cam.y) * k;
  camClamp(cam.z);
  // the mouse aims at a point of the screen: its place in the world follows the camera
  if (performance.now() - mouseAim.t < 5000) { const w = unproject(mouseAim.sx, mouseAim.sy); mouseAim.wx = w.x; mouseAim.wy = w.y; }
  game.coreHitT = Math.max(0, (game.coreHitT || 0) - dt);
  GATES.forEach((g) => { if (g.flash > 0) g.flash -= dt; });
  if (game.zoneMsg) { game.zoneMsg.t += dt; if (game.zoneMsg.t > 1.6) game.zoneMsg = null; }
}

// Screen point of the canvas (960 x 544 view) back to a point of the ground, seen through the camera
function unproject(sx, sy) {
  const u = clamp((sy - TOP) / (BOT - TOP), -1.2, 2.2) * 0.89;
  const t = (-0.78 + Math.sqrt(Math.max(0, 0.6084 + 0.44 * u))) / 0.22;
  const k = 0.78 + 0.22 * t;
  const vx = 480 + (sx - 480) / k, vy = t * PROJ_H;
  return { x: clamp(cam.x + (vx - 480) / cam.z, 0, WORLD_W), y: clamp(cam.y + (vy - 280) / cam.z, 0, WORLD_H) };
}

/* ---------------------------------------------------------------- the two heroes stay on the same screen */
function tetherHeroes(p) {
  const mate = game.players.find((q) => q !== p && !q.down);
  if (!mate || p.down) return;
  p.x = clamp(p.x, mate.x - TETHER_X, mate.x + TETHER_X);
  p.y = clamp(p.y, mate.y - TETHER_Y, mate.y + TETHER_Y);
}

/* ---------------------------------------------------------------- cursor of the preparation and of the strategy mode */
function moveCursor(p, mx, my, n) {
  const step = n || 1;
  const c = clamp(p.cur.c + mx * step, 0, COLS - 1), r = clamp(p.cur.r + my * step, 0, ROWS - 1);
  const mate = game.players.find((q) => q !== p && !q.down);
  if (mate && (Math.abs(c - mate.cur.c) > CUR_TETHER_C || Math.abs(r - mate.cur.r) > CUR_TETHER_R)) return;
  if (c === p.cur.c && r === p.cur.r) return;
  p.cur.c = c; p.cur.r = r;
  sound.sfxClick();
}

// Holding a direction speeds the cursor up: one tile, then two, three and five tiles per step
function updateCursor(p, inp, dt) {
  const dir = inp.mx || inp.my ? inp.mx + "," + inp.my : "";
  if (dir !== p.curKey) {
    p.curKey = dir; p.curT = -0.12; p.curHold = 0;
    if (dir) moveCursor(p, inp.mx, inp.my, 1);
  } else if (dir) {
    p.curHold += dt; p.curT += dt;
    const step = p.curHold > 2.4 ? 5 : p.curHold > 1.5 ? 3 : p.curHold > 0.7 ? 2 : 1;
    if (p.curT >= (p.curHold > 0.7 ? 0.07 : 0.12)) { p.curT = 0; moveCursor(p, inp.mx, inp.my, step); }
  }
  if (inp.zoneP) jumpZone(p);
}

// The places the cursor can jump to: the hero, each reactor, each door, the middle of the arena
function zoneTargets(p) {
  const list = [{ name: "Votre héros", c: tileC(p.x), r: Math.floor(p.y / TILE) }];
  REACTORS.forEach((rc, i) => list.push({ name: i === 0 ? "Réacteur nord" : "Réacteur sud", c: rc.c + 2, r: rc.r }));
  GATES.forEach((g) => list.push({ name: g.name, c: g.side === "E" ? g.c - 2 : g.c, r: g.side === "N" ? g.r + 2 : g.side === "S" ? g.r - 2 : g.r }));
  list.push({ name: "Centre de l'arène", c: Math.floor(COLS / 2), r: Math.floor(ROWS / 2) });
  return list;
}

function jumpZone(p) {
  const list = zoneTargets(p);
  p.zoneIdx = ((p.zoneIdx || 0) + 1) % list.length;
  const z = list[p.zoneIdx];
  p.cur.c = clamp(z.c, 0, COLS - 1); p.cur.r = clamp(z.r, 0, ROWS - 1);
  game.zoneMsg = { txt: "J" + (p.idx + 1) + " : " + z.name, t: 0 };
  sound.sfxPhase();
}

/* ---------------------------------------------------------------- radar */
function radarRect() {
  const w = 132, h = Math.round(w * WORLD_H / WORLD_W);
  return { x: VIEW_W - 10 - w, y: 70, w: w, h: h };
}

let radarCache = null, radarGrid = null;
function radarTerrain() {
  if (radarCache && radarGrid === game.grid) return radarCache;
  const R = radarRect();
  const cv = document.createElement("canvas"); cv.width = R.w; cv.height = R.h;
  const g = cv.getContext("2d");
  g.fillStyle = "#0d1630"; g.fillRect(0, 0, R.w, R.h);
  const tw = R.w / COLS, th = R.h / ROWS;
  const colors = { 0: "#1d2a4d", 1: "#1d2a4d", 2: "#8a93a8", 3: "#d9480f", 4: "#b8901f", 5: "#16a34a", 6: "#3b82f6" };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const t = game.grid[r][c];
    if (t === 0 || t === 1) continue;
    g.fillStyle = colors[t]; g.fillRect(Math.floor(c * tw), Math.floor(r * th), Math.ceil(tw), Math.ceil(th));
  }
  radarCache = cv; radarGrid = game.grid;
  return cv;
}

function radarPoint(vx, vy) {
  if (!saveData.opts.radar || !game.grid.length) return null;
  const R = radarRect();
  if (vx < R.x || vx > R.x + R.w || vy < R.y || vy > R.y + R.h) return null;
  return { x: (vx - R.x) / R.w * WORLD_W, y: (vy - R.y) / R.h * WORLD_H };
}

function drawRadar(time) {
  if (!saveData.opts.radar || !game.grid.length) return;
  const R = radarRect();
  const sx = R.w / WORLD_W, sy = R.h / WORLD_H;
  const X = (x) => R.x + x * sx, Y = (y) => R.y + y * sy;
  ctx.save();
  ctx.beginPath(); ctx.rect(R.x - 8, R.y - 8, R.w + 16, R.h + 16); ctx.clip();
  ctx.globalAlpha = 0.8; ctx.drawImage(radarTerrain(), R.x, R.y); ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(224,180,74,0.8)"; ctx.lineWidth = 1; ctx.strokeRect(R.x - 0.5, R.y - 0.5, R.w + 1, R.h + 1);
  // announced attacks of the bosses
  game.zones.forEach((z) => {
    ctx.fillStyle = z.type === "col" ? "rgba(192,132,252,0.45)" : "rgba(255,80,40,0.45)";
    if (z.type === "circle") { ctx.beginPath(); ctx.arc(X(z.x), Y(z.y), Math.max(2, z.r * sx), 0, 7); ctx.fill(); }
    else if (z.type === "band") ctx.fillRect(R.x, Y(z.y0), R.w, Math.max(2, (z.y1 - z.y0) * sy));
    else if (z.type === "col") ctx.fillRect(X(z.c * TILE), R.y, Math.max(2, TILE * sx), R.h);
  });
  // doors (they blink while enemies come in)
  GATES.forEach((g) => {
    const on = g.flash > 0 && Math.floor(time * 10) % 2 === 0;
    ctx.fillStyle = on ? "#fff" : "#fb923c";
    const gx = g.side === "E" ? R.x + R.w : X(g.x), gy = g.side === "N" ? R.y : g.side === "S" ? R.y + R.h : Y(g.y);
    ctx.beginPath();
    if (g.side === "E") { ctx.moveTo(gx + 1, gy - 4); ctx.lineTo(gx - 5, gy); ctx.lineTo(gx + 1, gy + 4); }
    else if (g.side === "N") { ctx.moveTo(gx - 4, gy - 1); ctx.lineTo(gx, gy + 5); ctx.lineTo(gx + 4, gy - 1); }
    else { ctx.moveTo(gx - 4, gy + 1); ctx.lineTo(gx, gy - 5); ctx.lineTo(gx + 4, gy + 1); }
    ctx.closePath(); ctx.fill();
  });
  // reactors (red when hit)
  const hit = (game.coreHitT || 0) > 0 && Math.floor(time * 12) % 2 === 0;
  REACTORS.forEach((rc) => { const c = centerOf(rc.c, rc.r); ctx.fillStyle = hit ? "#f87171" : "#7dd3fc"; ctx.fillRect(X(c.x) - 3, Y(c.y) - 3, 6, 6); });
  // structures and allies
  ctx.fillStyle = "#e2e8f0";
  game.structs.forEach((s) => ctx.fillRect(Math.round(X(s.x)) - 1, Math.round(Y(s.y)) - 1, 3, 3));
  ctx.fillStyle = "#4ade80";
  game.allies.forEach((a) => ctx.fillRect(Math.round(X(a.x)) - 1, Math.round(Y(a.y)) - 1, 2, 2));
  // enemies
  game.enemies.forEach((e) => {
    if (e.dead) return;
    const ex = clamp(X(e.x), R.x + 1, R.x + R.w - 1), ey = Y(e.y);
    if (e.boss) { ctx.fillStyle = "#fde047"; ctx.beginPath(); ctx.moveTo(ex, ey - 5); ctx.lineTo(ex + 5, ey); ctx.lineTo(ex, ey + 5); ctx.lineTo(ex - 5, ey); ctx.closePath(); ctx.fill(); ctx.strokeStyle = "#7f1d1d"; ctx.lineWidth = 1; ctx.stroke(); }
    else { ctx.fillStyle = "#ef4444"; ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 3, 3); }
  });
  // placing cursors
  if (inPlacing()) game.players.forEach((p) => {
    if (p.down) return;
    const c = centerOf(p.cur.c, p.cur.r);
    ctx.strokeStyle = p.idx === 0 ? "#38bdf8" : "#facc15"; ctx.lineWidth = 1;
    if (Math.floor(time * 4) % 2 === 0) ctx.strokeRect(Math.round(X(c.x)) - 3.5, Math.round(Y(c.y)) - 3.5, 7, 7);
  });
  // heroes
  game.players.forEach((p) => {
    ctx.fillStyle = p.down ? "#94a3b8" : p.idx === 0 ? "#38bdf8" : "#facc15";
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 3, 0, 7); ctx.fill();
    ctx.strokeStyle = "#0b1020"; ctx.lineWidth = 1; ctx.stroke();
  });
  // what the screen shows
  const hw = 480 / cam.z, hh = 280 / cam.z;
  ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 1;
  ctx.strokeRect(Math.round(X(cam.x - hw)) + 0.5, Math.round(Y(cam.y - hh)) + 0.5, Math.round(hw * 2 * sx), Math.round(hh * 2 * sy));
  ctx.restore();
}
