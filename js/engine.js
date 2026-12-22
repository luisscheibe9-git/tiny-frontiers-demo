/* Rules engine. Pure: no DOM, no Date, no Math.random. State is plain JSON. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- data
  const VERSION = 5, CONQUEST_CAP = 80;
  const SIZES = {
    small: { name: 'Small', n: 11, max: 2 },
    medium: { name: 'Medium', n: 14, max: 3 },
    large: { name: 'Large', n: 17, max: 4 },
    huge: { name: 'Huge', n: 20, max: 5 },
  };
  const LANDS = { // share of water, and where mountains and forests begin in the noise
    mixed: { name: 'Mixed', water: 0.34, rock: 0.66, wood: 0.42 },
    watery: { name: 'Watery', water: 0.5, rock: 0.7, wood: 0.4 },
    dry: { name: 'Dry', water: 0.14, rock: 0.7, wood: 0.4 },
    rugged: { name: 'Rugged', water: 0.24, rock: 0.55, wood: 0.44 },
  };
  // Each country starts with one skill and nothing else. The first city is the capital.
  const PEOPLES = {
    usa: { name: 'USA', short: 'USA', gold: 7, tech: 'farming',
      cities: ['Washington', 'New York', 'Chicago', 'Los Angeles', 'Detroit', 'Boston', 'San Francisco', 'Philadelphia', 'Denver', 'Seattle'] },
    uk: { name: 'Britain', short: 'Britain', gold: 7, tech: 'sailing',
      cities: ['London', 'Liverpool', 'Glasgow', 'Manchester', 'Birmingham', 'Portsmouth', 'Edinburgh', 'Cardiff', 'Belfast', 'Bristol'] },
    ussr: { name: 'USSR', short: 'USSR', gold: 7, tech: 'hunting',
      cities: ['Moscow', 'Leningrad', 'Stalingrad', 'Kiev', 'Minsk', 'Gorky', 'Sverdlovsk', 'Smolensk', 'Kharkov', 'Odessa'] },
    germany: { name: 'Germany', short: 'Germany', gold: 7, tech: 'foraging',
      cities: ['Berlin', 'Hamburg', 'Munich', 'Cologne', 'Frankfurt', 'Dresden', 'Leipzig', 'Stuttgart', 'Bremen', 'Nuremberg'] },
    japan: { name: 'Japan', short: 'Japan', gold: 7, tech: 'mining',
      cities: ['Tokyo', 'Osaka', 'Kyoto', 'Nagoya', 'Yokohama', 'Kobe', 'Sapporo', 'Sendai', 'Kure', 'Fukuoka'] },
  };
  // damage = atk * health factor * 9 / (4 + defence)
  const UNITS = {
    spearman: { name: 'Infantry', cost: 3, hp: 12, atk: 5, def: 5, mv: 1, rng: 1, text: 'Cheap, steady foot soldier.' },
    archer: { name: 'Artillery', cost: 4, hp: 9, atk: 5, def: 2, rng: 2, mv: 1, tech: 'archery', text: 'Shoots 2 tiles away.' },
    horseman: { name: 'Tank', cost: 5, hp: 11, atk: 5, def: 3, mv: 2, rng: 1, tech: 'riding', text: 'Moves 2 tiles. Good for exploring.' },
    guard: { name: 'Guard Infantry', cost: 5, hp: 17, atk: 3, def: 8, mv: 1, rng: 1, tech: 'masonry', text: 'Very hard to beat. Friends next to it take less damage.' },
    axeman: { name: 'Elite Infantry', cost: 8, hp: 15, atk: 9, def: 4, mv: 1, rng: 1, tech: 'steel', text: 'Hits hard. Ignores city and fort defence.' },
    medic: { name: 'Medic', cost: 5, hp: 9, atk: 0, def: 3, mv: 1, rng: 0, tech: 'medicine', text: 'Cannot fight. Heals all friends next to it by 4.' },
    cannon: { name: 'Heavy Artillery', cost: 9, hp: 9, atk: 9, def: 1, mv: 1, rng: 3, tech: 'siege', setup: true, text: 'Fires 3 tiles, but not on a turn it moved.' },
    boat: { name: 'Destroyer', cost: 5, hp: 12, atk: 5, def: 3, mv: 3, rng: 1, ship: true, tech: 'harbors', text: 'Fast ship for scouting and raiding.' },
    warship: { name: 'Battleship', cost: 9, hp: 17, atk: 8, def: 5, mv: 2, rng: 2, ship: true, tech: 'warships', text: 'Slow, tough ship that fires 2 tiles.' },
    lancer: { name: 'Mobile Infantry', cost: 10, hp: 14, atk: 5, def: 4, mv: 3, rng: 1, big: true, tech: 'lances', text: '+2 attack for each tile it rides in a straight line before hitting. Half defence if it did not move on its turn.' },
    saboteur: { name: 'Spy', cost: 5, hp: 8, atk: 3, def: 2, mv: 2, rng: 1, tech: 'stealth', text: 'Hidden in forests unless an enemy is next to it. Can shut down an enemy building next to it.' },
    elephant: { name: 'Battalion', cost: 14, hp: 28, atk: 8, def: 5, mv: 1, rng: 1, big: true, gift: true, text: 'Pushes the target back one tile. Cannot enter forest, mountain or water.' },
    thrower: { name: 'Rock Thrower', cost: 6, hp: 10, atk: 4, def: 4, mv: 1, rng: 2, only: 'none', tech: 'mining', text: 'Throws 2 tiles, or 3 from a mountain.' },
    canoe: { name: 'Canoe', cost: 5, hp: 11, atk: 4, def: 3, mv: 3, rng: 1, ship: true, only: 'none', tech: 'sailing', text: 'Carries one land unit. Built in any city by the water.' },
  };
  const LANDMARKS = {
    beacon: { name: 'Lighthouse', goal: 'Explore 60% of the map' },
    memorial: { name: 'War Memorial', goal: 'Defeat 8 enemies' },
    academy: { name: 'Academy', goal: 'Know 10 skills' },
    bank: { name: 'Royal Bank', goal: 'Earn 20 gold a turn' },
    arch: { name: 'Grand Arch', goal: 'Link 3 cities to your capital' },
    palace: { name: 'Palace', goal: 'Grow a city to level 5' },
  };
  // Every skill gives two things. Forks sit at different depths, so each branch plays differently.
  // pics: pictures for the skill screen, [kind, name]
  const BRANCHES = { food: 'Food', stone: 'Stone', woods: 'Woods', horse: 'Vehicles', sea: 'Sea' };
  const TECHS = {
    farming: { name: 'Farming', branch: 'food', tier: 1, from: null, row: 0, pics: [['building', 'farm'], ['icon', 'heal']], text: 'Build farms on wheat. Units resting in your borders heal 1 more.' },
    herding: { name: 'Herding', branch: 'food', tier: 2, from: 'farming', row: 0, pics: [['resource', 'cattle'], ['icon', 'room']], text: 'Harvest cattle. Each city supports 1 more unit.' },
    medicine: { name: 'Medicine', branch: 'food', tier: 3, from: 'herding', row: 0, pics: [['unit', 'medic'], ['icon', 'heal']], text: 'Train Medics. All resting units heal 2 more.' },
    markets: { name: 'Markets', branch: 'food', tier: 2, from: 'farming', row: 1, pics: [['building', 'market']], text: 'Build a market in each city.' },
    diplomacy: { name: 'Diplomacy', branch: 'food', tier: 3, from: 'markets', row: 1, pics: [['icon', 'peace'], ['icon', 'coin']], text: 'Offer peace to other countries. Cities you take start earning at once.' },
    banking: { name: 'Banking', branch: 'food', tier: 4, from: 'diplomacy', row: 1, pics: [['icon', 'coin'], ['icon', 'hammer']], text: 'Cities of level 3 and up earn 1 more gold. Buildings cost 1 less.' },
    foraging: { name: 'Foraging', branch: 'food', tier: 1, from: null, row: 2, pics: [['resource', 'berries']], text: 'Pick berries.' },
    mining: { name: 'Mining', branch: 'stone', tier: 1, from: null, row: 0, pics: [['building', 'mine'], ['icon', 'boot']], text: 'Build mines on ore. Your units can cross mountains.' },
    masonry: { name: 'Masonry', branch: 'stone', tier: 2, from: 'mining', row: 0, pics: [['unit', 'guard'], ['icon', 'shield']], text: 'Train Guard Infantry. Units in your cities without a Hill fort defend better.' },
    steel: { name: 'Steel', branch: 'stone', tier: 3, from: 'masonry', row: 0, pics: [['unit', 'axeman'], ['icon', 'sword']], text: 'Train Elite Infantry. Infantry and Guard Infantry get 1 more attack.' },
    architecture: { name: 'Architecture', branch: 'stone', tier: 3, from: 'masonry', row: 1, pics: [['landmark', 'arch'], ['icon', 'people']], text: 'Build the landmarks you earn. New cities start with 1 person.' },
    roads: { name: 'Roads', branch: 'stone', tier: 2, from: 'mining', row: 2, pics: [['icon', 'road'], ['icon', 'coin']], text: 'Build roads for double speed. Cities linked to your capital earn 1 more.' },
    woodcraft: { name: 'Woodcraft', branch: 'woods', tier: 1, from: null, row: 0, pics: [['building', 'lumber'], ['icon', 'boot']], text: 'Build lumber camps in forests. Forests no longer slow you.' },
    archery: { name: 'Archery', branch: 'woods', tier: 2, from: 'woodcraft', row: 0, pics: [['unit', 'archer'], ['icon', 'coin']], text: 'Train Artillery. Land units that shoot cost 1 less.' },
    siege: { name: 'Siegecraft', branch: 'woods', tier: 3, from: 'archery', row: 0, pics: [['unit', 'cannon'], ['icon', 'sword']], text: 'Train Heavy Artillery. Enemy cities and forts protect only half as well.' },
    stealth: { name: 'Stealth', branch: 'woods', tier: 2, from: 'woodcraft', row: 1, pics: [['unit', 'saboteur'], ['icon', 'shield']], text: 'Train Spies. Forests protect your units twice as well.' },
    ambush: { name: 'Ambush', branch: 'woods', tier: 3, from: 'stealth', row: 1, pics: [['icon', 'sword'], ['icon', 'coin']], text: 'Attacks from a forest get 2 more attack. Shutting down a building steals 3 gold.' },
    hunting: { name: 'Hunting', branch: 'woods', tier: 1, from: null, row: 2, pics: [['resource', 'deer']], text: 'Hunt deer in forests.' },
    riding: { name: 'Tanks', branch: 'horse', tier: 1, from: null, row: 1, pics: [['unit', 'horseman'], ['icon', 'boot']], text: 'Train Tanks, who can act on the turn they are trained.' },
    scouting: { name: 'Scouting', branch: 'horse', tier: 2, from: 'riding', row: 0, pics: [['icon', 'eye'], ['icon', 'boot']], text: 'Units explore 1 tile further. Units starting in your borders move 1 further.' },
    warhorses: { name: 'Armor', branch: 'horse', tier: 2, from: 'riding', row: 1, pics: [['icon', 'heal'], ['icon', 'coin']], text: 'Tanks and Mobile Infantry get 3 more health and cost 1 less.' },
    raiding: { name: 'Raiding', branch: 'horse', tier: 3, from: 'warhorses', row: 1, pics: [['icon', 'boot'], ['icon', 'coin']], text: 'Tanks can step away after attacking. Each enemy defeated pays 2 gold.' },
    lances: { name: 'Motor Pool', branch: 'horse', tier: 3, from: 'warhorses', row: 2, pics: [['unit', 'lancer'], ['icon', 'boot']], text: 'Train Mobile Infantry. Enemies nearby no longer stop your Tanks and Mobile Infantry.' },
    sailing: { name: 'Sailing', branch: 'sea', tier: 1, from: null, row: 1, pics: [['resource', 'fish'], ['icon', 'raft']], text: 'Catch fish. Land units can cross shallow water on rafts.' },
    charts: { name: 'Ocean Charts', branch: 'sea', tier: 2, from: 'sailing', row: 0, pics: [['tile', 'ocean'], ['icon', 'boot']], text: 'Ships and rafts can cross oceans.' },
    harbors: { name: 'Harbors', branch: 'sea', tier: 2, from: 'sailing', row: 1, pics: [['building', 'harbor'], ['unit', 'boat']], text: 'Build harbors, which train Destroyers and link your cities by sea.' },
    warships: { name: 'Warships', branch: 'sea', tier: 3, from: 'harbors', row: 1, pics: [['unit', 'warship'], ['icon', 'heal']], text: 'Train Battleships. Resting ships heal 3 more.' },
    landing: { name: 'Landings', branch: 'sea', tier: 3, from: 'harbors', row: 2, pics: [['icon', 'sword'], ['icon', 'raft']], text: 'Units can attack on the turn they land. Rafts move 1 further.' },
  };
  const pathOf = (s, p, id) => { const out = []; for (let k = id; k && !has(s, p, k); k = TECHS[k].from) out.unshift(k); return out; }; // skills still needed, in order
  const mounted = (k) => k === 'horseman' || k === 'lancer';
  const HARVEST = {
    berries: { name: 'Berries', cost: 2, pop: 1, tech: 'foraging', verb: 'Pick berries' },
    deer: { name: 'Deer', cost: 2, pop: 1, tech: 'hunting', verb: 'Hunt deer' },
    cattle: { name: 'Cattle', cost: 2, pop: 1, tech: 'herding', verb: 'Herd cattle' },
    fish: { name: 'Fish', cost: 2, pop: 1, tech: 'sailing', verb: 'Catch fish' },
  };
  const BUILDS = {
    farm: { name: 'Farm', cost: 5, pop: 2, tech: 'farming', on: 'wheat' },
    mine: { name: 'Mine', cost: 5, pop: 2, tech: 'mining', on: 'ore' },
    lumber: { name: 'Lumber camp', cost: 4, pop: 1, tech: 'woodcraft', on: 'forest' },
    harbor: { name: 'Harbor', cost: 6, pop: 1, tech: 'harbors', on: 'shallow' },
    market: { name: 'Market', cost: 6, pop: 1, tech: 'markets', on: 'grass' },
    road: { name: 'Road', cost: 2, pop: 0, tech: 'roads', on: 'land' },
  };
  BUILDS.landmark = { name: 'Landmark', cost: 0, pop: 3, tech: null, on: 'land' };
  const RESOURCES = { berries: 'Berries', deer: 'Deer', cattle: 'Cattle', fish: 'Fish', wheat: 'Wheat', ore: 'Ore' };
  // City rewards depend on the city itself: the two that suit it best are offered (see rewardScores)
  const UPGRADES = {
    timber: { name: 'Timber yard', why: 'forest', text: 'Units trained here cost 1 less' },
    fort: { name: 'Hill fort', why: 'mountains', text: 'The unit inside defends much better' },
    harbour: { name: 'Harbour dues', why: 'water', text: '+1 gold each turn, or +2 with 5 water tiles beside the city' },
    shops: { name: 'Workshops', why: 'buildings', text: '+1 gold each turn for every 3 buildings here, up to 3' },
    granary: { name: 'Granary', why: 'open land', text: 'Gain 2 people now' },
    homes: { name: 'Homesteads', why: 'unclaimed land', text: 'Gain 4 gold and claim up to 6 free tiles next to your border' },
    militia: { name: 'Militia', why: 'danger', text: 'Get a free Infantry now, or 3 gold if there is no room' },
    elephant: { name: 'Battalion', why: 'a great city', text: 'A huge unit that pushes enemies back, or 8 gold if there is no free grassland' },
  };
  const need = (lvl) => lvl + 2;

  // ---------------------------------------------------------------- helpers
  function rnd(s) {
    s.rng = (s.rng + 0x6D2B79F5) | 0;
    let t = s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const rint = (s, n) => Math.floor(rnd(s) * n);
  function shuffle(s, a) { for (let i = a.length - 1; i > 0; i--) { const j = rint(s, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const dist = (s, a, b) => Math.max(Math.abs(a % s.n - b % s.n), Math.abs(((a / s.n) | 0) - ((b / s.n) | 0)));
  const areaCache = {};
  function area(s, i, r) { // tiles within r, including i
    const key = s.n * 100 + r, c = areaCache[key] || (areaCache[key] = []);
    if (c[i]) return c[i];
    const x = i % s.n, y = (i / s.n) | 0, out = [];
    for (let yy = Math.max(0, y - r); yy <= Math.min(s.n - 1, y + r); yy++)
      for (let xx = Math.max(0, x - r); xx <= Math.min(s.n - 1, x + r); xx++) out.push(yy * s.n + xx);
    return (c[i] = out);
  }
  const near = (s, i) => area(s, i, 1);
  const has = (s, p, t) => !t || s.players[p].techs.indexOf(t) >= 0;
  const unitAt = (s, i) => s.tiles[i].u ? s.units[s.tiles[i].u] : null;
  const cityAt = (s, i) => s.tiles[i].c >= 0 ? s.cities[s.tiles[i].c] : null;
  const ownerOf = (s, i) => s.tiles[i].o >= 0 ? s.cities[s.tiles[i].o].p : -1;
  const unitsOf = (s, p) => Object.values(s.units).filter((u) => u.p === p);
  const citiesOf = (s, p) => s.cities.filter((c) => c.p === p);
  const got = (c, k) => c.up.indexOf(k) >= 0;
  const isWater = (t) => t === 'shallow' || t === 'ocean';
  const kin = (s, p) => s.players[p].people;
  const pactOf = (s, p, q) => s.pacts.find((x) => (x.a === p && x.b === q) || (x.a === q && x.b === p));
  const atPeace = (s, p, q) => p !== q && !!pactOf(s, p, q);
  const hostile = (s, p, q) => p !== q && !pactOf(s, p, q);
  // A Spy in a forest is hidden from player p unless one of p's units is next to it
  const sneaky = (s, u) => u.k === 'saboteur' && s.tiles[u.i].t === 'forest';
  const hidden = (s, u, p) => u.p !== p && sneaky(s, u) && !near(s, u.i).some((j) => { const o = unitAt(s, j); return o && o.p === p; });
  const afloat = (s, u) => !UNITS[u.k].ship && isWater(s.tiles[u.i].t); // land unit on a raft

  // ---------------------------------------------------------------- movement
  function enter(s, u, from, to) { // null = blocked; stop = must end the move there
    const a = s.tiles[from], b = s.tiles[to], p = u.p;
    if (b.t === 'ocean' && !has(s, p, 'charts')) return null;
    if (UNITS[u.k].ship) return isWater(b.t) ? { stop: false } : null;
    if (u.k === 'elephant' && b.t !== 'grass') return null;
    if (isWater(b.t)) return has(s, p, 'sailing') ? { stop: !isWater(a.t) } : null;
    if (b.t === 'mountain' && !has(s, p, 'mining')) return null;
    if (isWater(a.t) || b.t === 'mountain') return { stop: true };
    return { stop: b.t === 'forest' && !b.rd && !has(s, p, 'woodcraft') };
  }
  function allowance(s, u) {
    const d = UNITS[u.k];
    if (u.acted) return u.k === 'horseman' && has(s, u.p, 'raiding') && !u.fled && !u.busy ? 1 : 0;
    if (u.moved) return 0;
    if (afloat(s, u)) return 2 + (has(s, u.p, 'landing') ? 1 : 0);
    return d.mv + (has(s, u.p, 'scouting') && ownerOf(s, u.i) === u.p ? 1 : 0);
  }
  const paved = (s, p, i) => !!s.tiles[i].rd || (s.tiles[i].c >= 0 && ownerOf(s, i) === p);
  // All voluntary entries respect peace, including placement and advances after a kill.
  const acrossPact = (s, p, i) => { const q = ownerOf(s, i); return q >= 0 && atPeace(s, p, q); };
  const barred = (s, u, i) => acrossPact(s, u.p, i) && ownerOf(s, u.i) !== ownerOf(s, i);
  const zone = (s, u, i) => !(mounted(u.k) && has(s, u.p, 'lances')) && near(s, i).some((k) => { const z = unitAt(s, k); return z && hostile(s, u.p, z.p) && canSee(s, u.p, z); }); // enemy next door: stop
  // Map of tile -> {d} the unit can end on. Half steps: road to road costs 1, anything else 2.
  function reach(s, u) {
    const out = new Map(), max = allowance(s, u) * 2;
    out.prev = new Map();
    if (max <= 0) return out;
    const best = new Map([[u.i, 0]]), B = [[u.i]], ship = UNITS[u.k].ship;
    for (let d = 0; d < max; d++) for (const i of B[d] || []) {
      if (best.get(i) !== d) continue;
      for (const j of near(s, i)) {
        if (j === i || !s.players[u.p].seen[j]) continue; // moves stay on explored tiles, so previews leak nothing
        const o = unitAt(s, j), unseen = o && !canSee(s, u.p, o);
        if ((o && o.p !== u.p && !unseen) || barred(s, u, j)) continue;
        const e = enter(s, u, i, j);
        if (!e) continue;
        const nd = d + (!ship && paved(s, u.p, i) && paved(s, u.p, j) ? 1 : 2);
        if (nd > max || (best.has(j) && best.get(j) <= nd)) continue;
        best.set(j, nd); out.prev.set(j, i);
        if (!o || unseen) out.set(j, { d: nd });
        if (!e.stop && !zone(s, u, j)) (B[nd] || (B[nd] = [])).push(j);
      }
    }
    return out;
  }
  // A clear straight ride to `to`, or null. Mobile Infantry prefer it.
  function straight(s, u, to) {
    const n = s.n, dx = to % n - u.i % n, dy = ((to / n) | 0) - ((u.i / n) | 0), len = Math.max(Math.abs(dx), Math.abs(dy));
    if (!len || len > allowance(s, u) || (dx && dy && Math.abs(dx) !== Math.abs(dy))) return null;
    const step = Math.sign(dy) * n + Math.sign(dx), path = [u.i];
    for (let k = 1; k <= len; k++) {
      const i = u.i + step * (k - 1), j = i + step, o = unitAt(s, j), e = enter(s, u, i, j);
      if (!e || !s.players[u.p].seen[j] || barred(s, u, j) || (o && o.p !== u.p && canSee(s, u.p, o)) || (k < len && (e.stop || zone(s, u, j)))) return null;
      path.push(j);
    }
    return path;
  }
  function pathTo(s, u, to) {
    const r = reach(s, u);
    if (!r.has(to)) return null;
    const line = u.k === 'lancer' && straight(s, u, to); if (line) return line;
    const path = [to]; let i = to;
    while (i !== u.i) { i = r.prev.get(i); path.unshift(i); }
    return path;
  }
  function runOf(path) { let n = 0; for (let k = path.length - 1; k > 0 && path[k] - path[k - 1] === path[path.length - 1] - path[path.length - 2]; k--) n++; return n; }

  // ---------------------------------------------------------------- sight
  const sightOf = (s, u, i = u.i) => 2 + (s.tiles[i].t === 'mountain' ? 1 : 0) + (has(s, u.p, 'scouting') ? 1 : 0);
  const citySight = () => 2;
  // The one rule for what a country can see: any unit on a tile it has explored, except a hidden Spy.
  const canSee = (s, p, u) => u.p === p || (!!s.players[p].seen[u.i] && !hidden(s, u, p));
  function look(s, p, i, r, ev) {
    const pl = s.players[p];
    for (const j of area(s, i, r)) {
      pl.seen[j] = 1;
      const o = unitAt(s, j), q = o && canSee(s, p, o) ? o.p : ownerOf(s, j);
      if (q >= 0 && q !== p && pl.met.indexOf(q) < 0) { // meeting is mutual, so either side can answer an offer
        pl.met.push(q); const o = s.players[q].met; if (o.indexOf(p) < 0) o.push(p);
        if (ev) ev.push({ e: 'meet', p, q, i: j }, { e: 'meet', p: q, q: p, i: j });
      }
    }
  }
  function lookAll(s, p, ev) { for (const u of unitsOf(s, p)) look(s, p, u.i, sightOf(s, u), ev); for (const c of citiesOf(s, p)) look(s, p, c.i, citySight(c), ev); }

  // ---------------------------------------------------------------- combat (no dice)
  function defenceOf(s, d, attacker) {
    if (afloat(s, d)) return { v: 2, notes: ['On a raft'] };
    let v = UNITS[d.k].def; const notes = [], t = s.tiles[d.i], c = cityAt(s, d.i);
    const mul = (m, n) => { v *= m; notes.push(n); };
    if (t.t === 'forest') mul(has(s, d.p, 'stealth') ? 1.6 : 1.3, 'Forest');
    if (t.t === 'mountain') mul(1.6, 'Mountain');
    if (c && c.p === d.p && !(attacker && attacker.k === 'axeman')) {
      const m = got(c, 'fort') ? 1.8 : has(s, d.p, 'masonry') ? 1.5 : 1.25;
      mul(attacker && has(s, attacker.p, 'siege') ? 1 + (m - 1) / 2 : m, got(c, 'fort') ? 'Hill fort' : 'City');
    }
    if (d.k === 'lancer' && !d.run) mul(0.5, 'Standing still');
    if (d.k !== 'guard' && near(s, d.i).some((j) => { const b = unitAt(s, j); return b && b.p === d.p && b.k === 'guard'; })) mul(1.25, 'Next to a Guard Infantry');
    return { v, notes };
  }
  const attackOf = (s, u, run) => UNITS[u.k].atk && UNITS[u.k].atk + (u.vet ? 1.5 : 0) + (run ? 2 * run : 0) + ((u.k === 'spearman' || u.k === 'guard') && has(s, u.p, 'steel') ? 1 : 0);
  const ambushing = (s, u) => s.tiles[u.i].t === 'forest' && has(s, u.p, 'ambush') ? 2 : 0;
  function strikePower(s, u, run = u.moved ? u.run : 0) {
    if (!UNITS[u.k].atk || afloat(s, u)) return 0;
    return attackOf(s, u, u.k === 'lancer' ? run : 0) + ambushing(s, u);
  }
  const rangeOf = (s, u) => UNITS[u.k].rng + (u.k === 'thrower' && s.tiles[u.i].t === 'mountain' ? 1 : 0);
  const maxHp = (u) => UNITS[u.k].hp + (u.vet ? 4 : 0) + (u.plus || 0);
  const fit = (hp, u) => 0.55 + 0.45 * hp / maxHp(u);
  const canHit = (s, a, i) => UNITS[a.k].atk > 0 && !afloat(s, a) && dist(s, a.i, i) <= rangeOf(s, a);
  const promotes = (u) => !u.vet && u.kills >= 1;
  const hpAfter = (u, loss, won) => won && promotes(u) ? maxHp({ ...u, vet: true }) : u.hp - loss;
  function forecast(s, a, d, from) { // exact result; `from` asks about attacking from another tile
    const home = a.i, was = a.run; let run = a.moved ? a.run : 0;
    if (a.k === 'lancer' && from != null && from !== home) { const path = pathTo(s, a, from); run = path ? runOf(path) : 0; }
    if (from != null) a.i = from; if (a.k === 'lancer') a.run = run;
    const D = defenceOf(s, d, a), dmg = Math.min(d.hp, Math.max(1, Math.round(strikePower(s, a, run) * fit(a.hp, a) * 9 / (4 + D.v))));
    const left = d.hp - dmg; let ret = 0;
    if (left > 0 && canHit(s, d, a.i)) ret = Math.min(a.hp, Math.max(1, Math.round(0.7 * attackOf(s, d) * fit(left, d) * 9 / (4 + defenceOf(s, a, d).v))));
    a.i = home; a.run = was;
    return { dmg, ret, attackerHp: hpAfter(a, ret, left <= 0), defenderHp: hpAfter(d, dmg, ret >= a.hp), kills: left <= 0, dies: ret >= a.hp, notes: D.notes, run: a.k === 'lancer' ? run : 0 };
  }
  function targets(s, u, from) {
    const d = UNITS[u.k], out = [];
    if (u.acted || !d.atk || (d.setup && (u.moved || (from != null && from !== u.i)))) return out;
    if (from != null && afloat(s, u) && !has(s, u.p, 'landing')) return out;
    const home = u.i; if (from != null) u.i = from;
    if (!afloat(s, u)) for (const j of area(s, u.i, rangeOf(s, u))) { const o = unitAt(s, j); if (o && hostile(s, u.p, o.p) && canSee(s, u.p, o)) out.push(o); }
    u.i = home;
    return out;
  }
  function pushSpot(s, a, d, viewer) { // tile behind the target, or -1; with a viewer, a unit they cannot see there counts as free ground
    const n = s.n, x = d.i % n + Math.sign(d.i % n - a.i % n), y = ((d.i / n) | 0) + Math.sign(((d.i / n) | 0) - ((a.i / n) | 0)), j = y * n + x;
    return x < 0 || y < 0 || x >= n || y >= n || (s.tiles[j].u && (viewer == null || canSee(s, viewer, s.units[s.tiles[j].u]))) || s.tiles[j].c >= 0 || !enter(s, d, d.i, j) ? -1 : j;
  }

  // Tiles an enemy unit could strike next turn, using only what `viewer` can see
  function threat(s, u, viewer) {
    const units = {}, out = new Set(), d = UNITS[u.k]; if (!d.atk || !hostile(s, viewer, u.p) || !canSee(s, viewer, u)) return out;
    if (afloat(s, u) && !has(s, u.p, 'landing')) return out;
    for (const id in s.units) if (canSee(s, viewer, s.units[id])) units[id] = s.units[id];
    const me = Object.assign({}, u, { moved: false, acted: false, fled: false, run: 0 }); units[u.id] = me;
    const players = s.players.map((q, i) => i === u.p ? Object.assign({}, q, { seen: s.players[viewer].seen }) : q);
    const q = Object.assign({}, s, { units, players, tiles: s.tiles.map((t) => t.u && !units[t.u] ? Object.assign({}, t, { u: 0 }) : t) });
    for (const i of [u.i, ...(d.setup ? [] : reach(q, me).keys())]) {
      const attacker = { ...me, i };
      if (afloat(q, attacker)) continue;
      for (const j of area(q, i, rangeOf(q, attacker))) {
        if (s.players[viewer].seen[j] && j !== u.i) out.add(j);
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- economy
  const slots = (s, c) => c.lvl + 1 + (has(s, c.p, 'herding') ? 1 : 0);
  const housed = (s, c) => Object.values(s.units).reduce((n, u) => n + (u.home === c.id ? 1 : 0) + (u.cargo && u.cargo.home === c.id ? 1 : 0), 0);
  function marketPay(s, c) {
    let sum = 0;
    s.tiles.forEach((t, i) => { if (t.o === c.id && t.b === 'market' && !t.off) sum += Math.min(4, near(s, i).filter((j) => s.tiles[j].b && s.tiles[j].b !== 'market' && !s.tiles[j].off).length); });
    return sum;
  }
  // Cities joined to the capital by road, or by a harbor at each end
  function linked(s, p) {
    const cs = citiesOf(s, p), hub = cs.find((c) => c.capital && c.home === p) || cs[0], out = new Set();
    if (!hub) return out;
    const ports = []; s.tiles.forEach((t, i) => { if (t.b === 'harbor' && !t.off && t.o >= 0 && s.cities[t.o].p === p) ports.push({ c: t.o, i }); });
    if (ports.length > 1) { // harbors link only when water joins them
      let sea = 0; const body = new Map();
      for (const h of ports) { if (!body.has(h.i)) { sea++; const w = [h.i]; body.set(h.i, sea); while (w.length) for (const j of near(s, w.pop())) if (isWater(s.tiles[j].t) && !body.has(j)) { body.set(j, sea); w.push(j); } } h.sea = body.get(h.i); }
    }
    const q = [hub.i], done = new Set(q);
    while (q.length) {
      const i = q.pop(), c = cityAt(s, i), add = (j) => { if (!done.has(j)) { done.add(j); q.push(j); } };
      if (c && c.p === p) { out.add(c.id); for (const h of ports) if (h.c === c.id) for (const k of ports) if (k.sea === h.sea) add(s.cities[k.c].i); }
      for (const j of near(s, i)) if (paved(s, p, j) && (ownerOf(s, j) < 0 || ownerOf(s, j) === p)) add(j);
    }
    out.delete(hub.id);
    return out;
  }
  const besieged = (s, c) => { const u = unitAt(s, c.i); return !!(u && hostile(s, u.p, c.p)); };
  const builtIn = (s, c) => s.tiles.filter((t) => t.o === c.id && t.b).length;
  const waterBy = (s, c) => near(s, c.i).filter((j) => isWater(s.tiles[j].t)).length;
  function rewardScores(s, c) { // what the city is like now; the two highest are offered
    const ring = near(s, c.i), wide = area(s, c.i, 2), n = (k) => ring.filter((j) => s.tiles[j].t === k).length;
    const held = (k) => c.up.filter((x) => x === k).length, hit = c.hit != null && s.round - c.hit <= 3;
    const rival = wide.some((j) => { const o = ownerOf(s, j); return o >= 0 && o !== c.p; });
    const v = { timber: n('forest') * 1.3, fort: n('mountain') * 2, harbour: waterBy(s, c) * 1.2, shops: builtIn(s, c) * 1.2, granary: n('grass') * 0.65 - 2 * held('granary'),
      homes: wide.filter((j) => s.tiles[j].o < 0 && !isWater(s.tiles[j].t)).length * 0.4 - held('homes'), militia: (hit ? 6 : rival ? 3 : 0) - 2 * held('militia') };
    for (const k of ['timber', 'fort', 'harbour', 'shops']) if (held(k) || v[k] <= 0) delete v[k];
    if ((c.pend.length ? c.pend[0] : c.lvl + 1) >= 5 && !held('elephant')) v.elephant = 99; // once in every great city
    return v;
  }
  function upgradeChoices(s, c) { const v = rewardScores(s, c), o = Object.keys(UPGRADES); return Object.keys(v).sort((x, y) => v[y] - v[x] || o.indexOf(x) - o.indexOf(y)).slice(0, 2); }
  function cityIncome(s, c, links) {
    if (besieged(s, c) || c.unrest) return 0;
    let side = 0;
    for (const j of area(s, c.i, 2)) { const t = s.tiles[j]; if (t.o !== c.id) continue; if (t.off) side -= 2; }
    if (c.lvl >= 3 && has(s, c.p, 'banking')) side++;
    return Math.max(0, side + c.lvl + (c.capital ? 2 : 0) + (got(c, 'harbour') ? (waterBy(s, c) >= 5 ? 2 : 1) : 0) + (got(c, 'shops') ? Math.min(3, Math.floor(builtIn(s, c) / 3)) : 0) + marketPay(s, c) + ((links || linked(s, c.p)).has(c.id) ? 1 : 0));
  }
  function income(s, p) {
    let v = s.players[p].bonus; const links = linked(s, p);
    for (const c of s.cities) if (c.p === p) v += cityIncome(s, c, links);
    return v;
  }
  function techCost(s, p, id) { const t = TECHS[id].tier; return 2 + 3 * t + Math.ceil(Math.max(0, citiesOf(s, p).length - 1) * t * 0.75); }
  const techOpen = (s, p, id) => !has(s, p, id) && has(s, p, TECHS[id].from);
  const unitCost = (s, c, k) => UNITS[k].cost - (got(c, 'timber') ? 1 : 0) - (!UNITS[k].ship && UNITS[k].rng > 1 && has(s, c.p, 'archery') ? 1 : 0) - (mounted(k) && has(s, c.p, 'warhorses') ? 1 : 0);
  const buildCost = (s, p, b) => BUILDS[b].cost - (has(s, p, 'banking') && BUILDS[b].cost > 2 ? 1 : 0);
  function score(s, p) {
    const pl = s.players[p]; let v = 0, seen = 0;
    if (!pl.alive) return 0;
    for (const c of s.cities) if (c.p === p) v += 40 + 50 * c.lvl;
    for (const t of s.tiles) if (t.o >= 0 && s.cities[t.o].p === p) v += 6;
    for (const t of pl.techs) v += 20 * TECHS[t].tier;
    for (const u of unitsOf(s, p)) v += 5 * UNITS[u.k].cost;
    for (const e of pl.seen) seen += e;
    v += 60 * Object.values(pl.marks).filter((x) => x === 2).length;
    return v + pl.kills * 12 + Math.floor(seen / 2);
  }

  // ---------------------------------------------------------------- state changes
  function claim(s, c) { for (const j of area(s, c.i, 1)) if (s.tiles[j].o < 0) s.tiles[j].o = c.id; }
  function spawn(s, p, k, i, home) {
    const u = { id: s.nextId++, p, k, i, hp: UNITS[k].hp, home, moved: true, acted: true, fled: false, busy: false, kills: 0, vet: false, run: 0, cargo: null, plus: mounted(k) && has(s, p, 'warhorses') ? 3 : 0 };
    u.hp += u.plus; if (k === 'horseman') u.moved = u.acted = false;
    s.units[u.id] = u; s.tiles[i].u = u.id;
    return u;
  }
  function place(s, u, to, ev) {
    s.tiles[u.i].u = 0; u.i = to; s.tiles[to].u = u.id;
    const t = s.tiles[to];
  }
  function kill(s, u, by, ev) {
    s.tiles[u.i].u = 0; delete s.units[u.id];
    ev.push({ e: 'die', u: u.id, i: u.i, p: u.p, k: u.k });
    const promotion = promotes(by);
    by.kills++; s.players[by.p].kills++;
    if (has(s, by.p, 'raiding')) { s.players[by.p].gold += 2; ev.push({ e: 'gold', i: u.i, p: by.p, v: 2 }); }
    if (promotion && by.hp > 0) { by.vet = true; by.hp = maxHp(by); ev.push({ e: 'promote', u: by.id, i: by.i }); }
  }
  function addPop(s, c, v, ev) {
    c.pop += v; ev.push({ e: 'pop', c: c.id, i: c.i, v });
    while (c.pop >= need(c.lvl)) { c.pop -= need(c.lvl); c.lvl++; c.pend.push(c.lvl); ev.push({ e: 'level', c: c.id, i: c.i, lvl: c.lvl }); }
  }
  function newCity(s, p, i, capital) {
    const pl = s.players[p], names = PEOPLES[pl.people].cities, base = names[pl.named % names.length], again = pl.named >= names.length; pl.named++;
    const c = { id: s.cities.length, p, i, name: again ? 'New ' + base : base, lvl: 1, pop: !capital && has(s, p, 'architecture') ? 1 : 0, up: [], pend: [], capital: !!capital, home: p, unrest: 0, hit: null };
    s.cities.push(c); s.tiles[i].c = s.tiles[i].o = c.id; s.tiles[i].site = null; s.tiles[i].r = null;
    claim(s, c);
    return c;
  }
  function learned(s, p, id) { // the one skill that changes units already in the field
    if (id !== 'warhorses') return;
    for (const u of unitsOf(s, p)) for (const q of [u, u.cargo]) if (q && mounted(q.k)) { q.plus = 3; q.hp += 3; }
  }
  function eliminate(s, p, ev) {
    s.players[p].alive = false; s.players[p].out = s.round;
    for (const u of unitsOf(s, p)) { s.tiles[u.i].u = 0; delete s.units[u.id]; }
    s.pacts = s.pacts.filter((x) => x.a !== p && x.b !== p); s.offers = s.offers.filter((x) => x.from !== p && x.to !== p);
    ev.push({ e: 'out', p });
    if (!s.over && s.players.filter((q) => q.alive).length <= 1) finish(s, ev, 'last');
  }
  function finish(s, ev, why) {
    const rank = s.players.map((_, i) => i).sort((a, b) => score(s, b) - score(s, a) || s.players[b].gold - s.players[a].gold || (s.players[b].out || 999) - (s.players[a].out || 999) || a - b);
    s.over = { winner: rank[0], rank, why, scores: s.players.map((_, i) => score(s, i)) };
    ev.push({ e: 'over', winner: rank[0], why });
  }
  const restHeal = (s, u) => 2 + (ownerOf(s, u.i) === u.p ? 2 + (has(s, u.p, 'farming') ? 1 : 0) : 0) + (has(s, u.p, 'medicine') ? 2 : 0) + (UNITS[u.k].ship && has(s, u.p, 'warships') ? 3 : 0);
  function startTurn(s, ev) {
    const p = s.cur, pl = s.players[p], inc = income(s, p);
    pl.gold += inc; ev.push({ e: 'turn', p, round: s.round, inc });
    for (const c of citiesOf(s, p)) if (c.unrest) c.unrest--;
    s.tiles.forEach((t, i) => { if (t.off && ownerOf(s, i) === p) t.off--; });
    for (const u of unitsOf(s, p)) {
      if (!u.moved && !u.acted && u.hp < maxHp(u) && !afloat(s, u)) {
        const h = Math.min(maxHp(u) - u.hp, restHeal(s, u));
        u.hp += h; ev.push({ e: 'heal', u: u.id, i: u.i, v: h });
      }
      u.moved = u.acted = u.fled = u.busy = false; u.run = 0; if (u.cargo) u.cargo.busy = false;
    }
    lookAll(s, p, ev); award(s, p, ev);
  }
  // Landmarks: 1 = earned and waiting to be placed, 2 = built
  function award(s, p, ev) {
    const pl = s.players[p]; if (!pl.alive || s.over) return;
    const met = { beacon: () => pl.seen.reduce((a, b) => a + b, 0) >= 0.6 * pl.seen.length, memorial: () => pl.kills >= 8, academy: () => pl.techs.length >= 10, bank: () => income(s, p) >= 20, arch: () => linked(s, p).size >= 3, palace: () => citiesOf(s, p).some((c) => c.lvl >= 5) };
    for (const k in LANDMARKS) if (!pl.marks[k] && met[k]()) { pl.marks[k] = 1; ev.push({ e: 'landmark', p, k }); }
  }

  // ---------------------------------------------------------------- actions
  const no = (why) => ({ ok: false, why }), yes = { ok: true };
  const launch = (s, i) => near(s, i).find((j) => s.tiles[j].t === 'shallow' && !s.tiles[j].u && !acrossPact(s, ownerOf(s, i), j));
  function check(s, a) {
    if (s.over) return no('The game is over');
    // refuse malformed actions before looking anything up
    const own = (o, k) => (typeof k === 'string' || Number.isInteger(k)) && Object.prototype.hasOwnProperty.call(o, k), tile = (i) => Number.isInteger(i) && i >= 0 && i < s.tiles.length;
    if (!a || typeof a.a !== 'string') return no('Unknown action');
    if (['train', 'harvest', 'build', 'sabotage'].indexOf(a.a) >= 0 && !tile(a.i)) return no('No such tile');
    if ((a.a === 'move' || a.a === 'unload') && !tile(a.to)) return no('No such tile');
    if ((a.a === 'attack' || a.a === 'board') && !own(s.units, a.t)) return no('No such unit');
    if (a.a === 'train' && !own(UNITS, a.k)) return no('No such unit');
    if (a.a === 'build' && (!own(BUILDS, a.b) || (a.b === 'landmark' && !own(LANDMARKS, a.k)))) return no('No such building');
    if (a.a === 'research' && !own(TECHS, a.id)) return no('Unknown research');
    if (a.a === 'upgrade' && !(Number.isInteger(a.c) && own(s.cities, a.c))) return no('No such city');
    if (['offer', 'accept', 'decline', 'break'].indexOf(a.a) >= 0 && !(Number.isInteger(a.to) && own(s.players, a.to))) return no('No such country');
    const p = s.cur, pl = s.players[p], u = own(s.units, a.u) ? s.units[a.u] : null, pay = (v) => pl.gold >= v ? yes : no('Not enough gold');
    if (['move', 'attack', 'capture', 'heal', 'disband', 'sabotage', 'board', 'unload'].indexOf(a.a) >= 0 && (!u || u.p !== p)) return no('Not your unit');
    if ('i' in a && !(Number.isInteger(a.i) && a.i >= 0 && a.i < s.tiles.length)) return no('No such tile');
    switch (a.a) {
      case 'move': return reach(s, u).has(a.to) ? yes : no('Out of reach');
      case 'attack': { const t = s.units[a.t]; return t && targets(s, u).indexOf(t) >= 0 ? yes : no('Cannot attack that'); }
      case 'capture': {
        const c = cityAt(s, u.i);
        if (s.tiles[u.i].site !== 'village' && !(c && c.p !== p)) return no('Nothing to capture');
        if (UNITS[u.k].ship) return no('Ships cannot capture');
        if (c && atPeace(s, p, c.p)) return no('You are at peace');
        return u.moved || u.acted ? no('Can capture next turn') : yes;
      }
      case 'heal': if (u.k !== 'medic') return no('Not a Medic'); if (u.acted || afloat(s, u)) return no('Cannot heal now');
        return near(s, u.i).some((j) => { const o = unitAt(s, j); return o && o !== u && o.p === p && o.hp < maxHp(o); }) ? yes : no('No one nearby is hurt');
      case 'disband': return u.acted ? no('Already acted') : u.cargo ? no('Unload it first') : yes;
      case 'sabotage': {
        const t = s.tiles[a.i], q = t && t.b ? ownerOf(s, a.i) : -1;
        if (u.k !== 'saboteur') return no('Only Spies can do that'); if (u.acted || afloat(s, u)) return no('Cannot do that now');
        if (q < 0 || !hostile(s, p, q) || dist(s, u.i, a.i) > 1) return no('No enemy building there');
        return t.off ? no('Already shut down') : yes;
      }
      case 'board': {
        const b = s.units[a.t];
        if (!b || b.p !== p || b.k !== 'canoe') return no('Not your Canoe'); if (UNITS[u.k].ship || u.k === 'elephant') return no('It does not fit');
        if (u.acted || dist(s, u.i, b.i) !== 1) return no('Must be next to the Canoe'); return b.cargo ? no('The Canoe is full') : yes;
      }
      case 'unload': {
        if (!u.cargo) return no('Nothing aboard'); if (u.cargo.busy) return no('It boarded this turn');
        if (!(Number.isInteger(a.to) && a.to >= 0 && a.to < s.tiles.length) || dist(s, u.i, a.to) !== 1 || isWater(s.tiles[a.to].t)) return no('Needs land next to the Canoe');
        const o = unitAt(s, a.to); if ((o && canSee(s, p, o)) || barred(s, u, a.to)) return no('Tile is taken');
        return o || !enter(s, u.cargo, u.i, a.to) ? no('Cannot land there') : yes;
      }
      case 'offer': case 'accept': case 'decline': case 'break': {
        const q = a.to, o = (x, y) => s.offers.some((z) => z.from === x && z.to === y);
        if (!s.players[q] || q === p || !s.players[q].alive) return no('No such country'); if (pl.met.indexOf(q) < 0) return no('You have not met them');
        if (a.a === 'break') { const x = pactOf(s, p, q); return !x ? no('You are not at peace') : x.end ? no('Peace is already ending') : yes; }
        if (atPeace(s, p, q)) return no('Already at peace');
        if (a.a === 'offer' && !has(s, p, 'diplomacy')) return no('Needs Diplomacy');
        return a.a === 'offer' ? (o(p, q) ? no('Offer already sent') : yes) : o(q, p) ? yes : no('They made no offer');
      }
      case 'train': {
        const d = UNITS[a.k], c = s.tiles[a.i].o >= 0 ? s.cities[s.tiles[a.i].o] : null;
        if (!d) return no('No such unit');
        if (!c || c.p !== p) return no('Not your city');
        const own = s.tiles[a.i].c === c.id, dock = a.k === 'canoe' && own;
        if (d.gift || (d.only && d.only !== pl.people)) return no('Your country cannot train that');
        if (d.ship ? s.tiles[a.i].b !== 'harbor' && !dock : !own) return no(d.ship ? 'Needs a harbor' : 'Train units in a city');
        if (s.tiles[a.i].off) return no('Shut down by a Spy');
        if (!has(s, p, d.tech)) return no('Needs ' + TECHS[d.tech].name);
        if (c.unrest) return no('Just captured: ready next turn');
        if (dock ? launch(s, a.i) == null : s.tiles[a.i].u) return no(dock ? 'Needs free shallow water next to the city' : 'A unit is in the way');
        if (housed(s, c) >= slots(s, c)) return no('City is full: grow it to support more units');
        return pay(unitCost(s, c, a.k));
      }
      case 'harvest': {
        const h = HARVEST[s.tiles[a.i].r], o = unitAt(s, a.i);
        if (!h) return no('Nothing to harvest');
        if (ownerOf(s, a.i) !== p) return no('Outside your borders');
        if (!has(s, p, h.tech)) return no('Needs ' + TECHS[h.tech].name);
        return o && o.p !== p ? no('An enemy is here') : pay(h.cost);
      }
      case 'build': {
        const t = s.tiles[a.i], b = BUILDS[a.b], mine = ownerOf(s, a.i) === p, o = unitAt(s, a.i);
        if (!b) return no('No such building');
        if (a.b === 'landmark') {
          if (!LANDMARKS[a.k] || pl.marks[a.k] !== 1) return no('Not earned');
          if (!has(s, p, 'architecture')) return no('Needs Architecture');
          if (!mine || ['grass', 'forest'].indexOf(t.t) < 0) return no('Needs grassland or forest in your borders');
          if (t.b || t.c >= 0 || t.site || t.r) return no('Tile is taken');
        } else if (a.b === 'road') {
          if (['grass', 'forest'].indexOf(t.t) < 0) return no('Roads need grassland or forest');
          if (t.rd || t.c >= 0) return no('Already has a road');
          if (!mine && (ownerOf(s, a.i) >= 0 || !pl.seen[a.i])) return no('Not your land');
        } else {
          if (!mine) return no('Outside your borders');
          if (t.b || t.c >= 0 || t.site) return no('Tile is taken');
          if (b.on === 'wheat' || b.on === 'ore' ? t.r !== b.on : t.t !== b.on) return no('Wrong terrain');
          if (a.b === 'harbor' && !near(s, a.i).some((j) => j !== a.i && isWater(s.tiles[j].t))) return no('Too small a pond');
          if (a.b === 'market' && t.r === 'wheat') return no('Keep wheat for a farm');
          if (a.b === 'market' && s.tiles.some((q) => q.o === t.o && q.b === 'market')) return no('One market per city');
        }
        if (o && o.p !== p && canSee(s, p, o)) return no('An enemy is here'); // a hidden Spy gives nothing away
        return has(s, p, b.tech) ? pay(buildCost(s, p, a.b)) : no('Needs ' + TECHS[b.tech].name);
      }
      case 'research': if (!TECHS[a.id]) return no('Unknown research'); if (has(s, p, a.id)) return no('Already known');
        return techOpen(s, p, a.id) ? pay(techCost(s, p, a.id)) : no('Needs ' + TECHS[TECHS[a.id].from].name);
      case 'upgrade': { const c = s.cities[a.c]; return c && c.p === p && c.pend.length && upgradeChoices(s, c).indexOf(a.pick) >= 0 ? yes : no('No reward waiting'); }
      case 'end': return citiesOf(s, p).some((c) => c.pend.length) ? no('Choose a city reward first') : yes;
    }
    return no('Unknown action');
  }

  function apply(s, a) {
    const ok = check(s, a);
    if (!ok.ok) throw new Error('Illegal ' + JSON.stringify(a) + ': ' + ok.why);
    const ev = [], p = s.cur, pl = s.players[p], u = a.u != null ? s.units[a.u] : null;
    switch (a.a) {
      case 'move': {
        let path = pathTo(s, u, a.to); const raft = afloat(s, u), bump = path.findIndex((i, k) => k && s.tiles[i].u && unitAt(s, i).p !== p);
        if (bump > 0) { path = path.slice(0, bump); while (path.length > 1 && s.tiles[path[path.length - 1]].u) path.pop(); ev.push({ e: 'ambush', p, i: a.to }); } // walked into a hidden unit
        ev.push({ e: 'move', u: u.id, path });
        if (u.acted) u.fled = true;
        for (const i of path) look(s, p, i, sightOf(s, u, i), ev);
        const to = path[path.length - 1];
        if (to !== u.i) place(s, u, to, ev); u.moved = true; u.run = path.length > 1 ? runOf(path) : 0; look(s, p, to, sightOf(s, u), ev);
        if (raft !== afloat(s, u) && !(raft && has(s, p, 'landing'))) u.acted = u.busy = true; // boarding or landing ends the turn
        break;
      }
      case 'attack': {
        const land = s.tiles[s.units[a.t].i].o; if (land >= 0 && s.cities[land].p === s.units[a.t].p) s.cities[land].hit = s.round;
        const t = s.units[a.t], f = forecast(s, u, t), D = UNITS[u.k];
        ev.push({ e: 'attack', u: u.id, t: t.id, from: u.i, to: t.i, dmg: f.dmg, ret: f.ret, far: dist(s, u.i, t.i) > 1, k: u.k });
        t.hp -= f.dmg; u.hp -= f.ret; u.acted = true;
        if (t.hp <= 0) {
          const spot = t.i; kill(s, t, u, ev);
          if (D.rng === 1 && !barred(s, u, spot) && enter(s, u, u.i, spot) && !!D.ship === isWater(s.tiles[spot].t)) { ev.push({ e: 'move', u: u.id, path: [u.i, spot] }); place(s, u, spot, ev); u.moved = true; look(s, p, spot, sightOf(s, u), ev); }
        } else {
          if (u.hp <= 0) kill(s, u, t, ev);
          if (u.k === 'elephant' && u.hp > 0) { const j = pushSpot(s, u, t); if (j >= 0) { ev.push({ e: 'push', u: t.id, to: j }); place(s, t, j, ev); look(s, t.p, j, sightOf(s, t), ev); } }
        }
        break;
      }
      case 'capture': {
        u.acted = u.moved = u.busy = true;
        let c = cityAt(s, u.i);
        if (!c) { c = newCity(s, p, u.i, false); u.home = c.id; ev.push({ e: 'found', c: c.id, i: u.i, p }); } else {
          const old = c.p;
          for (const id in s.units) { const q = s.units[id]; if (q.home === c.id) q.home = -1; if (q.cargo && q.cargo.home === c.id) q.cargo.home = -1; }
          c.p = p; c.unrest = has(s, p, 'diplomacy') ? 0 : 1; c.pend = []; u.home = c.id;
          ev.push({ e: 'capture', c: c.id, i: c.i, p, old });
          if (!citiesOf(s, old).length) eliminate(s, old, ev);
        }
        look(s, p, c.i, citySight(c), ev);
        break;
      }
      case 'heal': u.acted = u.moved = true; for (const j of near(s, u.i)) { const o = unitAt(s, j); if (o && o !== u && o.p === p && o.hp < maxHp(o)) { const h = Math.min(4, maxHp(o) - o.hp); o.hp += h; ev.push({ e: 'heal', u: o.id, i: j, v: h }); } } break;
      case 'sabotage': {
        const rich = s.players[ownerOf(s, a.i)], v = has(s, p, 'ambush') ? Math.min(3, rich.gold) : 0;
        s.tiles[a.i].off = 2; u.acted = u.moved = u.busy = true; ev.push({ e: 'sabotage', i: a.i, p });
        if (v) { rich.gold -= v; pl.gold += v; ev.push({ e: 'gold', i: u.i, p, v }); }
        break;
      }
      case 'board': { const b = s.units[a.t]; ev.push({ e: 'move', u: u.id, path: [u.i, b.i] }, { e: 'board', u: u.id }); s.tiles[u.i].u = 0; delete s.units[u.id]; u.busy = true; b.cargo = u; break; }
      case 'unload': { const q = u.cargo; u.cargo = null; q.i = a.to; q.moved = true; q.acted = q.busy = !has(s, p, 'landing'); q.run = 0; s.units[q.id] = q; s.tiles[q.i].u = q.id; ev.push({ e: 'move', u: q.id, path: [u.i, a.to] }); place(s, q, a.to, ev); look(s, p, a.to, sightOf(s, q), ev); break; }
      case 'offer': s.offers.push({ from: p, to: a.to }); ev.push({ e: 'offer', p, q: a.to }); break;
      case 'decline': s.offers = s.offers.filter((x) => !(x.from === a.to && x.to === p)); ev.push({ e: 'decline', p, q: a.to }); break;
      case 'accept': s.offers = s.offers.filter((x) => !((x.from === a.to && x.to === p) || (x.from === p && x.to === a.to))); s.pacts.push({ a: p, b: a.to, since: s.round, end: 0 }); ev.push({ e: 'peace', p, q: a.to }); break;
      case 'break': pactOf(s, p, a.to).end = s.round + 2; ev.push({ e: 'break', p, q: a.to, end: s.round + 2 }); break;
      case 'disband': s.tiles[u.i].u = 0; delete s.units[u.id]; pl.gold += Math.floor(UNITS[u.k].cost / 2); ev.push({ e: 'disband', i: u.i, p }); break;
      case 'train': { const c = s.cities[s.tiles[a.i].o]; pl.gold -= unitCost(s, c, a.k); const n = spawn(s, p, a.k, a.k === 'canoe' && s.tiles[a.i].c === c.id ? launch(s, a.i) : a.i, c.id); look(s, p, n.i, sightOf(s, n), ev); ev.push({ e: 'train', u: n.id, i: n.i, p, k: a.k }); break; }
      case 'harvest': {
        const t = s.tiles[a.i], h = HARVEST[t.r];
        pl.gold += (h.gold || 0) - h.cost; ev.push({ e: 'harvest', i: a.i, r: t.r, v: h.gold || 0, p }); t.r = null;
        if (h.pop) addPop(s, s.cities[t.o], h.pop, ev);
        break;
      }
      case 'build': {
        const t = s.tiles[a.i], b = BUILDS[a.b];
        pl.gold -= buildCost(s, p, a.b); if (a.b === 'road') t.rd = 1; else { t.b = a.b; t.r = null; } if (a.b === 'landmark') { t.lm = a.k; pl.marks[a.k] = 2; }
        ev.push({ e: 'build', i: a.i, b: a.b, p }); if (b.pop) addPop(s, s.cities[t.o], b.pop, ev);
        break;
      }
      case 'research': pl.gold -= techCost(s, p, a.id); pl.techs.push(a.id); learned(s, p, a.id); ev.push({ e: 'research', id: a.id, p }); lookAll(s, p, ev); break;
      case 'upgrade': {
        const c = s.cities[a.c]; c.pend.shift(); c.up.push(a.pick); ev.push({ e: 'upgrade', c: c.id, i: c.i, pick: a.pick, p });
        if (a.pick === 'granary') addPop(s, c, 2, ev);
        if (a.pick === 'homes') {
          pl.gold += 4;
          const free = area(s, c.i, 2).filter((j) => s.tiles[j].o < 0 && near(s, j).some((q) => s.tiles[q].o === c.id));
          free.sort((x, y) => !!s.tiles[y].r - !!s.tiles[x].r || isWater(s.tiles[x].t) - isWater(s.tiles[y].t) || x - y);
          for (const j of free.slice(0, 6)) s.tiles[j].o = c.id;
        }
        if (a.pick === 'militia' || a.pick === 'elephant') {
          const k = a.pick === 'militia' ? 'spearman' : 'elephant';
          const at = near(s, c.i).slice().sort((x, y) => (y === c.i) - (x === c.i)).find((j) => !s.tiles[j].u && !acrossPact(s, p, j) && !isWater(s.tiles[j].t) && s.tiles[j].t !== 'mountain' && (k !== 'elephant' || s.tiles[j].t === 'grass') && !s.tiles[j].site && (s.tiles[j].c < 0 || j === c.i));
          if (at != null) { const n = spawn(s, p, k, at, -1); ev.push({ e: 'train', u: n.id, i: at, p, k }); } else pl.gold += k === 'elephant' ? 8 : 3;
        }
        lookAll(s, p, ev);
        break;
      }
      case 'end': {
        s.offers = s.offers.filter((x) => x.to !== p);
        let q = p;
        do {
          if (++q >= s.players.length) {
            q = 0;
            if (s.round >= s.limit) { finish(s, ev, 'time'); return ev; }
            s.round++;
            for (const x of s.pacts) if (x.end && s.round >= x.end) ev.push({ e: 'war', p: x.a, q: x.b });
            s.pacts = s.pacts.filter((x) => !x.end || s.round < x.end);
          }
        } while (!s.players[q].alive);
        s.cur = q; startTurn(s, ev);
        return ev;
      }
    }
    award(s, p, ev);
    return ev;
  }

  // ---------------------------------------------------------------- map making
  function noise(s, n, step) {
    const m = Math.ceil(n / step) + 2, g = []; for (let i = 0; i < m * m; i++) g.push(rnd(s));
    const f = (t) => t * t * (3 - 2 * t), out = [], ox = rnd(s), oy = rnd(s);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / step + ox * 0.9, v = y / step + oy * 0.9, a = u | 0, b = v | 0, fx = f(u - a), fy = f(v - b);
      const q = (i, j) => g[Math.min(m - 1, j) * m + Math.min(m - 1, i)];
      out.push((q(a, b) * (1 - fx) + q(a + 1, b) * fx) * (1 - fy) + (q(a, b + 1) * (1 - fx) + q(a + 1, b + 1) * fx) * fy);
    }
    return out;
  }
  function makeMap(s, folk, land) {
    const count = folk.length;
    const n = s.n, N = n * n, all = [...Array(N).keys()], T = s.tiles;
    const A = noise(s, n, 4.2), B = noise(s, n, 2.3), R = noise(s, n, 2), h = A.map((a, i) => a * 0.7 + B[i] * 0.3);
    const spin = rnd(s) * Math.PI * 2, caps = [], mid = (n - 1) / 2, rad = mid - (n < 12 ? 1.6 : 2.2);
    for (let k = 0; k < count; k++) { // capitals evenly spaced on a rounded square
      const an = spin + k * Math.PI * 2 / count, c = Math.cos(an), d = Math.sin(an), sq = 1 / Math.pow(c ** 4 + d ** 4, 0.25), lim = (v) => Math.max(1, Math.min(n - 2, Math.round(v)));
      caps.push(lim(mid + d * rad * sq) * n + lim(mid + c * rad * sq));
    }
    for (const i of all) for (const c of caps) { const d = dist(s, i, c); if (d <= 2) h[i] += 0.5 - d * 0.14; }
    const water = h.slice().sort((a, b) => a - b)[Math.floor(land.water * (N - 1))];
    for (const i of all) { const r = R[i] * 0.6 + rnd(s) * 0.4; T[i].t = h[i] < water ? 'shallow' : r > land.rock ? 'mountain' : r < land.wood ? 'forest' : 'grass'; }
    for (const c of caps) T[c].t = 'grass';
    // villages: at least 3 tiles from any other site
    const sites = caps.slice(), okSite = (i) => i % n > 0 && i >= n && i % n < n - 1 && i < N - n && sites.every((c) => dist(s, c, i) >= 3);
    const village = (i) => { sites.push(i); T[i].t = 'grass'; T[i].site = 'village'; };
    for (let ring = 0; ring < 2; ring++) for (const c of caps) { // two near every capital
      const o = shuffle(s, area(s, c, 4).filter(okSite)).sort((a, b) => (T[a].t === 'shallow') - (T[b].t === 'shallow') || dist(s, c, a) - dist(s, c, b));
      if (o.length) village(o[0]);
    }
    const want = Math.round(N / 21);
    for (const i of shuffle(s, all.slice())) { if (sites.length >= want) break; if (T[i].t !== 'shallow' && okSite(i)) village(i); }
    // every site can be walked to without any research
    const bridge = () => {
    const cost = (i) => ({ grass: 1, forest: 1.2, mountain: 4, shallow: 3.2, ocean: 3.6 })[T[i].t] + (T[i].r && T[i].t !== 'grass' && T[i].t !== 'forest' && caps.some((c) => dist(s, c, i) === 1) ? 60 : 0);
    const D = Array(N).fill(1e9), P = Array(N).fill(-1), done = new Uint8Array(N); D[caps[0]] = 0;
    for (;;) {
      let b = -1; for (const i of all) if (!done[i] && (b < 0 || D[i] < D[b])) b = i;
      if (b < 0) break; done[b] = 1;
      for (const j of near(s, b)) { const d = D[b] + cost(j) + rnd(s) * 0.2; if (!done[j] && d < D[j]) { D[j] = d; P[j] = b; } }
    }
    for (const c of sites) for (let i = c; i >= 0; i = P[i]) if (T[i].t !== 'grass' && T[i].t !== 'forest') { T[i].t = 'grass'; T[i].r = null; }
    };
    bridge();
    const deep = all.filter((i) => near(s, i).every((j) => T[j].t === 'shallow')); for (const i of deep) T[i].t = 'ocean';
    // resources close enough for a city to use
    for (const i of all) {
      const t = T[i]; if (t.site || caps.indexOf(i) >= 0) continue;
      const d = Math.min(...sites.map((c) => dist(s, c, i))); if (d > 2 && t.t !== 'ocean') continue;
      const r = rnd(s), k = d === 1 ? 1 : 0.4;
      if (t.t === 'grass') t.r = r < 0.24 * k ? 'berries' : r < 0.44 * k ? 'wheat' : r < 0.58 * k ? 'cattle' : null;
      else if (t.t === 'forest') t.r = r < 0.3 * k ? 'deer' : null;
      else if (t.t === 'mountain') t.r = r < 0.6 * k ? 'ore' : null;
      else if (t.t === 'shallow') t.r = r < 0.5 * k ? 'fish' : null;
      else if (t.t === 'ocean') t.r = null;
    }
    // every capital gets the same basket
    const ground = { berries: 'grass', deer: 'forest', wheat: 'grass', cattle: 'grass', ore: 'mountain', fish: 'shallow', trees: 'forest' };
    for (const [who, c] of caps.entries()) {
      const left = ['berries', 'deer', 'fish', 'wheat', 'ore', 'berries', 'deer', 'fish'], set = (i, r) => { T[i].t = ground[r] || (T[i].t === 'grass' || T[i].t === 'forest' ? T[i].t : 'grass'); T[i].r = r === 'trees' || r === 'none' ? null : r; };
      let around = shuffle(s, near(s, c).filter((i) => i !== c));
      around = around.filter((i) => { const k = left.findIndex((r) => ground[r] === T[i].t); if (k < 0) return true; set(i, left[k]); left.splice(k, 1); return false; });
      around.forEach((i, k) => set(i, left[k]));
    }
    bridge(); // the baskets must not wall anyone in
    return caps;
  }

  // opts: {seed, size, land, mode:'score'|'conquest', rounds, players:[{people, human, name, level}]}
  function create(opts) {
    const size = SIZES[opts.size || 'small'], pls = opts.players;
    if (!size) throw new Error('Unknown map size');
    if (!pls || pls.length < 2 || pls.length > size.max) throw new Error('This map holds 2 to ' + size.max + ' players');
    if (new Set(pls.map((p) => p.people)).size !== pls.length) throw new Error('Each country can be picked once');
    const land = LANDS[opts.land || 'mixed']; if (!land) throw new Error('Unknown land type');
    const mode = opts.mode === 'conquest' ? 'conquest' : 'score';
    const s = { v: VERSION, seed: opts.seed >>> 0, rng: opts.seed | 0, size: opts.size || 'small', n: size.n, mode, limit: mode === 'conquest' ? CONQUEST_CAP : (opts.rounds || 30),
      round: 1, cur: 0, nextId: 1, tiles: [], units: {}, cities: [], players: [], pacts: [], offers: [], land: opts.land || 'mixed', over: null };
    for (let i = 0; i < s.n * s.n; i++) s.tiles.push({ t: 'shallow', r: null, b: null, site: null, o: -1, c: -1, u: 0, rd: 0, off: 0, lm: null });
    const caps = makeMap(s, pls.map((o) => o.people), land);
    pls.forEach((o, p) => {
      const P = PEOPLES[o.people]; if (!P) throw new Error('Unknown country ' + o.people);
      s.players.push({ people: o.people, human: !!o.human, name: o.name || P.name, level: o.level || 'normal', bonus: (o.level === 'hard' && !o.human ? 2 : 0),
        gold: P.gold + p, techs: [P.tech], seen: Array(s.n * s.n).fill(0), met: [], marks: {}, alive: true, out: 0, kills: 0, named: 0 });
    });
    pls.forEach((o, p) => {
      const c = newCity(s, p, caps[p], true), P = PEOPLES[o.people], u = spawn(s, p, 'spearman', c.i, c.id); u.moved = u.acted = false;
    });
    pls.forEach((_, p) => lookAll(s, p));
    // Later seats enter round one through end-turn. The opening seat needs the same payment.
    startTurn(s, []);
    return s;
  }

  // Throws if the state breaks an invariant. Used by tests.
  function audit(s) {
    const bad = (m) => { throw new Error('AUDIT round ' + s.round + ': ' + m); };
    for (const id in s.units) {
      const u = s.units[id], t = s.tiles[u.i].t;
      if (+id !== u.id || s.tiles[u.i].u !== u.id) bad('unit/tile mismatch ' + id);
      if (!(u.hp > 0 && u.hp <= maxHp(u)) || !Number.isInteger(u.hp)) bad('hp ' + u.hp);
      if (!s.players[u.p].alive) bad('dead player has a unit');
      if (u.cargo && (u.k !== 'canoe' || UNITS[u.cargo.k].ship || s.units[u.cargo.id] || u.cargo.p !== u.p)) bad('cargo');
      if (u.k === 'elephant' && t !== 'grass') bad('elephant on ' + t);
      if (UNITS[u.k].ship && !isWater(t)) bad('ship on land');
      if (!UNITS[u.k].ship && isWater(t) && !has(s, u.p, 'sailing')) bad('soldier in the sea');
      if (t === 'ocean' && !has(s, u.p, 'charts')) bad('ocean without charts');
      if (t === 'mountain' && !has(s, u.p, 'mining')) bad('mountain without mining');
    }
    s.tiles.forEach((t, i) => {
      if (t.u && !s.units[t.u]) bad('ghost unit on ' + i);
      if (t.c >= 0 && s.cities[t.c].i !== i) bad('city mismatch');
      if (t.o >= s.cities.length || (t.b && t.r) || (t.rd && isWater(t.t)) || (t.off && !t.b) || ((t.b === 'landmark') !== !!t.lm)) bad('tile ' + i);
    });
    s.players.forEach((p, i) => { if (p.gold < 0 || !Number.isInteger(p.gold)) bad('gold ' + p.gold); if (p.alive !== citiesOf(s, i).length > 0) bad('alive flag ' + i); if (new Set(p.techs).size !== p.techs.length) bad('duplicate tech'); });
    for (const c of s.cities) { if (c.pop < 0 || c.pop >= need(c.lvl)) bad('pop'); if (housed(s, c) > slots(s, c)) bad('overfull city ' + c.name); }
    for (const x of s.pacts) if (!s.players[x.a].alive || !s.players[x.b].alive || x.a === x.b) bad('pact');
    if (new Set(s.pacts.map((x) => Math.min(x.a, x.b) + '-' + Math.max(x.a, x.b))).size !== s.pacts.length) bad('double pact');
    if (!s.over && !s.players[s.cur].alive) bad('dead player to move');
  }

  return { VERSION, CONQUEST_CAP, SIZES, LANDS, LANDMARKS, PEOPLES, UNITS, TECHS, BRANCHES, pathOf, buildCost, restHeal, threat, HARVEST, BUILDS, RESOURCES, UPGRADES, upgradeChoices, rewardScores, need, create, check, apply, audit,
    isWater, afloat, atPeace, hostile, pactOf, hidden, sneaky, rangeOf, pushSpot, launch, attackOf, strikePower, enter, allowance, reach, pathTo, canSee, forecast, targets, defenceOf, maxHp, sightOf, slots, housed, linked, besieged, cityIncome, income,
    techCost, techOpen, unitCost, score, unitAt, cityAt, ownerOf, unitsOf, citiesOf, area, near, dist, has };
});
