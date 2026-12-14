"use strict";

/* =========================================================================
   INTERFACE: menus, setup, camp (Castrum), story and end screens
   ========================================================================= */
function $(id) { return document.getElementById(id); }

function hideAllOverlays() { document.querySelectorAll(".overlay").forEach((el) => el.classList.add("hidden")); }

function showOverlay(id) {
  hideAllOverlays();
  const el = $(id);
  if (el) {
    el.classList.remove("hidden");
    const first = el.querySelector("button:not(:disabled)");
    el.querySelectorAll("button").forEach((b) => b.classList.remove("focused"));
    if (first) first.classList.add("focused");
    const panel = el.querySelector(".panel");
    if (panel) panel.scrollTop = 0;
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

// Re-draws a menu (shop, camp) and puts the focus back on the same place: the page does not jump back to the first button
function keepFocus(overlayId, redraw) {
  const ov = $(overlayId);
  const before = ov ? Array.from(ov.querySelectorAll("button")) : [];
  const idx = before.findIndex((b) => b.classList.contains("focused"));
  const top = ov ? (ov.querySelector(".panel") || ov).scrollTop : 0;
  redraw();
  if (!ov || idx < 0) return;
  const all = Array.from(ov.querySelectorAll("button"));
  if (!all.length) return;
  const k = Math.min(idx, all.length - 1);
  let pick = null;
  for (let d = 0; d < all.length && !pick; d++) {
    if (all[k + d] && !all[k + d].disabled) pick = all[k + d];
    else if (all[k - d] && !all[k - d].disabled) pick = all[k - d];
  }
  all.forEach((b) => b.classList.remove("focused"));
  if (pick) pick.classList.add("focused");
  const panel = ov.querySelector(".panel") || ov;
  panel.scrollTop = top;
}

function moveMenuFocus(dir) {
  const overlay = document.querySelector(".overlay:not(.hidden)");
  const list = overlay ? Array.from(overlay.querySelectorAll("button:not(:disabled)")) : [];
  if (!list.length) return;
  let idx = list.findIndex((el) => el.classList.contains("focused"));
  if (idx < 0) idx = 0;
  list[idx].classList.remove("focused");
  idx = (idx + dir + list.length) % list.length;
  list[idx].classList.add("focused");
  list[idx].focus();
  list[idx].scrollIntoView({ block: "nearest" });
}

const DIFF_LABEL = { facile: "Facile", normal: "Normal", difficile: "Difficile" };

function updateHud() {
  const diff = DIFF_LABEL[window.Salle.difficulty()] || "Normal";
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set("menu-gold", saveData.denarii + " denarii");
  set("camp-gold", saveData.denarii + " denarii");
  set("menu-diff-label", diff);
  set("menu-progress", saveData.completed ? "Campagne achevée " + saveData.completed + " fois" : "Arène " + Math.min(saveData.unlocked, LOCI.length) + " sur " + LOCI.length + " ouverte" + (saveData.unlocked >= LOCI.length ? " : le Sanctum vous attend" : ""));
  const snd = $("btn-bar-sound");
  if (snd) snd.textContent = volume.muted ? "Son : OFF" : "Son : ON";
}

/* ---------------------------------------------------------------- story */
function showStory(title, text, then, label) {
  $("story-title").textContent = title;
  $("story-text").textContent = text;
  const b = $("btn-story-next");
  b.textContent = label || "Continuer";
  b.onclick = then;
  showOverlay("screen-story");
}

/* ---------------------------------------------------------------- setup */
const setup = { mode: "action", players: 1 };

function heroLine(id) {
  const st = heroStats(id), sv = saveData.heroes[id];
  return "Niv " + sv.level + "   PV " + st.maxHp + "   ATK " + st.atk + "   DEF " + st.def + "   TECH " + st.tech + "   CAD " + st.spd + "   SYN " + st.syn + "   CRIT " + st.crit + "%";
}

function openSetup(mode, players) {
  setup.mode = mode; setup.players = players;
  const heads = { bastion: "Campagne : stratégie et action", action: "Mode Action : temps réel", strategy: "Mode Stratégie : cartes et assaut", endless: "Assaut sans fin" };
  $("setup-heading").textContent = heads[mode] + (players === 2 ? ", deux héros" : ", un héros");
  $("p2-setup-box").classList.toggle("hidden", players !== 2);
  saveData.locus = clamp(saveData.locus, 0, Math.min(saveData.unlocked, LOCI.length) - 1);
  refreshSetup();
  showOverlay("screen-setup");
}

function cycleHero(cur, other, dir) {
  let i = HERO_IDS.indexOf(cur);
  for (let n = 0; n < 4; n++) { i = (i + dir + HERO_IDS.length) % HERO_IDS.length; if (!(setup.players === 2 && HERO_IDS[i] === other)) return HERO_IDS[i]; }
  return cur;
}

function refreshSetup() {
  const box = $("locus-buttons");
  box.innerHTML = "";
  LOCI.forEach((l, i) => {
    const locked = i >= saveData.unlocked;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "route-btn" + (i === saveData.locus ? " chosen" : "");
    b.disabled = locked;
    b.innerHTML = "<strong>" + (i + 1) + ". " + l.name + "</strong><span class='latin'>" + (locked ? "Fermée : libérez l'arène précédente" : l.sub) + "</span><span class='lore'>" + (locked ? "" : l.mod) + "</span>";
    b.addEventListener("click", () => { saveData.locus = i; persistSave(); refreshSetup(); });
    box.appendChild(b);
  });
  [1, 2].forEach((n) => {
    const key = n === 1 ? "p1" : "p2";
    const id = saveData[key], h = HEROES[id];
    $("p" + n + "-name").textContent = h.name;
    $("p" + n + "-title").textContent = h.epithet;
    $("p" + n + "-desc").textContent = h.passive;
    $("p" + n + "-stats").textContent = heroLine(id);
  });
  $("setup-note").textContent = setup.mode === "endless" ? "Meilleure vague : " + window.Salle.stat("endless_wave") : "";
}

function bindSetup() {
  [1, 2].forEach((n) => {
    const key = n === 1 ? "p1" : "p2", other = n === 1 ? "p2" : "p1";
    $("p" + n + "-prev").addEventListener("click", () => { saveData[key] = cycleHero(saveData[key], saveData[other], -1); persistSave(); refreshSetup(); });
    $("p" + n + "-next").addEventListener("click", () => { saveData[key] = cycleHero(saveData[key], saveData[other], 1); persistSave(); refreshSetup(); });
  });
  $("btn-setup-back").addEventListener("click", () => showOverlay("screen-title"));
  $("btn-setup-camp").addEventListener("click", () => openCamp());
  $("btn-setup-start").addEventListener("click", () => {
    if (saveData.p1 === saveData.p2 && setup.players === 2) saveData.p2 = cycleHero(saveData.p2, saveData.p1, 1);
    launch(setup.mode, setup.players, saveData.locus);
  });
}

function launch(mode, players, locusIdx) {
  const l = LOCI[locusIdx];
  const go = () => beginBattle(mode, players, locusIdx);
  if (!saveData.seenIntro) {
    saveData.seenIntro = true; persistSave();
    showStory("La Legio Harmonica", STORY_INTRO, () => showStory(l.name, l.dispatch, go, "En avant"), "Continuer");
    return;
  }
  if (mode === "endless") { go(); return; }
  showStory(l.name, l.dispatch, go, "En avant");
}

function beginBattle(mode, players, locusIdx) {
  hideAllOverlays();
  startBattle({ mode: mode, numPlayers: players, locusIdx: locusIdx, endless: mode === "endless", ids: [saveData.p1, saveData.p2] });
  game.compass = game.players.some((p) => playerHas(p, "COMPASS"));
  sound.startMusic(false, locusIdx);
  updateHud();
}

/* ---------------------------------------------------------------- settings */
let optsBack = "screen-title";
const PREP_CHOICES = [20, 30, 45, 60, 90, 120];
const EVERY_CHOICES = [1, 2, 3];

function renderOpts() {
  const o = saveData.opts;
  $("opt-aim").textContent = "Visée : " + (o.autoAim ? "automatique (sur l'ennemi le plus proche)" : "manuelle (stick droit ou souris, sinon dans le sens de la marche)");
  $("opt-friendly").textContent = "Tir ami : " + (o.friendly ? "activé (les tirs des héros se blessent entre eux)" : "désactivé (on ne se blesse pas)");
  $("opt-prep").textContent = "Durée de la préparation : " + (o.prep >= 60 ? (o.prep / 60 === Math.floor(o.prep / 60) ? o.prep / 60 + " min" : Math.floor(o.prep / 60) + " min " + (o.prep % 60) + " s") : o.prep + " s") + " (la suivante est plus courte)";
  $("opt-every").textContent = "Préparation et boutique : " + (o.every === 1 ? "avant chaque vague" : "toutes les " + o.every + " vagues");
  $("opt-intro").textContent = "Écrans d'ouverture (signatures) : " + (o.intro ? "oui" : "non");
  $("opt-help").textContent = "Les réglages s'appliquent à tous les modes et se gardent d'une partie à l'autre.";
}

function openOpts(back) { optsBack = back; renderOpts(); showOverlay("screen-opts"); }

function bindOpts() {
  const o = () => saveData.opts;
  const done = () => { persistSave(); sound.sfxClick(); renderOpts(); };
  $("opt-aim").addEventListener("click", () => { o().autoAim = !o().autoAim; done(); });
  $("opt-friendly").addEventListener("click", () => { o().friendly = !o().friendly; done(); });
  $("opt-prep").addEventListener("click", () => { const i = PREP_CHOICES.indexOf(o().prep); o().prep = PREP_CHOICES[(i + 1) % PREP_CHOICES.length]; done(); });
  $("opt-every").addEventListener("click", () => { const i = EVERY_CHOICES.indexOf(o().every); o().every = EVERY_CHOICES[(i + 1) % EVERY_CHOICES.length]; done(); });
  $("opt-intro").addEventListener("click", () => { o().intro = !o().intro; done(); });
}

/* ---------------------------------------------------------------- shop between waves (Campagne) */
function openShop() {
  game.phase = "shop";
  renderShop();
  showOverlay("screen-shop");
}

function renderShop() {
  const box = $("shop-body");
  box.innerHTML = "";
  const boss = game.pending >= game.locus.waves.length;
  $("shop-title").textContent = game.pending === 0 ? "Boutique de départ : " + game.locus.name : boss ? "Boutique avant le boss" : "Boutique : avant la vague " + (game.pending + 1);
  $("shop-sub").textContent = "Les denarii dépensés ici sont pris sur votre bourse de bataille (butin du combat compris). Le lot de chaque héros se reconstitue à chaque préparation.";
  $("shop-purse").textContent = purseTotal() + " denarii";
  const el = (tag, cls, html) => { const d = document.createElement(tag); if (cls) d.className = cls; if (html != null) d.innerHTML = html; return d; };
  const btn = (label, fn, disabled, cls) => { const b = el("button", cls || "", label); b.type = "button"; b.disabled = !!disabled; b.addEventListener("click", () => { fn(); keepFocus("screen-shop", renderShop); }); return b; };
  game.players.forEach((p) => {
    const sec = el("div", "shop-card shop-section");
    sec.appendChild(el("div", "shop-card-header", "<span>" + p.hero.name + "</span><span>PV " + Math.round(p.hp) + " / " + p.maxHp + "</span>"));
    sec.appendChild(el("div", "shop-card-desc", "Armes"));
    const wr = el("div", "shop-row");
    WEAPON_SHOP.forEach((w) => {
      const own = !!p.owned[w.id], cur = p.weapon === WEAPONS[w.id];
      const label = "<strong>" + w.name + "</strong><small>" + w.desc + "</small>";
      const b = btn(cur ? w.name + " : équipée" : own ? w.name + " : équiper" : w.name + " : " + w.price, () => {
        if (!own) { if (!spendPurse(w.price)) return; p.owned[w.id] = true; }
        p.weapon = WEAPONS[w.id];
      }, cur || (!own && purseTotal() < w.price), cur ? "owned" : "");
      b.innerHTML = label + "<small>" + (cur ? "Équipée" : own ? "Possédée : équiper" : "Prix : " + w.price) + "</small>";
      wr.appendChild(b);
    });
    sec.appendChild(wr);
    sec.appendChild(el("div", "shop-card-desc", "Objets à poser (un de plus par achat, ou +1 au lot de base)"));
    const kr = el("div", "shop-row");
    kitList().forEach((id) => {
      const k = KIT[id];
      const b = btn("", () => { if (spendPurse(k.price)) p.kit[id]++; }, purseTotal() < k.price);
      b.innerHTML = "<strong>" + k.name + " : " + p.kit[id] + " (lot " + p.kitBase[id] + ")</strong><small>" + k.desc + "</small><small>+1 pour " + k.price + "</small>";
      kr.appendChild(b);
    });
    if (kitList().length < KIT_IDS.length) kr.appendChild(el("div", "shop-card-desc", "<strong>Lance-flammes</strong> : verrouillé. Libérez une première arène pour le gagner."));
    sec.appendChild(kr);
    const ur = el("div", "shop-row");
    kitList().forEach((id) => {
      const k = KIT[id], cost = k.price * (2 + p.kitBase[id]);
      const b = btn("", () => { if (spendPurse(cost)) { p.kitBase[id]++; p.kit[id]++; } }, purseTotal() < cost || p.kitBase[id] >= 9);
      b.innerHTML = "<strong>Lot de " + k.name.toLowerCase() + " +1</strong><small>Se reconstitue à chaque préparation : " + cost + "</small>";
      ur.appendChild(b);
    });
    sec.appendChild(ur);
    box.appendChild(sec);
  });
  const rep = el("div", "shop-row");
  const price = REPAIR_PRICE;
  rep.appendChild(btn("Réparer les réacteurs : +30 % (" + price + ")  Intégrité " + Math.round(game.core) + " / " + game.coreMax, () => { if (spendPurse(price)) healCore(game.coreMax * 0.3); }, game.core >= game.coreMax || purseTotal() < price));
  box.appendChild(rep);
}

/* ---------------------------------------------------------------- opening screens (signatures) */
let introTimer = 0, introOn = false;
function endIntro() {
  if (!introOn) return;
  introOn = false;
  clearTimeout(introTimer);
  const el = $("intro");
  el.classList.add("out");
  setTimeout(() => el.classList.add("hidden"), 600);
  const f = document.querySelector(".overlay:not(.hidden) button");
  if (f) f.focus({ preventScroll: true });
}
function startIntro() {
  const el = $("intro");
  if (!el) return;
  if (!saveData.opts.intro || /[?&]nointro/.test(location.search)) { el.classList.add("hidden"); return; }
  introOn = true;
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.classList.add("run");
  introTimer = setTimeout(endIntro, reduced ? 2800 : 4700);
  const skip = (e) => { if (e && e.type === "keydown" && e.repeat) return; endIntro(); };
  el.addEventListener("pointerdown", skip);
  window.addEventListener("keydown", (e) => { if (introOn) { e.stopImmediatePropagation(); skip(e); } }, true);
  const poll = () => {
    if (!introOn) return;
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    if (pads.some((g) => g && g.buttons.some((b) => b.pressed))) { endIntro(); return; }
    requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
}

/* ---------------------------------------------------------------- camp (Castrum) */
let campTab = "squad";
let campHero = "guillaumus";

function openCamp(tab) {
  if (tab) campTab = tab;
  renderCamp();
  showOverlay("screen-camp");
}

function spend(cost) {
  if (saveData.denarii < cost) return false;
  saveData.denarii -= cost;
  persistSave();
  sound.sfxCoin();
  updateHud();
  return true;
}

function renderCamp() {
  const box = $("camp-body");
  box.innerHTML = "";
  document.querySelectorAll(".camp-tab").forEach((b) => b.classList.toggle("primary", b.dataset.tab === campTab));
  $("camp-gold").textContent = saveData.denarii + " denarii";
  const el = (tag, cls, html) => { const d = document.createElement(tag); if (cls) d.className = cls; if (html != null) d.innerHTML = html; return d; };
  const btn = (label, fn, disabled, cls) => { const b = el("button", cls || "", label); b.type = "button"; b.disabled = !!disabled; b.addEventListener("click", () => { fn(); keepFocus("screen-camp", renderCamp); }); return b; };

  if (campTab === "squad") {
    HERO_IDS.forEach((id) => {
      const h = HEROES[id], sv = saveData.heroes[id], st = heroStats(id);
      const card = el("div", "shop-card");
      card.appendChild(el("div", "shop-card-header", "<span>" + h.name + " : " + h.epithet + "</span><span>Niveau " + sv.level + (sv.level >= MAX_LEVEL ? " (max)" : " : " + sv.xp + " / " + xpForNext(sv.level) + " XP") + "</span>"));
      card.appendChild(el("div", "shop-card-desc", h.passive));
      const grid = el("div", "stat-grid");
      STAT_KEYS.forEach((k) => {
        const row = el("div", "stat-row", "<span title='" + STAT_HELP[k] + "'>" + STAT_LABEL[k] + "</span><strong>" + st[k] + (k === "crit" ? "%" : "") + "</strong>");
        const plus = btn("+", () => { sv.points--; sv.add[k]++; persistSave(); sound.sfxClick(); }, sv.points <= 0, "mini-btn");
        row.appendChild(plus);
        grid.appendChild(row);
      });
      card.appendChild(grid);
      card.appendChild(el("div", "shop-card-desc", "Points à répartir : <strong>" + sv.points + "</strong> (un par niveau, vitalité +6 par point)"));
      box.appendChild(card);
    });
  } else if (campTab === "arms") {
    const nav = el("div", "row-between");
    nav.appendChild(btn("<", () => { campHero = HERO_IDS[(HERO_IDS.indexOf(campHero) + 3) % 4]; }, false));
    nav.appendChild(el("strong", "", HEROES[campHero].name + " : " + heroLine(campHero)));
    nav.appendChild(btn(">", () => { campHero = HERO_IDS[(HERO_IDS.indexOf(campHero) + 1) % 4]; }, false));
    box.appendChild(nav);
    const sv = saveData.heroes[campHero];
    SLOTS.forEach((slot) => {
      const sec = el("div", "shop-card");
      const cur = EQUIP_BY_ID[sv.equip[slot]];
      sec.appendChild(el("div", "shop-card-header", "<span>" + SLOT_LABEL[slot] + "</span><span>" + (cur ? cur.name : "Vide") + "</span>"));
      const kind = slot.indexOf("acc") === 0 ? "acc" : slot;
      EQUIPMENT.filter((e) => e.slot === kind).forEach((e) => {
        const owned = saveData.owned[e.id];
        const equipped = sv.equip[slot] === e.id;
        const bon = Object.keys(e.bonus).map((k) => "+" + e.bonus[k] + " " + k).join(", ");
        const row = el("div", "equip-row", "<div><strong>" + e.name + "</strong><br><span class='dim'>" + bon + ". " + e.desc + "</span></div>");
        if (equipped) row.appendChild(btn(slot.indexOf("acc") === 0 ? "Retirer" : "Équipé", () => { if (slot.indexOf("acc") === 0) { sv.equip[slot] = null; persistSave(); } }, slot.indexOf("acc") !== 0));
        else if (owned) row.appendChild(btn("Équiper", () => {
          // the same ornament cannot be worn twice by one hero
          SLOTS.forEach((o) => { if (o.indexOf("acc") === 0 && sv.equip[o] === e.id) sv.equip[o] = null; });
          sv.equip[slot] = e.id; persistSave(); sound.sfxClick();
        }));
        else row.appendChild(btn("Acheter : " + e.price, () => { if (spend(e.price)) { saveData.owned[e.id] = true; persistSave(); } }, saveData.denarii < e.price));
        sec.appendChild(row);
      });
      box.appendChild(sec);
    });
  } else if (campTab === "cards") {
    const counts = {};
    saveData.deck.forEach((c) => { counts[c.id] = (counts[c.id] || 0) + 1; });
    box.appendChild(el("div", "shop-card-desc", "Deck : <strong>" + saveData.deck.length + " / " + DECK_MAX + "</strong> cartes. Forger une carte (jusqu'à " + (FORGE_MAX - 1) + " fois) la rend 20 % plus puissante et 15 % plus solide."));
    const grid = el("div", "shop-grid");
    saveData.deck.forEach((c) => {
      const def = CARDS[c.id];
      const card = el("div", "shop-card");
      card.appendChild(el("div", "shop-card-header", "<span>" + def.name + "</span><span>" + def.cat + " : coût " + def.cost + " Vis</span>"));
      card.appendChild(el("div", "shop-card-desc", def.desc));
      const cost = 45 * c.forge;
      card.appendChild(el("div", "shop-card-desc", "Forge : " + "I".repeat(c.forge) + (c.forge >= FORGE_MAX ? " (au maximum)" : "")));
      card.appendChild(btn(c.forge >= FORGE_MAX ? "Au maximum" : "Forger : " + cost + " denarii", () => { if (spend(cost)) { c.forge++; persistSave(); } }, c.forge >= FORGE_MAX || saveData.denarii < cost));
      grid.appendChild(card);
    });
    box.appendChild(grid);
    box.appendChild(el("h3", "", "Acquérir une carte"));
    const shop = el("div", "shop-grid");
    CARD_IDS.forEach((id) => {
      const def = CARDS[id];
      const card = el("div", "shop-card");
      if (!hasUnlock(def.unlock)) {
        card.appendChild(el("div", "shop-card-header", "<span>" + def.name + "</span><span>Verrouillée</span>"));
        card.appendChild(el("div", "shop-card-desc", def.desc));
        card.appendChild(btn("Libérez une première arène pour la débloquer", () => {}, true));
        shop.appendChild(card);
        return;
      }
      card.appendChild(el("div", "shop-card-header", "<span>" + def.name + "</span><span>" + (counts[id] || 0) + " dans le deck</span>"));
      card.appendChild(el("div", "shop-card-desc", def.desc));
      card.appendChild(btn("Acquérir : " + def.price + " denarii", () => { if (spend(def.price)) { saveData.deck.push({ uid: "n" + (saveData.nextUid++), id: id, forge: 1 }); persistSave(); } }, saveData.deck.length >= DECK_MAX || saveData.denarii < def.price));
      shop.appendChild(card);
    });
    box.appendChild(shop);
  } else {
    const shop = el("div", "shop-grid");
    CONSUMABLES.forEach((it) => {
      const n = saveData.cons[it.id] || 0;
      const card = el("div", "shop-card");
      card.appendChild(el("div", "shop-card-header", "<span>" + it.name + "</span><span>En réserve : " + n + " sur " + CONS_MAX + "</span>"));
      card.appendChild(el("div", "shop-card-desc", it.desc));
      card.appendChild(btn("Acheter : " + it.price + " denarii", () => { if (spend(it.price)) { saveData.cons[it.id] = n + 1; persistSave(); } }, n >= CONS_MAX || saveData.denarii < it.price));
      shop.appendChild(card);
    });
    box.appendChild(shop);
    box.appendChild(el("div", "shop-card-desc", "En partie, les trois premiers objets de la réserve s'utilisent avec les touches 1, 2 et 3 (LT à la manette, ou un toucher sur l'objet en haut de l'écran)."));
  }
}

/* ---------------------------------------------------------------- end of a battle */
function showBattleEnd() {
  const r = game.lastResult;
  if (!r) return;
  const t = $("end-title"), s = $("end-subtitle"), rew = $("end-rewards");
  const mm = Math.floor(r.time / 60), ss = Math.floor(r.time % 60);
  const lv = r.levels.map((l) => l.name + " niveau " + l.level + (l.ups ? " (+" + l.ups + ")" : "")).join(", ");
  const base = "Ennemis vaincus : <strong>" + r.kills + "</strong><br>Organes complets formés : <strong>" + r.synergies + "</strong><br>Denarii : <strong>+" + r.denarii + "</strong>" + (r.bonus ? " (dont " + r.bonus + " de prime)" : "") + "<br>Expérience : <strong>+" + r.xp + "</strong> : " + lv + "<br>Durée : " + mm + " min " + ss + " s";
  const next = $("btn-end-next"), menu = $("btn-end-menu"), again = $("btn-end-again");
  const flameNote = r.newFlame ? "<br><strong>Nouveau : la tour lance-flammes (Flammifera Turris) est débloquée.</strong> Elle est dans la boutique de la Campagne et au Castrum." : "";
  again.classList.add("hidden");
  if (game.endless) {
    t.textContent = "Les Foci ont cédé";
    s.textContent = "Vague atteinte : " + r.wave + ". Record : " + window.Salle.stat("endless_wave") + ".";
    rew.innerHTML = base;
    next.textContent = "Rejouer l'assaut";
    next.onclick = () => beginBattle("endless", game.numPlayers, game.locusIdx);
    menu.textContent = "Menu principal";
    menu.onclick = toTitle;
    again.classList.remove("hidden");
    again.onclick = () => openCamp();
    again.textContent = "Castrum";
    showOverlay("screen-end");
    return;
  }
  if (r.won) {
    t.textContent = r.final ? "Le Citharoedus Magnus est libre" : "Arène libérée";
    s.textContent = LOCI[game.locusIdx].name + " est reprise." + (r.unlocked ? " Nouvelle arène : " + r.unlocked + "." : "");
    rew.innerHTML = base + flameNote;
    if (r.final) {
      next.textContent = "Le dénouement";
      next.onclick = () => showStory("Sub umbra alarum tuarum", STORY_END, () => openCamp(), "Au Castrum");
    } else {
      next.textContent = "Au Castrum";
      next.onclick = () => openCamp();
    }
    menu.textContent = "Menu principal";
    menu.onclick = toTitle;
    if (!r.final) { again.classList.remove("hidden"); again.textContent = "Arène suivante"; again.onclick = () => { saveData.locus = Math.min(LOCI.length - 1, game.locusIdx + 1); persistSave(); launch(game.mode, game.numPlayers, saveData.locus); }; }
  } else {
    t.textContent = "Les Foci Harmonici ont cédé";
    s.textContent = "La Massa Informis l'emporte pour cette fois. Denarii et expérience (moitié) sont gardés.";
    rew.innerHTML = base;
    next.textContent = "Réessayer";
    next.onclick = () => beginBattle(game.mode, game.numPlayers, game.locusIdx);
    menu.textContent = "Menu principal";
    menu.onclick = toTitle;
    again.classList.remove("hidden"); again.textContent = "Castrum"; again.onclick = () => openCamp();
  }
  showOverlay("screen-end");
  updateHud();
}

function toTitle() {
  game.state = "title";
  sound.stopMusic();
  updateHud();
  showOverlay("screen-title");
}

/* ---------------------------------------------------------------- bindings */
function bindMenus() {
  document.querySelectorAll("[data-action]").forEach((el) => {
    el.addEventListener("click", () => {
      const a = el.dataset.action;
      if (a === "bast1") openSetup("bastion", 1);
      else if (a === "bast2") openSetup("bastion", 2);
      else if (a === "bonus") showOverlay("screen-bonus");
      else if (a === "opts") openOpts("screen-title");
      else if (a === "act1") openSetup("action", 1);
      else if (a === "act2") openSetup("action", 2);
      else if (a === "str1") openSetup("strategy", 1);
      else if (a === "str2") openSetup("strategy", 2);
      else if (a === "endless") openSetup("endless", 1);
      else if (a === "endless2") openSetup("endless", 2);
      else if (a === "camp") openCamp();
      else if (a === "story") showStory("La Legio Harmonica", STORY_INTRO, () => showOverlay("screen-title"), "Retour");
      else if (a === "rules") showOverlay("screen-rules");
      else if (a === "guide") window.Salle.guide(guideSteps("titre"));
      else if (a === "fs") toggleFullscreen();
    });
  });
  document.querySelectorAll(".camp-tab").forEach((b) => b.addEventListener("click", () => { campTab = b.dataset.tab; renderCamp(); }));
  $("btn-camp-back").addEventListener("click", () => { updateHud(); showOverlay("screen-title"); });
  $("btn-camp-play").addEventListener("click", () => openSetup(setup.mode, setup.players));
  $("btn-bonus-back").addEventListener("click", () => showOverlay("screen-title"));
  $("btn-opts-back").addEventListener("click", () => showOverlay(optsBack));
  $("btn-setup-opts").addEventListener("click", () => openOpts("screen-setup"));
  $("btn-shop-go").addEventListener("click", () => { closeShop(); });
  bindOpts();
  $("btn-rules-back").addEventListener("click", () => showOverlay("screen-title"));
  $("btn-reset-save").addEventListener("click", async () => {
    const ok = await window.Salle.confirm("Effacer toute la progression (héros, cartes, équipement, denarii) ?", { ok: "Tout effacer", cancel: "Garder" });
    if (!ok) return;
    saveData = defaultSave();
    persistSave();
    renderCamp();
    updateHud();
  });
  bindSetup();
  $("btn-bar-pause").addEventListener("click", () => { if (game.state === "playing") window.Salle.open(); });
  $("btn-bar-rules").addEventListener("click", () => {
    if (game.state === "playing" || game.state === "paused") window.Salle.guide(guideSteps("partie"));
    else showOverlay("screen-rules");
  });
  $("btn-bar-sound").addEventListener("click", () => {
    volume.muted = !volume.muted;
    try { localStorage.setItem("citharoedi_muted", volume.muted ? "1" : "0"); } catch (e) { /* ignore */ }
    if (volume.muted) sound.stopMusic();
    else if (game.state === "playing") sound.startMusic(game.bossStarted, game.locusIdx);
    updateHud();
  });
  $("btn-bar-fs").addEventListener("click", toggleFullscreen);
  $("btn-bar-hub").addEventListener("click", () => window.Salle.goPortal());
}
