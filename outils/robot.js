/* Scripted player used by captures.mjs: window.__bot.step(C, frame) returns the inputs of one image. */
window.__bot = (function () {
  let padIdx = 0;
  let pads = null;
  function step(C, frame, opts) {
    opts = opts || {};
    const g = C.game;
    if (!pads) { pads = []; for (let r = 0; r < 7; r++) for (let c = 0; c < 12; c++) if (g.grid[r][c] === 1 || g.grid[r][c] === 4) pads.push({ c, r }); }
    const inputs = [];
    g.players.forEach((p, i) => {
      const inp = Object.assign({}, C.NO_INPUT);
      inp.fire = true;
      const tx = 380 + i * 90, ty = 280 + Math.sin(frame / 90 + i * 2) * 170;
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
            if (def.cat === 'TURRIS') { const pad = pads[padIdx++ % pads.length]; x = pad.c * 80 + 40; y = pad.r * 80 + 40; } else { x = 500; y = 280; }
            played = C.playCard(p, k, x, y);
          }
          if (!played) inp.fireP = true;
        }
      } else if (frame % 55 === i * 20) {
        for (let k = 0; k < p.hand.length; k++) {
          const card = p.hand[k]; if (!card) continue;
          const def = C.CARDS[card.id];
          let x, y;
          if (def.cat === 'TURRIS') { const pad = pads[padIdx++ % pads.length]; x = pad.c * 80 + 40; y = pad.r * 80 + 40; } else { x = 600; y = 280; }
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
