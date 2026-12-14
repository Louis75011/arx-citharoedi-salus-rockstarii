"use strict";

let saveData = loadSave();

function loadSave() {
  const base = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw);
    const m = Object.assign({}, base, p);
    m.heroes = {};
    HERO_IDS.forEach((id) => {
      const h = (p.heroes && p.heroes[id]) || {};
      const b = base.heroes[id];
      m.heroes[id] = Object.assign({}, b, h, { add: Object.assign({}, b.add, h.add || {}), equip: Object.assign({}, b.equip, h.equip || {}) });
    });
    m.owned = Object.assign({}, base.owned, p.owned || {});
    m.cons = Object.assign({}, p.cons || {});
    m.opts = Object.assign({}, base.opts, p.opts || {});
    m.unlocks = Object.assign({}, base.unlocks, p.unlocks || {});
    // a player who had already freed an arena before the flamethrower existed gets it at once
    if (!m.unlocks.flammes && ((p.unlocked || 1) >= 2 || (p.completed || 0) > 0)) m.unlocks.flammes = true;
    if (!Array.isArray(m.deck) || !m.deck.length) m.deck = base.deck;
    return m;
  } catch (e) {
    return base;
  }
}

function persistSave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
  } catch (e) {
    // storage unavailable: play on
  }
}

// Towers and items earned by playing (the flamethrower comes with the first arena freed)
function hasUnlock(id) { return !id || !!(saveData.unlocks && saveData.unlocks[id]); }
