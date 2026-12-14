"use strict";

/* =========================================================================
   RENDERING: a tilted top-down 3D view drawn with the 2D canvas.
   Every world point (x, y, z) goes through P(): the far side is narrower than the near side,
   floor tiles are trapezoids, walls and turrets are boxes with a visible front, heroes are
   upright billboards with a shadow on the ground. Everything is drawn by the code.
   ========================================================================= */
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const TOP = 96, BOT = 466;           // screen y of the top and the bottom of the reference view
const PROJ_H = 560;                  // height of the reference view the perspective works in (the camera shows 560 units of depth at zoom 1)
const VSC = (BOT - TOP) / (0.89 * PROJ_H);   // vertical scale of the ground at scale k = 1
let _x = 0, _y = 0, _k = 1;

// World point (x, y, height z) to the screen, seen through the camera (cam: centre and zoom). _k is the scale at that point.
function P(x, y, z) {
  const zm = cam.z;
  const vx = 480 + (x - cam.x) * zm, vy = 280 + (y - cam.y) * zm;
  const t = clamp(vy / PROJ_H, -0.8, 1.8);
  const k = 0.78 + 0.22 * t;
  _k = k * zm;
  _x = 480 + (vx - 480) * k;
  _y = TOP + ((0.78 * t + 0.11 * t * t) / 0.89) * (BOT - TOP) - (z || 0) * _k;
}

// The part of the world that is on the screen (wider at the top, where the floor is far away): updated once per image
const view = { x0: 0, x1: 960, y0: 0, y1: 560 };
function updateView() {
  const hw = 640 / cam.z;
  view.x0 = cam.x - hw; view.x1 = cam.x + hw;
  view.y0 = cam.y - 380 / cam.z; view.y1 = cam.y + 330 / cam.z;
}
function onView(x, y, m) { return x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m; }

const colCache = {};
function shade(hex, f) {
  const key = hex + f;
  if (colCache[key]) return colCache[key];
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255), g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255), b = clamp(Math.round((n & 255) * f), 0, 255);
  return (colCache[key] = "rgb(" + r + "," + g + "," + b + ")");
}
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
}

function poly(pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}
function ell(x, y, rx, ry, fill) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
function rect(x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }

// A box standing on the ground, between (x0, y0) and (x1, y1), height h, base at z0
function box(x0, y0, x1, y1, h, cTop, cFront, cSide, z0) {
  z0 = z0 || 0;
  const z1 = z0 + h;
  P(x0, y0, z0); const a0x = _x, a0y = _y;
  P(x1, y0, z0); const b0x = _x, b0y = _y;
  P(x1, y1, z0); const c0x = _x, c0y = _y;
  P(x0, y1, z0); const d0x = _x, d0y = _y;
  P(x0, y0, z1); const a1x = _x, a1y = _y;
  P(x1, y0, z1); const b1x = _x, b1y = _y;
  P(x1, y1, z1); const c1x = _x, c1y = _y;
  P(x0, y1, z1); const d1x = _x, d1y = _y;
  if (x0 > 480) poly([a0x, a0y, d0x, d0y, d1x, d1y, a1x, a1y], cSide);
  if (x1 < 480) poly([b0x, b0y, c0x, c0y, c1x, c1y, b1x, b1y], cSide);
  poly([d0x, d0y, c0x, c0y, c1x, c1y, d1x, d1y], cFront);
  poly([a1x, a1y, b1x, b1y, c1x, c1y, d1x, d1y], cTop);
}

/* ---------------------------------------------------------------- arena */
let titleGrid = null;
const vignette = (() => {
  const c = document.createElement("canvas"); c.width = VIEW_W; c.height = VIEW_H;
  const g = c.getContext("2d");
  const rg = g.createRadialGradient(480, 280, 220, 480, 280, 620);
  rg.addColorStop(0, "rgba(0,0,0,0)"); rg.addColorStop(1, "rgba(0,0,0,0.6)");
  g.fillStyle = rg; g.fillRect(0, 0, VIEW_W, VIEW_H);
  return c;
})();

// A rectangle of the ground cut into slices of 80 units along its depth, so that its long sides follow the perspective
function groundRect(x0, y0, x1, y1, fill, stroke, lw, dash) {
  const ya = Math.max(y0, view.y0), yb = Math.min(y1, view.y1);
  if (yb <= ya) return;
  const n = Math.max(1, Math.ceil((yb - ya) / TILE));
  ctx.beginPath();
  for (let i = 0; i <= n; i++) { P(x0, ya + (yb - ya) * i / n, 0); if (i === 0) ctx.moveTo(_x, _y); else ctx.lineTo(_x, _y); }
  for (let i = n; i >= 0; i--) { P(x1, ya + (yb - ya) * i / n, 0); ctx.lineTo(_x, _y); }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.save(); if (dash) ctx.setLineDash(dash); ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); ctx.restore(); }
}

// A wall standing on the side edge of the arena (x = 0 or x = WORLD_W), cut into slices as well
function sideWall(x, wallH, fill, glow) {
  const ya = Math.max(0, view.y0), yb = Math.min(WORLD_H, view.y1);
  if (yb <= ya) return;
  P(x, (ya + yb) / 2, 0);
  if (_x < -260 || _x > VIEW_W + 260) return;
  const n = Math.max(1, Math.ceil((yb - ya) / TILE));
  ctx.beginPath();
  for (let i = 0; i <= n; i++) { P(x, ya + (yb - ya) * i / n, 0); if (i === 0) ctx.moveTo(_x, _y); else ctx.lineTo(_x, _y); }
  for (let i = n; i >= 0; i--) { P(x, ya + (yb - ya) * i / n, wallH); ctx.lineTo(_x, _y); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  ctx.beginPath();
  for (let i = 0; i <= n; i++) { P(x, ya + (yb - ya) * i / n, 0); if (i === 0) ctx.moveTo(_x, _y); else ctx.lineTo(_x, _y); }
  ctx.strokeStyle = glow; ctx.lineWidth = 2; ctx.stroke();
}

function drawRoom(pal, locusId, time) {
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const rg = ctx.createRadialGradient(480, 200, 40, 480, 260, 520);
  rg.addColorStop(0, rgba(pal.fog, 0.9)); rg.addColorStop(1, rgba(pal.bg, 0));
  ctx.fillStyle = rg; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const WH = 62;
  // back wall, when the north edge of the arena is on the screen
  P(0, 0, 0); const l0x = _x, l0y = _y; P(WORLD_W, 0, 0); const r0x = _x; P(0, 0, WH); const l1y = _y;
  if (l0y > 0 && l0y < VIEW_H + 80) {
    poly([l0x, l1y, r0x, l1y, r0x, l0y, l0x, l0y], shade(pal.wall, 0.45));
    // columns / lights on the back wall
    for (let i = 0, x = 60; x < WORLD_W; i++, x += 105) {
      P(x, 0, 0); const bx = _x, by = _y; P(x, 0, WH); const ty = _y;
      if (bx < -30 || bx > VIEW_W + 30) continue;
      if (locusId === "basilica") { rect(bx - 9, ty, 18, by - ty, shade(pal.wall, 0.8)); rect(bx - 12, ty, 24, 5, shade(pal.wall, 1)); rect(bx - 12, by - 5, 24, 5, shade(pal.wall, 0.7)); }
      else if (locusId === "cloaca") { rect(bx - 4, ty, 8, by - ty, shade(pal.wall, 0.9)); const fl = 0.5 + 0.5 * Math.sin(time * 2 + i); rect(bx - 2, ty + 10, 4, by - ty - 14, rgba(pal.glow, 0.25 + 0.3 * fl)); }
      else if (locusId === "arx_maxima") { rect(bx - 14, ty + 6, 28, by - ty - 6, shade(pal.wall, 0.55)); ell(bx, ty + 22, 8, 8, shade(pal.wall, 0.3)); ell(bx, ty + 22, 3, 3, rgba(pal.glow, 0.5 + 0.4 * Math.sin(time * 5 + i))); ell(bx, by - 14, 6, 6, shade(pal.wall, 0.3)); }
      else { rect(bx - 6, ty, 12, by - ty, shade(pal.wall, 0.7)); rect(bx - 2, ty + 6, 4, by - ty - 12, rgba(pal.glow, 0.25 + 0.15 * Math.sin(time * 3 + i))); }
    }
    ctx.strokeStyle = rgba(pal.glow, 0.35); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(l0x, l0y); ctx.lineTo(r0x, l0y); ctx.stroke();
  }
  // side walls
  sideWall(0, WH, shade(pal.wall, 0.62), rgba(pal.glow, 0.35));
  sideWall(WORLD_W, WH, shade(pal.wall, 0.62), rgba(pal.glow, 0.35));
}

function drawFloor(grid, pal, time, dissonance) {
  const rows = grid.length, cols = grid[0].length;
  const c0 = Math.max(0, Math.floor(view.x0 / TILE)), c1 = Math.min(cols - 1, Math.floor(view.x1 / TILE));
  const r0 = Math.max(0, Math.floor(view.y0 / TILE)), r1 = Math.min(rows - 1, Math.floor(view.y1 / TILE));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const t = grid[r][c];
      const x0 = c * TILE, y0 = r * TILE, x1 = x0 + TILE, y1 = y0 + TILE;
      P(x0, y0, 0); const ax = _x, ay = _y; P(x1, y0, 0); const bx = _x, by = _y; P(x1, y1, 0); const cx = _x, cy = _y; P(x0, y1, 0); const dx = _x, dy = _y;
      const base = (c + r) % 2 ? pal.fa : pal.fb;
      if (t === 3) {
        const f = 0.55 + 0.25 * Math.sin(time * 3 + c * 1.7 + r);
        poly([ax, ay, bx, by, cx, cy, dx, dy], "rgb(" + Math.round(200 * f + 40) + "," + Math.round(70 * f) + ",10)");
        ctx.save(); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.lineTo(dx, dy); ctx.closePath(); ctx.clip();
        for (let k = 0; k < 3; k++) { const px = ax + (bx - ax) * ((k * 0.37 + time * 0.1) % 1), py = ay + (dy - ay) * ((k * 0.51 + c * 0.13) % 1); ell(px, py, 8, 3, "rgba(255,230,120,0.5)"); }
        ctx.restore();
        continue;
      }
      if (t === 5) {
        poly([ax, ay, bx, by, cx, cy, dx, dy], "rgb(30," + Math.round(120 + 40 * Math.sin(time * 2 + c)) + ",60)");
        ell((ax + cx) / 2 + Math.sin(time * 2 + c) * 12, (ay + cy) / 2, 10, 3, "rgba(180,255,190,0.35)");
        continue;
      }
      poly([ax, ay, bx, by, cx, cy, dx, dy], shade(base, 1), "rgba(0,0,0,0.25)", 1);
      if (t === 4) {
        // raised golden slab: a turret on it shoots a second time
        P(x0 + 5, y0 + 5, 6); const a1x = _x, a1y = _y; P(x1 - 5, y0 + 5, 6); const b1x = _x, b1y = _y; P(x1 - 5, y1 - 5, 6); const c1x = _x, c1y = _y; P(x0 + 5, y1 - 5, 6); const d1x = _x, d1y = _y;
        P(x0 + 5, y1 - 5, 0); const d0x = _x, d0y = _y; P(x1 - 5, y1 - 5, 0); const c0x = _x, c0y = _y;
        poly([d0x, d0y, c0x, c0y, c1x, c1y, d1x, d1y], shade(pal.pad, 0.6));
        poly([a1x, a1y, b1x, b1y, c1x, c1y, d1x, d1y], "#f6e3a1", "rgba(40,90,160,0.8)", 1.5);
        const mx = (a1x + c1x) / 2, my = (a1y + c1y) / 2;
        ell(mx, my, 5 * _k, 2.6 * _k, "rgba(214,160,40,0.9)");
      }
      if (dissonance && dissonance[r * cols + c] > 0) {
        poly([ax, ay, bx, by, cx, cy, dx, dy], "rgba(120,30,160," + (0.35 + 0.2 * Math.sin(time * 6)) + ")");
        ctx.strokeStyle = "rgba(230,160,255,0.8)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(ax + 6, ay + 4); ctx.lineTo(cx - 6, cy - 4); ctx.moveTo(bx - 6, by + 4); ctx.lineTo(dx + 6, dy - 4); ctx.stroke();
      }
    }
  }
  // lava glow (additive)
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (grid[r][c] !== 3) continue;
    P(c * TILE + 40, r * TILE + 40, 6);
    const g = ctx.createRadialGradient(_x, _y, 4, _x, _y, 90 * _k);
    g.addColorStop(0, "rgba(255,110,30,0.35)"); g.addColorStop(1, "rgba(255,110,30,0)");
    ctx.fillStyle = g; ctx.fillRect(_x - 90, _y - 70, 180, 140);
  }
  ctx.restore();
}

