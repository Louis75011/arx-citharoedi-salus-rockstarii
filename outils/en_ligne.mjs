#!/usr/bin/env node
// Checks the published game in an invisible, silent Chromium: no console error, service worker active,
// a battle runs, the common Pause menu opens, then a screenshot.
// Usage: node outils/en_ligne.mjs [url] [capture.png]
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire('/home/louisrouanet/outils/arx-playwright/package.json')('playwright');
const url = process.argv[2] || 'https://arx-citharoedi-salus-rockstarii.vercel.app/';
const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({ executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
let bad = 0;
const check = (ok, msg) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + msg); if (!ok) bad++; };

await page.addInitScript(() => localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', JSON.stringify({ main: 1, match: 1 })));
await page.goto(url);
await page.waitForFunction(() => window.__citharoedi, null, { timeout: 15000 });
check(true, 'page chargée : ' + (await page.title()));
const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
check(sw, 'service worker actif');
const og = await page.evaluate(() => document.querySelector('meta[property="og:image"]').content);
const ogStatus = await page.evaluate(async (u) => (await fetch(u)).status, og);
check(ogStatus === 200, 'image de partage ' + og + ' : ' + ogStatus);
const res = await page.evaluate(() => {
  const C = window.__citharoedi, g = C.game;
  hideAllOverlays();
  C.startBattle({ mode: 'action', numPlayers: 2, locusIdx: 0, endless: false, ids: ['guillaumus', 'emilius'] });
  let frames = 0;
  for (; frames < 1800 && g.state === 'playing'; frames++) C.updateGame(1 / 60, [Object.assign({}, C.NO_INPUT, { fire: true }), C.NO_INPUT]);
  C.renderGame();
  return { state: g.state, frames, enemies: g.enemies.length, wave: g.waveIdx };
});
check(res.frames > 0 && res.state === 'playing', 'bataille lancée : ' + JSON.stringify(res));
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
const pause = await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Reprendre' && b.offsetParent));
check(pause, 'menu Pause commun ouvert par Échap');
if (process.argv[3]) await page.screenshot({ path: process.argv[3] });
await browser.close();
check(errors.length === 0, 'aucune erreur ni réponse 4xx/5xx ' + errors.join(' | '));
process.exit(bad ? 1 : 0);
