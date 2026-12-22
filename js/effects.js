/* Tiny Frontiers: small board effects. No dependencies.
   const fx = Effects.create({ spot, calm })     spot(tile) -> [x, y] in board units; calm true/false, or leave out to follow prefers-reduced-motion
   fx.show(kind, at, { color, text, up, from, ms }) -> true if it started. at (and from): tile index or [x, y].
        kinds: hit number defeat harvest level capture build chest arrow cannon. An unknown kind or bad position returns false and does nothing.
   fx.draw(g)      call last, with the board transform set. Leaves the canvas state as it was. Never throws.
   fx.busy()       true while anything still needs drawing
   fx.clear()      drop everything (skip). fx.speed: 1 normal, 2 twice as fast. fx.calm: only plain numbers are shown. */
(function (root) {
  'use strict';
  const INK = '#23303f', GOLD = '#ffd23f', TAU = Math.PI * 2;
  const clamp = (v) => v < 0 ? 0 : v > 1 ? 1 : v, seg = (p, a, b) => clamp((p - a) / (b - a)), out = (t) => 1 - (1 - t) ** 3, arch = (t) => Math.sin(Math.PI * t);
  const rnd = (a, b) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); };
  function both(g, fill, lw) { g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = lw || 1.7; g.stroke(); }
  function puffs(g, x, y, p, seed, n, spread, rise, size, fill) { // one outline round the whole clump
    const k = Math.min(1, p * 5) * (1 - p * p), go = out(p); if (k < .22) return;
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let i = 0; i < n; i++) { const a = (i + rnd(seed, i) * .6) / n * TAU, r = size * (.65 + rnd(seed, i + 20) * .5) * k + (pass ? 0 : 1.7), X = x + Math.cos(a) * spread * go, Y = y + Math.sin(a) * spread * .55 * go - rise * go; g.moveTo(X + r, Y); g.arc(X, Y, r, 0, TAU); }
      g.fillStyle = pass ? fill : INK; g.fill();
    }
  }
  function bits(g, x, y, p, seed, n, dist, up, size, fill) {
    const k = size * (1 - p ** 3); if (k < 1.3 || p <= 0) return; g.beginPath();
    for (let i = 0; i < n; i++) { const a = (i + rnd(seed, i) * .7) / n * TAU, d = dist * (.6 + rnd(seed, i + 9) * .5) * out(p), X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d * .5 - up * 4 * p * (1 - p); g.moveTo(X, Y - k); g.lineTo(X + k, Y); g.lineTo(X, Y + k); g.lineTo(X - k, Y); g.closePath(); }
    both(g, fill, 1.4);
  }
  function star(g, x, y, r, inner, n, turn) { for (let i = 0; i < n * 2; i++) { const a = turn + i * Math.PI / n, q = i % 2 ? r * inner : r; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); }
  function burst(g, x, y, p, size, fill) { const r = size * (p < .3 ? .5 + p / .6 : 1 - seg(p, .3, 1)); if (r < 2) return; g.beginPath(); star(g, x, y, r, .48, 7, .3); both(g, fill, 2); g.beginPath(); star(g, x, y, r * .5, .5, 7, .3); g.fillStyle = '#fff'; g.fill(); }
  function ring(g, x, y, rx, lw, fill) { if (lw < 1) return; g.beginPath(); g.ellipse(x, y, rx, rx * .56, 0, 0, TAU); g.strokeStyle = INK; g.lineWidth = lw + 2.6; g.stroke(); g.strokeStyle = fill; g.lineWidth = lw; g.stroke(); }
  // name: [ms, draw(g, x, y, p, e)]
  const KIND = {
    hit: [260, (g, x, y, p, e) => { burst(g, x + 4, y - 28, p, 21, GOLD); bits(g, x + 4, y - 28, p, e.seed, 5, 34, 9, 2.8, '#fff'); }],
    number: [440, (g, x, y, p, e) => {
      const q = Math.min(1, p / .3), k = e.calm ? 1 : .4 + .6 * q + .3 * arch(q);
      g.globalAlpha *= 1 - e.late * e.late; g.translate(x, y - 48 - (e.o.up || 0) - e.row * 19 - (e.calm ? 0 : 12 * out(p) + 5 * e.late)); g.scale(k, k); g.font = '800 20px "Trebuchet MS", "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.strokeStyle = INK; g.lineWidth = 8.5; g.strokeText(e.o.text, 0, 0); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeText(e.o.text, 0, 0); g.fillStyle = e.color; g.fillText(e.o.text, 0, 0);
    }],
    defeat: [420, (g, x, y, p, e) => { puffs(g, x, y - 18, p, e.seed, 7, 27, 14, 13, '#f6f9fc'); bits(g, x, y - 20, p, e.seed + 3, 7, 44, 20, 4.2, e.color); }],
    harvest: [380, (g, x, y, p, e) => { bits(g, x, y - 8, p, e.seed, 8, 40, 24, 4.6, e.color); bits(g, x, y - 8, p, e.seed + 4, 5, 24, 32, 3.4, '#fff'); }],
    level: [440, (g, x, y, p, e) => {
      ring(g, x, y + 2, 34 + 34 * out(p), 7 * (1 - p), GOLD); const r = 9.5 * Math.min(1, p * 5) * (1 - seg(p, .65, 1)); if (r < .6) return;
      g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI * (.1 + i * .2), d = 24 + 38 * out(p); star(g, x + Math.cos(a) * d * 1.15, y - 26 + Math.sin(a) * d + 12 * p * p, r, .46, 5, -Math.PI / 2); } both(g, GOLD, 1.8);
    }],
    capture: [440, (g, x, y, p, e) => { // a flag runs up a tall pole beside the keep
      const top = 80 * out(seg(p, 0, .25)), up = out(seg(p, .15, .6)), s = Math.sin(p * 20) * 2.6, X = x + 2, Y = y - 8 - top + 5 + (1 - up) * 44, W = 38 * up; g.globalAlpha *= 1 - seg(p, .88, 1);
      g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x, y - 8 - top); g.strokeStyle = INK; g.lineWidth = 6.6; g.stroke(); g.strokeStyle = '#b07a45'; g.lineWidth = 3.2; g.stroke(); g.beginPath(); g.arc(x, y - 8 - top, 4.6, 0, TAU); both(g, GOLD);
      if (W > 1) { g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + W * .4, Y + s * 2, X + W, Y + s); g.lineTo(X + W * .8, Y + 12 + s); g.lineTo(X + W, Y + 24 + s); g.quadraticCurveTo(X + W * .4, Y + 24 + s * 2, X, Y + 24); g.closePath(); both(g, e.color, 1.9); }
      bits(g, x + 8, y - 60, seg(p, .45, 1), e.seed, 8, 54, 12, 3.8, e.color);
    }],
    build: [400, (g, x, y, p, e) => { puffs(g, x, y + 7, p, e.seed, 8, 42, 3, 8.5, '#f3e6c4'); bits(g, x, y - 4, p, e.seed + 2, 6, 42, 24, 4, '#c98d55'); }],
    chest: [440, (g, x, y, p, e) => { g.beginPath(); for (let i = 0; i < 6; i++) { const s = (i - 2.5) / 2.5, X = x + s * 40 * p, Y = y - 12 - 4 * p * (1 - p) * (48 - Math.abs(s) * 16) + 10 * p, r = 6.5 * (1 - seg(p, .8, 1)), w = r * (.35 + .65 * Math.abs(Math.cos(p * 8 + i))); g.moveTo(X + w, Y); g.ellipse(X, Y, w, r, 0, 0, TAU); } both(g, GOLD); }],
    arrow: [230, (g, x, y, p, e) => {
      const x1 = e.fx, y1 = e.fy - 26, dx = x - x1, dy = y - 24 - y1, h = 34; g.translate(x1 + dx * p, y1 + dy * p - arch(p) * h); g.rotate(Math.atan2(dy - Math.cos(Math.PI * p) * Math.PI * h, dx));
      g.beginPath(); g.moveTo(-27, 0); g.lineTo(0, 0); g.strokeStyle = INK; g.lineWidth = 5.4; g.stroke(); g.strokeStyle = '#b07a45'; g.lineWidth = 2.6; g.stroke(); g.beginPath(); g.moveTo(8, 0); g.lineTo(-3, -5.5); g.lineTo(-3, 5.5); g.closePath(); both(g, '#e8edf3');
      g.beginPath(); g.moveTo(-17, 0); g.lineTo(-23, -6); g.lineTo(-31, -6); g.lineTo(-26, 0); g.lineTo(-31, 6); g.lineTo(-23, 6); g.closePath(); both(g, e.color, 1.6);
    }],
    cannon: [430, (g, x, y, p, e) => {
      const mx = e.fx + 32, my = e.fy - 34, f = p / .53; puffs(g, mx + 6, my - 4, p, e.seed, 6, 17, 20, 9, '#eef1f5'); if (p < .25) burst(g, mx + 7, my - 3, p / .25, 21, '#ff9d3c');
      if (f < 1) { g.beginPath(); g.arc(mx + (x - mx) * f, my + (y - 22 - my) * f - arch(f) * 20, 7, 0, TAU); both(g, '#3f4a5c', 2); } else { const k = seg(p, .53, 1); puffs(g, x, y - 14, k, e.seed + 5, 7, 30, 13, 12, '#d8dde5'); burst(g, x, y - 20, k, 32, '#ff9d3c'); }
    }],
  };
  const HUE = { harvest: GOLD, number: '#e02d3c' }, has = (k) => Object.prototype.hasOwnProperty.call(KIND, k);
  function create(opts) {
    opts = opts || {}; const now = opts.now || (() => performance.now()), media = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)');
    let live = [], seeds = 1; const place = (v) => { const q = typeof v === 'number' ? opts.spot(v) : v; return Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]) ? q : null; };
    const prune = (t) => { if (live.length) live = live.filter((e) => t - e.t0 < e.ms + e.tail); };
    const F = { speed: 1, calm: opts.calm != null ? !!opts.calm : !!(media && media.matches),
      show(kind, at, o) {
        try {
          if (!has(kind) || F.calm && kind !== 'number') return false; o = o || {}; const a = place(at), b = o.from == null ? a : place(o.from); if (!a || !b) return false;
          const t = now(); prune(t); if (live.length > 60) live.shift(); let row = 0; if (kind === 'number') while (live.some((e) => e.kind === kind && e.x === a[0] && e.y === a[1] && e.row === row)) row++;
          // a number pops in like the rest, then stays readable for a moment; nothing waits for it
          live.push({ kind, o, x: a[0], y: a[1], fx: b[0], fy: b[1], t0: t, ms: (o.ms || KIND[kind][0]) / (F.speed > 0 ? F.speed : 1), tail: kind === 'number' ? 450 : 0, late: 0, calm: F.calm, row, color: o.color || HUE[kind] || '#e5484d', seed: seeds++ }); return true;
        } catch (err) { return false; }
      },
      draw(g) {
        const t = now(); prune(t);
        for (const e of live) { g.save(); try { g.lineJoin = g.lineCap = 'round'; e.late = e.tail ? clamp((t - e.t0 - e.ms) / e.tail) : 0; KIND[e.kind][1](g, e.x, e.y, clamp((t - e.t0) / e.ms), e); } catch (err) { e.ms = e.tail = -1; } g.restore(); }
      },
      busy() { prune(now()); return live.length > 0; }, clear() { live = []; } };
    return F;
  }
  root.Effects = { create, kinds: Object.keys(KIND) };
})(typeof self !== 'undefined' ? self : globalThis);