// Small marks on every tile where something can be built (shown while the cursor is placing)
function drawBuildHints(time) {
  if (!inPlacing()) return;
  const c0 = Math.max(0, Math.floor(view.x0 / TILE)), c1 = Math.min(COLS - 1, Math.floor(view.x1 / TILE));
  const r0 = Math.max(0, Math.floor(view.y0 / TILE)), r1 = Math.min(ROWS - 1, Math.floor(view.y1 / TILE));
  ctx.save();
  ctx.strokeStyle = "rgba(125,211,252,0.42)"; ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (!isBuildable(c, r) || structAtCR(c, r)) continue;
    const x = c * TILE, y = r * TILE;
    [[10, 10, 1, 1], [70, 10, -1, 1], [70, 70, -1, -1], [10, 70, 1, -1]].forEach((q) => {
      P(x + q[0], y + q[1], 0); ctx.moveTo(_x, _y + 5 * q[3] * _k); ctx.lineTo(_x, _y); ctx.lineTo(_x + 7 * q[2] * _k, _y);
    });
  }
  ctx.stroke();
  ctx.restore();
}

// The doors of the enemies: a dark portal on the floor, glowing when someone comes through
function drawGates(time) {
  GATES.forEach((g) => {
    if (!onView(g.x, g.y, 140)) return;
    P(g.x, g.y, 0);
    const X = _x, Y = _y, k = _k, hot = g.flash > 0 ? 1 : 0;
    ell(X, Y, 44 * k, 44 * k * VSC, "rgba(10,4,14,0.85)");
    ctx.strokeStyle = hot ? "rgba(255,200,120," + (0.7 + 0.3 * Math.sin(time * 20)) + ")" : "rgba(251,146,60,0.65)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(X, Y, 44 * k, 44 * k * VSC, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(251,146,60,0.35)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(X, Y, 28 * k, 28 * k * VSC, 0, 0, Math.PI * 2); ctx.stroke();
    // an arrow showing the way in
    const dx = g.side === "E" ? -1 : 0, dy = g.side === "N" ? 1 : g.side === "S" ? -1 : 0;
    P(g.x + dx * 30, g.y + dy * 30, 0); const hx = _x, hy = _y;
    P(g.x - dx * 14 - dy * 14, g.y - dy * 14 + dx * 14, 0); const lx = _x, ly = _y;
    P(g.x - dx * 14 + dy * 14, g.y - dy * 14 - dx * 14, 0);
    poly([hx, hy, lx, ly, _x, _y], hot ? "rgba(255,230,160,0.9)" : "rgba(251,146,60,0.7)");
  });
}

/* ---------------------------------------------------------------- telegraphs and ground marks */
function drawZones(time) {
  game.zones.forEach((z) => {
    const f = z.fired ? 1 : 1 - z.t / z.tele;
    const a = 0.18 + 0.4 * f * (0.7 + 0.3 * Math.sin(time * 18));
    if (z.type === "circle") {
      P(z.x, z.y, 0);
      ell(_x, _y, z.r * _k, z.r * _k * VSC * 0.97, "rgba(255,70,30," + a + ")");
      ctx.strokeStyle = "rgba(255,200,120,0.9)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(_x, _y, z.r * _k, z.r * _k * VSC * 0.97, 0, 0, Math.PI * 2); ctx.stroke();
      ell(_x, _y, z.r * _k * f, z.r * _k * VSC * f, "rgba(255,140,40,0.35)");
    } else if (z.type === "band") {
      groundRect(0, z.y0, WORLD_W, z.y1, "rgba(255,60,30," + (z.fired ? 0.15 : a) + ")", "rgba(255,200,120,0.7)", 2);
      if (z.fired) {
        P(z.sweepX, z.y0, 0); const sx0 = _x, sy0 = _y; P(z.sweepX, z.y1, 0); const sy1 = _y;
        const g = ctx.createLinearGradient(sx0 - 40, 0, sx0 + 20, 0); g.addColorStop(0, "rgba(255,120,30,0)"); g.addColorStop(1, "rgba(255,200,90,0.95)");
        ctx.fillStyle = g; ctx.fillRect(sx0 - 40, sy0 - 40, 70, sy1 - sy0 + 40);
      }
    } else if (z.type === "col") {
      groundRect(z.c * TILE, 0, (z.c + 1) * TILE, WORLD_H, "rgba(170,60,230," + a + ")", "rgba(230,170,255,0.7)", 2);
    }
  });
}

function drawPlanPreview(time) {
  const ordo = game.mode === "strategy" && game.phase === "ordo";
  game.enemies.forEach((e) => {
    if (!e.boss || e.dead || !e.plan) return;
    const lead = game.compass ? 3.2 : 1.8;
    if (!(ordo || e.moveT < lead)) return;
    const pulse = 0.55 + 0.45 * Math.sin(time * 6);
    e.plan.specs.forEach((s) => {
      ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = "rgba(255,210,140," + (0.5 + 0.4 * pulse) + ")"; ctx.lineWidth = 2;
      if (s.type === "circle") { P(s.x, s.y, 0); ctx.beginPath(); ctx.ellipse(_x, _y, s.r * _k, s.r * _k * VSC * 0.97, 0, 0, Math.PI * 2); ctx.stroke(); }
      else if (s.type === "band") groundRect(0, s.y0, WORLD_W, s.y1, null, "rgba(255,210,140," + (0.5 + 0.4 * pulse) + ")", 2, [6, 5]);
      else if (s.type === "col") groundRect(s.c * TILE, 0, (s.c + 1) * TILE, WORLD_H, null, "rgba(255,210,140," + (0.5 + 0.4 * pulse) + ")", 2, [6, 5]);
      ctx.restore();
    });
  });
}

