#!/usr/bin/env node
/*
 * Takes the showcase pictures (1280x720) and the share banner (1200x630) of the game in an
 * invisible, silent Chromium. The heroes are played by a scripted bot, then the game is frozen.
 * Usage: node outils/captures.mjs <dossier-de-sortie> [test]   (test = only 2 pictures)
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] || '/tmp/citharoedi-photos';
const testOnly = process.argv[3] === 'test';
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({ executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', JSON.stringify({ main: 1, match: 1 }));
});
await page.goto('http://localhost:' + server.address().port + '/');
await page.waitForFunction(() => window.__citharoedi);
await page.addScriptTag({ path: path.join(root, 'outils', 'robot.js') });
const snap = async (n, el) => {
  await page.waitForTimeout(350);
  const file = path.join(outDir, n + '.png');
  if (el) await page.locator(el).screenshot({ path: file }); else await page.screenshot({ path: file });
  console.log('capture', n);
};

// A scene: the bot plays `frames` images of a battle, then the game is frozen on a still image
async function scene({ locus, mode = 'action', np = 1, frames, stopBoss = 0, boost = true, p1, p2 }) {
  await page.evaluate(({ locus, mode, np, frames, stopBoss, boost, p1, p2 }) => {
    const C = window.__citharoedi, g = C.game;
    const sd = C.saveData();
    sd.unlocked = 4;
    if (p1) sd.p1 = p1;
    if (p2) sd.p2 = p2;
    if (boost) Object.keys(sd.heroes).forEach((k) => { sd.heroes[k].level = Math.max(sd.heroes[k].level, 6); });
    window.__bot.reset();
    hideAllOverlays();
    C.startBattle({ mode: mode === 'endless' ? 'action' : mode, numPlayers: np, locusIdx: locus, endless: mode === 'endless', ids: [sd.p1, sd.p2] });
    for (let i = 0; i < frames && g.state === 'playing'; i++) {
      if (stopBoss) { const b = g.enemies.find((e) => e.boss && !e.dead); if (b && b.hp / b.maxHp < stopBoss) break; }
      g.players.forEach((p) => { p.hp = Math.max(p.hp, p.maxHp * 0.5); });
      g.core = Math.max(g.core, g.coreMax * 0.4);
      C.updateGame(1 / 60, window.__bot.step(C, i));
    }
    g.state = 'paused';
    if (g.banner) g.banner = null;
    hideAllOverlays();
    C.renderGame();
  }, { locus, mode, np, frames, stopBoss, boost, p1, p2 });
  await page.waitForTimeout(400);
}

await page.evaluate(() => { window.__citharoedi.game.state = 'title'; showOverlay('screen-title'); });
await snap('titre');
await scene({ locus: 0, frames: 2400 }); await snap(1);
if (!testOnly) {
  await scene({ locus: 0, np: 2, frames: 3000, p1: 'guillaumus', p2: 'emilius' }); await snap(2);
  await scene({ locus: 1, frames: 3600, p1: 'luigus' }); await snap(3);
  await scene({ locus: 2, np: 2, frames: 4000, p1: 'marius', p2: 'luigus' }); await snap(4);
  await scene({ locus: 3, frames: 4500, p1: 'guillaumus' }); await snap(5);
  await scene({ locus: 1, mode: 'strategy', frames: 1500 }); await snap(6);
  await scene({ locus: 0, frames: 12000, stopBoss: 0.75, p1: 'emilius' }); await snap(7);
  await scene({ locus: 3, mode: 'endless', np: 2, frames: 6000, p1: 'marius', p2: 'guillaumus' }); await snap(8);
  await page.evaluate(() => { const C = window.__citharoedi; C.game.state = 'title'; C.saveData().denarii = 420; C.openCamp('arms'); });
  await snap(9);
}

if (!testOnly) {
  await scene({ locus: 2, np: 2, frames: 5200, p1: 'guillaumus', p2: 'marius', stopBoss: 0.9 });
  await page.evaluate(() => { document.querySelectorAll('#top-bar, .footer-version').forEach((e) => { e.style.display = 'none'; }); window.dispatchEvent(new Event('resize')); });
  await page.waitForTimeout(400);
  const art = (await page.locator('#game-canvas').screenshot()).toString('base64');
  const compose = await ctx.newPage();
  await compose.setViewportSize({ width: 1200, height: 630 });
  await compose.setContent(`<!DOCTYPE html><html><body style="margin:0;width:1200px;height:630px;background:#070b1c;overflow:hidden;position:relative;font-family:'Trebuchet MS','Segoe UI',sans-serif">
  <img src="data:image/png;base64,${art}" style="position:absolute;right:0;top:0;height:630px;width:1114px;object-fit:cover">
  <div style="position:absolute;inset:0;background:linear-gradient(90deg,#070b1c 0,#070b1c 30%,rgba(7,11,28,.9) 42%,rgba(7,11,28,0) 66%)"></div>
  <div style="position:absolute;left:56px;top:120px;width:560px;color:#f4ebd9">
    <div style="font-size:22px;letter-spacing:.2em;color:#e0b44a;white-space:nowrap">SALUS ROCKSTARII</div>
    <div style="font-family:Georgia,serif;font-size:82px;line-height:.98;font-weight:900;color:#ffe08a;text-shadow:0 5px 0 #6a4a0a,0 10px 28px rgba(0,0,0,.7);margin:14px 0 24px">ARX<br>CITHAROEDI</div>
    <div style="font-size:27px;color:#f4ebd9">Simili de Rogue Star Rescue</div>
    <div style="font-size:21px;color:#9aa3c4;margin-top:12px">Tir, cartes et tourelles en 3D. Un ou deux héros, 4 arènes. Clavier, manette ou tactile.</div>
  </div>
  <div style="position:absolute;left:56px;bottom:34px;font-size:20px;color:#e0b44a;letter-spacing:.12em">LA SALLE DE JEUX</div>
</body></html>`);
  await compose.waitForTimeout(300);
  await compose.screenshot({ path: path.join(outDir, 'partage.jpg'), type: 'jpeg', quality: 90 });
  console.log('capture partage.jpg');
}
if (errors.length) { console.log('ERREURS :'); errors.slice(0, 6).forEach((e) => console.log('  ' + e)); }
await browser.close(); server.close();
console.log('fini');
