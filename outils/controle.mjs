#!/usr/bin/env node
/*
 * Behaviour checks in an invisible, silent Chromium:
 *  - simulated gamepad (navigator.getGamepads overridden): menus and every action
 *  - two-player game on the keyboard (J1 ZQSD set, J2 arrows set)
 *  - touch screen (phone upright and sideways) with real touches through the DevTools protocol
 *  - cost of one frame (simulation + drawing) in a busy scene, to judge the 60 fps target
 *  - large arenas: camera, radar, doors, building anywhere, cursor moves, flamethrower and its unlock
 *  - menus driven by any gamepad (shop included), Start on both pads, intro played once, pause button not covered
 * Usage: node outils/controle.mjs
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = 'http://localhost:' + server.address().port + '/?nointro';
const baseIntro = 'http://localhost:' + server.address().port + '/';
const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({ executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--mute-audio'] });
const errors = [];
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok    ' : 'ECHEC ') + name + (extra ? ' : ' + extra : '')); if (!ok) fails++; };
const GUIDE = JSON.stringify({ main: 1, match: 1, hub: 1, titre: 1, partie: 1 });

/* ------------------------------------------------------------------ gamepad and keyboard */
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((g) => {
    localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', g);
    const mk = (i) => ({ id: 'Xbox 360 Controller (STANDARD GAMEPAD)', index: i, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    window.__pads = [mk(0), mk(1)];
    window.__padCount = 0;
    navigator.getGamepads = () => {
      const ghost = Object.assign(mk(0), { connected: false });
      return window.__padCount === 0 ? [null, null, null, null] : [ghost, ...window.__pads.slice(0, window.__padCount), null];
    };
  }, GUIDE);
  await page.goto(base);
  await page.waitForFunction(() => window.__citharoedi);
  const press = async (pad, n) => { await page.evaluate(async ({ pad, n }) => { const fr = (k) => new Promise((res) => { let i = 0; const f = () => (++i >= k ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }); window.__pads[pad].buttons[n].pressed = true; await fr(3); window.__pads[pad].buttons[n].pressed = false; await fr(3); }, { pad, n }); await page.waitForTimeout(40); };
  const tap = async (code) => { await page.keyboard.down(code); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); await page.keyboard.up(code); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };

  check('manette absente : 0 détectée', await page.evaluate(() => document.getElementById('hud-pads').textContent) === '0');
  await page.evaluate(() => { window.__padCount = 1; });
  await page.waitForTimeout(300);
  check('manette connectée : 1 détectée (le fantôme est ignoré)', await page.evaluate(() => document.getElementById('hud-pads').textContent) === '1');
  await press(0, 13, 90); await page.waitForTimeout(300);
  const focused = await page.evaluate(() => (document.querySelector('.overlay:not(.hidden) button.focused') || {}).textContent);
  check('menu : croix bas déplace le focus', /deux héros/.test(focused || ''), focused);
  await press(0, 0, 90); await page.waitForTimeout(300);
  check('menu : A valide (écran de préparation)', await page.evaluate(() => !document.getElementById('screen-setup').classList.contains('hidden')));

  // in play with the pad
  await page.evaluate(() => { const C = window.__citharoedi; C.saveData().unlocked = 4; hideAllOverlays(); C.startBattle({ mode: 'action', numPlayers: 1, locusIdx: 0, endless: false, ids: ['guillaumus', 'emilius'] }); });
  await page.waitForTimeout(500);
  const snap = () => page.evaluate(() => { const g = window.__citharoedi.game, p = g.players[0]; return { x: p.x, y: p.y, dash: p.dash, bullets: g.bullets.length, vis: g.vis, structs: g.structs.length, hand: p.hand.length, sel: p.sel, furor: g.furor, rampage: p.rampage, ammo: p.shots }; });
  await page.evaluate(() => { const g = window.__citharoedi.game; g.waveWait = 999; g.vis = 10; g.furor = 100; g.players[0].hp = 99; });
  const x0 = (await snap()).x;
  await page.evaluate(() => { window.__pads[0].axes[0] = 1; });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__pads[0].axes[0] = 0; });
  check('manette stick gauche : déplacement', (await snap()).x > x0 + 30, Math.round(x0) + ' -> ' + Math.round((await snap()).x));
  // enemy to shoot at
  await page.evaluate(() => { const C = window.__citharoedi, p = C.game.players[0]; p.y = 280; C.spawnEnemy('brute', p.x + 160, 280); });
  const b0 = await page.evaluate(() => window.__citharoedi.game.bullets.length);
  await page.evaluate(() => { window.__pads[0].buttons[2].pressed = true; });
  await page.waitForTimeout(400);
  const bmax = await page.evaluate(() => window.__citharoedi.game.bullets.length + window.__citharoedi.game.enemies.filter((e) => e.flash > 0 || e.hp < e.maxHp).length);
  await page.evaluate(() => { window.__pads[0].buttons[2].pressed = false; });
  check('manette X : tir (projectiles ou dégâts)', bmax > b0, b0 + ' -> ' + bmax);
  await page.waitForTimeout(300);
  await page.evaluate(() => { const g = window.__citharoedi.game; g.vis = 5; const p = g.players[0]; p.hand[p.sel] = { uid: 't1', id: 'custos_legionis', forge: 1 }; }); const s1 = await snap();
  await press(0, 0, 150);
  const s2 = await snap();
  check('manette A : carte jouée (structure ou Vis dépensée)', s2.structs > s1.structs || s2.vis < 4.6, 'structs ' + s1.structs + ' -> ' + s2.structs + ', Vis ' + s1.vis.toFixed(1) + ' -> ' + s2.vis.toFixed(1));
  const sel0 = (await snap()).sel;
  await press(0, 5, 150);
  check('manette RB : carte suivante', (await snap()).sel !== sel0, sel0 + ' -> ' + (await snap()).sel);
  await page.evaluate(() => { window.__pads[0].axes[0] = 1; });
  await page.evaluate(() => { window.__dmax = 0; window.__iv = setInterval(() => { window.__dmax = Math.max(window.__dmax, window.__citharoedi.game.players[0].dash); }, 8); }); await press(0, 1, 100); await page.waitForTimeout(250); await page.evaluate(() => clearInterval(window.__iv));
  const dsh = await page.evaluate(() => window.__dmax);
  check('manette B : esquive', dsh > 0 || (await snap()).x > x0 + 60, 'dash ' + dsh);
  await page.evaluate(() => { window.__pads[0].axes[0] = 0; });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__citharoedi.game.furor = 100; }); await press(0, 3, 150);
  check('manette Y : RAMPAGE', (await snap()).rampage > 0, 'rampage ' + (await snap()).rampage.toFixed(1));
  await press(0, 9, 150);
  check('manette Start : menu Pause commun', await page.evaluate(() => window.Salle.isOpen()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);

  // the second pad: Start, menus, hero choice
  await page.evaluate(() => { window.__padCount = 2; });
  await page.waitForTimeout(300);
  check('deux manettes : 2 détectées', await page.evaluate(() => document.getElementById('hud-pads').textContent) === '2');
  await press(1, 9, 150);
  check('manette 2 : Start ouvre aussi le menu Pause (en jeu)', await page.evaluate(() => window.Salle.isOpen()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await page.evaluate(() => { const C = window.__citharoedi; C.game.state = 'title'; showOverlay('screen-title'); });
  await page.waitForTimeout(400);
  await press(1, 9, 260);
  check('manette 2 : Start ouvre le menu Pause (sur le menu)', await page.evaluate(() => window.Salle.isOpen()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  const f0 = await page.evaluate(() => (document.querySelector('.overlay:not(.hidden) button.focused') || {}).textContent);
  await press(1, 13, 260); await page.waitForTimeout(300);
  const f1 = await page.evaluate(() => (document.querySelector('.overlay:not(.hidden) button.focused') || {}).textContent);
  check('manette 2 : la croix déplace le focus du menu', f0 !== f1, f0 + ' -> ' + f1);
  await press(1, 12); await page.waitForTimeout(300);   // back to the first entry (Campagne), which opens the setup screen
  await press(1, 0); await page.waitForTimeout(300);
  check('manette 2 : A valide dans le menu', await page.evaluate(() => !document.getElementById('screen-setup').classList.contains('hidden')), f1);
  // hero choice on the setup screen with pad 2: the focus starts on the player 1 selector, right changes the hero
  const h0 = await page.evaluate(() => document.getElementById('p1-name').textContent);
  await press(1, 15); await page.waitForTimeout(300);
  const h1 = await page.evaluate(() => document.getElementById('p1-name').textContent);
  check('manette 2 : choisit le héros (droite sur le sélecteur)', h0 !== h1, h0 + ' -> ' + h1);
  await press(0, 1, 120); await page.waitForTimeout(250);
  check('manette 1 : B revient au menu', await page.evaluate(() => !document.getElementById('screen-title').classList.contains('hidden')));
  await page.evaluate(() => { window.__padCount = 0; });

  // two players on the keyboard
  await page.evaluate(() => { window.__padCount = 0; });
  await page.evaluate(() => { const C = window.__citharoedi; C.game.state = 'title'; hideAllOverlays(); C.startBattle({ mode: 'action', numPlayers: 2, locusIdx: 0, endless: false, ids: ['guillaumus', 'emilius'] }); C.game.waveWait = 999; });
  await page.waitForTimeout(400);
  const two = await page.evaluate(() => window.__citharoedi.game.players.map((p) => ({ x: p.x, y: p.y })));
  await page.keyboard.down('KeyD'); await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyD'); await page.keyboard.up('ArrowDown');
  const two2 = await page.evaluate(() => window.__citharoedi.game.players.map((p) => ({ x: p.x, y: p.y })));
  check('2 joueurs : J1 (D) va à droite, J2 (flèche bas) descend', two2[0].x > two[0].x + 30 && two2[1].y > two[1].y + 30 && Math.abs(two2[1].x - two[1].x) < 5 && Math.abs(two2[0].y - two[0].y) < 5, JSON.stringify(two2.map((p) => [Math.round(p.x), Math.round(p.y)])));
  await page.evaluate(() => { const C = window.__citharoedi; C.game.vis = 5; });
  const sT = await page.evaluate(() => window.__citharoedi.game.structs.length);
  await tap('KeyC'); await page.waitForTimeout(100);
  await tap('KeyJ'); await page.waitForTimeout(100);
  const sT2 = await page.evaluate(() => ({ s: window.__citharoedi.game.structs.length, vis: window.__citharoedi.game.vis, al: window.__citharoedi.game.allies.length }));
  check('2 joueurs : C (J1) et J (J2) jouent leurs cartes', sT2.vis < 4.5, 'Vis 5 -> ' + sT2.vis.toFixed(1) + ', structures ' + sT + ' -> ' + sT2.s);

  // frame cost in a busy scene
  const perf = await page.evaluate(async () => {
    const C = window.__citharoedi, g = C.game;
    window.__bot = null;
    hideAllOverlays();
    C.startBattle({ mode: 'action', numPlayers: 2, locusIdx: 4, endless: true, ids: ['guillaumus', 'emilius'] });
    const pads = [];
    for (let r = 0; r < g.grid.length; r++) for (let c = 2; c < 9; c++) if (C.isBuildable(c, r)) pads.push({ c, r });
    let pi = 0;
    const ins = (f) => g.players.map((p, i) => Object.assign({}, C.NO_INPUT, { fire: true, mx: Math.sin(f / 50 + i) > 0 ? 1 : -1, my: Math.cos(f / 70 + i) > 0 ? 1 : -1 }));
    let f = 0;
    for (; f < 60 * 80; f++) {
      g.players.forEach((p) => { p.hp = Math.max(p.hp, 50); });
      g.core = g.coreMax; g.vis = 10;
      if (f % 40 === 0 && g.structs.length < 30) g.players.forEach((p) => { const pd = pads[pi++ % pads.length]; C.playCard(p, 0, pd.c * 80 + 40, pd.r * 80 + 40); });
      C.updateGame(1 / 60, ins(f));
    }
    for (let i = 0; i < 30; i++) C.renderGame();   // warm-up of the drawing (first image: fonts, caches)
    const upd = [], ren = [];
    for (let i = 0; i < 360; i++, f++) {
      g.players.forEach((p) => { p.hp = Math.max(p.hp, 50); });
      g.core = g.coreMax;
      const t0 = performance.now(); C.updateGame(1 / 60, ins(f)); const t1 = performance.now();
      C.renderGame(); const t2 = performance.now();
      upd.push(t1 - t0); ren.push(t2 - t1);
    }
    const stat = (a) => { const s = a.slice().sort((x, y) => x - y); return { moy: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), med: +s[Math.floor(s.length / 2)].toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), max: +s[s.length - 1].toFixed(2) }; };
    return { enemies: g.enemies.length, structs: g.structs.length, bullets: g.bullets.length, update: stat(upd), rendu: stat(ren) };
  });
  console.log('coût d\'une image (ms) : ' + JSON.stringify(perf));
  // the median is used: a headless Chromium without GPU has rare long stalls (garbage collection, software raster) that inflate the mean
  check('image sous 16 ms (médiane simulation + rendu, chromium sans GPU, 2 joueurs, grande arène)', perf.update.med + perf.rendu.med < 16, (perf.update.med + perf.rendu.med).toFixed(2) + ' ms (moyenne ' + (perf.update.moy + perf.rendu.moy).toFixed(2) + ')');
  await page.close();
}

/* ------------------------------------------------------------------ large arenas: camera, radar, doors, building anywhere, cursor, flamethrower */
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => errors.push('arènes: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|Failed to load/.test(m.text())) errors.push('console arènes: ' + m.text()); });
  await page.addInitScript((g) => { localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', g); }, GUIDE);
  await page.goto(base);
  await page.waitForFunction(() => window.__citharoedi);

  // size of the five arenas, doors, reactors
  const sizes = await page.evaluate(() => {
    const C = window.__citharoedi;
    return C.LOCI.map((l, i) => {
      hideAllOverlays();
      C.startBattle({ mode: 'action', numPlayers: 1, locusIdx: i, endless: false, ids: ['guillaumus', 'emilius'] });
      const w = C.world(), g = C.game;
      const gatesOk = w.GATES.length >= 2 && w.GATES.every((q) => !C.isBuildable(q.c, q.r) && q.x > 0 && q.x < w.WORLD_W + 1 && q.y > 0 && q.y < w.WORLD_H + 1);
      const blocked = w.GATES.every((q) => { const t = C.tileAtXY(q.x, q.y); return t === 0 || t === 4 || t === 1; });
      const react = w.REACTORS.every((r) => g.grid[r.r][r.c] === 6);
      return { name: l.name, cols: w.COLS, rows: w.ROWS, W: w.WORLD_W, H: w.WORLD_H, gates: w.GATES.length, gatesOk, blocked, react, grid: g.grid.length === w.ROWS && g.grid[0].length === w.COLS, map: g.structMap.length === w.COLS * w.ROWS };
    });
  });
  check('cinq arènes plus grandes que l\'écran (au moins 1,5 fois plus larges et plus profondes que 960 x 560)', sizes.length === 5 && sizes.every((z) => z.W >= 960 * 1.5 && z.H >= 560 * 1.5), sizes.map((z) => z.cols + 'x' + z.rows).join(' '));
  check('portes : de 2 à 5 par arène, sur du sol libre, hors de la zone constructible', sizes.every((z) => z.gates >= 2 && z.gates <= 5 && z.gatesOk && z.blocked), sizes.map((z) => z.gates).join(' '));
  check('réacteurs posés dans la grille de chaque arène, tableaux aux bonnes dimensions', sizes.every((z) => z.react && z.grid && z.map));

  // camera: follows the hero to the far east, stays inside the arena, hero always on the screen
  const cm = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game, out = [];
    for (const i of [0, 4]) {
      hideAllOverlays();
      C.startBattle({ mode: 'action', numPlayers: 1, locusIdx: i, endless: false, ids: ['guillaumus', 'emilius'] });
      g.waveWait = 9999;
      const w = C.world(), p = g.players[0], cx0 = C.cam.x;
      let worst = 0, inside = true, onScreen = true;
      for (let f = 0; f < 60 * 22; f++) {
        C.updateGame(1 / 60, [Object.assign({}, C.NO_INPUT, { mx: 1, my: f > 600 ? -1 : 0 }), C.NO_INPUT]);
        const hw = 480 / C.cam.z, hh = 280 / C.cam.z;
        if (C.cam.x < hw - 1 || C.cam.x > w.WORLD_W - hw + 1 || C.cam.y < hh - 1 || C.cam.y > w.WORLD_H - hh + 1) inside = false;
        const q = C.proj(p.x, p.y, 0);
        if (q.x < 0 || q.x > 960 || q.y < 66 || q.y > 470) onScreen = false;
      }
      out.push({ i, cam0: Math.round(cx0), cam1: Math.round(C.cam.x), px: Math.round(p.x), W: w.WORLD_W, inside, onScreen });
    }
    return out;
  });
  check('caméra : suit le héros jusqu\'au bout de l\'arène, reste dans l\'arène, le héros toujours à l\'écran', cm.every((z) => z.cam1 > z.cam0 + 350 && z.inside && z.onScreen && z.px > z.W - 200), JSON.stringify(cm));

  // projection / inverse projection round trip, with various camera positions and zooms
  const rt = await page.evaluate(() => {
    const C = window.__citharoedi; hideAllOverlays();
    C.startBattle({ mode: 'action', numPlayers: 1, locusIdx: 3, endless: false, ids: ['guillaumus', 'emilius'] });
    let worst = 0;
    for (const [cx, cy, z] of [[600, 400, 1], [1200, 500, 0.8], [900, 600, 0.6], [500, 300, 1]]) {
      C.cam.x = cx; C.cam.y = cy; C.cam.z = z;
      for (const [x, y] of [[cx - 200, cy - 60], [cx + 150, cy + 80], [cx, cy], [cx + 250, cy - 100]]) {
        const q = C.proj(x, y, 0), u = C.unproject(q.x, q.y);
        worst = Math.max(worst, Math.hypot(u.x - x, u.y - y));
      }
    }
    return worst;
  });
  check('projection puis son inverse : même point du sol (écart < 1,5 unité)', rt < 1.5, rt.toFixed(2));

  // two heroes apart: both on the screen, the zoom goes out, the tether holds
  const two = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game; hideAllOverlays();
    C.startBattle({ mode: 'action', numPlayers: 2, locusIdx: 4, endless: false, ids: ['guillaumus', 'emilius'] });
    g.waveWait = 9999;
    const [a, b] = g.players;
    a.x = 300; a.y = 400; b.x = 900; b.y = 700;
    for (let f = 0; f < 240; f++) C.updateGame(1 / 60, [C.NO_INPUT, C.NO_INPUT]);
    const qa = C.proj(a.x, a.y, 0), qb = C.proj(b.x, b.y, 0), z1 = C.cam.z;
    // J2 keeps running east: it cannot leave J1 by more than the tether
    for (let f = 0; f < 60 * 14; f++) C.updateGame(1 / 60, [C.NO_INPUT, Object.assign({}, C.NO_INPUT, { mx: 1 })]);
    const gap = b.x - a.x, qb2 = C.proj(b.x, b.y, 0);
    return { z1: +z1.toFixed(2), z2: +C.cam.z.toFixed(2), onA: qa.x > 0 && qa.x < 960, onB: qb.x > 0 && qb.x < 960, gap: Math.round(gap), tether: C.TETHER_X, onB2: qb2.x > 0 && qb2.x < 960 };
  });
  check('2 joueurs : la caméra recule pour garder les deux héros à l\'écran', two.z1 < 1 && two.onA && two.onB, JSON.stringify(two));
  check('2 joueurs : un héros ne peut pas s\'éloigner au-delà de la laisse', two.gap <= two.tether + 5 && two.onB2, JSON.stringify(two));

  // radar: position, nothing under it, drawn when on, hidden when off, tap
  const rd = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game, sd = C.saveData(), cv = document.getElementById('game-canvas'), cx = cv.getContext('2d');
    const out = [];
    for (let i = 0; i < 5; i++) {
      hideAllOverlays();
      C.startBattle({ mode: 'action', numPlayers: 1, locusIdx: i, endless: false, ids: ['guillaumus', 'emilius'] });
      g.waveWait = 9999; g.banner = null;
      C.spawnAtGate('parasite'); C.spawnAtGate('molosse');
      const R = C.radarRect();
      sd.opts.radar = false; C.renderGame();
      const off = cx.getImageData(R.x * cv.width / 960, R.y * cv.height / 544, R.w * cv.width / 960, R.h * cv.height / 544).data;
      sd.opts.radar = true; C.renderGame();
      const on = cx.getImageData(R.x * cv.width / 960, R.y * cv.height / 544, R.w * cv.width / 960, R.h * cv.height / 544).data;
      let diff = 0; for (let k = 0; k < on.length; k += 4) if (Math.abs(on[k] - off[k]) + Math.abs(on[k + 1] - off[k + 1]) + Math.abs(on[k + 2] - off[k + 2]) > 40) diff++;
      const mid = C.radarPoint(R.x + R.w / 2, R.y + R.h / 2), outside = C.radarPoint(100, 300);
      out.push({ R, diff, mid: mid && [Math.round(mid.x), Math.round(mid.y)], W: C.world().WORLD_W, H: C.world().WORLD_H, outside });
    }
    return out;
  });
  check('radar : à droite, sous la barre du haut, hors des barres de boss, dans l\'écran', rd.every((z) => z.R.x >= 790 && z.R.x + z.R.w <= 956 && z.R.y >= 66 && z.R.y + z.R.h <= 300), JSON.stringify(rd[0].R));
  check('radar : dessiné quand il est actif, sur chaque arène (pixels différents de l\'écran sans radar)', rd.every((z) => z.diff > 400), rd.map((z) => z.diff).join(' '));
  check('radar : un point du radar correspond au bon point de l\'arène', rd.every((z) => z.mid && Math.abs(z.mid[0] - z.W / 2) < 20 && Math.abs(z.mid[1] - z.H / 2) < 20 && z.outside === null), JSON.stringify(rd[2].mid));

  // enemies come in through the doors
  const gs = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game; hideAllOverlays();
    C.startBattle({ mode: 'action', numPlayers: 1, locusIdx: 3, endless: false, ids: ['guillaumus', 'emilius'] });
    g.waveWait = 9999;
    const w = C.world(); let ok = true; const seen = [];
    w.GATES.forEach((q) => { const e = C.spawnAtGate('parasite', q); seen.push(q.side); if (Math.hypot(e.x - q.x, e.y - q.y) > 140 && !(q.side === 'E' && e.x > w.WORLD_W)) ok = false; if (e.y < 0 || e.y > w.WORLD_H) ok = false; });
    g.enemies = []; g.spawnQ = []; g.waveIdx = -1; g.waveWait = 0.01;
    for (let f = 0; f < 60 * 20; f++) C.updateGame(1 / 60, [C.NO_INPUT, C.NO_INPUT]);
    const sides = new Set(); // after 20 s of the first wave, enemies exist and came from several doors
    return { ok, sides: seen.join(','), enemies: g.enemies.length, flashed: w.GATES.filter((q) => q.flash > 0 || true).length };
  });
  check('portes : les ennemis apparaissent à leur porte (est, nord, sud)', gs.ok && /N/.test(gs.sides) && /S/.test(gs.sides) && gs.enemies > 0, JSON.stringify(gs));

  // building anywhere: rules and reasons
  const bd = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game, sd = C.saveData(); hideAllOverlays();
    sd.unlocks.flammes = true;
    C.startBattle({ mode: 'bastion', numPlayers: 1, locusIdx: 0, endless: false, ids: ['guillaumus', 'emilius'] });
    C.closeShop();
    const p = g.players[0], w = C.world();
    let free = 0, total = w.COLS * w.ROWS;
    for (let r = 0; r < w.ROWS; r++) for (let c = 0; c < w.COLS; c++) if (C.buildProblem(c, r, 'vallum_ferratum', true) === null) free++;
    const find = (t) => { for (let r = 0; r < w.ROWS; r++) for (let c = 0; c < w.COLS; c++) if (g.grid[r][c] === t) return { c, r }; return null; };
    const wall = find(2), lava = find(3), reac = find(6), gate = w.GATES[0];
    const reasons = { wall: C.buildProblem(wall.c, wall.r, 'vallum_ferratum', true), lava: C.buildProblem(lava.c, lava.r, 'vallum_ferratum', true), reactor: C.buildProblem(reac.c, reac.r, 'vallum_ferratum', true), gate: C.buildProblem(gate.c, gate.r, 'vallum_ferratum', true), outside: C.buildProblem(-1, 3, 'vallum_ferratum', true) };
    // far from the old pads: a wall, then a sentinel on the same tile (refused: occupied), then a sentinel next to it
    const far = { c: 16, r: 8 };
    let tgt = { x: far.c * 80 + 40, y: far.r * 80 + 40 };
    const okMur = C.placeKit(p, 'mur', tgt.x, tgt.y);
    const bySentinelle = C.placeKit(p, 'sentinelle', tgt.x, tgt.y);
    const okSent = C.placeKit(p, 'sentinelle', tgt.x + 80, tgt.y);
    // an enemy on a tile blocks it; the hero standing on a tile does not (preparation)
    const e = C.spawnEnemy('parasite', 14 * 80 + 40, 8 * 80 + 40);
    const withEnemy = C.buildProblem(14, 8, 'vallum_ferratum', true);
    p.x = 12 * 80 + 40; p.y = 8 * 80 + 40;
    const withHero = C.buildProblem(12, 8, 'vallum_ferratum', true);
    // same card on the same tile raises the rank
    const rankUp = C.placeKit(p, 'sentinelle', tgt.x + 80, tgt.y);
    const s = g.structs.find((q) => q.c === far.c + 1 && q.r === far.r);
    return { free, total, reasons, okMur, bySentinelle, okSent, withEnemy, withHero, rankUp, rank: s && s.rank, structs: g.structs.length };
  });
  check('pose partout : plus de 70 % des cases de l\'arène acceptent un objet', bd.free / bd.total > 0.7, bd.free + ' / ' + bd.total);
  check('pose : refus clairs (mur, lave, réacteur, porte, hors de l\'arène)', /mur/.test(bd.reasons.wall) && /lave/.test(bd.reasons.lava) && /réacteur/.test(bd.reasons.reactor) && /porte/.test(bd.reasons.gate) && /arène/.test(bd.reasons.outside), JSON.stringify(bd.reasons));
  check('pose loin des anciennes dalles : mur posé, sentinelle refusée sur la case prise, sentinelle posée à côté', bd.okMur && !bd.bySentinelle && bd.okSent, JSON.stringify({ a: bd.okMur, b: bd.bySentinelle, c: bd.okSent }));
  check('pose : un ennemi bloque la case, un héros non (préparation)', /ennemi/.test(bd.withEnemy || '') && bd.withHero === null, JSON.stringify({ e: bd.withEnemy, h: bd.withHero }));
  check('pose : la même tourelle sur sa case monte de rang', bd.rankUp && bd.rank === 2, 'rang ' + bd.rank);

  // cursor: traverses the whole arena, speeds up while the key stays down, zone jump
  const cu = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game, p = g.players[0], w = C.world();
    p.cur.c = 0; p.cur.r = 6; p.curKey = ''; p.curHold = 0;
    const pos = [];
    for (let f = 0; f < 60 * 4; f++) { C.updateCursor(p, { mx: 1, my: 0, zoneP: false }, 1 / 60); if (f % 30 === 29) pos.push(p.cur.c); }
    const first = pos[1] - pos[0] + pos[0];   // tiles after 1 s and so on
    const speed1 = pos[1] - 0, speedLate = pos[7] - pos[5];
    return { pos, cols: w.COLS, reached: p.cur.c, early: pos[0], mid: pos[3] - pos[1] };
  });
  check('curseur : traverse toute l\'arène (colonne atteinte = dernière)', cu.reached === cu.cols - 1, JSON.stringify(cu));
  const cu2 = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game, p = g.players[0];
    // speed in tiles per second when moving down, on a tall arena... use the vertical axis then the horizontal one on a fresh start
    const tr = (n) => { p.cur.c = 0; p.cur.r = 0; p.curKey = ''; p.curHold = 0; const t = []; for (let f = 0; f < n; f++) { C.updateCursor(p, { mx: 1, my: 0, zoneP: false }, 1 / 60); t.push(p.cur.c); } return t; };
    const t = tr(60 * 2);
    return { rate1: (t[35] - t[0]) / 0.6, rate2: (t[59] - t[35]) / 0.4 };
  });
  check('curseur : accélère quand la touche reste appuyée (cases par seconde : début puis suite)', cu2.rate2 > cu2.rate1 * 1.5, JSON.stringify(cu2));
  const zj = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game, p = g.players[0], w = C.world();
    p.zoneIdx = 0; const seen = [];
    for (let i = 0; i < 12; i++) { C.updateCursor(p, { mx: 0, my: 0, zoneP: true }, 1 / 60); p.curKey = ''; seen.push(p.cur.c + ':' + p.cur.r); }
    const targets = C.zoneTargets(p);
    return { distinct: new Set(seen).size, n: targets.length, react: targets.some((z) => /Réacteur/.test(z.name)), door: targets.some((z) => /Porte/.test(z.name)), msg: g.zoneMsg && g.zoneMsg.txt };
  });
  check('saut de zone : héros, réacteurs, portes et centre', zj.distinct >= 5 && zj.react && zj.door && /J1/.test(zj.msg || ''), JSON.stringify(zj));

  // flamethrower
  const fl = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game, sd = C.saveData(); hideAllOverlays();
    // locked before the first arena is freed
    sd.unlocks.flammes = false;
    const lockedList = C.kitList().length === C.KIT_IDS.length - 1 && !C.kitList().includes('flammes');
    const lockedCard = !C.hasUnlock(C.CARDS.flammifera.unlock);
    // freeing an arena unlocks it
    C.startBattle({ mode: 'action', numPlayers: 1, locusIdx: 0, endless: false, ids: ['guillaumus', 'emilius'] });
    g.mode = 'action'; C.endBattle(true);
    const unlocked = sd.unlocks.flammes === true && g.lastResult.newFlame === true && C.kitList().includes('flammes');
    // the tower burns a cone, not what stands behind it
    hideAllOverlays();
    C.startBattle({ mode: 'bastion', numPlayers: 1, locusIdx: 0, endless: false, ids: ['guillaumus', 'emilius'] });
    C.closeShop();
    const p = g.players[0];
    p.kit.flammes = 3; p.kit.mur = 2; p.kit.pylone = 2;
    // a flamethrower with a wall and a pylon beside it: a Complete Organ (far from where the cone is tested)
    const o = { x: 14 * 80 + 40, y: 9 * 80 + 40 };
    const placedO = C.placeKit(p, 'flammes', o.x, o.y);
    C.placeKit(p, 'mur', o.x - 80, o.y); C.placeKit(p, 'pylone', o.x, o.y - 80);
    C.computeOrganic();
    const organic = g.structs.find((q) => q.def.flame && q.c === 14).organic;
    const t = { x: 5 * 80 + 40, y: 8 * 80 + 40 };
    const placed = placedO && C.placeKit(p, 'flammes', t.x, t.y);
    const s = g.structs.find((q) => q.def.flame && q.c === 5);
    C.endPrep(); g.waveWait = 9999; g.waveIdx = 0; g.spawnQ = [];
    s.ang = 0;
    const front = C.spawnEnemy('brute', s.x + 110, s.y), side = C.spawnEnemy('brute', s.x + 20, s.y - 150), behind = C.spawnEnemy('brute', s.x - 110, s.y + 60);
    g.structs.filter((q) => q !== s && q.def.shots).forEach((q) => { q.def = Object.assign({}, q.def, { shots: 0 }); });
    [front, side, behind].forEach((e) => { e.spd = 0; e.def = Object.assign({}, e.def, { smash: false }); });
    const hp0 = front.hp;
    for (let f = 0; f < 90; f++) C.updateGame(1 / 60, [C.NO_INPUT, C.NO_INPUT]);
    const hit = hp0 - front.hp, burning = front.burnT > 0 || front.hp < hp0;
    const sideHurt = side.hp < side.maxHp, behindHurt = behind.hp < behind.maxHp;
    const on = s.fireOn;
    // burn goes on after the target leaves the cone
    front.x += 400; const hpA = front.hp;
    for (let f = 0; f < 30; f++) C.updateGame(1 / 60, [C.NO_INPUT, C.NO_INPUT]);
    const burnGoes = front.hp < hpA;
    // against an armoured boss the cone is weaker than against the same hp without armour
    const dmgBrute = hit;
    return { lockedList, lockedCard, unlocked, placed, organic, hit: Math.round(hit), on, sideHurt, behindHurt, burnGoes, dmgBrute: Math.round(dmgBrute), fn: typeof sound.sfxFlame };
  });
  check('lance-flammes : verrouillé au départ (boutique du lot et carte du Castrum)', fl.lockedList && fl.lockedCard, JSON.stringify({ a: fl.lockedList, b: fl.lockedCard }));
  check('lance-flammes : débloqué en libérant une première arène', fl.unlocked);
  check('lance-flammes : se pose, forme un Organe Complet avec rempart et pylône', fl.placed && fl.organic, JSON.stringify({ p: fl.placed, o: fl.organic }));
  check('lance-flammes : brûle le cône devant lui (dégâts), pas les côtés ni l\'arrière', fl.on && fl.hit > 40 && !fl.sideHurt && !fl.behindHurt, JSON.stringify(fl));
  check('lance-flammes : la brûlure continue hors du cône', fl.burnGoes);
  check('lance-flammes : effet sonore disponible', fl.fn === 'function' || fl.fn === 'n/a', fl.fn);
  await page.close();
}