// The cursor of the preparation, or the tile an aimed structure card would take: a see-through ghost (green: possible, red: not, with the reason)
function drawTargets(time) {
  game.players.forEach((p) => {
    if (p.down) return;
    const strat = game.mode === "strategy" || (game.mode === "bastion" && game.phase === "prep");
    if (game.mode === "strategy" && game.phase !== "ordo") return;
    const bast = game.mode === "bastion" ? kitOf(p) : null;
    const card = bast ? (bast.card ? { id: bast.card } : null) : p.hand[p.sel];
    const col = p.idx === 0 ? "#38bdf8" : "#facc15";
    const wantsTile = bast ? !!bast.card : (card && CARDS[card.id].cat === "TURRIS");
    let c, r, ok = true, why = null;
    if (strat) { c = p.cur.c; r = p.cur.r; }
    else {
      if (!wantsTile) return;
      const ap = aimPoint(p), pad = padTarget(ap.x, ap.y, card.id, false);
      if (!pad) return;
      c = pad.c; r = pad.r;
    }
    if (strat) {
      if (wantsTile) { why = buildProblem(c, r, card.id, true); ok = !why; }
      else if (bast && bast.slime) {
        // a jelly only needs open ground
        const w = buildProblem(c, r, "__jelly__", true);
        if (w && /mur|réacteur|lave|acide|porte|Hors/.test(w)) { why = w; ok = false; }
      }
    }
    const x0 = c * TILE, y0 = r * TILE;
    const pulse = 0.5 + 0.5 * Math.sin(time * 8);
    const fc = ok ? col : "#ef4444";
    groundRect(x0 + 2, y0 + 2, x0 + TILE - 2, y0 + TILE - 2, rgba(fc, 0.16 + 0.2 * pulse), fc, 2.5);
    if (strat && wantsTile && ok && !structAtCR(c, r)) {
      // ghost of the structure about to be placed
      const id = bast ? bast.card : card.id, def = CARDS[id];
      ctx.save(); ctx.globalAlpha = 0.55;
      const gx0 = x0 + 14, gx1 = x0 + TILE - 14, gy0 = y0 + 14, gy1 = y0 + TILE - 14;
      if (def.tag === "FRONT") box(gx0, gy0, gx1, gy1, 34, "#e8f0ff", "#9fb4d8", "#7088b0", 6);
      else if (def.tag === "SUPPORT") box(gx0 + 8, gy0 + 8, gx1 - 8, gy1 - 8, 30, "#9ee9bd", "#6fc79b", "#4fa97c", 6);
      else box(gx0, gy0, gx1, gy1, 22, def.flame ? "#fb923c" : "#8da4d4", def.flame ? "#c2410c" : "#323f5c", "#26324a", 6);
      ctx.restore();
    }
    if (strat) {
      // the reason a tile is refused, written above the cursor
      P(x0 + TILE / 2, y0, 60);
      const msg = why || (ok && wantsTile ? (structAtCR(c, r) ? "Même rang +1" : "") : "");
      if (msg) { ctx.save(); ctx.font = "bold 11px 'Trebuchet MS', sans-serif"; const w = ctx.measureText(msg).width + 12; rect(_x - w / 2, _y - 14, w, 17, "rgba(0,0,0,0.7)"); text(msg, _x, _y - 2, 11, ok ? "#bbf7d0" : "#fca5a5", "center"); ctx.restore(); }
      text("J" + (p.idx + 1), _x, _y - 18, 10, col, "center");
    }
  });
}

/* ---------------------------------------------------------------- sprites */
function bar(x, y, w, h, f, col, back) {
  rect(x, y, w, h, back || "rgba(0,0,0,0.65)");
  rect(x + 1, y + 1, Math.max(0, (w - 2) * clamp(f, 0, 1)), h - 2, col);
}

function drawHero(p, time) {
  P(p.x, p.y, 0);
  const X = _x, Y = _y, s = _k * 1.5;
  ell(X, Y, 13 * s, 5 * s, "rgba(0,0,0,0.4)");
  const h = p.hero;
  const face = p.fx >= 0 ? 1 : -1;
  if (p.down) {
    rect(X - 14 * s, Y - 8 * s, 28 * s, 8 * s, shade(h.col, 0.6));
    rect(X + face * 10 * s - 5 * s, Y - 11 * s, 10 * s, 9 * s, "#d9b48a");
    ctx.font = "bold 10px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fecaca";
    ctx.fillText(p.reviveT > 0 ? "Relève..." : "Tombé " + Math.max(0, Math.ceil(p.respawn)), X, Y - 16 * s);
    if (p.reviveT > 0) { ctx.strokeStyle = "#a7f3d0"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(X, Y - 6 * s, 14 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(p.reviveT / 1.8, 0, 1)); ctx.stroke(); }
    return;
  }
  ctx.save();
  if (p.invul > 0 && p.dash <= 0 && Math.floor(time * 18) % 2 === 0) ctx.globalAlpha = 0.5;
  if (p.rampage > 0) {
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(X, Y - 16 * s, 2, X, Y - 16 * s, 34 * s);
    g.addColorStop(0, "rgba(255,230,90,0.55)"); g.addColorStop(1, "rgba(255,200,40,0)");
    ctx.fillStyle = g; ctx.fillRect(X - 40, Y - 60, 80, 80); ctx.restore();
  }
  const flash = p.flash > 0;
  const bob = p.moving ? Math.abs(Math.sin(p.anim * 13)) * 2 * s : Math.sin(p.anim * 3) * 0.6 * s;
  const sw = p.moving ? Math.sin(p.anim * 13) * 3 * s : 0;
  const skin = flash ? "#ffffff" : "#f0c9a0";
  const body = flash ? "#ffffff" : h.col;
  if (p.id === "emilius") { rect(X - face * 12 * s - 3 * s, Y - 28 * s - bob, 6 * s, 15 * s, "#f97316"); rect(X - face * 12 * s - 2 * s, Y - 13 * s - bob, 4 * s, 3 * s + (p.moving ? 3 : 0), "rgba(255,200,60,0.9)"); }
  // legs
  rect(X - 6 * s, Y - 9 * s + (sw > 0 ? -sw : 0), 5 * s, 9 * s, flash ? "#fff" : shade(h.id === "marius" ? "#3b82f6" : "#475569", 1));
  rect(X + 1 * s, Y - 9 * s + (sw < 0 ? sw : 0), 5 * s, 9 * s, flash ? "#fff" : shade(h.id === "marius" ? "#3b82f6" : "#475569", 0.85));
  // torso
  rect(X - 8 * s, Y - 23 * s - bob, 16 * s, 14 * s, body);
  rect(X - 8 * s, Y - 23 * s - bob, 16 * s, 3 * s, shade(h.col, 1.25));
  rect(X - 3 * s, Y - 22 * s - bob, 6 * s, 12 * s, flash ? "#fff" : (h.id === "marius" ? "#3b82f6" : h.acc));
  rect(X - 8 * s, Y - 12 * s - bob, 16 * s, 2 * s, "#1e293b");
  // head
  rect(X - 6 * s, Y - 34 * s - bob, 12 * s, 11 * s, skin);
  rect(X - 6 * s + (face > 0 ? 6 * s : 1 * s), Y - 30 * s - bob, 2 * s, 2 * s, "#1e293b");
  if (h.id === "guillaumus") { rect(X - 7 * s, Y - 36 * s - bob, 14 * s, 6 * s, flash ? "#fff" : "#cbd5e1"); rect(X - 5 * s, Y - 31 * s - bob, 10 * s, 2 * s, "rgba(34,211,238,0.9)"); }
  else if (h.id === "emilius") { rect(X - 6 * s, Y - 36 * s - bob, 12 * s, 4 * s, flash ? "#fff" : "#2a2a30"); rect(X - 6 * s, Y - 31 * s - bob, 12 * s, 3 * s, "rgba(250,204,21,0.9)"); }
  else if (h.id === "luigus") { rect(X - 7 * s, Y - 37 * s - bob, 14 * s, 5 * s, flash ? "#fff" : "#10b981"); rect(X + (face > 0 ? 2 : -9) * s, Y - 33 * s - bob, 7 * s, 2 * s, "#047857"); }
  else { rect(X - 7 * s, Y - 37 * s - bob, 14 * s, 5 * s, flash ? "#fff" : "#ef4444"); rect(X + (face > 0 ? 2 : -9) * s, Y - 33 * s - bob, 7 * s, 2 * s, "#b91c1c"); rect(X - 4 * s, Y - 27 * s - bob, 8 * s, 2 * s, "#3a2a18"); }
  // arms and weapon
  rect(X - 11 * s, Y - 22 * s - bob, 3 * s, 9 * s, skin);
  rect(X + 8 * s, Y - 22 * s - bob, 3 * s, 9 * s, skin);
  ctx.save();
  ctx.translate(X, Y - 17 * s - bob);
  ctx.rotate(Math.atan2(p.fy * 0.78, p.fx));
  rect(4 * s, -2.5 * s, 18 * s, 5 * s, "#1f2937");
  rect(18 * s, -2.5 * s, 5 * s, 5 * s, p.rampage > 0 ? "#fde047" : h.acc);
  if (p.flash2 > 0) { ell(26 * s, 0, 6 * s, 4 * s, "rgba(255,240,160,0.9)"); }
  ctx.restore();
  ctx.restore();
  // marker above
  const mc = p.idx === 0 ? "#38bdf8" : "#facc15";
  ctx.fillStyle = mc; ctx.beginPath(); ctx.moveTo(X, Y - 41 * s - bob); ctx.lineTo(X - 5, Y - 48 * s - bob); ctx.lineTo(X + 5, Y - 48 * s - bob); ctx.closePath(); ctx.fill();
  ctx.font = "bold 9px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#0b1020"; ctx.fillText(String(p.idx + 1), X, Y - 44 * s - bob);
  if (p.dash > 0) { ctx.globalAlpha = 0.35; rect(X - p.dvx * 22 - 8 * s, Y - 22 * s - p.dvy * 8, 16 * s, 22 * s, h.col); ctx.globalAlpha = 1; }
}

