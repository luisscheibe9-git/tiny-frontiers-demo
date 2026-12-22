/* All art: photos and model pictures from photos.js, the rest drawn in code. Interface: ground, fog, forest, mountain, resource, building, road, village, city, unit, badge. */
(function (root) {
  'use strict';
  const INK = '#23303f', W = 112, H = 64, LAND = 12;
  const COL = {
    ussr: { a: '#c8302c', b: '#8f1f1c', c: '#ffd9d6' }, usa: { a: '#4f8a3c', b: '#356026', c: '#d9efd0' },
    uk: { a: '#e8c33a', b: '#a88512', c: '#fff0bd' }, germany: { a: '#7d848c', b: '#565c64', c: '#e6e9ed' }, japan: { a: '#e07b2a', b: '#a8540f', c: '#ffe3cc' },
  };
  const GROUND = { grass: ['#a0e05f', '#7c4b2c', '#59331f'], forest: ['#8bd158', '#7c4b2c', '#59331f'], mountain: ['#bfd884', '#7c4b2c', '#59331f'], shallow: ['#5cc7e6', '#2f6f80', '#245866'], ocean: ['#2f86cf', '#1f4f63', '#173c4c'] };
  const cache = new Map(), SS = 2, IM = {};
  // photos and model pictures, packed by tools/look/build.js
  const load = () => Promise.all(Object.entries(root.LOOK || {}).map(async ([k, u]) => { const i = new Image(); i.src = u; await i.decode(); IM[k] = i; }));
  // fits a picture inside w by h, standing on x, y
  const photo = (g, k, x, y, w, h, flip) => { const i = IM[k]; if (!i) return; const q = Math.min(w / i.width, h / i.height); g.save(); g.translate(x, y); if (flip) g.scale(-1, 1); g.imageSmoothingQuality = 'high'; g.drawImage(i, -i.width * q / 2, -i.height * q, i.width * q, i.height * q); g.restore(); };
  function sprite(key, w, h, ax, ay, fn) {
    let c = cache.get(key);
    if (!c) { c = document.createElement('canvas'); c.width = w * SS; c.height = h * SS; Object.assign(c, { ax, ay, w, h }); const g = c.getContext('2d'); g.scale(SS, SS); g.translate(ax, ay); g.lineJoin = g.lineCap = 'round'; fn(g); cache.set(key, c); }
    return c;
  }
  const blit = (g, c, x, y) => g.drawImage(c, x - c.ax, y - c.ay, c.w, c.h);
  function rand(seed) { let t = (seed * 7919 + 13) | 0; return () => { t = (t + 0x6D2B79F5) | 0; let q = Math.imul(t ^ (t >>> 15), t | 1); q ^= q + Math.imul(q ^ (q >>> 7), q | 61); return ((q ^ (q >>> 14)) >>> 0) / 4294967296; }; }
  function done(g, fill, line, lw) { if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = lw || 1.8; g.stroke(); } }
  function poly(g, pts, fill, line, lw) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); done(g, fill, line, lw); }
  function ell(g, x, y, rx, ry, fill, line, lw) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); done(g, fill, line, lw); }
  function box(g, x, y, w, h, r, fill, line, lw) { g.beginPath(); g.roundRect(x, y, w, h, r); done(g, fill, line, lw); }
  function path(g, d, fill, line, lw) { const p = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(p); } if (line) { g.strokeStyle = line; g.lineWidth = lw || 1.8; g.stroke(p); } }
  function ln(g, x1, y1, x2, y2, c, lw) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.strokeStyle = c || INK; g.lineWidth = lw || 2; g.stroke(); }
  const diamond = (g, k) => { g.beginPath(); g.moveTo(0, -H / 2 * k); g.lineTo(W / 2 * k, 0); g.lineTo(0, H / 2 * k); g.lineTo(-W / 2 * k, 0); g.closePath(); };
  const inside = (r, k) => { const a = r() * 2 - 1, b = r() * 2 - 1; return [(a - b) * W / 4 * k, (a + b) * H / 4 * k]; };
  const shade = (g, x, y, rx, ry) => ell(g, x, y, rx, ry, 'rgba(30,50,40,.2)');

  function slab(g, lift, top, left, right) {
    poly(g, [[-W / 2, 0], [0, H / 2], [0, H / 2 + 14 + lift], [-W / 2, 14 + lift]], left); poly(g, [[W / 2, 0], [0, H / 2], [0, H / 2 + 14 + lift], [W / 2, 14 + lift]], right);
    diamond(g, 1.006); g.fillStyle = top; g.fill();
  }
  function cover(g, k, v) { // lays a square photo flat on the tile
    const i = IM['tex-' + k]; if (!i) return; const n = i.width, q = n * .6, x = (v % 3) * n * .2, y = (v >> 1) * n * .2; g.save(); g.transform(W / 2 / n, H / 2 / n, -W / 2 / n, H / 2 / n, 0, -H / 2); g.drawImage(i, x, y, q, q, -1, -1, n + 2, n + 2); g.restore();
  }
  function ground(kind, v, odd) {
    return sprite('g' + kind + v + odd, W + 4, H + 42, W / 2 + 2, H / 2 + 16, (g) => {
      const [top, left, right] = GROUND[kind], wet = kind === 'shallow' || kind === 'ocean', lift = wet ? 0 : LAND;
      g.translate(0, -lift); slab(g, lift, top, left, right);
      if (!wet) { poly(g, [[-W / 2, 0], [0, H / 2], [0, H / 2 + 4], [-W / 2, 4]], '#6b7d3a'); poly(g, [[W / 2, 0], [0, H / 2], [0, H / 2 + 4], [W / 2, 4]], '#56662e'); }
      g.save(); diamond(g, 1); g.clip();
      cover(g, kind, v);
      if (odd) { g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(-W, -H, W * 2, H * 2); }
      g.restore();
    });
  }
  const fog = (v, odd) => sprite('fog' + v + odd, W + 4, H + 42, W / 2 + 2, H / 2 + 16, (g) => {
    g.translate(0, -LAND); slab(g, LAND, odd ? '#e9eef5' : '#dfe6ef', '#c9b482', '#b09a68');
    cover(g, 'fog', v); if (odd) { g.fillStyle = 'rgba(120,140,170,.08)'; diamond(g, 1); g.fill(); }
  });
  function tree(g, x, y, k, pine) {
    shade(g, x + 1, y, 13 * k, 5 * k); if (pine) photo(g, 'pine', x, y + 3, 34 * k, 50 * k); else photo(g, 'round', x, y + 4, 40 * k, 38 * k);
  }
  const forest = (v, thin) => sprite('f' + v + thin, 130, 100, 65, 68, (g) => { const r = rand(v + 5); for (const [n, [x, y]] of (thin ? [[-28, -2], [26, -6]] : [[-2, -15], [-25, 0], [24, -2], [0, 14]]).entries()) tree(g, x + r() * 6 - 3, y + r() * 4 - 2, .95 + r() * .2, (n + v) % 3 !== 0); });
  const mountain = (v) => sprite('m' + v, 130, 110, 65, 80, (g) => { shade(g, 2, 8, 46, 17); if (v % 3 === 1) photo(g, 'peak2', 0, 22, 104, 64 + v * 2); else photo(g, 'peak1', 0, 22, 100 + v * 2, 84, v % 2); });
  const RES = {
    berries(g) { for (const [x, y] of [[-19, 3], [17, 1], [0, 15]]) { shade(g, x, y, 10, 4); photo(g, 'berries', x, y + 2, 16, 34); } },
    wheat(g) { for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) { const x = -26 + i * 11 + j * 4, y = -4 + j * 9; ln(g, x, y + 5, x, y - 9, '#b98a1c', 1.6); g.save(); g.translate(x, y - 5); g.rotate(-.42); g.filter = 'sepia(.9) saturate(3) brightness(1.15)'; photo(g, 'wheat' + (1 + (i + j) % 4), 0, 0, 9, 24); g.restore(); } },
    cattle(g) { shade(g, 0, 9, 26, 8); photo(g, 'cattle', 0, 13, 58, 46); },
    deer(g) { shade(g, 0, 10, 24, 7); photo(g, 'deer', 0, 13, 58, 46); },
    fish(g) { photo(g, 'fish', -8, 2, 44, 28); photo(g, 'fish', 14, 17, 38, 24, true); },
    ore(g) { shade(g, 0, 15, 26, 8); photo(g, 'ore', 0, 20, 52, 34); },
  };
  const resource = (k) => sprite('r' + k, 110, 80, 55, 50, (g) => RES[k](g));
  const BLD = {
    farm(g) { poly(g, [[0, -21], [37, 0], [0, 21], [-37, 0]], '#a8763f', INK, 1.5); for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) { const x = (i - k) * 7.2, y = (i + k) * 4; if (i + k > -3) ell(g, x, y - 3, 2.8, 4.4, '#d9a531', '#7d5a14', 1); } house(g, 0, -11, .75, '#a63d2b'); },
    mine(g) { path(g, 'M-20 16 V0 Q0 -26 20 0 V16Z', '#8c8570', INK, 1.8); path(g, 'M-12 16 V3 Q0 -12 12 3 V16Z', '#1d2a2f', INK, 1.6); path(g, 'M-13 16 V2 H13 V16', null, '#9b6638', 3.6); box(g, 14, 8, 19, 10, 2, '#75705f', INK, 1.6); for (const x of [18, 23.5, 29]) ell(g, x, 7, 3.4, 3, '#c56a28', INK, 1); },
    lumber(g) { for (const [x, y] of [[-22, 12], [-10, 12], [-16, 3]]) { ell(g, x, y, 6.4, 6.4, '#b57f4a', INK, 1.7); ell(g, x, y, 3, 3, null, '#9b6638', 1.4); } house(g, 14, 10, .95, '#8a5a34'); },
    harbor(g) { poly(g, [[-34, -3], [-14, -14], [30, 9], [10, 20]], '#b57f4a', INK, 1.8); for (let i = 1; i < 6; i++) ln(g, -34 + i * 7.4, -3 + i * 3.9, -14 + i * 7.4, -14 + i * 3.9, '#9b6638', 1.4); ln(g, 0, -6, 0, -36, '#7a4f30', 3.4); ln(g, 0, -34, 18, -28, '#7a4f30', 3); ln(g, 18, -28, 18, -16, INK, 1.4); box(g, 12, -16, 12, 9, 1.5, '#c8913a', INK, 1.5); },
    market(g) { shade(g, 0, 10, 30, 10); box(g, -23, -10, 46, 18, 2, '#a8763f', INK, 1.7); ['#a93226', '#d9a531', '#5f7440', '#c97a3a', '#1f4f63'].forEach((c, i) => ell(g, -17 + i * 8.5, -10, 4, 4, c, INK, 1.1)); for (const x of [-22, 22]) ln(g, x, -8, x, -28, '#7a4f30', 2.6); for (let i = 0; i < 6; i++) path(g, `M${-27 + i * 9} -26 L${-22 + i * 7.4} -40 H${-14.6 + i * 7.4} L${-18 + i * 9} -26 a4.5 4.5 0 0 1 -9 0Z`, i % 2 ? '#f8eed6' : '#a93226', INK, 1.4); },
  };
  const building = (k) => sprite('b' + k, 120, 90, 60, 60, (g) => BLD[k](g));
  const road = (dx, dy) => sprite('rd' + dx + ',' + dy, 130, 90, 65, 45, (g) => { const x = (dx - dy) * W / 4, y = (dx + dy) * H / 4; if (dx || dy) { ln(g, 0, 0, x, y, '#8f6b42', 13); ln(g, 0, 0, x, y, '#e3cc98', 9.5); } else ell(g, 0, 0, 7, 4.6, '#e3cc98'); });
  // simple block house, base centre at x,y
  function house(g, x, y, k, roof, wall) {
    const w = 11 * k, h = 12 * k, d = 5.5 * k;
    poly(g, [[x - w, y - d], [x, y], [x, y - h], [x - w, y - h - d]], wall || '#fff4df', INK, 1.5); poly(g, [[x + w, y - d], [x, y], [x, y - h], [x + w, y - h - d]], '#e3cfae', INK, 1.5);
    poly(g, [[x - w * 1.18, y - h - d * .9], [x, y - h + d * .3], [x, y - h * 2.05]], roof, INK, 1.5); poly(g, [[x + w * 1.18, y - h - d * .9], [x, y - h + d * .3], [x, y - h * 2.05]], roof, INK, 1.5); poly(g, [[x + w * 1.18, y - h - d * .9], [x, y - h + d * .3], [x, y - h * 2.05]], 'rgba(20,30,60,.2)');
    poly(g, [[x - w * .68, y - d * .7], [x - w * .34, y - d * .35], [x - w * .34, y - h * .6], [x - w * .68, y - h * .6 - d * .35]], '#7a4f30');
  }
  const village = () => sprite('village', 120, 90, 60, 60, (g) => { ell(g, 0, 3, 36, 17, '#d3b983'); house(g, 12, -5, .8, '#9a927c'); house(g, -17, 3, .95, '#9a927c'); house(g, 12, 15, .9, '#9a927c'); ln(g, -1, 4, -1, -34, '#7a4f30', 2.4); poly(g, [[-1, -34], [15, -29], [-1, -23]], '#f8eed6', INK, 1.5); });
  // one small mark per kingdom, so colour is never the only cue. Centre 0,0, about 16 wide
  function mark(g, P, fill, line) {
    const f = fill || '#fff', l = line;
    if (P === 'ussr' || P === 'usa') { poly(g, [[0, -9], [2.6, -3.4], [8.6, -2.6], [4.2, 1.6], [5.3, 7.6], [0, 4.7], [-5.3, 7.6], [-4.2, 1.6], [-8.6, -2.6], [-2.6, -3.4]], f, l, 1); if (P === 'usa') ell(g, 0, 0, 10.4, 10.4, null, f, 1.4); }
    if (P === 'japan') ell(g, 0, 0, 6.6, 6.6, f, l, 1);
    if (P === 'germany') { g.fillStyle = f; g.fillRect(-8, -2.8, 16, 5.6); g.fillRect(-2.8, -8, 5.6, 16); }
    if (P === 'uk') { ell(g, 0, 0, 7.2, 7.2, null, f, 2.6); ell(g, 0, 0, 2.8, 2.8, f); }
  }
  const emblem = (P) => sprite('em' + P, 24, 24, 12, 12, (g) => mark(g, P));
  const LMK = {
    beacon(g) { poly(g, [[-10, 6], [-6, -34], [6, -34], [10, 6]], '#f8eed6', INK, 1.8); for (const y of [-2, -20]) poly(g, [[-9 - y * -.1, y + 5], [9 + y * .1, y + 5], [8 + y * .1, y - 4], [-8 - y * .1, y - 4]], '#a93226'); poly(g, [[-10, 6], [-6, -34], [6, -34], [10, 6]], null, INK, 1.8); box(g, -8, -45, 16, 11, 2, '#f0cf72', INK, 1.8); path(g, 'M-10 -45 L0 -55 L10 -45Z', '#a93226', INK, 1.8); },
    memorial(g) { box(g, -20, -2, 40, 9, 2, '#c4b48d', INK, 1.8); box(g, -14, -9, 28, 8, 1, '#e2d3ae', INK, 1.7); path(g, 'M-4 -9 L-2.5 -48 L0 -55 L2.5 -48 L4 -9Z', '#efe3c6', INK, 1.8); ell(g, 0, -26, 6, 6, '#d9a531', INK, 1.6); },
    academy(g) { box(g, -26, 1, 52, 7, 1, '#c4b48d', INK, 1.7); box(g, -21, -22, 42, 23, 0, '#e2d0a4', INK, 1.7); for (const x of [-17, -7, 3, 13]) box(g, x, -22, 5, 23, 1, '#f8eed6', INK, 1.4); poly(g, [[-27, -22], [27, -22], [0, -40]], '#efe3c6', INK, 1.8); ell(g, 0, -28, 4, 4, '#2f6f80', INK, 1.3); },
    bank(g) { box(g, -24, -20, 48, 27, 2, '#e2d0a4', INK, 1.8); path(g, 'M-20 -20 Q0 -50 20 -20Z', '#cf9a2c', INK, 1.8); ln(g, 0, -36, 0, -46, INK, 2); ell(g, 0, -47, 3, 3, '#d9a531', INK, 1.4); box(g, -7, -9, 14, 16, 2, '#7a4f30', INK, 1.5); for (const x of [-16, 16]) ell(g, x, -8, 4.5, 4.5, '#d9a531', INK, 1.4); },
    arch(g) { path(g, 'M-24 8 V-38 H24 V8 H11 V-12 Q0 -28 -11 -12 V8Z', '#efe3c6', INK, 1.9); box(g, -27, -45, 54, 8, 1, '#c4b48d', INK, 1.7); path(g, 'M-20 -30 H20', null, '#d9b56a', 3.4); },
    palace(g) { box(g, -26, -16, 52, 23, 1, '#f3e5c4', INK, 1.7); for (const x of [-22, 22]) { box(g, x - 6, -32, 12, 39, 1, '#efe3c6', INK, 1.7); path(g, `M${x - 8} -32 L${x} -46 L${x + 8} -32Z`, '#1f4f63', INK, 1.6); } path(g, 'M-15 -16 Q0 -44 15 -16Z', '#cf9a2c', INK, 1.8); path(g, 'M-6 7 V-3 Q0 -10 6 -3 V7Z', '#7a4f30', INK, 1.5); },
  };
  const landmark = (k) => sprite('lm' + k, 80, 90, 40, 66, (g) => { shade(g, 0, 6, 30, 11); LMK[k](g); });
  const ICON = {
    heal(g) { path(g, 'M0 14 C-24 -2 -13 -18 0 -7 C13 -18 24 -2 0 14Z', '#a93226', INK, 2); path(g, 'M0 -4 V7 M-5.5 1.5 H5.5', null, '#f8eed6', 3.4); },
    shield(g) { path(g, 'M-13 -14 H13 V0 Q12 11 0 16 Q-12 11 -13 0Z', '#2f6f80', INK, 2); path(g, 'M0 -13 H12 V0 Q11 10 0 15Z', '#1f4f63'); },
    sword(g) { path(g, 'M-9 11 L9 -13 L15 -16 L13 -9 L-5 14Z', '#e8edf3', INK, 1.9); ln(g, -13, 4, -1, 14, INK, 5); ln(g, -13, 4, -1, 14, '#cf9a2c', 2.6); ln(g, -9, 11, -14, 16, INK, 5); },
    boot(g) { path(g, 'M-9 -15 H4 V1 Q15 2 15 11 H-9Z', '#a86f42', INK, 2); path(g, 'M-10 11 H16', null, INK, 4.4); path(g, 'M-9 -9 H4', null, '#e3cc98', 3); },
    coin(g) { ell(g, 0, 0, 14, 14, '#d9a531', INK, 2); ell(g, 0, 0, 9, 9, null, '#7d5a14', 2); path(g, 'M0 -5 V5', null, '#7d5a14', 3); },
    eye(g) { path(g, 'M-17 0 Q0 -19 17 0 Q0 19 -17 0Z', '#f8eed6', INK, 2); ell(g, 0, 0, 6.5, 6.5, '#2f6f80', INK, 1.8); ell(g, 0, 0, 2.4, 2.4, INK); },
    room(g) { for (const x of [-9, 9]) { ell(g, x, -6, 5, 5, '#f7cfa4', INK, 1.7); path(g, `M${x - 8} 11 Q${x} -7 ${x + 8} 11Z`, '#5f7440', INK, 1.7); } path(g, 'M0 -16 V-6 M-5 -11 H5', null, INK, 3); },
    people(g) { ell(g, 0, -8, 6, 6, '#f7cfa4', INK, 1.9); path(g, 'M-11 13 Q-9 -4 0 -3 Q9 -4 11 13Z', '#2f6f80', INK, 1.9); },
    peace(g) { path(g, 'M-15 2 Q-6 -4 0 -2 Q0 -14 11 -15 Q9 -7 13 -5 L17 -3 L12 -1 Q10 10 -3 9 L-14 13 L-9 6Z', '#f8eed6', INK, 2); ell(g, 11, -5, 1.2, 1.2, INK); path(g, 'M16 -2 q3 4 0 8', null, '#5f7440', 2.6); },
    hammer(g) { ln(g, -9, 14, 5, -6, INK, 6); ln(g, -9, 14, 5, -6, '#b07a45', 3.4); g.save(); g.translate(6, -8); g.rotate(.62); box(g, -11, -6, 22, 11, 2, '#a49c86', INK, 2); g.restore(); },
    road(g) { path(g, 'M-6 -14 H6 L14 15 H-14Z', '#e3cc98', INK, 2); path(g, 'M0 -10 V-5 M0 -1 V4 M0 8 V12', null, '#8f6b42', 2.8); },
    raft(g) { for (let i = 0; i < 4; i++) box(g, -15 + i * 7.6, -4, 7.6, 13, 3, '#b57f4a', INK, 1.6); path(g, 'M0 -4 V-16 L10 -8 H0', '#f8eed6', INK, 1.7); path(g, 'M-17 13 q4 -4 8.5 0 t8.5 0 t8.5 0 t8.5 0', null, '#2f6f80', 2.4); },
  };
  const icon = (k) => sprite('ic' + k, 40, 40, 20, 20, (g) => ICON[k](g));
  const LOTS = [[17, 5], [-20, 4], [0, 19], [-21, -9], [21, -8], [31, 0], [-33, -3], [-14, 14], [15, 17], [3, -17]];
  function keep(g, P, lvl) { // the main tower; each kingdom tops it differently
    const c = COL[P], h = 24 + Math.min(lvl, 7) * 3.2, w = 11 + Math.min(lvl, 7) * .5;
    poly(g, [[-w, -5], [0, 1], [0, -h], [-w, -h - 5]], '#f2f4f7', INK, 1.7); poly(g, [[w, -5], [0, 1], [0, -h], [w, -h - 5]], '#c8d0db', INK, 1.7);
    path(g, `M${-w * .72} -3 v-9 q2.6 -4 5 1 v9Z`, '#5d4030'); for (let y = 18; y < h - 2; y += 11) { box(g, -w * .6, -y - 5, 3.4, 5, 1, '#54627a'); box(g, w * .32, -y - 5, 3.4, 5, 1, '#46536b'); }
    const top = -h - 5;
    if (P === 'ussr') { for (const x of [-w, -w * .3, w * .4]) box(g, x - 1, top - 6, w * .62, 11, 1, c.a, INK, 1.5); }
    if (P === 'uk') { path(g, `M${-w - 2} ${top + 2} Q0 ${top - 34} ${w + 2} ${top + 2} Q0 ${top + 12} ${-w - 2} ${top + 2}Z`, c.a, INK, 1.7); }
    if (P === 'usa') { poly(g, [[-w - 4, top + 2], [0, top + 8], [w + 4, top + 2], [0, top - 25]], c.a, INK, 1.7); poly(g, [[0, top + 8], [w + 4, top + 2], [0, top - 25]], 'rgba(20,30,60,.2)'); }
    if (P === 'germany') { poly(g, [[-w - 2, top + 3], [0, top + 8], [w + 2, top + 3], [w + 2, top - 12], [w * .45, top - 2], [0, top - 14], [-w * .45, top - 2], [-w - 2, top - 12]], c.a, INK, 1.7); }
    if (P === 'japan') { for (const x of [-w * .62, w * .62]) poly(g, [[x - w * .72, top + 3], [x + w * .72, top + 3], [x, top - 22]], c.a, INK, 1.7); }
    const f = top - ({ ussr: 4, uk: 14, usa: 24, germany: 12, japan: 6 })[P]; ln(g, 0, f, 0, f - 17, INK, 1.8); poly(g, [[0, f - 17], [14, f - 13], [0, f - 8]], c.a, INK, 1.4);
  }
  function city(P, lvl, walls) {
    lvl = Math.min(lvl, 9);
    return sprite('city' + P + lvl + walls, 150, 160, 75, 115, (g) => {
      ell(g, 0, 3, 46, 23, '#d9c08e', '#b59a66', 1.4);
      const ring = (front) => { for (const [lw, c] of [[13, INK], [9.6, '#c8d0db']]) { g.beginPath(); g.ellipse(0, 2, 48, 25, 0, front ? 0 : Math.PI, front ? Math.PI : 0); g.strokeStyle = c; g.lineWidth = lw; g.stroke(); } };
      if (walls) ring(false);
      const lots = LOTS.slice(0, lvl + 1).map(([x, y], i) => ({ x, y, f: () => house(g, x, y, .72 + (lvl > i + 1 ? .1 : 0), COL[P].a) })); lots.push({ y: 1, f: () => keep(g, P, lvl) });
      lots.sort((a, b) => a.y - b.y).forEach((q) => q.f());
      if (walls) { ring(true); for (const [x, y] of [[-47, 4], [0, 28], [47, 4]]) { box(g, x - 7, y - 14, 14, 18, 1.5, '#e3e8ee', INK, 1.7); poly(g, [[x - 9, y - 14], [x + 9, y - 14], [x, y - 24]], COL[P].a, INK, 1.6); } }
    });
  }

  // ---- units: model pictures and historical photos on a base in the country's colour. (0,0) is the middle of the base
  const MARK = { guard: 'shield', axeman: 'star', medic: 'cross', saboteur: 'eye', elephant: 'crown' };
  const SIGNS = {
    shield(g) { path(g, 'M-6 -7 H6 V1 Q5 6 0 9 Q-5 6 -6 1Z', '#fff'); },
    star(g) { g.save(); g.scale(.95, .95); mark(g, 'ussr'); g.restore(); },
    cross(g) { g.fillStyle = '#2f9e57'; g.fillRect(-7, -2.5, 14, 5); g.fillRect(-2.5, -7, 5, 14); },
    eye(g) { ell(g, 0, 0, 9, 5.5, '#fff'); ell(g, 0, 0, 3, 3, INK); },
    crown(g) { poly(g, [[-8, 6], [-9, -5], [-4, 0], [0, -7], [4, 0], [9, -5], [8, 6]], '#fff'); },
  };
  function base(g, P, rx, ry, y) { ell(g, 0, y, rx, ry, COL[P].a, '#fff', 2.4); ell(g, 0, y, rx * .72, ry * .7, 'rgba(20,30,40,.25)'); }
  function troop(g, P, k) {
    if (k === 'horseman') return photo(g, P + '-tank', 0, 13, 78, 56);
    if (k === 'lancer') return photo(g, P + '-mobile', 0, 12, 72, 54);
    if (k === 'archer') return photo(g, P + '-artillery', 0, 11, 62, 50);
    if (k === 'cannon') return photo(g, P + '-artillery', 0, 14, 86, 72);
    if (k === 'elephant') { photo(g, P + '-infantry', -17, 3, 46, 58); photo(g, P + '-infantry', 17, 3, 46, 58); photo(g, P + '-infantry', 0, 12, 50, 66); return; }
    photo(g, P + '-infantry', 0, 6, 48, 60);
  }
  function unit(P, k, raft, vet, cargo, done) {
    const key = 'u' + P + k + (raft ? 1 : 0) + (vet ? 1 : 0) + (cargo || '');
    // Apply the spent-unit filter once, instead of rerunning it on every board redraw.
    if (done) return sprite(key + '-done', 170, 160, 76, 120, (g) => {
      g.filter = 'saturate(.45) brightness(.88)';
      blit(g, unit(P, k, raft, vet, cargo), 0, 0);
    });
    return sprite(key, 170, 160, 76, 120, (g) => {
      const ship = k === 'boat' || k === 'warship' || k === 'canoe', big = k === 'elephant' || k === 'cannon' || k === 'horseman' || k === 'lancer';
      if (ship) { base(g, P, 36, 15, 5); photo(g, P + (k === 'boat' ? '-destroyer' : '-battleship'), 0, 14, k === 'boat' ? 88 : 104, k === 'boat' ? 58 : 70); }
      else if (raft) { for (let i = 0; i < 6; i++) ell(g, -30 + i * 12, 8, 7, 6, '#c98d55', INK, 1.4); poly(g, [[-38, -2], [38, -2], [32, 9], [-32, 9]], '#dda86e', INK, 1.6); base(g, P, 24, 9, 1); g.save(); g.scale(.82, .82); troop(g, P, k); g.restore(); }
      else { base(g, P, big ? 34 : 24, big ? 16 : 12, 1); troop(g, P, k); }
      if (MARK[k]) { g.save(); g.translate(25, -47); ell(g, 0, 0, 12.5, 12.5, k === 'medic' ? '#fff' : INK, k === 'medic' ? '#2f9e57' : '#fff', 2); g.scale(.85, .85); SIGNS[MARK[k]](g); g.restore(); }
      if (vet) { g.save(); g.translate(-27, -44); g.scale(1.2, 1.2); mark(g, 'ussr', '#ffd23f', INK); g.restore(); }
    });
  }
  // plain markings of the time, in full colour
  const badge = (P) => sprite('badge' + P, 40, 40, 20, 20, (g) => {
    const star = (r, fill, line) => { g.save(); g.scale(r / 9, r / 9); mark(g, 'ussr', fill, line); g.restore(); };
    if (P === 'ussr') { ell(g, 0, 0, 17, 17, '#17191c', '#fff', 1.6); star(13, '#c4202f', '#f2cf63'); }
    if (P === 'usa') { ell(g, 0, 0, 17, 17, '#1f3a6e', '#fff', 1.6); star(14, '#fff'); }
    if (P === 'japan') { ell(g, 0, 0, 17, 17, '#fff', '#cfd6dd', 1.6); ell(g, 0, 0, 11, 11, '#c4202f'); }
    if (P === 'uk') { ell(g, 0, 0, 17, 17, '#23386f', '#fff', 1.6); ell(g, 0, 0, 11.5, 11.5, '#fff'); ell(g, 0, 0, 6, 6, '#c4202f'); }
    if (P === 'germany') { ell(g, 0, 0, 17, 17, '#c4202f', '#fff', 1.6); for (const [w, c] of [[5, '#fff'], [3, '#1c1f24']]) { g.fillStyle = c; g.fillRect(-11.5, -w, 23, w * 2); g.fillRect(-w, -11.5, w * 2, 23); } }
  });

  root.Art = { load, W, H, LAND, COL, INK, blit, ground, fog, forest, mountain, resource, building, road, village, city, unit, badge, emblem, landmark, icon, diamond, poly, ell, path, ln };
})(typeof self !== 'undefined' ? self : this);