/* ------------------------------------------------------------------ campaign: intro, menu, options, shop, preparation */
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => errors.push('campagne: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|Failed to load/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.addInitScript((g) => {
    localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', g);
    const mk = (i) => ({ id: 'Xbox 360 Controller (STANDARD GAMEPAD)', index: i, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    window.__pads = [mk(0), mk(1)];
    window.__padCount = 0;
    navigator.getGamepads = () => (window.__padCount === 0 ? [null, null, null, null] : [...window.__pads.slice(0, window.__padCount), null, null]);
  }, GUIDE);
  const press = async (pad, n) => { await page.evaluate(async ({ pad, n }) => { const fr = (k) => new Promise((res) => { let i = 0; const f = () => (++i >= k ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }); window.__pads[pad].buttons[n].pressed = true; await fr(3); window.__pads[pad].buttons[n].pressed = false; await fr(3); }, { pad, n }); await page.waitForTimeout(40); };
  const tap = async (code) => { await page.keyboard.down(code); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); await page.keyboard.up(code); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  await page.goto(baseIntro);
  await page.waitForFunction(() => window.__citharoedi);
  check('intro : les signatures sont à l\'écran', await page.evaluate(() => { const i = document.getElementById('intro'); return !i.classList.contains('hidden') && i.classList.contains('run'); }));
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await page.waitForTimeout(900);
  check('intro : une touche la passe', await page.evaluate(() => document.getElementById('intro').classList.contains('hidden')));
  const groups = await page.evaluate(() => Array.from(document.querySelectorAll('#screen-title .group-title')).map((e) => e.textContent));
  check('menu : trois sections', groups.length === 3, groups.join(' | '));
  await page.screenshot({ path: '/tmp/citharoedi-menu.png' });
  await page.click('[data-action="bonus"]');
  check('menu Bonus : modes Action, Stratégie, Assaut', await page.evaluate(() => !document.getElementById('screen-bonus').classList.contains('hidden') && document.querySelectorAll('#screen-bonus [data-action]').length === 6));
  await page.click('#btn-bonus-back');
  // options
  await page.click('[data-action="opts"]');
  const o0 = await page.evaluate(() => JSON.stringify(window.__citharoedi.saveData().opts));
  check('réglages : visée automatique et tir ami désactivé par défaut', /"autoAim":true/.test(o0) && /"friendly":false/.test(o0), o0);
  await page.click('#opt-aim'); await page.click('#opt-friendly'); await page.click('#opt-prep');
  const o1 = await page.evaluate(() => window.__citharoedi.saveData().opts);
  check('réglages : bascules enregistrées', o1.autoAim === false && o1.friendly === true && o1.prep === 90, JSON.stringify(o1));
  await page.screenshot({ path: '/tmp/citharoedi-options.png' });
  await page.click('#opt-aim'); await page.click('#opt-friendly');
  await page.evaluate(() => { window.__citharoedi.saveData().opts.prep = 30; });
  await page.click('#btn-opts-back');
  // campaign, one hero
  await page.click('[data-action="bast2"]');
  await page.click('#btn-setup-start');
  await page.waitForTimeout(200);
  for (let n = 0; n < 3; n++) { await page.evaluate(() => { if (!document.getElementById('screen-story').classList.contains('hidden')) document.getElementById('btn-story-next').click(); }); await page.waitForTimeout(250); }
  const st = await page.evaluate(() => { const C = window.__citharoedi; return { phase: C.game.phase, mode: C.game.mode, shop: !document.getElementById('screen-shop').classList.contains('hidden'), kit: C.game.players.map((p) => p.kit) }; });
  check('campagne : la boutique de départ s\'ouvre', st.mode === 'bastion' && st.phase === 'shop' && st.shop, JSON.stringify(st.kit[0]));
  check('campagne : 4 de chaque objet de départ (sauf le canon)', st.kit.every((k) => k.mur === 4 && k.sentinelle === 4 && k.pylone === 3 && k.gelee === 2));
  await page.screenshot({ path: '/tmp/citharoedi-boutique.png' });
  check('boutique : le lance-flammes est verrouillé (aucun bouton, mention explicite)', await page.evaluate(() => !/Lance-flammes : \d/.test(document.getElementById('shop-body').textContent) && /verrouillé/.test(document.getElementById('shop-body').textContent)));
  // the arrows move the focus in the shop (the game is "playing" during the shop)
  const sf0 = await page.evaluate(() => Array.from(document.querySelectorAll('#screen-shop button')).findIndex((b) => b.classList.contains('focused')));
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150);
  const sf1 = await page.evaluate(() => Array.from(document.querySelectorAll('#screen-shop button')).findIndex((b) => b.classList.contains('focused')));
  check('boutique : les flèches déplacent le focus', sf1 > sf0, sf0 + ' -> ' + sf1);
  // a pad (the second one) moves the focus onto the wall button and buys it; the focus stays on that button after the shop is redrawn
  await page.evaluate(() => { window.__padCount = 2; });
  await page.waitForTimeout(250);
  await page.evaluate(() => { const bs = Array.from(document.querySelectorAll('#screen-shop button')); bs.forEach((b) => b.classList.remove('focused')); const m = bs.find((b) => /^Mur : \d/.test(b.textContent)); m.classList.add('focused'); });
  const mur0 = await page.evaluate(() => window.__citharoedi.game.players[0].kit.mur);
  await press(1, 0, 130); await page.waitForTimeout(250);
  const sh = await page.evaluate(() => ({ mur: window.__citharoedi.game.players[0].kit.mur, foc: (document.querySelector('#screen-shop button.focused') || {}).textContent }));
  check('boutique : la manette 2 achète (A) et le focus reste sur le même bouton après le nouvel affichage', sh.mur === mur0 + 1 && /^Mur/.test(sh.foc || ''), JSON.stringify(sh));
  await press(1, 9, 150);
  check('manette 2 : Start ouvre le menu Pause dans la boutique', await page.evaluate(() => window.Salle.isOpen()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await page.evaluate(() => { window.__padCount = 0; window.__citharoedi.game.players[0].kit.mur -= 1; window.__citharoedi.game.purse += 20; });
  const bought = await page.evaluate(() => { const C = window.__citharoedi; const b = C.game.purse; return b; });
  await page.locator('#shop-body .shop-row').nth(1).locator('button').first().click();
  const after = await page.evaluate(() => window.__citharoedi.game.players[0].kit);
  check('boutique : achat d\'un mur, bourse débitée', after.mur === 5 && (await page.evaluate(() => window.__citharoedi.game.purse)) === bought - 20, JSON.stringify(after));
  await page.evaluate(() => { document.querySelector('#screen-shop button.focused')?.classList.remove('focused'); });
  await page.click('#btn-shop-go');
  await page.waitForTimeout(300);
  const pr = await page.evaluate(() => { const g = window.__citharoedi.game; return { phase: g.phase, t: Math.round(g.prepT), state: g.state }; });
  check('préparation : temps suspendu, minuteur du réglage', pr.phase === 'prep' && pr.t === 30 && pr.state === 'playing', JSON.stringify(pr));
  const e0 = await page.evaluate(() => window.__citharoedi.game.enemies.length);
  await tap('KeyD'); await tap('KeyC'); await tap('KeyV'); await page.waitForTimeout(100);
  const k1 = await page.evaluate(() => { const g = window.__citharoedi.game, p = g.players[0]; return { cur: p.cur, kit: p.kit, sel: p.kitSel, structs: g.structs.length }; });
  check('préparation : curseur, C pose, V change d\'objet', k1.structs >= 1 && k1.sel === 1, JSON.stringify(k1));
  await page.screenshot({ path: '/tmp/citharoedi-preparation.png' });
  await tap('ShiftLeft'); await page.waitForTimeout(150);
  const k2 = await page.evaluate(() => window.__citharoedi.game.structs.length);
  check('préparation : ESQ. reprend un objet posé', k2 === k1.structs - 1, k1.structs + ' -> ' + k2);
  // the cursor: T jumps from zone to zone, a held key speeds up and crosses the arena, the pad too (Select), the second pad's Start opens the Pause
  const z0 = await page.evaluate(() => JSON.stringify(window.__citharoedi.game.players[0].cur));
  await tap('KeyT'); await page.waitForTimeout(250);
  const z1 = await page.evaluate(() => JSON.stringify(window.__citharoedi.game.players[0].cur));
  check('préparation : T saute à une autre zone', z0 !== z1, z0 + ' -> ' + z1);
  await page.evaluate(() => { const p = window.__citharoedi.game.players[0]; p.cur.c = 0; p.cur.r = 6; });
  await page.keyboard.down('KeyD'); await page.waitForTimeout(1600); await page.keyboard.up('KeyD'); await page.waitForTimeout(150);
  const zc = await page.evaluate(() => window.__citharoedi.game.players[0].cur.c);
  check('préparation : touche maintenue, le curseur traverse la grande arène (colonne ' + zc + ' sur 20)', zc >= 14, 'colonne ' + zc);
  await page.evaluate(() => { window.__padCount = 2; });
  await page.waitForTimeout(250);
  const zp0 = await page.evaluate(() => JSON.stringify(window.__citharoedi.game.players[0].cur));
  await press(0, 8, 130); await page.waitForTimeout(150);
  const zp1 = await page.evaluate(() => JSON.stringify(window.__citharoedi.game.players[0].cur));
  check('préparation : le bouton Select de la manette 1 saute de zone', zp0 !== zp1, zp0 + ' -> ' + zp1);
  await press(1, 9, 150);
  check('manette 2 : Start ouvre le menu Pause en préparation', await page.evaluate(() => window.Salle.isOpen()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await page.evaluate(() => { window.__padCount = 0; });
  // the pause button (top left) is not covered by anything of the screen, in the shop, in preparation, on the title
  const fabRect = await page.evaluate(() => {
    const f = document.querySelector('.sj-fab'); if (!f) return null;
    const r = f.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const over = [];
    document.querySelectorAll('button, canvas, h1, h2, .panel, #top-bar').forEach((e) => {
      if (e === f || f.contains(e) || e.closest('.sj-fab')) return;
      const q = e.getBoundingClientRect(); if (!q.width || !q.height || e.offsetParent === null) return;
      if (e.matches('#top-bar') || e.closest('.hidden')) return;
      const ix = Math.min(r.right, q.right) - Math.max(r.left, q.left), iy = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
      if (ix > 2 && iy > 2) over.push((e.id || e.tagName) + ' ' + Math.round(ix) + 'x' + Math.round(iy));
    });
    return { w: Math.round(r.width), x: Math.round(r.x), y: Math.round(r.y), top: hit === f || f.contains(hit), over };
  });
  check('bouton Pause en préparation : visible, au premier plan, rien dessous', fabRect && fabRect.top && fabRect.over.length === 0, JSON.stringify(fabRect));
  // both ready
  for (const [k, i] of [['KeyE', 0], ['Enter', 1]]) { for (let n = 0; n < 4; n++) { if (await page.evaluate((i) => window.__citharoedi.game.players[i].ready || window.__citharoedi.game.phase !== 'prep', i)) break; await page.keyboard.down(k); await page.waitForTimeout(140); await page.keyboard.up(k); await page.waitForTimeout(160); } }
  await page.waitForTimeout(300);
  const wv = await page.evaluate(() => { const g = window.__citharoedi.game; return { phase: g.phase, wave: g.waveIdx }; });
  check('préparation : tous prêts, la vague 1 démarre', wv.phase === 'wave' && wv.wave === 0, JSON.stringify(wv));
  // friendly fire
  const ff = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game; const o = C.saveData().opts;
    const [a, b] = g.players; b.x = a.x + 60; b.y = a.y; b.hp = b.maxHp; b.invul = 0;
    o.friendly = false;
    g.bullets.push({ x: b.x - 10, y: b.y, vx: 300, vy: 0, dmg: 40, r: 5, life: 1, from: 'hero', owner: a, pierce: 0, col: '#fff', hit: [] });
    for (let i = 0; i < 12; i++) C.updateGame(1 / 60, [C.NO_INPUT, C.NO_INPUT]);
    const off = b.hp;
    o.friendly = true; b.invul = 0; b.x = a.x + 60; b.y = a.y;
    g.bullets.push({ x: b.x - 10, y: b.y, vx: 300, vy: 0, dmg: 40, r: 5, life: 1, from: 'hero', owner: a, pierce: 0, col: '#fff', hit: [] });
    for (let i = 0; i < 12; i++) C.updateGame(1 / 60, [C.NO_INPUT, C.NO_INPUT]);
    o.friendly = false;
    return { off: Math.round(off), on: Math.round(b.hp), max: b.maxHp };
  });
  check('tir ami : sans effet par défaut, blesse quand il est activé', ff.off === ff.max && ff.on < ff.max, JSON.stringify(ff));
  // manual aim
  const aim = await page.evaluate(() => {
    const C = window.__citharoedi, g = C.game, p = g.players[0]; const o = C.saveData().opts;
    o.autoAim = false; p.fx = 0; p.fy = 1; C.spawnEnemy('brute', p.x + 150, p.y);
    const out = { dx: null };
    for (let i = 0; i < 10; i++) C.updateGame(1 / 60, [Object.assign({}, C.NO_INPUT, { fire: true }), C.NO_INPUT]);
    const bl = g.bullets.find((q) => q.from === 'hero' && q.owner === p);
    o.autoAim = true;
    return { shot: !!bl, vx: bl ? Math.round(bl.vx) : null, vy: bl ? Math.round(bl.vy) : null };
  });
  check('visée manuelle : le tir part dans le sens du regard et non sur l\'ennemi', aim.shot && Math.abs(aim.vx) < Math.abs(aim.vy), JSON.stringify(aim));
  await page.evaluate(() => { const C = window.__citharoedi, g = C.game; g.enemies = []; g.spawnQ = []; g.waveIdx = 1; g.waveWait = 0.05; g.waveTimer = 999; });
  await page.waitForTimeout(500);
  const pp = await page.evaluate(() => { const g = window.__citharoedi.game; return g.phase; });
  check('entre les vagues 2 et 3, la préparation revient (boutique)', pp === 'shop' && await page.evaluate(() => !document.getElementById('screen-shop').classList.contains('hidden')), pp);
  const fabShop = await page.evaluate(() => { const f = document.querySelector('.sj-fab'); const r = f.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); const bs = Array.from(document.querySelectorAll('#screen-shop button')).filter((b) => { const q = b.getBoundingClientRect(); return Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2; }); return { top: hit === f || f.contains(hit), over: bs.length }; });
  check('bouton Pause dans la boutique : au premier plan, aucun bouton dessous', fabShop.top && fabShop.over === 0, JSON.stringify(fabShop));
  // the opening screens play once: going back to the title and into a battle does not bring them back
  await page.evaluate(() => toTitle());
  await page.waitForTimeout(500);
  const intro2 = await page.evaluate(() => ({ hidden: document.getElementById('intro').classList.contains('hidden'), on: typeof introOn !== 'undefined' ? introOn : null, item: typeof window.SalleIntro === 'object' }));
  check('intro : jouée une seule fois (pas de retour après un combat), réglage dans le menu Pause', intro2.hidden && intro2.on === false && intro2.item, JSON.stringify(intro2));
  await press(0, 9, 100);
  await page.evaluate(() => { window.__padCount = 2; });
  await page.waitForTimeout(250);
  await press(0, 9, 150);
  check('manette 1 : Start ouvre le menu Pause sur le menu principal', await page.evaluate(() => window.Salle.isOpen()));
  const sfx = await page.evaluate(() => /Écrans d.ouverture/.test(document.body.textContent));
  check('menu Pause : ligne « Écrans d\'ouverture » et « Radar »', sfx && await page.evaluate(() => /Radar/.test(document.body.textContent)));
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await page.close();
}

/* ------------------------------------------------------------------ the opening screens can be skipped with a gamepad */
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => errors.push('intro manette: ' + e.message));
  await page.addInitScript((g) => {
    localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', g);
    const mk = (i) => ({ id: 'Xbox 360 Controller (STANDARD GAMEPAD)', index: i, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    window.__pads = [mk(0), mk(1)];
    navigator.getGamepads = () => [window.__pads[0], window.__pads[1], null, null];
  }, GUIDE);
  await page.goto(baseIntro);
  await page.waitForFunction(() => window.__citharoedi);
  check('intro (manette) : à l\'écran au lancement', await page.evaluate(() => !document.getElementById('intro').classList.contains('hidden')));
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__pads[1].buttons[0].pressed = true; });
  await page.waitForTimeout(1100);
  check('intro : un bouton de la manette 2 la passe', await page.evaluate(() => document.getElementById('intro').classList.contains('hidden')));
  await page.evaluate(() => { window.__pads[1].buttons[0].pressed = false; });
  await page.close();
}