function drawEnemy(e, time) {
  P(e.x, e.y, 0);
  const X = _x, Y = _y, s = _k * 1.35;
  const col = e.flash > 0 ? "#ffffff" : e.def.col;
  const dead = e.dead;
  if (dead) ctx.globalAlpha = clamp(e.deadT / 0.35, 0, 1);
  ell(X, Y, e.r * 1.05 * s, e.r * 0.4 * s, "rgba(0,0,0,0.38)");
  const fl = e.fx >= 0 ? 1 : -1;
  const hop = Math.abs(Math.sin(e.anim * 9)) * 3 * s;
  if (e.type === "parasite") {
    ell(X, Y - 9 * s - hop, 11 * s, 9 * s, col);
    ell(X - 3 * s, Y - 12 * s - hop, 4 * s, 3 * s, "rgba(255,255,255,0.35)");
    ell(X + fl * 4 * s, Y - 10 * s - hop, 3.4 * s, 3.4 * s, "#fff");
    ell(X + fl * 5 * s, Y - 10 * s - hop, 1.6 * s, 1.6 * s, "#111");
    ell(X - fl * 3 * s, Y - 10 * s - hop, 3.4 * s, 3.4 * s, "#fff");
    ell(X - fl * 2 * s, Y - 10 * s - hop, 1.6 * s, 1.6 * s, "#111");
    for (let i = -1; i <= 1; i += 2) rect(X + i * 6 * s, Y - 3 * s, 2 * s, 3 * s + Math.sin(e.anim * 14 + i) * 1.5, shade(e.def.col, 0.6));
  } else if (e.type === "molosse") {
    const w = 15 * s;
    rect(X - w, Y - 17 * s - hop * 0.5, w * 2, 11 * s, col);
    rect(X - w, Y - 17 * s - hop * 0.5, w * 2, 3 * s, shade(e.def.col, 1.3));
    for (let i = 0; i < 4; i++) rect(X - w + 2 * s + i * 8 * s, Y - 20 * s - hop * 0.5, 3 * s, 4 * s, "#3a0710");
    rect(X + fl * w - (fl > 0 ? 0 : 9 * s), Y - 21 * s - hop * 0.5, 9 * s, 9 * s, shade(e.def.col, 0.8));
    ell(X + fl * (w + 3 * s), Y - 17 * s - hop * 0.5, 2.2 * s, 2.2 * s, "#fde047");
    for (let i = 0; i < 4; i++) rect(X - w + 2 * s + i * 8 * s, Y - 7 * s, 3 * s, 7 * s + Math.sin(e.anim * 16 + i * 1.6) * 2.5, "#2a0a10");
    rect(X - fl * (w + 4 * s), Y - 15 * s, 5 * s, 2 * s, "#7a1020");
  } else if (e.type === "inquisitor") {
    const hv = Math.sin(e.anim * 3) * 2 * s;
    poly([X - 11 * s, Y - 2 * s - hv, X + 11 * s, Y - 2 * s - hv, X + 6 * s, Y - 27 * s - hv, X - 6 * s, Y - 27 * s - hv], col);
    poly([X - 11 * s, Y - 2 * s - hv, X - 5 * s, Y - 2 * s - hv, X - 2 * s, Y - 27 * s - hv, X - 6 * s, Y - 27 * s - hv], shade(e.def.col, 0.7));
    ell(X, Y - 31 * s - hv, 7 * s, 7.5 * s, shade(e.def.col, 0.55));
    ell(X + fl * 2 * s - 2 * s, Y - 31 * s - hv, 1.8 * s, 1.8 * s, "#fde68a"); ell(X + fl * 2 * s + 3 * s, Y - 31 * s - hv, 1.8 * s, 1.8 * s, "#fde68a");
    const ox = X + fl * 14 * s, oy = Y - 18 * s - hv + Math.sin(e.anim * 5) * 2;
    rect(ox - 1, oy - 4 * s, 2, 18 * s, "#3b2f6b");
    ell(ox, oy - 6 * s, 4 * s, 4 * s, "#fb7185");
    ctx.save(); ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(ox, oy - 6 * s, 1, ox, oy - 6 * s, 12 * s); g.addColorStop(0, "rgba(251,113,133,0.6)"); g.addColorStop(1, "rgba(251,113,133,0)"); ctx.fillStyle = g; ctx.fillRect(ox - 14, oy - 22, 28, 28); ctx.restore();
  } else if (e.type === "brute") {
    const sw = Math.sin(e.anim * 5) * 2 * s;
    rect(X - 14 * s, Y - 10 * s, 10 * s, 10 * s, shade(e.def.col, 0.6)); rect(X + 4 * s, Y - 10 * s, 10 * s, 10 * s, shade(e.def.col, 0.6));
    rect(X - 17 * s, Y - 36 * s, 34 * s, 28 * s, col);
    rect(X - 17 * s, Y - 36 * s, 34 * s, 5 * s, shade(e.def.col, 1.3));
    rect(X - 17 * s, Y - 36 * s, 5 * s, 28 * s, shade(e.def.col, 0.7));
    rect(X - 9 * s, Y - 30 * s, 18 * s, 14 * s, "#2a1a10");
    for (let i = 0; i < 3; i++) rect(X - 7 * s, Y - 28 * s + i * 4 * s, 14 * s, 1.5 * s, "#6b4a2a");
    ell(X - 5 * s, Y - 32 * s, 2.5 * s, 2.5 * s, "#fb7185"); ell(X + 5 * s, Y - 32 * s, 2.5 * s, 2.5 * s, "#fb7185");
    rect(X - 22 * s, Y - 32 * s + sw, 6 * s, 18 * s, shade(e.def.col, 0.8)); rect(X + 16 * s, Y - 32 * s - sw, 6 * s, 18 * s, shade(e.def.col, 0.8));
  }
  if (e.frozen > 0) { ctx.fillStyle = "rgba(160,210,255,0.5)"; ctx.fillRect(X - e.r * s, Y - e.r * 2 * s, e.r * 2 * s, e.r * 2 * s); }
  if (e.stun > 0) { ctx.fillStyle = "#fde047"; ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center"; ctx.fillText("* * *", X, Y - e.r * 2.3 * s + Math.sin(time * 8) * 2); }
  if (!dead && e.hp < e.maxHp) bar(X - 12 * s, Y - e.r * 2.3 * s - 6, 24 * s, 4, e.hp / e.maxHp, "#f87171");
  ctx.globalAlpha = 1;
}

function drawBoss(e, time) {
  P(e.x, e.y, 0);
  const X = _x, Y = _y, s = _k * e.r / 55;
  const d = e.def;
  const col = e.flash > 0 ? "#ffffff" : d.col;
  if (e.dead) ctx.globalAlpha = clamp(e.deadT / 1.6, 0, 1);
  ell(X, Y, e.r * 1.25 * _k, e.r * 0.5 * _k, "rgba(0,0,0,0.45)");
  const hv = Math.sin(time * 2 + e.x) * 4 * s;
  const lift = e.bid === "kassandrum" || e.bid === "imperator" ? 18 * s : 0;
  const oy = Y - lift + hv;
  if (e.bid === "leviathan") {
    ell(X, oy - 40 * s, 62 * s, 48 * s, col);
    ell(X - 18 * s, oy - 58 * s, 28 * s, 16 * s, "rgba(255,255,255,0.18)");
    ell(X + 34 * s, oy - 22 * s, 24 * s, 22 * s, shade(d.col, 0.8));
    for (let i = 0; i < 5; i++) { const a = -2.6 + i * 0.5; rect(X + Math.cos(a) * 52 * s - 5 * s, oy - 40 * s + Math.sin(a) * 40 * s - 8 * s, 11 * s, 16 * s, "#9ca3af"); }
    ell(X - 16 * s, oy - 46 * s, 17 * s, 17 * s, "#fff7d6"); ell(X - 20 * s, oy - 46 * s, 8 * s, 10 * s, d.eye); ell(X - 22 * s, oy - 46 * s, 4 * s, 7 * s, "#1c0a0a");
    ell(X - 6 * s, oy - 18 * s, 22 * s, 9 * s, "#2a0610");
    for (let i = 0; i < 6; i++) rect(X - 24 * s + i * 8 * s, oy - 25 * s, 4 * s, 7 * s, "#f3e8d0");
  } else if (e.bid === "kassandrum") {
    ell(X, oy - 52 * s, 44 * s, 40 * s, col);
    for (let i = 0; i < 3; i++) { ctx.strokeStyle = rgba("#e9d5ff", 0.5 - i * 0.12); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(X, oy - 52 * s, (52 + i * 10 + Math.sin(time * 6 + i) * 3) * s, -0.9, 0.9 + Math.PI, false); ctx.stroke(); }
    poly([X - 30 * s, oy - 50 * s, X - 54 * s, oy - 66 * s, X - 54 * s, oy - 34 * s], "#c4b5fd"); poly([X + 30 * s, oy - 50 * s, X + 54 * s, oy - 66 * s, X + 54 * s, oy - 34 * s], "#c4b5fd");
    ell(X - 12 * s, oy - 56 * s, 9 * s, 11 * s, "#fff"); ell(X + 12 * s, oy - 56 * s, 9 * s, 11 * s, "#fff");
    ell(X - 12 * s, oy - 55 * s, 4 * s, 7 * s, d.eye); ell(X + 12 * s, oy - 55 * s, 4 * s, 7 * s, d.eye);
    rect(X - 14 * s, oy - 36 * s, 28 * s, 5 * s, "#2a1048");
    poly([X - 20 * s, oy - 16 * s, X + 20 * s, oy - 16 * s, X + 8 * s, oy - 4 * s, X - 8 * s, oy - 4 * s], shade(d.col, 0.6));
  } else if (e.bid === "crux" || e.bid === "hillardum") {
    poly([X - 34 * s, oy, X + 34 * s, oy, X + 22 * s, oy - 60 * s, X - 22 * s, oy - 60 * s], col);
    poly([X - 34 * s, oy, X - 18 * s, oy, X - 12 * s, oy - 60 * s, X - 22 * s, oy - 60 * s], shade(d.col, 0.7));
    ell(X, oy - 70 * s, 20 * s, 21 * s, shade(d.col, 0.55));
    ell(X - 7 * s, oy - 72 * s, 4 * s, 4 * s, d.eye); ell(X + 7 * s, oy - 72 * s, 4 * s, 4 * s, d.eye);
    rect(X - 14 * s, oy - 50 * s, 28 * s, 6 * s, "#fde68a");
    rect(X + 26 * s, oy - 52 * s, 5 * s, 38 * s, "#d4b483"); rect(X + 18 * s, oy - 58 * s, 22 * s, 9 * s, "#f5f0e0");
    if (e.bid === "hillardum") { ell(X - 38 * s, oy - 26 * s, 9 * s, 6 * s, "#a7f3d0"); }
  } else if (e.bid === "massa") {
    const wob = Math.sin(time * 3) * 4;
    ell(X, oy - 46 * s, (74 + wob) * s, (56 - wob * 0.5) * s, col);
    for (let i = 0; i < 5; i++) { const a = -Math.PI + i * (Math.PI / 4) + Math.sin(time * 2 + i) * 0.1; ell(X + Math.cos(a) * 76 * s, oy - 30 * s + Math.sin(a) * 34 * s, 17 * s, 13 * s, shade(d.col, 0.85)); }
    ell(X - 26 * s, oy - 68 * s, 30 * s, 18 * s, "rgba(255,255,255,0.18)");
    [-30, 0, 30].forEach((dx, i) => { ell(X + dx * s, oy - 60 * s + (i === 1 ? -6 : 0) * s, 12 * s, 14 * s, "#fff7d6"); ell(X + dx * s, oy - 58 * s + (i === 1 ? -6 : 0) * s, 6 * s, 9 * s, d.eye); ell(X + dx * s, oy - 58 * s + (i === 1 ? -6 : 0) * s, 2.5 * s, 6 * s, "#1c0a0a"); });
    rect(X - 34 * s, oy - 28 * s, 68 * s, 10 * s, "#2a0610");
    for (let i = 0; i < 8; i++) rect(X - 32 * s + i * 8.5 * s, oy - 28 * s, 4 * s, 7 * s, "#f3e8d0");
  } else {
    ell(X, oy - 54 * s, 66 * s, 52 * s, col);
    for (let i = 0; i < 7; i++) { const a = -Math.PI + i * (Math.PI / 6); poly([X + Math.cos(a) * 60 * s - 5 * s, oy - 54 * s + Math.sin(a) * 46 * s, X + Math.cos(a) * 60 * s + 5 * s, oy - 54 * s + Math.sin(a) * 46 * s, X + Math.cos(a) * 82 * s, oy - 54 * s + Math.sin(a) * 66 * s], "#4a3f8f"); }
    ell(X - 20 * s, oy - 58 * s, 14 * s, 14 * s, d.eye); ell(X + 20 * s, oy - 58 * s, 14 * s, 14 * s, d.eye);
    ell(X - 20 * s, oy - 58 * s, 5 * s, 9 * s, "#1c0a1a"); ell(X + 20 * s, oy - 58 * s, 5 * s, 9 * s, "#1c0a1a");
    rect(X - 30 * s, oy - 30 * s, 60 * s, 8 * s, "#0b0720");
    for (let i = 0; i < 7; i++) rect(X - 28 * s + i * 9 * s, oy - 30 * s, 4 * s, 8 * s, "#ddd6fe");
  }
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(X, oy - 50 * s, 10, X, oy - 50 * s, 110 * s);
  g.addColorStop(0, rgba(d.eye, e.plan && e.moveT < 1 ? 0.28 : 0.12)); g.addColorStop(1, rgba(d.eye, 0));
  ctx.fillStyle = g; ctx.fillRect(X - 130 * s, oy - 170 * s, 260 * s, 220 * s);
  ctx.restore();
  if (e.frozen > 0 || e.slow > 0) { ctx.fillStyle = "rgba(160,210,255,0.3)"; ctx.fillRect(X - 70 * s, oy - 110 * s, 140 * s, 110 * s); }
  if (!e.dead && e.plan && (e.moveT < 1.6 || (game.mode === "strategy" && game.phase === "ordo"))) {
    ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fecaca";
    ctx.fillText("ANNONCE : " + MOVE_LABEL[e.plan.move], X, oy - 128 * s);
  }
  ctx.globalAlpha = 1;
}

function drawAlly(a, time) {
  P(a.x, a.y, 0);
  const X = _x, Y = _y, s = _k * 1.4;
  ell(X, Y, 10 * s, 4 * s, "rgba(0,0,0,0.35)");
  if (a.slime) {
    const sq = Math.sin(a.anim * 8) * 0.12;
    const body = a.flash > 0 ? "#ffffff" : "#4ade80";
    ell(X, Y - 8 * s * (1 + sq), 11 * s * (1 - sq), 9 * s * (1 + sq), body);
    ell(X - 3 * s, Y - 12 * s * (1 + sq), 4 * s, 2.5 * s, "rgba(255,255,255,0.55)");
    poly([X - 5 * s, Y - 15 * s, X - 3 * s, Y - 23 * s, X - 1 * s, Y - 15 * s], "#86efac"); poly([X + 1 * s, Y - 15 * s, X + 3 * s, Y - 23 * s, X + 5 * s, Y - 15 * s], "#86efac");
    ell(X - 4 * s, Y - 9 * s, 1.6 * s, 2.2 * s, "#052e16"); ell(X + 4 * s, Y - 9 * s, 1.6 * s, 2.2 * s, "#052e16");
    bar(X - 9 * s, Y - 27 * s, 18 * s, 3, a.hp / a.maxHp, "#34d399");
    return;
  }
  const bob = Math.abs(Math.sin(a.anim * 11)) * 1.5;
  const c = a.flash > 0 ? "#fff" : "#b91c1c";
  rect(X - 5 * s, Y - 8 * s, 4 * s, 8 * s, "#7f1d1d"); rect(X + 1 * s, Y - 8 * s, 4 * s, 8 * s, "#7f1d1d");
  rect(X - 7 * s, Y - 20 * s - bob, 14 * s, 12 * s, c);
  rect(X - 5 * s, Y - 28 * s - bob, 10 * s, 9 * s, "#f0c9a0");
  rect(X - 6 * s, Y - 31 * s - bob, 12 * s, 5 * s, "#9ca3af"); rect(X - 1 * s, Y - 34 * s - bob, 2 * s, 5 * s, "#dc2626");
  rect(X + (a.fx > 0 ? 6 : -11) * s, Y - 20 * s - bob, 5 * s, 12 * s, "#fbbf24");
  rect(X + (a.fx > 0 ? -2 : -1) * s, Y - 18 * s - bob, 2 * s, 14 * s, "#e5e7eb");
  bar(X - 9 * s, Y - 38 * s, 18 * s, 3, a.hp / a.maxHp, "#34d399");
}

function drawStruct(s, time) {
  const k0 = 1 - clamp(s.rise / 0.4, 0, 1);
  const x0 = s.c * TILE + 14, x1 = s.c * TILE + TILE - 14, y0 = s.r * TILE + 14, y1 = s.r * TILE + TILE - 14;
  const hurt = s.flash > 0;
  const tag = s.tag;
  if (s.organic) {
    P(s.x, s.y, 0);
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(_x, _y, 4, _x, _y, 52 * _k); g.addColorStop(0, "rgba(255,210,90,0.5)"); g.addColorStop(1, "rgba(255,210,90,0)");
    ctx.fillStyle = g; ctx.fillRect(_x - 60, _y - 40, 120, 80); ctx.restore();
  }
  if (tag === "FRONT") {
    box(x0, y0, x1, y1, 34 * k0, hurt ? "#fff" : "#e8f0ff", hurt ? "#fff" : "#9fb4d8", "#7088b0", 6);
    P(s.x, s.y + 24, 6 + 16 * k0); const fx = _x, fy = _y;
    ctx.strokeStyle = "#2c4f93"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fx - 12 * _k, fy - 6); ctx.lineTo(fx, fy + 3); ctx.lineTo(fx + 12 * _k, fy - 6); ctx.stroke();
    if (s.hp < s.maxHp * 0.5) { ctx.strokeStyle = "rgba(20,30,50,0.8)"; ctx.beginPath(); ctx.moveTo(fx - 8, fy - 14); ctx.lineTo(fx - 2, fy - 4); ctx.lineTo(fx - 8, fy + 2); ctx.stroke(); }
  } else if (tag === "SUPPORT") {
    box(x0 + 8, y0 + 8, x1 - 8, y1 - 8, 14 * k0, "#355e4a", "#264a38", "#1c3a2c", 6);
    box(x0 + 18, y0 + 18, x1 - 18, y1 - 18, 30 * k0, "#9ee9bd", "#6fc79b", "#4fa97c", 20);
    P(s.x, s.y, 56 * k0 + Math.sin(s.anim * 4) * 2); const ox = _x, oy = _y;
    ell(ox, oy, 7 * _k, 7 * _k, hurt ? "#fff" : "#bbf7d0");
    ctx.save(); ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(ox, oy, 1, ox, oy, 22); g.addColorStop(0, "rgba(134,239,172,0.7)"); g.addColorStop(1, "rgba(134,239,172,0)"); ctx.fillStyle = g; ctx.fillRect(ox - 24, oy - 24, 48, 48); ctx.restore();
  } else {
    const big = !!s.def.splash, flame = !!s.def.flame;
    box(x0, y0, x1, y1, 14 * k0, hurt ? "#fff" : flame ? "#7c2d12" : "#4a5878", flame ? "#431407" : "#323f5c", flame ? "#2a0d04" : "#26324a", 6);
    // head and barrel turned toward the target
    P(s.x, s.y, 28 * k0); const hx = _x, hy = _y, hk = _k;
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(Math.atan2(Math.sin(s.ang) * 0.78, Math.cos(s.ang)));
    const bw = big ? 12 : 6;
    ctx.fillStyle = shade(big ? "#8a4a22" : flame ? "#9a3412" : "#5a6e96", 0.9); ctx.fillRect(-12 * hk, -13 * hk, 24 * hk, 26 * hk);
    ctx.fillStyle = hurt ? "#fff" : big ? "#c06a30" : flame ? "#ea580c" : "#8da4d4"; ctx.fillRect(-12 * hk, -13 * hk, 24 * hk, 8 * hk);
    if (flame) {
      ctx.fillStyle = "#1c1917"; ctx.fillRect(4 * hk, -5 * hk, 22 * hk, 10 * hk);
      ctx.fillStyle = s.fireOn ? "#fde047" : "#78350f"; ctx.fillRect(24 * hk, -4 * hk, 5 * hk, 8 * hk);
    } else if (big) { ctx.fillStyle = "#2a1a10"; ctx.fillRect(4 * hk, -bw / 2 * hk, 30 * hk, bw * hk); ctx.fillStyle = "#fb923c"; ctx.fillRect(30 * hk, -bw / 2 * hk, 5 * hk, bw * hk); }
    else {
      ctx.fillStyle = "#22304d"; ctx.fillRect(4 * hk, -9 * hk, 26 * hk, 6 * hk); ctx.fillRect(4 * hk, 3 * hk, 26 * hk, 6 * hk);
      ctx.fillStyle = "#38bdf8"; ctx.fillRect(28 * hk, -9 * hk, 4 * hk, 6 * hk); ctx.fillStyle = "#f43f5e"; ctx.fillRect(28 * hk, 3 * hk, 4 * hk, 6 * hk);
    }
    ctx.restore();
  }
  // rank pips, shield and life
  P(s.x, s.y, 56);
  const px = _x, py = _y;
  for (let i = 0; i < s.rank; i++) rect(px - s.rank * 4 + i * 8, py - 6, 6, 4, "#fde047");
  if (s.shield > 0) { P(s.x, s.y, 0); ctx.strokeStyle = "rgba(125,211,252,0.7)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(_x, _y, 30 * _k, 30 * _k * VSC, 0, 0, Math.PI * 2); ctx.stroke(); }
  if (s.hp < s.maxHp) bar(px - 15, py - 14, 30, 4, s.hp / s.maxHp, s.hp / s.maxHp > 0.4 ? "#4ade80" : "#f87171");
  if (s.atrophia && s.tag === "ARTILLERY") { ctx.font = "bold 8px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fca5a5"; ctx.fillText("Atrophia", px, py - 18); }
}

function drawReactor(r, time) {
  const x0 = 10, x1 = TILE - 10, y0 = r * TILE + 10, y1 = r * TILE + TILE - 10;
  box(x0, y0, x1, y1, 12, "#34507e", "#233860", "#1b2c4d", 0);
  P(40, r * TILE + 40, 12); const bx = _x, by = _y, k = _k;
  const f = game.core / game.coreMax;
  rect(bx - 15 * k, by - 40 * k, 30 * k, 40 * k, "#bfe3ff");
  rect(bx - 15 * k, by - 40 * k, 30 * k, 6 * k, "#eaf6ff");
  rect(bx - 15 * k, by - 40 * k, 6 * k, 40 * k, "#7fb8ec");
  rect(bx - 6 * k, by - 34 * k, 12 * k, 28 * k, "#0b3b8c");
  rect(bx - 3 * k, by - 32 * k, 6 * k, 24 * k * Math.max(0.1, f), "#7dd3fc");
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(bx, by - 22 * k, 2, bx, by - 22 * k, 52 * k); g.addColorStop(0, "rgba(80,170,255," + (0.45 * f + 0.1) + ")"); g.addColorStop(1, "rgba(80,170,255,0)");
  ctx.fillStyle = g; ctx.fillRect(bx - 56, by - 80, 112, 100); ctx.restore();
}

function drawPickup(k, time) {
  P(k.x, k.y, 0);
  const X = _x, Y = _y, s = _k;
  const bob = 8 + Math.sin(time * 5 + k.x) * 2.5;
  ell(X, Y, 6 * s, 2.2 * s, "rgba(0,0,0,0.3)");
  if (k.life < 3 && Math.floor(time * 10) % 2) return;
  if (k.kind === "gold") { ell(X, Y - bob * s, 6 * s, 6 * s, "#fde68a"); ell(X, Y - bob * s, 3.5 * s, 3.5 * s, "#e0b44a"); }
  else if (k.kind === "vis") { ell(X, Y - bob * s, 6 * s, 6 * s, "#4ade80"); ell(X - 1.5 * s, Y - (bob + 1.5) * s, 2 * s, 2 * s, "#dcfce7"); ctx.save(); ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(X, Y - bob * s, 1, X, Y - bob * s, 14 * s); g.addColorStop(0, "rgba(74,222,128,0.5)"); g.addColorStop(1, "rgba(74,222,128,0)"); ctx.fillStyle = g; ctx.fillRect(X - 16, Y - bob * s - 16, 32, 32); ctx.restore(); }
  else { ctx.fillStyle = "#fb7185"; ctx.beginPath(); ctx.arc(X - 3 * s, Y - bob * s, 4 * s, 0, 7); ctx.arc(X + 3 * s, Y - bob * s, 4 * s, 0, 7); ctx.fill(); poly([X - 7 * s, Y - bob * s + 1, X + 7 * s, Y - bob * s + 1, X, Y - bob * s + 9 * s], "#fb7185"); }
}

function drawBullet(b) {
  P(b.x, b.y, 14);
  const X = _x, Y = _y, k = _k;
  P(b.x - b.vx * 0.03, b.y - b.vy * 0.03, 14);
  ctx.strokeStyle = rgba(b.col, 0.7); ctx.lineWidth = Math.max(2, b.r * 0.8 * k); ctx.beginPath(); ctx.moveTo(_x, _y); ctx.lineTo(X, Y); ctx.stroke();
  ell(X, Y, b.r * k, b.r * k, "#fff");
  ctx.save(); ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(X, Y, 1, X, Y, b.r * 3 * k); g.addColorStop(0, rgba(b.col, 0.7)); g.addColorStop(1, rgba(b.col, 0)); ctx.fillStyle = g; ctx.fillRect(X - 20, Y - 20, 40, 40); ctx.restore();
  P(b.x, b.y, 0); ell(_x, _y, b.r * _k, b.r * _k * 0.4, "rgba(0,0,0,0.3)");
}

function drawEBullet(b, time) {
  P(b.x, b.y, 12);
  const X = _x, Y = _y, k = _k;
  const r = b.r * k * (1 + 0.1 * Math.sin(time * 20));
  ell(X, Y, r * 1.2, r * 1.2, b.big ? "#f97316" : "#fb7185");
  ell(X, Y, r * 0.6, r * 0.6, "#fff7d6");
  ctx.save(); ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(X, Y, 1, X, Y, r * 3); g.addColorStop(0, "rgba(255,120,60,0.6)"); g.addColorStop(1, "rgba(255,120,60,0)"); ctx.fillStyle = g; ctx.fillRect(X - 30, Y - 30, 60, 60); ctx.restore();
  P(b.x, b.y, 0); ell(_x, _y, r, r * 0.4, "rgba(0,0,0,0.3)");
}

function drawWall(c, r, pal) {
  box(c * TILE + 2, r * TILE + 2, c * TILE + TILE - 2, r * TILE + TILE - 2, 46, shade(pal.wall, 1.15), shade(pal.wall, 0.8), shade(pal.wall, 0.6), 0);
  P(c * TILE + 40, r * TILE + TILE - 2, 22);
  rect(_x - 14 * _k, _y - 3, 28 * _k, 2, "rgba(0,0,0,0.25)"); rect(_x - 14 * _k, _y + 8 * _k, 28 * _k, 2, "rgba(0,0,0,0.25)");
}

function drawBeams() {
  game.beams.forEach((b) => {
    const f = b.t / b.life;
    if (b.kind === "ring") {
      P(b.x, b.y, 4);
      ctx.strokeStyle = rgba(b.col, 1 - f); ctx.lineWidth = 4 * (1 - f) + 1;
      ctx.beginPath(); ctx.ellipse(_x, _y, (20 + f * 150) * _k, (20 + f * 150) * _k * VSC, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (b.kind === "beam") {
      P(b.x, b.y, 18); const ax = _x, ay = _y; P(b.x2, b.y2, 18);
      ctx.save(); ctx.lineCap = "round";
      ctx.strokeStyle = rgba("#fde68a", 0.8 * (1 - f)); ctx.lineWidth = 16 * (1 - f) + 2; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(_x, _y); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255," + (1 - f) + ")"; ctx.lineWidth = 5 * (1 - f) + 1; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(_x, _y); ctx.stroke();
      ctx.restore();
    }
  });
}

function drawLinks() {
  ctx.save(); ctx.strokeStyle = "rgba(255,210,100,0.85)"; ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]);
  game.structs.forEach((s) => {
    if (!s.organic) return;
    (s.links || []).forEach((n) => {
      P(s.x, s.y, 20); const ax = _x, ay = _y; P(n.x, n.y, 20);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(_x, _y); ctx.stroke();
    });
  });
  ctx.restore();
}

