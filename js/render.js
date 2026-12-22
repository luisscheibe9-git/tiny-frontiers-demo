/* Canvas board: camera, drawing, picking and event animation. */
(function (root) {
  'use strict';
  const A = root.Art, E = root.Engine;
  const R = { cam: { x: 0, y: 0, z: 1 }, s: null, me: 0, units: new Map(), sel: null, threat: null, moves: null, hits: null, cues: null, floats: [], speed: 1, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, insets: { t: 0, r: 0, b: 0, l: 0 } };
  let cv, g, dpr = 1, vw = 0, vh = 0, dirty = true, order = [], orderN = 0;
  const now = () => performance.now();
  const xy = (i) => { const n = R.s.n, x = i % n, y = (i / n) | 0; return [(x - y) * A.W / 2, (x + y) * A.H / 2]; };
  // R.reveal (dev mode) only changes what is drawn. Rules and computer players still use the real map knowledge.
  let all = []; const seenBy = () => { if (!R.reveal) return R.s.players[R.me].seen; if (all.length !== R.s.tiles.length) all = Array(R.s.tiles.length).fill(1); return all; };
  const liftOf = (i) => seenBy()[i] && E.isWater(R.s.tiles[i].t) ? 0 : A.LAND;
  const spot = (i) => { const [x, y] = xy(i); return [x, y - liftOf(i)]; };
  const FX = root.Effects ? root.Effects.create({ spot }) : null, fx = (k, i, o) => { if (!FX) return false; FX.speed = R.speed; FX.calm = R.calm; dirty = true; return FX.show(k, i, o); }, hue = (p) => ({ color: A.COL[R.s.players[p].people].a });

  R.init = (canvas) => { cv = canvas; g = cv.getContext('2d'); R.resize(); addEventListener('resize', R.resize); requestAnimationFrame(loop); };
  R.resize = () => { dpr = Math.min(2, root.devicePixelRatio || 1); vw = cv.clientWidth; vh = cv.clientHeight; cv.width = vw * dpr; cv.height = vh * dpr; dirty = true; };
  R.redraw = () => { dirty = true; };
  R.setState = (s, me) => {
    if (s !== R.s || me !== R.me) {
      R.units.clear(); R.floats = []; R.shot = R.sel = R.hits = R.moves = R.cues = null;
      R.focus = -1;
      if (FX) FX.clear();
    }
    R.s = s; R.me = me;
    if (orderN !== s.n) { orderN = s.n; order = [...Array(s.n * s.n).keys()].sort((a, b) => (a % s.n + (a / s.n | 0)) - (b % s.n + (b / s.n | 0)) || a - b); }
    R.sync();
  };
  const shown = (u) => R.reveal || E.canSee(R.s, R.me, u);
  function dress(u) { const [x, y] = spot(u.i); return { id: u.id, p: u.p, k: u.k, i: u.i, hp: u.hp, max: E.maxHp(u), vet: u.vet, cargo: u.cargo ? u.cargo.k : '', raft: E.afloat(R.s, u), x, y, a: u.p === R.me && E.sneaky(R.s, u) ? .7 : 1, done: u.p === R.me && R.s.cur === R.me && u.acted && E.allowance(R.s, u) <= 0, flash: 0 }; }
  R.sync = () => { const s = R.s; R.units.clear(); for (const u of Object.values(s.units)) if (shown(u)) R.units.set(u.id, dress(u)); dirty = true; };

  // ---- camera
  R.toScreen = (i) => { const [x, y] = spot(i); return [vw / 2 + (x - R.cam.x) * R.cam.z, vh / 2 + (y - R.cam.y) * R.cam.z]; };
  R.pick = (px, py) => {
    if (!R.s) return -1;
    const n = R.s.n, wx = (px - vw / 2) / R.cam.z + R.cam.x, wy0 = (py - vh / 2) / R.cam.z + R.cam.y;
    for (const l of [A.LAND, 0]) { const wy = wy0 + l, x = Math.round(wx / A.W + wy / A.H), y = Math.round(wy / A.H - wx / A.W); if (x >= 0 && y >= 0 && x < n && y < n && liftOf(y * n + x) === l) return y * n + x; }
    return -1;
  };
  R.clamp = () => { const c = R.cam, n = R.s.n; c.z = Math.max(Math.min(.55, vw / (n * A.W)), Math.min(1.8, c.z)); c.x = Math.max(-n * A.W / 2, Math.min(n * A.W / 2, c.x)); c.y = Math.max(0, Math.min(n * A.H, c.y)); };
  R.pan = (dx, dy) => { R.cam.x -= dx / R.cam.z; R.cam.y -= dy / R.cam.z; R.clamp(); dirty = true; };
  R.zoom = (f, px, py) => { const c = R.cam, wx = (px - vw / 2) / c.z + c.x, wy = (py - vh / 2) / c.z + c.y; c.z *= f; R.clamp(); c.x = wx - (px - vw / 2) / c.z; c.y = wy - (py - vh / 2) / c.z; R.clamp(); dirty = true; };
  R.centre = (i, z) => { const [x, y] = xy(i); if (z) R.cam.z = z; R.cam.x = x; R.cam.y = y + (R.insets.b - R.insets.t) / 2 / R.cam.z; R.clamp(); dirty = true; };
  R.glide = (i) => { // bring a tile into comfortable view
    const [sx, sy] = R.toScreen(i), m = 70;
    if (sx > m && sx < vw - m - R.insets.r && sy > m + R.insets.t && sy < vh - m - R.insets.b) return Promise.resolve();
    const a = { ...R.cam }; R.centre(i); const b = { ...R.cam }; Object.assign(R.cam, a);
    return tween(260, (t) => { R.cam.x = a.x + (b.x - a.x) * t; R.cam.y = a.y + (b.y - a.y) * t; });
  };

  // ---- tweens run from the frame loop; a timer covers hidden tabs
  const tweens = new Set();
  const ease = (t) => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
  function tween(ms, f) {
    ms = R.calm ? Math.min(ms, 60) : ms / R.speed;
    return new Promise((ok) => { const w = { t0: now(), ms, f, end() { if (!tweens.delete(w)) return; f(1); dirty = true; ok(); } }; tweens.add(w); setTimeout(() => w.end(), ms + 120); });
  }
  const wait = (ms) => tween(ms, () => {});
  function float(i, text, color, dy) { if (fx('number', i, { text, color, up: dy || 0 })) return; R.floats.push({ i, text, color, t0: now(), dy: dy || 0 }); dirty = true; }
  async function slide(d, j, ms, hop) { const ax = d.x, ay = d.y, [bx, by] = spot(j); d.raft = !E.UNITS[d.k].ship && E.isWater(R.s.tiles[j].t); await tween(ms, (t) => { const q = ease(t); d.i = j; d.x = ax + (bx - ax) * q; d.y = ay + (by - ay) * q - Math.sin(q * Math.PI) * hop; }); }

  // Play engine events against the display copies, then sync to the real state.
  R.play = async (events, sound) => {
    const s = R.s, sees = (i) => !!seenBy()[i], name = (e) => s.players[e.p] && e.p === R.me;
    for (const e of events) switch (e.e) {
      case 'move': {
        let d = R.units.get(e.u); const real = s.units[e.u];
        if (real && real.p !== R.me && E.hidden(s, real, R.me)) { R.units.delete(e.u); break; }
        if (!e.path.some(sees)) { R.units.delete(e.u); break; }
        if (d ? d.p !== R.me : real && real.p !== R.me) await R.glide(e.path.filter(sees).pop());
        sound(E.isWater(s.tiles[e.path[e.path.length - 1]].t) ? 'sail' : 'move');
        for (let k = 0; k < e.path.length; k++) { // a rival is drawn only while it crosses explored tiles
          const j = e.path[k];
          if (!sees(j)) { if (d) R.units.delete(e.u); d = null; continue; }
          if (!d) { if (!real) break; d = dress(real); [d.x, d.y] = spot(j); d.i = j; R.units.set(e.u, d); continue; }
          if (k) await slide(d, j, 150, 9);
        }
        break;
      }
      case 'push': { const d = R.units.get(e.u); if (d) { sound('shove'); await slide(d, e.to, 190, 16); } break; }
      case 'attack': {
        const a = R.units.get(e.u), b = R.units.get(e.t); if (!a && !b) break; const from = sees(e.from);
        await R.glide(e.to); const [ax, ay] = spot(e.from), [bx, by] = spot(e.to);
        if (e.far && !from) sound(e.k === 'cannon' || e.k === 'warship' ? 'cannon' : 'shoot'); else if (e.far) { sound(e.k === 'cannon' || e.k === 'warship' ? 'cannon' : 'shoot'); const q = { x: ax, y: ay - 26 }, shot = e.k === 'archer' ? 'arrow' : e.k === 'cannon' ? 'cannon' : ''; if (!shot || !fx(shot, e.to, { from: e.from, color: a && hue(a.p).color })) R.shot = q; await tween(230, (t) => { q.x = ax + (bx - ax) * t; q.y = ay - 26 + (by - ay) * t - Math.sin(t * Math.PI) * 34; }); R.shot = null; }
        else if (a) await tween(110, (t) => { a.x = ax + (bx - ax) * .45 * t; a.y = ay + (by - ay) * .45 * t; });
        sound('hit'); if (b) b.hp -= e.dmg; fx('hit', e.to); float(e.to, '-' + e.dmg, '#e02d3c');
        await tween(170, (t) => { if (b) { b.flash = 1 - t; b.x = bx + Math.sin(t * 18) * 4 * (1 - t); } if (a && !e.far) { a.x = ax + (bx - ax) * .45 * (1 - t); a.y = ay + (by - ay) * .45 * (1 - t); } });
        if (e.ret && from) { sound('hit'); if (a) a.hp -= e.ret; float(e.from, '-' + e.ret, '#e02d3c'); await tween(170, (t) => { if (a) { a.flash = 1 - t; a.x = ax + Math.sin(t * 18) * 4 * (1 - t); } }); }
        break;
      }
      case 'die': { const d = R.units.get(e.u); if (d) { sound('fall'); const y = d.y; fx('defeat', d.i, hue(d.p)); await tween(230, (t) => { d.a = 1 - t; d.y = y + 8 * t; }); R.units.delete(e.u); } break; }
      case 'heal': if (sees(e.i)) { const d = R.units.get(e.u); if (d) d.hp = Math.min(d.max, d.hp + e.v); float(e.i, '+' + e.v, '#159a52'); } break;
      case 'pop': if (s.cities[e.c].p === R.me) float(e.i, `+${e.v} people`, '#1f55b8'); break;
      case 'level': if (sees(e.i)) { fx('level', e.i); float(e.i, `Level ${e.lvl}!`, '#b8720a', 22); if (s.cities[e.c].p === R.me) sound('level'); } break;
      case 'gold': if (name(e)) { float(e.i, `+${e.v} gold`, '#b8720a', 14); sound('gold'); } break;
      case 'found': case 'capture': if (sees(e.i)) { await R.glide(e.i); sound(e.e === 'found' ? 'village' : 'capture'); fx('capture', e.i, hue(e.p)); float(e.i, e.e === 'found' ? 'New city' : 'City taken!', '#23303f', 10); await wait(260); } break;
      case 'promote': if (sees(e.i)) { const d = R.units.get(e.u); if (d) d.vet = true; float(e.i, 'Veteran!', '#b8720a', 16); if (d && d.p === R.me) sound('level'); } break;
      case 'harvest': if (name(e)) { fx('harvest', e.i); sound(e.v ? 'gold' : 'harvest'); if (e.v) float(e.i, `+${e.v} gold`, '#b8720a'); } break;
      case 'sabotage': if (sees(e.i)) { sound('fall'); float(e.i, 'Shut down!', '#c81f30'); await wait(200); } break;
      case 'build': if (name(e)) fx('build', e.i), sound('build'); break;
      case 'train': if (name(e)) sound('train'); break;
    }
    R.sync();
  };

  // ---- drawing
  function text(t, x, y, size, color, halo) { g.font = `800 ${size}px "Arial Narrow", "Avenir Next Condensed", "Roboto Condensed", "Trebuchet MS", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (halo) { g.strokeStyle = halo; g.lineWidth = size * .28; g.lineJoin = 'round'; g.strokeText(t, x, y); } g.fillStyle = color; g.fillText(t, x, y); }
  function tilePath(i, k) { const [x, y] = spot(i); g.save(); g.translate(x, y); A.diamond(g, k); g.restore(); }
  function plate(x, y, w, h, r, fill, line, lw) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); } }
  // the table under the board: a paper map sheet with grid lines that move with the view
  const hwAll = (z) => [vw / 2 / z, vh / 2 / z];
  function paper([w, h], z) {
    const q = 160, x0 = R.cam.x - w, x1 = R.cam.x + w, y0 = R.cam.y - h, y1 = R.cam.y + h; g.lineWidth = 1 / z; g.strokeStyle = 'rgba(92,62,28,.2)'; g.beginPath();
    for (let x = Math.ceil(x0 / q) * q; x < x1; x += q) { g.moveTo(x, y0); g.lineTo(x, y1); } for (let y = Math.ceil(y0 / q) * q; y < y1; y += q) { g.moveTo(x0, y); g.lineTo(x1, y); } g.stroke();
  }
  function borders(i) {
    const s = R.s, n = s.n, o = E.ownerOf(s, i); if (o < 0) return;
    const x = i % n, y = (i / n) | 0, [cx, cy] = spot(i), w = A.W / 2 - 2.5, h = A.H / 2 - 1.5;
    const other = (xx, yy) => xx < 0 || yy < 0 || xx >= n || yy >= n || !seenBy()[yy * n + xx] || E.ownerOf(s, yy * n + xx) !== o;
    g.beginPath();
    if (other(x, y - 1)) { g.moveTo(cx, cy - h); g.lineTo(cx + w, cy); } if (other(x + 1, y)) { g.moveTo(cx + w, cy); g.lineTo(cx, cy + h); }
    if (other(x, y + 1)) { g.moveTo(cx, cy + h); g.lineTo(cx - w, cy); } if (other(x - 1, y)) { g.moveTo(cx - w, cy); g.lineTo(cx, cy - h); }
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 5.5; g.stroke(); g.strokeStyle = A.COL[s.players[o].people].a; g.lineWidth = 3; g.stroke();
  }
  const readable = (size, least) => Math.min(1.8, Math.max(1, least / (size * R.cam.z))); // labels keep a minimum size on screen
  // The name sits on the front of the city's own tile, so the fields below stay visible.
  function cityPlate(c) {
    const s = R.s, [x, y0] = spot(c.i), col = A.COL[s.players[c.p].people], need = E.need(c.lvl), bad = E.besieged(s, c) || c.unrest, k = readable(11.5, 10.5);
    g.save(); g.translate(x, y0 + (s.tiles[c.i].u ? 27 : 17)); g.scale(k, k);
    g.font = '800 11.5px "Arial Narrow", "Avenir Next Condensed", "Roboto Condensed", "Trebuchet MS", sans-serif'; const label = (c.capital ? '★ ' : '') + c.name, w = g.measureText(label).width + 27, own = c.p === R.me;
    plate(-w / 2, -7.5, w, own ? 20 : 15, 1.5, col.b, '#f8eed6', 1.4); text(String(c.lvl), -w / 2 + 10, .5, 12, '#ffe27a'); text(label, 8, .5, 11.5, bad ? '#ffc9c9' : '#fff');
    if (own) { const q = (w - 8) / need; for (let i = 0; i < need; i++) plate(-w / 2 + 4 + i * q + .8, 7.2, q - 1.6, 3.6, 1.5, i < c.pop ? '#f0cf72' : 'rgba(255,255,255,.35)'); }
    g.restore();
  }
  function drawUnit(d, t) {
    const P = R.s.players[d.p].people, col = A.COL[P], hop = R.sel === d.id && !R.calm ? -Math.abs(Math.sin(t / 260)) * 4 : 0;
    let x = d.x, y = d.y + hop, z = 1;
    if (R.s.tiles[d.i].c >= 0) { const [cx, cy] = spot(d.i), q = Math.max(0, 1 - Math.hypot(d.x - cx, d.y - cy) / 40); x -= 27 * q; y += 5 * q; z -= .24 * q; } // stands beside the keep, not in front of it
    g.save(); g.translate(x, y); g.scale(z, z); g.globalAlpha = d.a;
    A.blit(g, A.unit(P, d.k, d.raft, d.vet, d.cargo, d.done), 0, 0);
    if (d.flash > 0) { g.globalAlpha = d.flash * .6 * d.a; g.beginPath(); g.ellipse(0, -26, 24, 32, 0, 0, 7); g.fillStyle = '#fff'; g.fill(); }
    g.restore(); g.save(); g.globalAlpha = d.a; const low = d.hp <= d.max * .4, k = readable(12.5, 10.5) * (z < 1 ? .92 : 1);
    g.translate(x - 14, y + 6 - (z < 1 ? 12 : 0)); g.scale(k, k); plate(-28, -12, 38, 16, 1.5, col.b, '#f8eed6', 1.5); g.save(); g.translate(-20, -4); g.scale(.62, .62); A.blit(g, A.emblem(P), 0, 0); g.restore();
    if (low) plate(-12, -10.5, 20.5, 13, 4, '#fff'); text(String(Math.max(0, d.hp)), -1.5, -3.5, 12.5, low ? '#c81f30' : '#fff'); g.restore();
  }
  function draw(t) {
    const s = R.s; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#e3cf9f'; g.fillRect(0, 0, vw, vh); if (!s) return;
    const z = R.cam.z; g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (vw / 2 - R.cam.x * z), dpr * (vh / 2 - R.cam.y * z)); g.imageSmoothingQuality = 'high'; paper(hwAll(z), z);
    const seen = seenBy(), n = s.n, vis = [], hw = vw / 2 / z + 80, hh = vh / 2 / z + 110;
    for (const i of order) { const [x, y] = xy(i); if (Math.abs(x - R.cam.x) < hw && Math.abs(y - R.cam.y) < hh) vis.push(i); }
    for (const i of vis) { const [x, y] = xy(i), odd = (i % n + (i / n | 0)) % 2, v = (i * 7 + (i / n | 0) * 3) % 6; A.blit(g, seen[i] ? A.ground(s.tiles[i].t, v, odd) : A.fog(v, odd), x, y); }
    for (const i of vis) if (seen[i] && s.tiles[i].rd) { const [x, y] = spot(i); for (const j of E.near(s, i)) if (j !== i && seen[j] && (s.tiles[j].rd || s.tiles[j].c >= 0)) A.blit(g, A.road(j % n - i % n, (j / n | 0) - (i / n | 0)), x, y); A.blit(g, A.road(0, 0), x, y); }
    for (const i of vis) if (seen[i]) borders(i);
    if (R.focus >= 0) { tilePath(R.focus, .93); g.strokeStyle = '#fff'; g.lineWidth = 4.5; g.stroke(); g.strokeStyle = A.INK; g.lineWidth = 1.6; g.stroke(); }
    if (R.threat) for (const i of R.threat) if (seen[i]) { tilePath(i, .97); g.fillStyle = 'rgba(245,130,30,.34)'; g.fill(); g.strokeStyle = '#d96a10'; g.lineWidth = 2; g.stroke(); }
    if (R.moves) for (const i of R.moves) { tilePath(i, .84); g.fillStyle = 'rgba(255,255,255,.42)'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); }
    if (R.hits) for (const h of R.hits) { tilePath(h.i, .9); g.fillStyle = 'rgba(230,40,60,.4)'; g.fill(); g.strokeStyle = '#e02d3c'; g.lineWidth = 3.5; g.stroke(); }
    const at = new Map(); for (const d of R.units.values()) { if (!at.has(d.i)) at.set(d.i, []); at.get(d.i).push(d); }
    for (const i of vis) if (seen[i]) {
      const T = s.tiles[i], [x, y] = spot(i), v = (i * 5 + 3) % 5;
      if (T.t === 'forest') A.blit(g, A.forest(v, T.b || T.r || at.has(i) || T.rd ? 1 : 0), x, y);
      if (T.t === 'mountain' && T.b !== 'mine') A.blit(g, A.mountain(v), x, y);
      if (T.r) A.blit(g, A.resource(T.r), x, y); if (T.b) A.blit(g, T.b === 'landmark' ? A.landmark(T.lm) : A.building(T.b), x, y); if (T.site) A.blit(g, A[T.site](), x, y);
      if (T.off > 0) { plate(x - 28, y - 34, 56, 17, 5, '#fff', '#c81f30', 1.6); text('Shut', x, y - 25, 12, '#c81f30'); }
      if (T.c >= 0) { const c = s.cities[T.c]; A.blit(g, A.city(s.players[c.p].people, c.lvl, c.up.includes('fort') ? 1 : 0), x, y); }
      for (const d of at.get(i) || []) drawUnit(d, t);
    }
    if (R.moves) for (const i of R.moves) { const [x, y] = spot(i); g.beginPath(); g.ellipse(x, y, 9, 5.4, 0, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#1f55b8'; g.lineWidth = 2.4; g.stroke(); }
    for (const c of s.cities) if (seen[c.i]) cityPlate(c);
    if (R.cues) for (const q of R.cues) { const [x, y] = spot(q.i), b = R.calm ? 0 : Math.sin(t / 330 + q.i) * 2.5; g.beginPath(); g.arc(x + 25, y - 20 + b, 9.5, 0, 7); g.fillStyle = q.c || '#ffd23f'; g.fill(); g.strokeStyle = A.INK; g.lineWidth = 2; g.stroke(); text(q.t || '+', x + 25, y - 19.5 + b, 14, A.INK); }
    if (R.hits) for (const h of R.hits) { const [x, y] = spot(h.i); plate(x - 28, y - 80, 56, h.ret ? 34 : 20, 6, '#fff', '#e02d3c', 2); text(h.kills ? 'Win' : '-' + h.dmg, x, y - 69.5, 14, '#c81f30'); if (h.ret) text('you -' + h.ret, x, y - 55, 11.5, h.dies ? '#c81f30' : '#23303f'); }
    if (R.shot) A.ell(g, R.shot.x, R.shot.y, 5, 5, '#23303f', '#fff', 1.6);
    const count = {}; R.floats = R.floats.filter((f) => t - f.t0 < 1100);
    for (const f of R.floats) { const [x, y] = spot(f.i), q = Math.max(0, (t - f.t0) / 1100), k = count[f.i] = (count[f.i] || 0) + 1; g.globalAlpha = Math.min(1, (1 - q) * 2.4); text(f.text, x, y - 46 - f.dy - k * 3 - (R.calm ? 0 : q * 24), 18, f.color, '#fff'); g.globalAlpha = 1; }
    if (FX && FX.busy()) { FX.draw(g); dirty = true; }
  }
  let lastDraw = 0;
  function loop() {
    for (const w of [...tweens]) { const q = Math.min(1, (now() - w.t0) / w.ms); if (q >= 1) w.end(); else { w.f(q); dirty = true; } }
    if (cv.clientWidth !== vw || cv.clientHeight !== vh) R.resize();
    // Keep movement and inputs immediate. Idle bobbing only needs occasional redraws.
    const t = now(), idleMotion = !R.calm && (R.sel != null || R.cues?.length);
    if (dirty || R.floats.length || (idleMotion && t - lastDraw >= 50)) {
      dirty = false; lastDraw = t; draw(t);
    }
    requestAnimationFrame(loop);
  }
  root.Board = R;
})(self);
