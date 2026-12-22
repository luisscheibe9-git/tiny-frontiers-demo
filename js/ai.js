/* Computer player. Uses the same actions and the same fog as a person. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.AI = factory(root.Engine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  const { UNITS, TECHS, HARVEST, BUILDS } = E, BIG = 1e6;
  const SKILL = { easy: { brave: 1.4, fuzz: 2.2, maxTier: 2 }, normal: { brave: 0.9, fuzz: 0, maxTier: 4 }, hard: { brave: 0.8, fuzz: 0, maxTier: 4 } };

  // walking cost from every tile to `goal`
  function field(s, p, goal, ship) {
    const N = s.tiles.length, seen = s.players[p].seen, D = new Int32Array(N).fill(BIG), B = [[goal]];
    const sail = E.has(s, p, 'sailing'), climb = E.has(s, p, 'mining'), open = E.has(s, p, 'charts'), wood = E.has(s, p, 'woodcraft');
    const cost = (i) => {
      const t = s.tiles[i];
      if (!seen[i]) return 5;
      if (t.rd) return ship ? 0 : 1;
      switch (t.t) {
        case 'grass': return ship ? 0 : 2;
        case 'forest': return ship ? 0 : wood ? 2 : 3;
        case 'mountain': return ship || !climb ? 0 : 3;
        case 'shallow': return ship ? 2 : sail ? 3 : 0;
        case 'ocean': return open ? (ship ? 2 : 3) : 0;
      }
    };
    D[goal] = 0;
    for (let d = 0; d < B.length; d++) for (const i of B[d] || []) {
      if (D[i] !== d) continue;
      const c = i === goal ? 2 : cost(i); if (!c) continue;
      for (const j of E.near(s, i)) if (d + c < D[j] && cost(j)) { D[j] = d + c; (B[d + c] || (B[d + c] = [])).push(j); }
    }
    return D;
  }

  const foesOf = (s, p) => Object.values(s.units).filter((u) => E.hostile(s, p, u.p) && E.canSee(s, p, u));
  function goalsFor(s, p) {
    const pl = s.players[p], G = [], N = s.tiles.length, mine = E.unitsOf(s, p), foes = foesOf(s, p);
    for (let i = 0; i < N; i++) if (pl.seen[i]) {
      if (s.tiles[i].site === 'village') G.push({ i, v: 60, cap: 1, k: 'village' });
    }
    for (const c of s.cities) {
      if (c.p === p) {
        const danger = foes.filter((u) => E.dist(s, u.i, c.i) <= 3).length;
        if (danger) G.push({ i: c.i, v: 55 + 15 * danger, cap: 1 + danger, k: 'guard' });
      } else if (pl.seen[c.i] && E.hostile(s, p, c.p)) {
        const empty = !E.unitAt(s, c.i);
        G.push({ i: c.i, v: (empty ? 70 : 38) + c.lvl * 3 + (c.capital ? 8 : 0) + Math.min(20, s.round / 2), cap: empty ? 2 : 3 + Math.floor(mine.length / 3), k: 'siege' });
      }
    }
    if (E.has(s, p, 'stealth')) s.tiles.forEach((t, i) => { if (t.b && !t.off && pl.seen[i] && E.ownerOf(s, i) >= 0 && E.hostile(s, p, E.ownerOf(s, i))) G.push({ i, v: 34, cap: 1, k: 'spy' }); });
    for (const u of foes) if (E.ownerOf(s, u.i) === p || mine.some((m) => E.dist(s, m.i, u.i) <= 3)) G.push({ i: u.i, v: 26, cap: 2, k: 'hunt' });
    const fr = []; // edge of the known map
    for (let i = 0; i < N; i++) if (!pl.seen[i] && i % 3 === s.round % 3 && E.near(s, i).some((j) => pl.seen[j] && s.tiles[j].t !== 'ocean')) fr.push(i);
    for (let k = 0; k < fr.length; k += Math.max(1, Math.ceil(fr.length / 8))) G.push({ i: fr[k], v: 16, cap: 1, k: 'scout' });
    return G;
  }

  function* units(s, p, skill) {
    for (const u of E.unitsOf(s, p)) if (s.units[u.id] && E.check(s, { a: 'capture', u: u.id }).ok) { yield { a: 'capture', u: u.id }; if (s.over) return; }
    const goals = goalsFor(s, p), cache = {};
    const F = (g, ship) => cache[g + (ship ? 's' : 'l')] || (cache[g + (ship ? 's' : 'l')] = field(s, p, g, ship));
    const mine = E.unitsOf(s, p).filter((u) => !u.acted || E.allowance(s, u) > 0), pairs = [];
    for (const u of mine) for (const g of goals) {
      const ship = !!UNITS[u.k].ship;
      if ((g.k === 'spy') !== (u.k === 'saboteur') && (g.k === 'spy' || g.k === 'siege')) continue;
      if (ship && u.cargo && (g.k === 'village' || g.k === 'siege')) { /* a loaded Canoe heads for any shore worth landing on */ } else if (ship && g.k !== 'siege' && g.k !== 'hunt' && g.k !== 'scout') continue;
      if (u.k === 'medic' && g.k !== 'siege' && g.k !== 'guard') continue;
      const d = F(g.i, ship)[u.i]; if (d >= BIG) continue;
      let val = g.v / (d + 6);
      if ((u.k === 'horseman' || u.k === 'lancer') && (g.k === 'village' || g.k === 'scout')) val *= 1.25;
      if (g.k === 'siege' && u.hp < E.maxHp(u) * 0.45) val *= 0.3;
      if (g.k === 'scout' && u.k !== 'spearman' && u.k !== 'horseman') val *= 0.6;
      pairs.push({ u, g, val });
    }
    pairs.sort((a, b) => b.val - a.val);
    const goal = {}, used = new Map();
    for (const q of pairs) { if (goal[q.u.id]) continue; const n = used.get(q.g) || 0; if (n >= q.g.cap) continue; used.set(q.g, n + 1); goal[q.u.id] = q.g; }

    const worth = (u) => UNITS[u.k].cost + 2 + (u.vet ? 3 : 0), away = (u) => goal[u.id] ? F(goal[u.id].i, !!UNITS[u.k].ship)[u.i] : 99;
    const order = mine.map((u) => ({ u, t: E.targets(s, u).length > 0, d: away(u) })).sort((a, b) => b.t - a.t || UNITS[b.u.k].rng - UNITS[a.u.k].rng || a.d - b.d).map((q) => q.u);
    for (const u of order) for (let pass = 0; pass < 2 && s.units[u.id] && !s.over; pass++) {
      if (E.check(s, { a: 'heal', u: u.id }).ok) { yield { a: 'heal', u: u.id }; break; }
      if (yield* special(s, p, u, goal[u.id], F)) break;
      const D = UNITS[u.k], ship = !!D.ship, g = goal[u.id], fld = g ? F(g.i, ship) : null, foes = foesOf(s, p);
      let best = null;
      for (const j of [u.i, ...E.reach(s, u).keys()]) {
        const c = E.cityAt(s, j), site = s.tiles[j].site; let base = 0;
        if (fld) { base += (Math.min(fld[u.i], 400) - Math.min(fld[j], 400)) * Math.min(6, g.v / 11); if (j === g.i) base += g.v / 4; }
        if (!ship && !u.acted && (site === 'village' || (c && c.p !== p))) base += 40;
        if (u.k === 'saboteur' && s.tiles[j].t === 'forest') base += 7;
        if (c && c.p === p) base += foes.some((f) => E.dist(s, f.i, j) <= 3) ? 22 : j === u.i ? -3 : -4;
        if (foes.length) { // what could hit us here
          const home = u.i; let threat = 0;
          s.tiles[home].u = 0; u.i = j;
          for (const f of foes) { const X = UNITS[f.k], d = E.dist(s, f.i, j); if (X.atk && d <= E.rangeOf(s, f) + (X.setup ? 0 : X.mv)) threat += E.forecast(s, f, u).dmg * (d <= E.rangeOf(s, f) ? 1 : 0.7); }
          u.i = home; s.tiles[home].u = u.id;
          base -= Math.min(1.3, threat / u.hp) * worth(u) * skill.brave * (D.rng !== 1 ? 1.5 : 0.9);
        }
        for (const t of [null, ...E.targets(s, u, j)]) {
          let val = base;
          if (t) {
            const f = E.forecast(s, u, t, j), tc = E.cityAt(s, t.i);
            val += f.dmg / t.hp * worth(t) * 2.2 + (f.kills ? worth(t) * 1.6 + 5 : 0) + (tc ? 8 : 0) + (tc && f.kills ? 14 : 0) + (E.ownerOf(s, t.i) === p ? 5 : 0);
            if (u.k === 'elephant' && !f.kills && E.pushSpot(s, { i: j }, t, p) >= 0) val += tc ? 12 : 3;
            val -= f.ret / u.hp * worth(u) * 1.6 + (f.dies ? worth(u) * 1.8 : 0);
          }
          if (skill.fuzz) val += skill.fuzz * ((u.id * 13 + s.round * 7 + j * 5) % 11) / 2;
          if (!best || val > best.val + 1e-9) best = { val, j, t };
        }
      }
      const id = u.id;
      if (best.j !== u.i) { if (!E.check(s, { a: 'move', u: id, to: best.j }).ok) break; yield { a: 'move', u: id, to: best.j }; }
      if (!best.t || !E.check(s, { a: 'attack', u: id, t: best.t.id }).ok) break;
      yield { a: 'attack', u: id, t: best.t.id };
      if (!s.units[id] || E.allowance(s, u) <= 0) break;
    }
  }

  // Spies and Canoes. Returns true when the unit is done for this turn.
  function* special(s, p, u, g, F) {
    if (u.k === 'saboteur') {
      const j = E.near(s, u.i).find((i) => E.check(s, { a: 'sabotage', u: u.id, i }).ok); if (j != null) { yield { a: 'sabotage', u: u.id, i: j }; return true; }
    }
    if (u.k === 'canoe' && u.cargo && g) {
      const land = E.near(s, u.i).filter((to) => E.check(s, { a: 'unload', u: u.id, to }).ok).map((to) => [to, F(g.i, false)[to]]).filter((q) => q[1] <= 5).sort((a, b) => a[1] - b[1])[0];
      if (land) yield { a: 'unload', u: u.id, to: land[0] };
    }
    if (!UNITS[u.k].ship && !u.acted && u.k !== 'saboteur' && g && (g.k === 'village' || g.k === 'siege')) { // take a Canoe when walking is much slower
      const c = E.unitsOf(s, p).find((q) => q.k === 'canoe' && !q.cargo && E.check(s, { a: 'board', u: u.id, t: q.id }).ok);
      if (c && F(g.i, true)[c.i] < BIG && F(g.i, true)[c.i] + 8 < F(g.i, false)[u.i]) { yield { a: 'board', u: u.id, t: c.id }; return true; }
    }
    return false;
  }

  // --------------------------------------------------------------- spending
  function options(s, p, skill) {
    const pl = s.players[p], out = [], mine = E.unitsOf(s, p), cs = E.citiesOf(s, p), left = s.limit - s.round;
    const foes = foesOf(s, p), know = (t) => E.has(s, p, t);
    const n = { berries: 0, deer: 0, wheat: 0, ore: 0, cattle: 0, fish: 0, forest: 0, coast: 0, built: 0 };
    s.tiles.forEach((t, i) => {
      if (E.ownerOf(s, i) !== p) return;
      if (t.r) n[t.r]++; if (t.b) n.built++; if (t.t === 'forest' && !t.b) n.forest++; if (t.t === 'shallow' && !t.b) n.coast++;
      const c = s.cities[t.o], gap = E.need(c.lvl) - c.pop, worth = (st) => st * 27 + (st >= gap ? 30 : 0) - c.lvl * 1.5 + Math.min(0, left - 4) * 0.5;
      const h = HARVEST[t.r]; if (h) out.push({ a: { a: 'harvest', i }, cost: h.cost, v: h.gold ? 60 : worth(h.pop) / h.cost * 3 });
      for (const b of ['farm', 'mine', 'lumber']) if (know(BUILDS[b].tech)) out.push({ a: { a: 'build', b, i }, cost: E.buildCost(s, p, b), v: worth(BUILDS[b].pop) / BUILDS[b].cost * 3.2 });
      if (know('harbors') && t.t === 'shallow' && !t.r) out.push({ a: { a: 'build', b: 'harbor', i }, cost: 6, v: worth(1) / 6 * (s.tiles.some((q) => q.b === 'harbor' && q.o === t.o) ? 2 : 3.8) });
      if (know('markets') && t.t === 'grass' && !t.r) { const k = E.near(s, i).filter((j) => s.tiles[j].b).length; if (k > 1) out.push({ a: { a: 'build', b: 'market', i }, cost: 6, v: worth(1) / 6 * 3 + k * 3 }); }
    });
    for (const k in pl.marks) if (pl.marks[k] === 1 && know('architecture')) s.tiles.forEach((t, i) => { if (E.ownerOf(s, i) === p && !t.r && !t.b) out.push({ a: { a: 'build', b: 'landmark', k, i }, cost: 0, v: 90 }); });
    // army
    const goalsLeft = s.tiles.filter((t, i) => pl.seen[i] && t.site === 'village').length;
    const wantArmy = Math.min(3 + cs.length * 1.6 + goalsLeft * 0.5 + (s.mode === 'conquest' ? 1 + s.round / 12 : 0), 22);
    for (const c of cs) {
      const danger = foes.filter((u) => E.dist(s, u.i, c.i) <= 3).length, guard = E.unitAt(s, c.i);
      const urge = (danger && !guard ? 40 : 0) + danger * 5 + (wantArmy - mine.length) * 4.5 + (s.round < 6 ? 8 : 0);
      for (const k in UNITS) {
        const d = UNITS[k]; if (d.ship || d.gift || (d.only && d.only !== pl.people) || !know(d.tech)) continue;
        let q = { spearman: 3, archer: 3.5, horseman: s.round < 12 ? 6 : 3.5, guard: 4, axeman: 7, medic: mine.length > 6 ? 2.5 : -9, cannon: 6, lancer: 6.5, thrower: 5, saboteur: s.cities.some((x) => pl.seen[x.i] && E.hostile(s, p, x.p)) && !mine.some((u) => u.k === 'saboteur') ? 4 : -20 }[k] - mine.filter((u) => u.k === k).length / (mine.length + 1) * 8;
        if (danger && !guard) q += d.def / 2 - (d.rng > 1 ? 2 : 0);
        out.push({ a: { a: 'train', k, i: c.i }, cost: E.unitCost(s, c, k), v: urge + q });
      }
    }
    if (know('harbors')) {
      const ships = mine.filter((u) => UNITS[u.k].ship).length, want = Math.min(3, Math.floor(mine.length / 4));
      s.tiles.forEach((t, i) => { if (t.b === 'harbor' && E.ownerOf(s, i) === p) for (const k of ['boat', 'warship']) if (know(UNITS[k].tech)) out.push({ a: { a: 'train', k, i }, cost: UNITS[k].cost, v: (want - ships) * 5 + (wantArmy - mine.length) * 2 + (k === 'warship' ? 3 : 0) }); });
    }
    // research
    const beaten = mine.filter((u) => u.hp < E.maxHp(u)).length, riders = mine.filter((u) => u.k === 'horseman' || u.k === 'lancer').length, shoot = mine.filter((u) => ['archer', 'cannon', 'thrower'].includes(u.k)).length, big = cs.filter((c) => c.lvl >= 3).length;
    const full = cs.filter((c) => E.housed(s, c) >= E.slots(s, c)).length, marks = Object.values(pl.marks).filter((x) => x === 1).length, steady = mine.filter((u) => u.k === 'spearman' || u.k === 'guard').length;
    const val = { foraging: 3 + n.berries * 6, hunting: 3 + n.deer * 6, farming: 3 + n.wheat * 8, herding: 3 + n.cattle * 6 + full * 2, medicine: 4 + beaten * 1.2, markets: 3 + Math.min(12, n.built) * 1.8, diplomacy: s.players.filter((q) => q.alive).length > 2 ? 9 : 3, banking: 4 + big * 5,
      mining: 5 + n.ore * 8, masonry: 10 + (foes.length ? 3 : 0), steel: 15 + steady * 0.5, architecture: 4 + marks * 12 + goalsLeft, roads: 3 + (cs.length - 1) * 3,
      woodcraft: 4 + Math.min(6, n.forest) * 2.2, archery: 11 + shoot, siege: 12 + shoot * 0.5, stealth: 7, ambush: 7, riding: 10, scouting: 9, warhorses: 5 + riders * 2.5, raiding: 5 + riders * 2, lances: 13,
      sailing: 3 + n.fish * 6, charts: 4, harbors: 3 + Math.min(3, n.coast) * 2.5, warships: 6, landing: 5 };
    for (const id in TECHS) if (E.techOpen(s, p, id) && TECHS[id].tier <= skill.maxTier) {
      const c = E.techCost(s, p, id); let x = val[id];
      for (const q in TECHS) if (TECHS[q].from === id && TECHS[q].tier <= skill.maxTier) x += val[q] * 0.25;
      out.push({ a: { a: 'research', id }, cost: c, v: x * 9 / c + Math.min(8, s.round * 0.45) + (s.mode === 'score' && left < 5 ? TECHS[id].tier * 3 : 0) });
    }
    return out;
  }
  function* roads(s, p) { // join the nearest loose city to the capital when it pays back
    if (!E.has(s, p, 'roads') || s.limit - s.round < 6) return;
    const cs = E.citiesOf(s, p), hub = cs.find((c) => c.capital && c.home === p) || cs[0], links = E.linked(s, p), N = s.tiles.length;
    if (cs.length - 1 <= links.size) return;
    const D = Array(N).fill(BIG), prev = Array(N).fill(-1), q = [hub.i]; D[hub.i] = 0; for (const c of cs) if (links.has(c.id)) { D[c.i] = 0; q.push(c.i); }
    while (q.length) {
      let b = 0; for (let k = 1; k < q.length; k++) if (D[q[k]] < D[q[b]]) b = k;
      const i = q.splice(b, 1)[0], c = E.cityAt(s, i);
      if (c && c.p === p && c !== hub && !links.has(c.id)) {
        const todo = []; for (let k = i; k >= 0; k = prev[k]) if (!s.tiles[k].rd && s.tiles[k].c < 0) todo.push(k);
        if (todo.length <= 4 && s.players[p].gold >= todo.length * 2) for (const k of todo) if (E.check(s, { a: 'build', b: 'road', i: k }).ok) yield { a: 'build', b: 'road', i: k };
        return;
      }
      for (const j of E.near(s, i)) {
        const t = s.tiles[j], own = E.ownerOf(s, j); if ((t.t !== 'grass' && t.t !== 'forest') || !s.players[p].seen[j] || (own >= 0 && own !== p)) continue;
        const d = D[i] + (t.rd || t.c >= 0 ? 0.01 : 1); if (d < D[j]) { if (D[j] === BIG) q.push(j); D[j] = d; prev[j] = i; }
      }
    }
  }
  function choose(s, p, c) {
    const left = s.limit - s.round, v = E.rewardScores(s, c), foe = E.near(s, c.i).some((j) => { const u = E.unitAt(s, j); return u && u.p !== p && E.canSee(s, p, u); });
    const water = E.near(s, c.i).filter((j) => E.isWater(s.tiles[j].t)).length, built = s.tiles.filter((t) => t.o === c.id && t.b).length;
    const worth = { timber: Math.min(6, left / 3), fort: foe ? 9 : 3, harbour: Math.min(9, left * (water >= 5 ? 0.8 : 0.4)), shops: Math.min(9, left * 0.4 * Math.min(3, built / 3)), granary: Math.min(6, left / 2), homes: Math.min(5.5, left / 2), militia: foe ? 8 : v.militia >= 3 ? 6 : 4, elephant: foe ? 10 : 7 };
    return E.upgradeChoices(s, c).sort((x, y) => worth[y] - worth[x])[0];
  }
  function* rewards(s, p) { for (const c of E.citiesOf(s, p)) while (c.pend.length) yield { a: 'upgrade', c: c.id, pick: choose(s, p, c) }; }
  function* spend(s, p, skill) {
    let saved = false;
    for (let guard = 0; guard < 60; guard++) {
      yield* rewards(s, p);
      const pl = s.players[p]; let did = false, k = 0;
      for (const o of options(s, p, skill).filter((q) => q.v > 0).sort((a, b) => b.v - a.v)) {
        if (skill.fuzz && (o.cost * 31 + s.round * 17 + k++ * 11) % 10 < 3) continue;
        if (o.cost > pl.gold) { // wait one turn for something clearly best
          if (!saved && o.v > 14 && o.cost <= pl.gold + E.income(s, p) * 1.5 && E.check(s, o.a).why === 'Not enough gold') { saved = true; return; }
          continue;
        }
        if (E.check(s, o.a).ok) { yield o.a; did = true; break; }
      }
      if (!did) return;
    }
  }
  // Peace: accept from equals or stronger when a third country is about; end it when clearly stronger
  function* talk(s, p) {
    const pow = (q) => E.unitsOf(s, q).reduce((v, u) => v + (E.canSee(s, p, u) ? UNITS[u.k].cost : 0), 0) + E.citiesOf(s, q).filter((c) => s.players[p].seen[c.i]).length * 4, me = pow(p), alive = s.players.map((q, i) => i).filter((i) => s.players[i].alive && i !== p);
    const free = alive.filter((q) => E.hostile(s, p, q));
    for (const o of s.offers.filter((x) => x.to === p)) yield { a: free.length > 1 && pow(o.from) > me * 0.7 ? 'accept' : 'decline', to: o.from };
    for (const q of alive) {
      const x = E.pactOf(s, p, q), left = alive.filter((k) => E.hostile(s, p, k));
      if (x) { if (!x.end && (!left.length || (s.round - x.since >= 8 && me > pow(q) * 1.7))) yield { a: 'break', to: q }; }
      else if (left.length > 1 && pow(q) > me * 1.15 && s.round % 4 === p % 4 && E.check(s, { a: 'offer', to: q }).ok) yield { a: 'offer', to: q };
    }
  }
  // Yields one action at a time; the caller applies it before asking for the next. Ends with {a:'end'}.
  function* turn(s) {
    const p = s.cur, skill = SKILL[s.players[p].level] || SKILL.normal;
    yield* talk(s, p); yield* rewards(s, p); yield* units(s, p, skill); if (s.over) return;
    yield* roads(s, p); yield* spend(s, p, skill); yield* rewards(s, p); yield { a: 'end' };
  }
  return { turn, SKILL };
});