/* ---------------------------------------------------------------- hud */
const BELT = { x: 480 - 88, y: 44, w: 56, h: 18, gap: 4 };
function beltRect(i) { return { x: BELT.x + i * (BELT.w + BELT.gap), y: BELT.y, w: BELT.w, h: BELT.h }; }

function text(t, x, y, size, col, align, weight) {
  ctx.font = (weight || "bold") + " " + size + "px 'Trebuchet MS', sans-serif";
  ctx.textAlign = align || "left";
  ctx.fillStyle = col;
  ctx.fillText(t, x, y);
}

function fitText(t, maxW, size) {
  ctx.font = "bold " + size + "px 'Trebuchet MS', sans-serif";
  if (ctx.measureText(t).width <= maxW) return [t];
  const words = t.split(" "), lines = [""];
  words.forEach((w) => { const cur = lines[lines.length - 1]; if (ctx.measureText((cur + " " + w).trim()).width <= maxW) lines[lines.length - 1] = (cur + " " + w).trim(); else lines.push(w); });
  return lines.slice(0, 2);
}

function drawCardFace(card, x, y, w, h, selected, cost, afford, p) {
  const def = CARDS[card.id];
  const col = CAT_COL[def.cat];
  const yy = selected ? y - 7 : y;
  rect(x, yy, w, h, "#111a38");
  rect(x, yy, w, 14, col);
  ctx.strokeStyle = selected ? "#ffe08a" : "rgba(224,180,74,0.5)"; ctx.lineWidth = selected ? 2.5 : 1; ctx.strokeRect(x + 0.5, yy + 0.5, w - 1, h - 1);
  text(def.cat === "TURRIS" ? "TURRIS" : def.cat === "STRATAGEMA" ? "STRATAGEMA" : def.cat, x + w - 4, yy + 11, 8, "#0b1020", "right");
  ctx.beginPath(); ctx.arc(x + 11, yy + 22, 9, 0, 7); ctx.fillStyle = afford ? "#1d4ed8" : "#991b1b"; ctx.fill(); ctx.strokeStyle = "#e0f2fe"; ctx.lineWidth = 1; ctx.stroke();
  text(String(cost), x + 11, yy + 26, 11, "#fff", "center");
  const lines = fitText(def.name, w - 8, 9);
  lines.forEach((l, i) => text(l, x + w / 2, yy + 40 + i * 10, 9, afford ? "#f4ebd9" : "#9ca3af", "center"));
  if (card.forge > 1) text("+".repeat(card.forge - 1), x + w - 4, yy + 26, 10, "#fde047", "right");
}