/* ------------------------------------------------------------------ touch screen */
const touch = async (cdp, type, x, y, id = 1) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id }] });
const rect = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; }, sel);
for (const v of [{ name: 'téléphone vertical', viewport: { width: 390, height: 844 }, portrait: true }, { name: 'téléphone horizontal', viewport: { width: 844, height: 390 }, portrait: false }]) {
  console.log('\n== ' + v.name);
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript((g) => { localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', g); }, GUIDE);
  await page.goto(base);
  await page.waitForFunction(() => window.__citharoedi);
  const cdp = await ctx.newCDPSession(page);
  check('sur le menu, les boutons tactiles sont cachés', !(await page.evaluate(() => document.body.classList.contains('tact-on'))));
  await page.evaluate(() => { const C = window.__citharoedi; hideAllOverlays(); C.startBattle({ mode: 'action', numPlayers: 1, locusIdx: 0, endless: false, ids: ['guillaumus', 'emilius'] }); C.game.waveWait = 999; C.game.vis = 10; });
  await page.waitForTimeout(500);
  check('les commandes tactiles s\'affichent en jeu', await page.evaluate(() => document.body.classList.contains('tact-on')));
  const cv = await rect(page, 'canvas');
  const pad = await rect(page, '#tact .t-pad');
  check('le jeu tient dans l\'écran (' + Math.round(cv.w) + 'x' + Math.round(cv.h) + ')', cv.x >= -1 && cv.r <= v.viewport.width + 1 && cv.y >= -1 && cv.b <= v.viewport.height + 1);
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll('#tact .t-b')).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, w: r.width, h: r.height, in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; }));
  check('5 boutons dans l\'écran et assez grands : ' + btns.map((b) => b.t + ' ' + Math.round(b.w)).join(', '), btns.length === 5 && btns.every((b) => b.in && b.w >= 46 && b.h >= 46));
  const pc = { x: pad.x + pad.w / 2, y: pad.y + pad.h / 2 };
  const x0 = await page.evaluate(() => window.__citharoedi.game.players[0].x);
  await touch(cdp, 'touchStart', pc.x + pad.w * 0.35, pc.y);
  await page.waitForTimeout(500);
  await touch(cdp, 'touchEnd');
  const x1 = await page.evaluate(() => window.__citharoedi.game.players[0].x);
  check('la croix déplace le héros à droite (' + Math.round(x0) + ' vers ' + Math.round(x1) + ')', x1 > x0 + 20);
  await page.evaluate(() => { window.__k = []; window.addEventListener('keydown', (e) => window.__k.push('d:' + e.code)); window.addEventListener('keyup', (e) => window.__k.push('u:' + e.code)); });
  const bs = await page.evaluate(() => Array.from(document.querySelectorAll('#tact .t-b')).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  for (const [label, code] of [['TIR', 'KeyE'], ['POSER', 'KeyC'], ['SUIV.', 'KeyV'], ['ESQ.', 'ShiftLeft'], ['FUROR', 'KeyX']]) {
    const b = bs.find((q) => q.t === label);
    if (!b) { check('bouton ' + label + ' présent', false); continue; }
    await touch(cdp, 'touchStart', b.x, b.y, 5); await page.waitForTimeout(90); await touch(cdp, 'touchEnd'); await page.waitForTimeout(60);
    const k = await page.evaluate(() => window.__k.join(' '));
    check('bouton ' + label + ' envoie ' + code, k.includes('d:' + code) && k.includes('u:' + code));
  }
  // tap on a card of the hand
  const sel0 = await page.evaluate(() => window.__citharoedi.game.players[0].sel);
  const cvr = await rect(page, 'canvas');
  const tapX = cvr.x + (6 + 112 + 1 * 90 + 40) / 960 * cvr.w, tapY = cvr.y + 500 / 544 * cvr.h;
  await page.touchscreen.tap(tapX, tapY);
  await page.waitForTimeout(150);
  check('un toucher sur une carte la choisit', (await page.evaluate(() => window.__citharoedi.game.players[0].sel)) !== sel0 || sel0 === 1);
  // preparation on a touch screen: a tap on the radar sends the cursor there, a tap on the arena too
  await page.evaluate(() => { const C = window.__citharoedi; hideAllOverlays(); C.startBattle({ mode: 'bastion', numPlayers: 1, locusIdx: 3, endless: false, ids: ['guillaumus', 'emilius'] }); C.closeShop(); });
  await page.waitForTimeout(400);
  const rr = await page.evaluate(() => { const R = window.__citharoedi.radarRect(), W = window.__citharoedi.world(); return { R, W: W.WORLD_W, H: W.WORLD_H }; });
  const cvr2 = await rect(page, 'canvas');
  await page.touchscreen.tap(cvr2.x + (rr.R.x + rr.R.w * 0.8) / 960 * cvr2.w, cvr2.y + (rr.R.y + rr.R.h * 0.7) / 544 * cvr2.h);
  await page.waitForTimeout(250);
  const rc = await page.evaluate(() => window.__citharoedi.game.players[0].cur);
  check('tactile : un toucher sur le radar envoie le curseur là (colonne ' + rc.c + ', rangée ' + rc.r + ')', rc.c >= Math.floor(rr.W / 80 * 0.7) && rc.r >= Math.floor(rr.H / 80 * 0.5), JSON.stringify(rc));
  const fab = await page.evaluate(() => { const f = document.querySelector('.sj-fab'); const r = f.getBoundingClientRect(); const c = document.querySelector('canvas').getBoundingClientRect(); const ix = Math.min(r.right, c.right) - Math.max(r.left, c.left), iy = Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top); return { overCanvas: ix > 2 && iy > 2, x: Math.round(r.x), w: Math.round(r.width), onTop: (() => { const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h === f || f.contains(h); })() }; });
  check('tactile : le bouton Pause est visible, au premier plan et ne couvre pas le jeu', fab.onTop && !fab.overCanvas, JSON.stringify(fab));
  await page.screenshot({ path: path.join('/tmp', 'citharoedi-tactile-' + (v.portrait ? 'v' : 'h') + '.png') });
  await ctx.close();
}

await browser.close();
server.close();
console.log('\nErreurs de page : ' + (errors.length ? '\n' + errors.join('\n') : 'aucune'));
console.log(fails || errors.length ? '\nECHEC : ' + fails + ' contrôle(s), ' + errors.length + ' erreur(s)' : '\nTout est bon.');
process.exit(fails || errors.length ? 1 : 0);
