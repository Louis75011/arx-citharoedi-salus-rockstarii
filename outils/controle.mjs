#!/usr/bin/env node
/*
 * Behaviour checks in an invisible, silent Chromium:
 *  - simulated gamepad (navigator.getGamepads overridden): menus and every action
 *  - two-player game on the keyboard (J1 ZQSD set, J2 arrows set)
 *  - touch screen (phone upright and sideways) with real touches through the DevTools protocol
 *  - cost of one frame (simulation + drawing) in a busy scene, to judge the 60 fps target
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
  const press = async (pad, n, ms = 120) => { await page.evaluate(({ pad, n }) => { window.__pads[pad].buttons[n].pressed = true; }, { pad, n }); await page.waitForTimeout(ms); await page.evaluate(({ pad, n }) => { window.__pads[pad].buttons[n].pressed = false; }, { pad, n }); await page.waitForTimeout(120); };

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
  await page.keyboard.press('KeyC'); await page.waitForTimeout(100);
  await page.keyboard.press('KeyJ'); await page.waitForTimeout(100);
  const sT2 = await page.evaluate(() => ({ s: window.__citharoedi.game.structs.length, vis: window.__citharoedi.game.vis, al: window.__citharoedi.game.allies.length }));
  check('2 joueurs : C (J1) et J (J2) jouent leurs cartes', sT2.vis < 4.5, 'Vis 5 -> ' + sT2.vis.toFixed(1) + ', structures ' + sT + ' -> ' + sT2.s);

  // frame cost in a busy scene
  const perf = await page.evaluate(async () => {
    const C = window.__citharoedi, g = C.game;
    window.__bot = null;
    hideAllOverlays();
    C.startBattle({ mode: 'action', numPlayers: 2, locusIdx: 3, endless: true, ids: ['guillaumus', 'emilius'] });
    const pads = [];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 12; c++) if (g.grid[r][c] === 1 || g.grid[r][c] === 4) pads.push({ c, r });
    let pi = 0;
    const ins = (f) => g.players.map((p, i) => Object.assign({}, C.NO_INPUT, { fire: true, mx: Math.sin(f / 50 + i) > 0 ? 1 : -1, my: Math.cos(f / 70 + i) > 0 ? 1 : -1 }));
    let f = 0;
    for (; f < 60 * 80; f++) {
      g.players.forEach((p) => { p.hp = Math.max(p.hp, 50); });
      g.core = g.coreMax; g.vis = 10;
      if (f % 40 === 0) g.players.forEach((p) => { const pd = pads[pi++ % pads.length]; C.playCard(p, 0, pd.c * 80 + 40, pd.r * 80 + 40); });
      C.updateGame(1 / 60, ins(f));
    }
    const upd = [], ren = [];
    for (let i = 0; i < 360; i++, f++) {
      g.players.forEach((p) => { p.hp = Math.max(p.hp, 50); });
      g.core = g.coreMax;
      const t0 = performance.now(); C.updateGame(1 / 60, ins(f)); const t1 = performance.now();
      C.renderGame(); const t2 = performance.now();
      upd.push(t1 - t0); ren.push(t2 - t1);
    }
    const stat = (a) => { const s = a.slice().sort((x, y) => x - y); return { moy: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), max: +s[s.length - 1].toFixed(2) }; };
    return { enemies: g.enemies.length, structs: g.structs.length, bullets: g.bullets.length, update: stat(upd), rendu: stat(ren) };
  });
  console.log('coût d\'une image (ms) : ' + JSON.stringify(perf));
  check('image sous 16 ms en moyenne (simulation + rendu, chromium sans GPU)', perf.update.moy + perf.rendu.moy < 16, (perf.update.moy + perf.rendu.moy).toFixed(2) + ' ms');
  await page.close();
}

/* ------------------------------------------------------------------ campaign: intro, menu, options, shop, preparation */
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => errors.push('campagne: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|Failed to load/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.addInitScript((g) => { localStorage.setItem('salle_guide_arx-citharoedi-salus-rockstarii', g); }, GUIDE);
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
  const bought = await page.evaluate(() => { const C = window.__citharoedi; const b = C.game.purse; return b; });
  await page.locator('#shop-body .shop-row').nth(1).locator('button').first().click();
  const after = await page.evaluate(() => window.__citharoedi.game.players[0].kit);
  check('boutique : achat d\'un mur, bourse débitée', after.mur === 5 && (await page.evaluate(() => window.__citharoedi.game.purse)) === bought - 20, JSON.stringify(after));
  await page.click('#btn-shop-go');
  await page.waitForTimeout(300);
  const pr = await page.evaluate(() => { const g = window.__citharoedi.game; return { phase: g.phase, t: Math.round(g.prepT), state: g.state }; });
  check('préparation : temps suspendu, minuteur du réglage', pr.phase === 'prep' && pr.t === 30 && pr.state === 'playing', JSON.stringify(pr));
  const e0 = await page.evaluate(() => window.__citharoedi.game.enemies.length);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(90); await page.keyboard.up('KeyD'); await page.waitForTimeout(120);
  await page.keyboard.down('KeyC'); await page.waitForTimeout(90); await page.keyboard.up('KeyC'); await page.waitForTimeout(150);
  await page.keyboard.down('KeyV'); await page.waitForTimeout(90); await page.keyboard.up('KeyV'); await page.waitForTimeout(100);
  const k1 = await page.evaluate(() => { const g = window.__citharoedi.game, p = g.players[0]; return { cur: p.cur, kit: p.kit, sel: p.kitSel, structs: g.structs.length }; });
  check('préparation : curseur, C pose, V change d\'objet', k1.structs >= 1 && k1.sel === 1, JSON.stringify(k1));
  await page.screenshot({ path: '/tmp/citharoedi-preparation.png' });
  await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(90); await page.keyboard.up('ShiftLeft'); await page.waitForTimeout(150);
  const k2 = await page.evaluate(() => window.__citharoedi.game.structs.length);
  check('préparation : ESQ. reprend un objet posé', k2 === k1.structs - 1, k1.structs + ' -> ' + k2);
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
  await page.screenshot({ path: path.join('/tmp', 'citharoedi-tactile-' + (v.portrait ? 'v' : 'h') + '.png') });
  await ctx.close();
}

await browser.close();
server.close();
console.log('\nErreurs de page : ' + (errors.length ? '\n' + errors.join('\n') : 'aucune'));
console.log(fails || errors.length ? '\nECHEC : ' + fails + ' contrôle(s), ' + errors.length + ' erreur(s)' : '\nTout est bon.');
process.exit(fails || errors.length ? 1 : 0);