function kitSlotRect(px, i) { const cw = Math.floor((468 - 116) / kitList().length) - 4; return { x: px + 112 + i * (cw + 4), y: 484, w: cw, h: 52 }; }

function drawKitSlots(p, x, y, w) {
  kitList().forEach((id, i) => {
    const k = KIT[id], r = kitSlotRect(x, i), sel = (p.kitSel || 0) === i, n = p.kit ? p.kit[id] : 0;
    const yy = sel ? r.y - 7 : r.y;
    rect(r.x, yy, r.w, r.h, n > 0 ? "#111a38" : "#0b1022");
    rect(r.x, yy, r.w, 14, n > 0 ? k.col : "#475569");
    ctx.strokeStyle = sel ? "#ffe08a" : "rgba(224,180,74,0.5)"; ctx.lineWidth = sel ? 2.5 : 1; ctx.strokeRect(r.x + 0.5, yy + 0.5, r.w - 1, r.h - 1);
    text(String(n), r.x + r.w - 5, yy + 12, 11, "#0b1020", "right");
    fitText(k.short || k.name, r.w - 6, 9).forEach((l, j) => text(l, r.x + r.w / 2, yy + 31 + j * 10, 9, n > 0 ? "#f4ebd9" : "#6b7280", "center"));
  });
}

