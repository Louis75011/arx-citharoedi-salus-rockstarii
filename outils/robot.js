/* Scripted player used by captures.mjs: window.__bot.step(C, frame) returns the inputs of one image. */
window.__bot = (function () {
  let padIdx = 0;
  let pads = null;
  function step(C, frame, opts) {
    opts = opts || {};
    const g = C.game;
    // build spots: the ground in front of the reactors, between them (the arenas are larger than the screen)
    if (!pads) { pads = []; for (let r = C.world().REACTORS[0].r; r <= C.world().REACTORS[1].r; r++) for (let c = 2; c <= 7; c++) if (C.isBuildable(c, r)) pads.push({ c, r }); }
    const inputs = [];
    g.players.forEach((p, i) => {
      const inp = Object.assign({}, C.NO_INPUT);
      inp.fire = true;
      const mid = g.grid.length * 40, tx = 380 + i * 90, ty = mid + Math.sin(frame / 90 + i * 2) * Math.min(250, mid - 110);
      inp.mx = Math.abs(p.x - tx) > 14 ? Math.sign(tx - p.x) : 0;
      inp.my = Math.abs(p.y - ty) > 14 ? Math.sign(ty - p.y) : 0;
      if (frame % 150 === 0) inp.dashP = true;
      if (g.furor >= 100 && frame % 40 === 0) inp.furorP = true;
      if (g.mode === 'strategy' && g.phase === 'ordo') {
        if (frame % 4 === 0) {
          let played = false;
          for (let k = 0; k < p.hand.length && !played; k++) {
            const card = p.hand[k]; if (!card) continue;
            const def = C.CARDS[card.id];
            let x, y;
            if (def.cat === 'TURRIS') { const pad = pads[padIdx++ % pads.length]; x = pad.c * 80 + 40; y = pad.r * 80 + 40; } else { x = 500; y = g.grid.length * 40; }
            played = C.playCard(p, k, x, y);
          }
          if (!played) inp.fireP = true;
        }
      } else if (frame % 55 === i * 20) {
        for (let k = 0; k < p.hand.length; k++) {
          const card = p.hand[k]; if (!card) continue;
          const def = C.CARDS[card.id];
          let x, y;
          if (def.cat === 'TURRIS') { const pad = pads[padIdx++ % pads.length]; x = pad.c * 80 + 40; y = pad.r * 80 + 40; } else { x = 600; y = g.grid.length * 40; }
          if (C.playCard(p, k, x, y)) break;
        }
      }
      inputs.push(inp);
    });
    if (g.players.length === 1) inputs.push(Object.assign({}, C.NO_INPUT));
    return inputs;
  }
  function reset() { pads = null; padIdx = 0; }
  return { step: step, reset: reset };
})();
