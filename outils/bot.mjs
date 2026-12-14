#!/usr/bin/env node
/*
 * Automatic player in an invisible, silent Chromium: plays whole battles without drawing
 * (simulation only) to look at balance, deadlocks and errors.
 * Usage: node outils/bot.mjs [locus 0..4] [bastion|action|strategy|endless] [players 1|2] [difficulty] [maxSeconds] [flame]
 * The arenas are larger than the screen: the robot defends in front of the reactors, wherever the camera is.
 * With "flame" as the last argument the flamethrower is unlocked and bought.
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
const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({ executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.addInitScript(() => {
  localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', JSON.stringify({ main: 1, match: 1 }));
});
await page.goto('http://localhost:' + server.address().port + '/');
await page.waitForFunction(() => window.__citharoedi);

const locus = Number(process.argv[2] ?? 0);
const mode = process.argv[3] || 'action';
const players = Number(process.argv[4] || 1);
const diff = process.argv[5] || 'normal';
const maxSec = Number(process.argv[6] || 420);
const flame = process.argv[7] === 'flame';

const result = await page.evaluate(({ locus, mode, players, diff, maxSec, flame }) => {
  const C = window.__citharoedi;
  const g = C.game;
  const sd = C.saveData();
  sd.unlocked = 5;
  sd.p1 = 'guillaumus'; sd.p2 = 'emilius';
  sd.unlocks = sd.unlocks || {};
  sd.unlocks.flammes = !!flame;
  C.startBattle({ mode, numPlayers: players, locusIdx: locus, endless: mode === 'endless', ids: [sd.p1, sd.p2] });
  if (mode === 'endless') g.mode = 'action';
  // build spots: the ground in front of the reactors, between them (six rows, columns 2 to 7)
  const pads = [];
  const rA = C.world().REACTORS[0].r, rB = C.world().REACTORS[1].r;
  for (let r = rA; r <= rB; r++) for (let c = 2; c <= 7; c++) if (C.isBuildable(c, r)) pads.push({ c, r });
  let padIdx = 0;
  const N = () => Object.assign({}, C.NO_INPUT);
  const log = { maxEnemies: 0, plays: 0, denied: 0 };
  let frame = 0;
  const limit = maxSec * 60;
  while (g.state === 'playing' && frame < limit) {
    frame++;
    const inputs = [];
    if (g.mode === 'bastion' && g.phase === 'shop') {
      g.players.forEach((p) => { for (const id of (flame ? ['sentinelle', 'mur', 'flammes', 'pylone', 'flammes', 'gelee'] : ['sentinelle', 'mur', 'sentinelle', 'pylone', 'gelee'])) { if (C.spendPurse(C.KIT[id].price)) p.kit[id]++; } });
      C.closeShop(); log.preps = (log.preps || 0) + 1; }
    g.players.forEach((p, i) => {
      const inp = N();
      inp.fire = true;
      // kite: hold a line near x 420 and weave vertically
      const mid = g.grid.length * 40, tx = 380 + i * 60, ty = mid + Math.sin(frame / 90 + i * 2) * Math.min(250, mid - 110);
      inp.mx = Math.abs(p.x - tx) > 14 ? Math.sign(tx - p.x) : 0;
      inp.my = Math.abs(p.y - ty) > 14 ? Math.sign(ty - p.y) : 0;
      if (frame % 150 === 0) inp.dashP = true;
      if (g.furor >= 100 && frame % 40 === 0) inp.furorP = true;
      if (g.mode === 'bastion' && g.phase === 'prep') {
        // sentinels behind walls on the build pads, jellies near the front, then ready
        const order = flame ? ['mur', 'flammes', 'pylone', 'sentinelle', 'flammes', 'gelee'] : ['mur', 'sentinelle', 'pylone', 'sentinelle', 'gelee'];
        if (frame % 3 === 0) {
          let placed = false;
          for (const id of order) {
            if (!(p.kit[id] > 0)) continue;
            const pad = pads[padIdx++ % pads.length];
            placed = C.placeKit(p, id, pad.c * 80 + 40, pad.r * 80 + 40);
            if (placed) { log.plays++; break; }
          }
          if (!placed) inp.fireP = true;
        }
      } else if (g.mode === 'bastion') {
        if (frame % 200 === i * 70) { const id = (flame ? ['sentinelle', 'mur', 'flammes', 'gelee'] : ['sentinelle', 'mur', 'gelee'])[(frame / 200 | 0) % (flame ? 4 : 3)]; const t = C.aimPoint(p); if (C.placeKit(p, id, t.x, t.y)) log.plays++; }
      } else if (g.mode === 'strategy' && g.phase === 'ordo') {
        // play every affordable card then call ready
        if (frame % 4 === 0) {
          let played = false;
          for (let k = 0; k < p.hand.length && !played; k++) {
            const card = p.hand[k];
            if (!card) continue;
            const def = C.CARDS[card.id];
            let x, y;
            if (def.cat === 'TURRIS') { const pad = pads[padIdx++ % pads.length]; x = pad.c * 80 + 40; y = pad.r * 80 + 40; }
            else { x = 500; y = g.grid.length * 40; }
            played = C.playCard(p, k, x, y);
            if (played) log.plays++;
          }
          if (!played) inp.fireP = true;
        }
      } else if (frame % 55 === i * 20) {
        for (let k = 0; k < p.hand.length; k++) {
          const card = p.hand[k]; if (!card) continue;
          const def = C.CARDS[card.id];
          let x, y;
          if (def.cat === 'TURRIS') { const pad = pads[padIdx++ % pads.length]; x = pad.c * 80 + 40; y = pad.r * 80 + 40; }
          else { x = 600; y = g.grid.length * 40; }
          if (C.playCard(p, k, x, y)) { log.plays++; break; }
        }
      }
      inputs.push(inp);
    });
    if (g.players.length === 1) inputs.push(N());
    C.updateGame(1 / 60, inputs);
    log.camMinX = Math.min(log.camMinX ?? 1e9, C.cam.x); log.camMaxX = Math.max(log.camMaxX ?? -1e9, C.cam.x);
    log.maxEnemies = Math.max(log.maxEnemies, g.enemies.length);
    if (g.bossStarted && log.bossAt == null) log.bossAt = Math.round(frame / 60);
    const bs = g.enemies.find((e) => e.boss);
    if (bs) log.bossHp = Math.round(bs.hp);
    if (frame % 1800 === 0) log.trace = (log.trace || []).concat([[Math.round(frame / 60), Math.round(g.core), g.waveIdx, g.enemies.length, bs ? Math.round(bs.hp) : null, g.structs.length]]);
    if (frame % 600 === 0) { try { C.renderGame(); } catch (e) { return { error: 'render ' + e.message + e.stack }; } }
  }
  const r = g.lastResult || {};
  return { state: g.state, frame, seconds: Math.round(frame / 60), core: Math.round(g.core), coreMax: g.coreMax, wave: g.waveIdx, won: r.won, kills: r.kills, bossStarted: g.bossStarted, plays: log.plays, maxEnemies: log.maxEnemies, synergies: g.synergies, furor: Math.round(g.furor), gold: g.gold, bossAt: log.bossAt, preps: log.preps, allies: g.allies.length, structs: g.structs.length, bossHp: log.bossHp, trace: log.trace, world: [g.grid[0].length, g.grid.length], cam: [Math.round(log.camMinX), Math.round(log.camMaxX)], flames: g.structs.filter((q) => q.def.flame).length };
}, { locus, mode, players, diff, maxSec, flame });
console.log(JSON.stringify(result));
if (errors.length) { console.log('ERREURS :'); errors.slice(0, 8).forEach((e) => console.log('  ' + e)); }
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);