function drawPlayerPanel(p, x, w) {
  const y = 474, h = 66;
  rect(x, y, w, h, "rgba(8,12,32,0.92)");
  ctx.strokeStyle = p.idx === 0 ? "#38bdf8" : "#facc15"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  text("J" + (p.idx + 1) + " " + p.hero.name.toUpperCase(), x + 8, y + 15, 11, p.idx === 0 ? "#7dd3fc" : "#fde68a");
  text("Niv " + saveData.heroes[p.id].level, x + 8, y + 28, 10, "#cbd5e1");
  bar(x + 8, y + 33, 96, 9, p.hp / p.maxHp, p.hp / p.maxHp > 0.35 ? "#4ade80" : "#f87171");
  text(Math.ceil(p.hp) + "/" + p.maxHp, x + 56, y + 41, 8, "#fff", "center");
  if (p.rampage > 0) { bar(x + 8, y + 46, 96, 7, p.rampage / 8, "#fde047"); text("RAMPAGE!", x + 56, y + 62, 9, "#fde047", "center"); }
  else {
    const th = playerHas(p, "RAMPAGE_DISCOUNT") ? 80 : 100;
    bar(x + 8, y + 46, 96, 7, game.furor / th, game.furor >= th ? "#fde047" : "#f97316");
    text(game.furor >= th ? "FUROR PRÊT" : "Furor", x + 56, y + 62, 9, game.furor >= th ? "#fde047" : "#94a3b8", "center");
  }
  if (game.mode === "bastion") { drawKitSlots(p, x, y, w); }
  const n = game.mode === "bastion" ? 0 : game.mode === "strategy" ? HAND_STRATEGY : HAND_ACTION;
  const cw = Math.floor((w - 116) / Math.max(1, n)) - 4, ch = 52;
  for (let i = 0; i < n; i++) {
    const cx = x + 112 + i * (cw + 4);
    const card = p.hand[i];
    if (!card) { ctx.strokeStyle = "rgba(100,116,139,0.4)"; ctx.setLineDash([3, 3]); ctx.strokeRect(cx + 0.5, y + 9.5, cw - 1, ch - 1); ctx.setLineDash([]); continue; }
    const cost = cardCost(p, CARDS[card.id]);
    drawCardFace(card, cx, y + 10, cw, ch, i === p.sel, cost, game.vis >= cost, p);
  }
  if (p.down) { rect(x, y, w, h, "rgba(60,0,10,0.6)"); text("TOMBÉ : relève dans " + Math.max(0, Math.ceil(p.respawn)) + " s" + (game.reinforce > 0 ? "" : " (plus de renfort)"), x + w / 2, y + 38, 13, "#fecaca", "center"); }
  if (((game.mode === "strategy" && game.phase === "ordo") || (game.mode === "bastion" && game.phase === "prep")) && p.ready) text("PRÊT", x + w - 10, y + 62, 13, "#86efac", "right");
}

function drawHud(time) {
  // top bar
  rect(0, 0, VIEW_W, 64, "rgba(6,10,28,0.94)");
  rect(0, 63, VIEW_W, 2, "#8a6a1e");
  text("DEFENSE HEALTH", 14, 14, 10, "#7dd3fc");
  bar(14, 19, 312, 15, game.core / game.coreMax, "#3ea6ff");
  text(Math.ceil(game.core) + " / " + game.coreMax, 320, 31, 11, "#fff", "right");
  // vis cells
  if (game.mode === "bastion") {
    text("BOURSE", 14, 53, 10, "#fde68a");
    text(purseTotal() + " denarii", 62, 54, 11, "#fff");
    text("Mode Campagne", 228, 54, 10, "#94a3b8", "right");
  } else {
    text("VIS", 14, 53, 10, "#86efac");
    for (let i = 0; i < VIS_MAX; i++) {
      const f = clamp(game.vis - i, 0, 1);
      rect(40 + i * 18, 42, 14, 14, "rgba(255,255,255,0.12)");
      if (f > 0) rect(40 + i * 18, 42 + 14 * (1 - f), 14, 14 * f, game.scramble > 0 ? "#c084fc" : "#4ade80");
    }
    text(Math.floor(game.vis) + "/" + VIS_MAX, 228, 54, 10, "#cbd5e1");
  }
  // centre
  text(game.locus.name.toUpperCase(), 480, 16, 13, "#ffd36a", "center");
  let info;
  if (game.endless) info = "ASSAUT SANS FIN : VAGUE " + Math.max(1, game.waveIdx + 1) + "   ENNEMIS " + liveMinions().length;
  else if (game.bossStarted) info = "BOSS   ENNEMIS " + liveMinions().length;
  else info = "VAGUE " + Math.max(1, game.waveIdx + 1) + " SUR " + game.locus.waves.length + "   ENNEMIS " + (liveMinions().length + game.spawnQ.length);
  text(info, 480, 32, 10, "#cbd5e1", "center");
  const list = ownedConsumables();
  for (let i = 0; i < 3; i++) {
    const r = beltRect(i), it = list[i];
    rect(r.x, r.y, r.w, r.h, it ? "rgba(224,180,74,0.2)" : "rgba(255,255,255,0.06)");
    ctx.strokeStyle = it ? "#e0b44a" : "rgba(255,255,255,0.15)"; ctx.lineWidth = 1; ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    text((i + 1) + (it ? " " + it.short + " x" + saveData.cons[it.id] : ""), r.x + r.w / 2, r.y + 13, 9, it ? "#fde68a" : "#64748b", "center");
  }
  if (game.scramble > 0) text("BROUILLAGE " + Math.ceil(game.scramble) + " s", 480, 62, 10, "#d8b4fe", "center");
  // right
  const th = game.players.some((q) => playerHas(q, "RAMPAGE_DISCOUNT")) ? 80 : 100;
  text("FUROR (RAMPAGE !)", 946, 14, 10, "#fdba74", "right");
  bar(634, 19, 312, 15, game.furor / th, game.furor >= th ? "#fde047" : "#f97316");
  text(Math.floor(game.furor) + " / " + th, 940, 31, 11, "#fff", "right");
  if (game.mode === "bastion") text("Butin du combat : +" + game.gold, 946, 54, 11, "#fde68a", "right");
  else text("DENARII : " + (saveData.denarii + game.gold) + "  (+" + game.gold + ")", 946, 54, 11, "#fde68a", "right");
  text("Renforts " + game.reinforce, 640, 54, 10, "#94a3b8", "left");
  // boss bars
  const bosses = game.enemies.filter((e) => e.boss);
  bosses.forEach((b, i) => {
    const y = 69 + i * 14;
    rect(180, y, 600, 11, "rgba(0,0,0,0.7)");
    rect(181, y + 1, 598 * clamp(b.hp / b.maxHp, 0, 1), 9, b.armor > 0.4 ? "#b91c1c" : "#dc2626");
    text("BOSS " + b.name, 190, y + 9, 9, "#fff");
    text(Math.ceil(Math.max(0, b.hp)) + " PV", 772, y + 9, 9, "#fff", "right");
  });
  // bottom
  rect(0, 470, VIEW_W, 74, "rgba(4,6,16,0.95)");
  rect(0, 470, VIEW_W, 2, "#8a6a1e");
  if (game.numPlayers === 2) { drawPlayerPanel(game.players[0], 6, 468); drawPlayerPanel(game.players[1], 486, 468); }
  else {
    drawPlayerPanel(game.players[0], 6, 468);
    const x = 486;
    rect(x, 474, 468, 66, "rgba(8,12,32,0.92)");
    ctx.strokeStyle = "rgba(224,180,74,0.4)"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, 474.5, 467, 65);
    text(game.mode === "bastion" ? "CAMPAGNE : STRATÉGIE ET ACTION" : game.mode === "strategy" ? "MODE STRATÉGIE : TOUR " + game.turn : "MODE ACTION", x + 10, 492, 11, "#ffd36a");
    text("Rempart + tourelle + pylône côte à côte = Organe Complet (+30 %)", x + 10, 508, 9, "#cbd5e1");
    text("Ennemis vaincus : " + game.kills + "   Organes complets : " + game.synergies, x + 10, 522, 9, "#94a3b8");
    text(game.mode === "bastion" ? (game.phase === "prep" ? "TIR = prêt   C = poser   V = suivant   ESQ. = reprendre" : "C = poser devant soi   V = suivant   1, 2, 3 : objets") : game.mode === "strategy" ? "TIR = prêt   C = jouer   V = carte suivante" : "Touches 1, 2, 3 : objets de la réserve", x + 10, 536, 9, "#64748b");
  }
  // strategy banner
  if (game.mode === "strategy" && game.phase === "ordo" && !game.banner) {
    rect(280, 84, 400, 22, "rgba(0,0,0,0.55)");
    text("PHASE D'ORDO : cartes jouables, le temps est suspendu", 480, 99, 12, "#ffe08a", "center");
  }
  if (game.mode === "bastion" && game.phase === "prep") {
    const left = Math.max(0, Math.ceil(game.prepT));
    rect(250, 76, 460, 40, "rgba(0,0,0,0.6)");
    text("PRÉPARATION : " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0"), 480, 94, 15, left <= 10 ? "#fca5a5" : "#ffe08a", "center");
    text("Posez objets sur tout le sol libre. T = saut de zone. TIR quand vous êtes prêt.", 480, 110, 10, "#e2e8f0", "center", "normal");
    bar(300, 116, 360, 5, game.prepT / Math.max(1, prepDuration()), "#facc15");
  }
  if (game.mode === "strategy" && game.phase === "resol") {
    bar(380, 84, 200, 8, game.resolT / RESOL_TIME, "#f97316");
  }
  if (game.banner) {
    const b = game.banner, f = b.t / b.life;
    const a = f < 0.15 ? f / 0.15 : f > 0.8 ? (1 - f) / 0.2 : 1;
    ctx.globalAlpha = clamp(a, 0, 1);
    rect(0, 196, VIEW_W, b.sub ? 66 : 48, "rgba(0,0,0,0.6)");
    text(b.txt, 480, 232, 28, "#ffe08a", "center");
    if (b.sub) text(b.sub, 480, 252, 12, "#e2e8f0", "center", "normal");
    ctx.globalAlpha = 1;
  }
}

/* ---------------------------------------------------------------- frame */
function renderGame() {
  const time = performance.now() / 1000;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (game.state === "title" || !game.locus || !game.grid.length) {
    if (titleGrid && COLS !== titleGrid[0].length) setWorld(LOCI[0]);
    if (!titleGrid) titleGrid = buildGrid(LOCI[0]);
    cam.x = 620; cam.y = 330; cam.z = 1; camClamp(1);
    updateView();
    drawRoom(LOCI[0].pal, "vulcanus", time);
    drawFloor(titleGrid, LOCI[0].pal, time, null);
    ctx.drawImage(vignette, 0, 0);
    return;
  }
  const pal = game.locus.pal;
  ctx.save();
  if (game.shake > 0) ctx.translate(rand(-1, 1) * game.shake * 0.6, rand(-1, 1) * game.shake * 0.6);
  updateView();
  drawRoom(pal, game.locus.id, time);
  drawFloor(game.grid, pal, time, game.dissonance);
  drawBuildHints(time);
  drawGates(time);
  drawZones(time);
  drawPlanPreview(time);
  drawTargets(time);
  drawLinks();
  // depth-sorted entities
  const items = [];
  const c0 = Math.max(0, Math.floor(view.x0 / TILE) - 1), c1 = Math.min(COLS - 1, Math.floor(view.x1 / TILE) + 1);
  const r0 = Math.max(0, Math.floor(view.y0 / TILE) - 1), r1 = Math.min(ROWS - 1, Math.floor(view.y1 / TILE) + 1);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const t = game.grid[r][c];
    if (t === 2) items.push({ y: r * TILE + TILE, d: () => drawWall(c, r, pal) });
    else if (t === 6) items.push({ y: r * TILE + TILE, d: () => drawReactor(r, time) });
  }
  const M = 140;
  game.structs.forEach((s) => { if (onView(s.x, s.y, M)) items.push({ y: s.y + 20, d: () => drawStruct(s, time) }); });
  game.players.forEach((p) => { if (onView(p.x, p.y, M)) items.push({ y: p.y, d: () => drawHero(p, time) }); });
  game.enemies.forEach((e) => { if (onView(e.x, e.y, e.boss ? 260 : M)) items.push({ y: e.y + (e.boss ? 20 : 0), d: () => (e.boss ? drawBoss(e, time) : drawEnemy(e, time)) }); });
  game.allies.forEach((a) => { if (onView(a.x, a.y, M)) items.push({ y: a.y, d: () => drawAlly(a, time) }); });
  game.pickups.forEach((k) => { if (onView(k.x, k.y, M)) items.push({ y: k.y, d: () => drawPickup(k, time) }); });
  game.bullets.forEach((b) => { if (onView(b.x, b.y, M)) items.push({ y: b.y + 10, d: () => drawBullet(b) }); });
  game.ebullets.forEach((b) => { if (onView(b.x, b.y, M)) items.push({ y: b.y + 10, d: () => drawEBullet(b, time) }); });
  items.sort((a, b) => a.y - b.y);
  items.forEach((it) => it.d());
  drawFlames(time);
  drawBeams();
  game.parts.forEach((q) => { if (!onView(q.x, q.y, 60)) return; P(q.x, q.y, q.z); const a = 1 - q.t / q.life; ctx.globalAlpha = clamp(a, 0, 1); rect(_x - q.size * _k / 2, _y - q.size * _k / 2, q.size * _k, q.size * _k, q.col); });
  ctx.globalAlpha = 1;
  game.texts.forEach((t) => {
    if (!onView(t.x, t.y, 200)) return;
    P(t.x, t.y, t.z);
    ctx.globalAlpha = clamp(1.4 - t.t / t.life, 0, 1);
    text(t.txt, _x, _y, t.big ? 17 : 11, t.col, "center");
    ctx.globalAlpha = 1;
  });
  ctx.restore();
  ctx.drawImage(vignette, 0, 0);
  drawHud(time);
  drawRadar(time);
  if (game.zoneMsg) { const m = game.zoneMsg; ctx.globalAlpha = clamp(1.8 - m.t, 0, 1); rect(380, 128, 200, 20, "rgba(0,0,0,0.65)"); text(m.txt, 480, 142, 12, "#e0f2fe", "center"); ctx.globalAlpha = 1; }
  if (game.state === "paused") { rect(0, 0, VIEW_W, VIEW_H, "rgba(0,0,0,0.35)"); }
}

// The jet of the flamethrower towers: a cone of flames, drawn from the tower to the end of its range
function drawFlames(time) {
  game.structs.forEach((s) => {
    if (!s.def.flame || !s.fireOn || !onView(s.x, s.y, s.range + 60)) return;
    const half = FLAME_HALF, R = s.range;
    P(s.x, s.y, 26); const ox = _x, oy = _y;
    const pts = [[ox, oy]];
    for (let i = 0; i <= 8; i++) { const a = s.ang - half + (half * 2) * i / 8; P(s.x + Math.cos(a) * R, s.y + Math.sin(a) * R, 4); pts.push([_x, _y]); }
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    P(s.x + Math.cos(s.ang) * R, s.y + Math.sin(s.ang) * R, 4);
    const g = ctx.createLinearGradient(ox, oy, _x, _y);
    g.addColorStop(0, "rgba(255,245,170,1)"); g.addColorStop(0.5, "rgba(255,140,40,0.75)"); g.addColorStop(1, "rgba(220,40,20,0.12)");
    ctx.fillStyle = g; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill();
    // a flickering inner flame
    const f = 0.75 + 0.25 * Math.sin(time * 40 + s.x);
    ctx.fillStyle = "rgba(255,255,220," + (0.35 * f) + ")";
    ctx.beginPath(); ctx.moveTo(ox, oy);
    for (let i = 3; i <= 5; i++) { const a = s.ang - half + (half * 2) * i / 8; P(s.x + Math.cos(a) * R * 0.6 * f, s.y + Math.sin(a) * R * 0.6 * f, 12); ctx.lineTo(_x, _y); }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  });
  // burning enemies: a small flame over them
  game.enemies.forEach((e) => {
    if (e.dead || !(e.burnT > 0) || !onView(e.x, e.y, 80)) return;
    P(e.x, e.y, e.r * 1.6);
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const f = 0.7 + 0.3 * Math.sin(time * 30 + e.x);
    ell(_x, _y, 6 * _k * f, 9 * _k * f, "rgba(255,150,40,0.55)");
    ell(_x, _y + 2, 3 * _k * f, 5 * _k * f, "rgba(255,240,150,0.7)");
    ctx.restore();
  });
}
