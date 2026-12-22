/* Screens, input and turn flow. */
(function () {
  'use strict';
  const E = Engine, B = Board, A = Art, $ = (q) => document.querySelector(q), KEY = 'tiny-frontiers-save', OPT = 'tiny-frontiers-options', NET = 'tiny-frontiers-online';
  let online = null; // the online game: { host, code, token, gid, me, n, up, link, q }. n counts moves, up means both sides agree
  let s = null, me = 0, busy = false, focus = -1, sel = null, run = 0, screen = '', seats = null, warned = false, pickTech = null;
  const coin = '<i class="coin"></i>', esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } } };
  const opt = Object.assign({ mute: false, size: 'small', mode: 'score', people: 'usa', level: 'normal', rivals: 1, land: 'mixed', dev: false, reveal: true, warn: true }, store.get(OPT)); Sound.muted = opt.mute;
  if (!E.PEOPLES[opt.people]) opt.people = 'usa'; if (!E.SIZES[opt.size]) opt.size = 'small'; if (!E.LANDS[opt.land]) opt.land = 'mixed';
  const saveWarning = 'This browser cannot save your game. Keep this page open.';
  const saveOpt = () => store.set(OPT, opt), save = () => {
    if (online) { if (!s || s.over) store.del(NET); else { const { host, code, token, gid, n } = online; if (!store.set(NET, { host, code, token, gid, n, me: online.me, s })) noSave = true; } return; }
    if (!s || s.over) return store.del(KEY);
    const snapshot = Object.keys(mail).length ? { ...s, pendingNews: mail } : s;
    if (store.set(KEY, snapshot)) { noSave = false; return; }
    if (!noSave) { noSave = true; toast(saveWarning); }
  };
  let noSave = false, warnedAt = 0, mail = {}; // mail: news kept for each person until their own turn
  const usable = (q) => { try { return !!q && q.v === E.VERSION && !q.over && q.players.some((p) => p.human && p.alive) && !!q.players[q.cur] && !E.audit(q) && q.players.every((p, i) => E.score(q, i) >= 0); } catch (e) { return false; } };
  const does = (p, one, many) => `${s.players[p].name} ${/ers$/.test(s.players[p].name) ? many : one}`; // "Red Country wins", "Islanders win"
  const mine = () => !!s && !busy && (!online || online.up) && !s.over && s.cur === me && s.players[me].human;
  const humans = () => online ? +s.players[me].alive : s.players.filter((p) => p.human && p.alive).length;

  const finished = () => !!s && (!!s.over || !humans());

  // ---- building blocks
  function pic(kind, ...a) { // small pictures for buttons and cards, in a 60 x 60 box
    const c = document.createElement('canvas'); c.width = c.height = 120; const g = c.getContext('2d');
    const put = (sp, x, y, z) => { g.save(); g.scale(2, 2); g.translate(x, y); g.scale(z, z); A.blit(g, sp, 0, 0); g.restore(); };
    if (kind === 'unit') { const big = E.UNITS[a[1]].ship || E.UNITS[a[1]].big; put(A.unit(a[0], a[1], false, a[2]), big ? 28 : 27, big ? 47 : 52, big ? .5 : .62); }
    if (kind === 'building') return pic('tile', { mine: 'mountain', lumber: 'forest', harbor: 'shallow' }[a[0]] || 'grass', null, a[0]);
    if (kind === 'resource') return pic('tile', { fish: 'shallow', ore: 'mountain' }[a[0]] || 'grass', a[0]);
    if (kind === 'site') return pic('tile', 'grass', null, null, a[0]);
    if (kind === 'icon') put(A.icon(a[0]), 30, 31, 1.25);
    if (kind === 'landmark') { put(A.ground('grass', 1, 0), 30, 40, .5); put(A.landmark(a[0]), 30, 35, .62); }
    if (kind === 'badge') put(A.badge(a[0]), 30, 30, 1.5);
    if (kind === 'city') put(A.city(a[0], a[1], a[2]), 30, 45, .5);
    if (kind === 'tile') { const [t, r, b, site] = a, y = E.isWater(t) ? 40 : 34; put(A.ground(t, 1, 0), 30, 40, .5); if (t === 'forest') put(A.forest(1, r || b ? 1 : 0), 30, y, .5); if (t === 'mountain' && b !== 'mine') put(A.mountain(1), 30, y, .5); if (r) put(A.resource(r), 30, y, .5); if (b) put(A.building(b), 30, y, .5); if (site) put(A[site](), 30, y, .5); }
    return c;
  }
  function el(tag, props, ...kids) { const n = document.createElement(tag); for (const [k, v] of Object.entries(props || {})) { if (k === 'html') n.innerHTML = v; else if (k.startsWith('on')) n[k] = v; else if (k === 'class') n.className = v; else if (v === true) n.setAttribute(k, ''); else if (v !== false && v != null) n.setAttribute(k, v); } n.append(...kids.filter(Boolean)); return n; }
  const btn = (html, fn, cls, off) => el('button', { html, class: cls || '', disabled: !!off, onclick: () => { Sound.play('tap'); fn(); } });
  function toast(t) { const n = el('div', { class: 'toast' }), box = $('#toasts'); n.textContent = t; while (box.children.length > 2) box.firstChild.remove(); box.append(n); setTimeout(() => n.remove(), 2800); }
  function seg(list, cur, fn) { return el('div', { class: 'seg' }, ...list.map(([k, t]) => el('button', { html: t, 'aria-pressed': String(k === cur), onclick: () => { Sound.play('tap'); fn(k); } }))); }
  function sheet(kind, build, wide) {
    $('#hud').inert = true;
    const n = $('#sheet'), same = screen === kind, top = n.scrollTop; screen = kind; n.className = wide ? 'wide' : ''; n.replaceChildren(); $('#veil').className = kind === 'home' ? 'front' : ''; build(n); $('#veil').hidden = false; n.scrollTop = same ? top : 0;
    if (!same && kind !== 'pass') { const f = n.querySelector('button.go') || n.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
  }
  function shut() { $('#hud').inert = false; $('#veil').hidden = true; screen = ''; }
  function close() { shut(); refresh(); }

  // ---- title and setup
  function home() { leave(); $('#hud').hidden = true; Sound.music('title');
    const old = store.get(KEY), ok = usable(old), stale = old && !ok && !old.over; if (stale) store.del(KEY);
    sheet('home', (n) => n.append(...[el('h1', { html: 'Tiny Frontiers' }), el('p', { html: 'Explore, grow your cities and outsmart your rivals. A small game takes about 20 minutes.' }), stale ? el('p', { class: 'note', html: old.v === E.VERSION || !old.v ? 'Your saved game is damaged and cannot be continued, so please start a new one.' : 'The game was updated. Your saved game came from an older version and cannot be continued, so please start a new one.' }) : null, el('div', { class: 'stack' },
      ok ? btn(`Continue<small>Turn ${old.round}, ${esc(old.players[old.cur].name)}</small>`, () => load(old), 'go') : null,
      btn('Play against the computer', () => setup(false), ok ? '' : 'go'), btn('Play together on this device', () => setup(true)), btn('Play online with a friend', () => lobby()), btn('How to play', () => help(home)), devSwitch(home), btn('Credits', credits), btn(opt.mute ? 'Sound: off' : 'Sound: on', () => { mute(); screen = ''; home(); }))].filter(Boolean)));
  }
  function mute() { opt.mute = Sound.muted = !opt.mute; saveOpt(); }
  function setup(together) {
    const max = E.SIZES[opt.size].max, all = Object.keys(E.PEOPLES), again = () => setup(together);
    if (!seats) seats = all.map((people, i) => ({ people, who: i < 2 ? 'human' : 'none' })); opt.rivals = Math.min(opt.rivals, max - 1);
    const on = together ? seats.filter((q) => q.who !== 'none') : [], bad = together && (on.length < 2 || on.length > max || !on.some((q) => q.who === 'human'));
    sheet('setup' + together, (n) => {
      n.append(el('h2', { html: together ? 'Play together' : 'New game' }));
      if (!together) n.append(el('h3', { html: 'Your country' }), el('div', { class: 'kings' }, ...all.map((k) => { const P = E.PEOPLES[k], b = el('button', { 'aria-pressed': String(opt.people === k), onclick: () => { opt.people = k; Sound.play('tap'); again(); } }); b.append(pic('unit', k, 'spearman'), el('span', { html: `${P.name}<small>Starts with ${E.TECHS[P.tech].name}. Capital: ${P.cities[0]}</small>` })); return b; })));
      else n.append(el('h3', { html: max > 2 ? `Players (2 to ${max})` : '2 players' }), ...seats.map((q) => { const w = el('select', { 'aria-label': E.PEOPLES[q.people].name, html: '<option value="human">Person</option><option value="easy">Computer, easy</option><option value="normal">Computer, normal</option><option value="hard">Computer, hard</option><option value="none">Not playing</option>', onchange: (e) => { q.who = e.target.value; again(); } }); w.value = q.who; return el('div', { class: 'seat' }, pic('badge', q.people), el('span', { html: E.PEOPLES[q.people].name }), w); }));
      n.append(el('h3', { html: 'Map size' }), seg(Object.entries(E.SIZES).map(([k, v]) => [k, v.name]), opt.size, (k) => { opt.size = k; again(); }));
      if (!together) n.append(el('div', { class: 'row' }, el('div', {}, el('h3', { html: 'Rivals' }), seg(Array.from({ length: max - 1 }, (_, i) => [i + 1, i + 1]), opt.rivals, (k) => { opt.rivals = k; again(); })), el('div', {}, el('h3', { html: 'Difficulty' }), seg([['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], opt.level, (k) => { opt.level = k; again(); }))));
      n.append(el('h3', { html: 'Land' }), seg(Object.entries(E.LANDS).map(([k, v]) => [k, v.name]), opt.land, (k) => { opt.land = k; again(); }), el('h3', { html: 'Goal' }), seg([['score', 'Best score in 30 turns'], ['conquest', 'Take every city (80 turns at most)']], opt.mode, (k) => { opt.mode = k; again(); }));
      n.append(el('p', { html: bad ? `Pick ${max > 2 ? '2 to ' + max : 2} players, with at least one person.` : opt.level === 'hard' && !together ? 'Hard rivals earn 2 extra gold each turn.' : 'Computer rivals only know what they have explored, like you.' }), el('div', { class: 'row' }, btn('Back', home), btn('Start', () => { saveOpt(); fresh(() => begin(on), again); }, 'go', bad)));
    });
  }
  function fresh(go, back) { // ask before a new game replaces the saved one
    const old = store.get(KEY); if (!usable(old)) return go();
    const p = old.players[old.cur].human ? old.players[old.cur] : old.players.find((q) => q.human) || old.players[0];
    sheet('replace', (n) => n.append(el('h2', { html: 'Replace your saved game?' }), el('p', { html: `You have a game on turn ${old.round} as the ${esc(p.name)}. Starting a new one deletes it.` }), el('div', { class: 'row' }, btn('Keep it', back, 'go'), btn('Start new game', go))));
  }
  function begin(on) {
    let players;
    if (on.length) players = on.map((q) => ({ people: q.people, human: q.who === 'human', level: q.who === 'human' ? 'normal' : q.who }));
    else { const rest = Object.keys(E.PEOPLES).filter((k) => k !== opt.people); for (let i = rest.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [rest[i], rest[j]] = [rest[j], rest[i]]; } players = [{ people: opt.people, human: true }, ...rest.slice(0, opt.rivals).map((people) => ({ people, level: opt.level }))]; }
    load(E.create({ seed: (Math.random() * 2 ** 31) | 0, size: opt.size, land: opt.land, mode: opt.mode, players }));
    if (!store.get('tiny-frontiers-hinted')) { store.set('tiny-frontiers-hinted', 1); toast('Tap your unit, then a white tile, to explore. Look for villages.'); }
  }
  // ---- online: each browser runs the same rules, sends its own moves, and compares a fingerprint after every move
  const print = () => { const x = JSON.stringify(s); let h = 2166136261; for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 16777619); return h >>> 0; };
  const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const plain = (x) => typeof x === 'string' ? !/[<>&"`]/.test(x) : !x || typeof x !== 'object' || Object.keys(x).every((k) => plain(k) && plain(x[k])); // nothing from the other side may reach the page as markup
  const sound = (q) => { try { return !!q && q.v === E.VERSION && plain(q) && own(E.SIZES, q.size) && q.n === E.SIZES[q.size].n && q.tiles.length === q.n * q.n && q.players.length === 2 && q.players.every((p, i) => own(E.PEOPLES, p.people) && p.human && p.seen.length === q.tiles.length && E.score(q, i) >= 0) && !!q.players[q.cur] && !E.audit(q); } catch (e) { return false; } };
  function leave() { if (!online) return; const o = online; online = null; if (o.link) { o.link.send({ t: 'bye' }); o.link.close(); } s = null; showDev(); }
  const at = () => ({ n: online.n, h: print() });
  function lobby(text, code) {
    leave(); const old = store.get(NET), ok = old && sound(old.s) && !old.s.over && typeof old.code === 'string'; let typed = code || '';
    sheet('online' + (text || ''), (n) => { const go = () => { typed = Net.tidy(input.value); if (typed.length < 5) return toast('A code has 5 letters'); connect({ host: false, code: typed, token: Net.secret(), gid: Net.secret(), n: 0 }); };
      const input = el('input', { class: 'code', maxlength: 9, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Game code', placeholder: 'ABCDE', onkeydown: (e) => { if (e.key === 'Enter') go(); } }); input.value = typed;
      n.append(...[el('h2', { html: 'Play online' }), el('p', { html: text || 'Two people, each on their own device. One starts a game and sends the code to the other.' }),
        ok ? btn(`Rejoin your game<small>Turn ${old.s.round}, code ${esc(old.code)}</small>`, () => connect(old), 'go') : null,
        btn(ok ? 'Start a new game<small>Replaces your online game</small>' : 'Start a game', host, ok || typed ? '' : 'go'), el('h3', { html: 'Join a game' }), el('div', { class: 'row' }, input, btn('Join', go, typed ? 'go' : '')), btn('Back', home)].filter(Boolean)); });
  }
  const kings = (cur, fn, taken) => el('div', { class: 'kings' }, ...Object.keys(E.PEOPLES).filter((k) => k !== taken).map((k) => { const P = E.PEOPLES[k], b = el('button', { 'aria-pressed': String(cur === k), onclick: () => { Sound.play('tap'); fn(k); } }); b.append(pic('unit', k, 'spearman'), el('span', { html: `${P.name}<small>Starts with ${E.TECHS[P.tech].name}. Capital: ${P.cities[0]}</small>` })); return b; }));
  function host() {
    sheet('host', (n) => n.append(el('h2', { html: 'Start an online game' }), el('h3', { html: 'Your country' }), kings(opt.people, (k) => { opt.people = k; host(); }),
      el('h3', { html: 'Map size' }), seg(Object.entries(E.SIZES).map(([k, v]) => [k, v.name]), opt.size, (k) => { opt.size = k; host(); }), el('h3', { html: 'Land' }), seg(Object.entries(E.LANDS).map(([k, v]) => [k, v.name]), opt.land, (k) => { opt.land = k; host(); }),
      el('h3', { html: 'Goal' }), seg([['score', 'Best score in 30 turns'], ['conquest', 'Take every city (80 turns at most)']], opt.mode, (k) => { opt.mode = k; host(); }),
      el('div', { class: 'row' }, btn('Back', () => lobby()), btn('Get a code', () => { saveOpt(); connect({ host: true, code: Net.code(), token: Net.secret(), gid: '', n: 0, set: { people: opt.people, size: opt.size, land: opt.land, mode: opt.mode } }); }, 'go'))));
  }
  function waiting(text) {
    const o = online, web = /^https?:$/.test(location.protocol) && !/claude/.test(location.hostname), copy = (v, done) => (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast(done), () => toast('Copying is blocked here. Read the code out instead.'));
    screen = ''; sheet('wait', (n) => n.append(...[el('h2', { html: o.host ? 'Your game code' : 'Joining ' + o.code }), o.host ? el('div', { class: 'bigcode', html: o.code }) : null, el('p', { 'aria-live': 'polite', html: text }),
      o.host ? el('div', { class: 'row' }, btn('Copy code', () => copy(o.code, 'Code copied'), 'go'), web ? btn('Copy link', () => copy(location.href.split('#')[0] + '#join=' + o.code, 'Link copied')) : null) : null, btn('Cancel', () => lobby())].filter(Boolean)));
  }
  const WHY = { offline: 'Cannot reach the internet service that pairs players. Check your connection. Some pages and networks block it.', missing: 'Nobody is waiting with that code yet. Still trying.', taken: 'That code is still closing on the other tab or device. Trying again.' };
  function connect(from) {
    leave(); if (!Net.works()) return lobby('This browser cannot play online. Try a newer one.');
    const o = online = { ...from, me: from.me, n: from.n | 0, up: false, q: [] }; delete o.s; showDev();
    if (from.s) load(from.s); else waiting(o.host ? 'Getting your code ready.' : 'Looking for the game.');
    const mineStill = () => online === o;
    o.link = Net.open({ code: o.code, host: o.host, token: o.token, gid: o.gid,
      status(k) { if (!mineStill()) return; const playing = !!s;
        if (k === 'linked') { if (!o.host) o.link.send({ t: 'hello', v: E.VERSION, ...(playing ? at() : { n: -1 }) }); return; }
        if (k === 'lost') { o.up = false; if (playing) { if (!s.over) { toast('Connection lost. Reconnecting.'); refresh(); } } else if (o.host) waiting('The other player left. Waiting for someone to join.'); if (!playing && o.host) o.link.forget(); return; }
        if (k === 'full') { const c = o.code; online = null; return s ? home() : lobby('That game already has two players.', c); }
        if (k === 'taken' && !playing && o.host) { const set = o.set; return connect({ host: true, code: Net.code(), token: Net.secret(), gid: '', n: 0, set }); }
        if (playing) return; if (k === 'ready') { if (o.host) waiting('Send this code to the other player and keep this page open. Waiting for them to join.'); return; } waiting(WHY[k]); },
      message(m) { if (mineStill()) try { hear(o, m); } catch (e) { console.warn('Ignored a bad online message', e); } } });
  }
  function meet(o) { // the guest picks a country
    const x = o.offer; sheet('meet', (n) => n.append(el('h2', { html: 'Game found' }), el('p', { html: `They play as the ${E.PEOPLES[x.people].name}. ${E.SIZES[x.size].name} map, ${E.LANDS[x.land].name.toLowerCase()} land. ${x.mode === 'score' ? 'Best score after 30 turns wins.' : 'Take every city to win.'}` }), el('h3', { html: 'Your country' }), kings(o.want, (k) => { o.want = k; meet(o); }, x.people), el('div', { class: 'row' }, btn('Leave', () => lobby()), btn('Start game', () => { o.link.send({ t: 'pick', people: o.want }); waiting('Setting up the map.'); }, 'go'))));
  }
  function agree(o, m) { // compare positions after joining or reconnecting. The side with more moves is right, then the host
    if (m.n === o.n && m.h === print()) { if (m.ask) o.link.send({ t: 'at', ...at() }); o.up = true; return pump(o); }
    if (o.n > m.n || (o.n === m.n && o.host)) { o.link.send({ t: 'sync', n: o.n, s }); o.up = true; return pump(o); }
    if (m.ask) o.link.send({ t: 'at', ...at() });
  }
  function hear(o, m) {
    if (m.t === 'bye') { o.up = false; if (!s) { if (o.host) { o.link.forget(); waiting('The other player left. Waiting for someone to join.'); } else lobby('The other player closed the game.'); } else if (!s.over) { toast('The other player left. The game waits for them to rejoin.'); refresh(); } return; }
    if (o.host && m.t === 'hello') {
      if (m.v !== E.VERSION) { o.link.send({ t: 'old' }); if (!s) waiting('The other player has a different version. Both of you should reload the page.'); return; }
      if (!s) { waiting('The other player joined and is picking a country.'); return o.link.send({ t: 'offer', ...o.set }); }
      if (!(m.n >= 0)) { o.link.send({ t: 'start', me: 1 - o.me, n: o.n, s }); o.up = true; return pump(o); }
      o.link.send({ t: 'at', ...at() }); return agree(o, m);
    }
    if (o.host && m.t === 'pick' && !s) {
      if (!own(E.PEOPLES, m.people) || m.people === o.set.people) return; const flip = Math.random() < .5, players = [{ people: o.set.people, human: true }, { people: m.people, human: true }]; if (flip) players.reverse();
      const g = E.create({ seed: (Math.random() * 2 ** 31) | 0, size: o.set.size, land: o.set.land, mode: o.set.mode, players }); o.me = flip ? 1 : 0; o.link.send({ t: 'start', me: 1 - o.me, n: 0, s: g }); o.up = true; return load(g);
    }
    if (!o.host && m.t === 'old') return lobby('The two games are different versions. Both of you should reload the page.');
    if (!o.host && m.t === 'offer' && !s) { if (!own(E.PEOPLES, m.people) || !own(E.SIZES, m.size) || !own(E.LANDS, m.land) || !['score', 'conquest'].includes(m.mode)) return; o.offer = { people: m.people, size: m.size, land: m.land, mode: m.mode }; o.want = opt.people !== m.people ? opt.people : Object.keys(E.PEOPLES).find((k) => k !== m.people); return meet(o); }
    if (!o.host && m.t === 'start' && !s) { if (!sound(m.s) || (m.me !== 0 && m.me !== 1)) return lobby('The game could not be read. Ask for a new code.'); o.me = m.me; o.n = m.n | 0; o.up = true; return load(m.s); }
    if (!s) return;
    if (m.t === 'at') return agree(o, m);
    if (m.t === 'sync') { if (!sound(m.s) || !(m.n >= o.n)) return; o.q = []; o.n = m.n; o.up = true; load(m.s); if (s.over) finale(); return; }
    if (m.t === 'act') { o.q.push(m); return pump(o); }
  }
  async function pump(o) { // play the other person's moves, one at a time
    if (o.pumping) return; o.pumping = true;
    try {
      while (online === o && o.q.length && s && !s.over) {
        if (busy) { await new Promise((r) => setTimeout(r, 40)); continue; }
        const m = o.q.shift(), a = m.a, id = run; let ok = m.n === o.n + 1 && s.cur !== me && a && typeof a === 'object' && plain(a); if (ok) try { ok = E.check(s, a).ok; } catch (e) { ok = false; }
        if (!ok) { if (m.n > o.n) { o.up = false; o.q = []; o.link.send({ t: 'at', ask: true, ...at() }); refresh(); } continue; }
        busy = true; const ev = E.apply(s, a); o.n = m.n; news(ev); save(); const same = m.h === print();
        B.speed = 1.6; await B.play(ev, Sound.play); if (id !== run) continue; busy = false; B.sync();
        if (!same) { o.q = []; if (o.host) o.link.send({ t: 'sync', n: o.n, s }); else { o.up = false; o.link.send({ t: 'at', ask: true, ...at() }); } }
        if (s.over) finale(); else if (s.cur === me) next(); else if (!screen) refresh();
      }
      if (online === o && s && !s.over && !busy && !screen) settle();
    } finally { o.pumping = false; }
  }
  function lookHome(z) { const c = E.citiesOf(s, me)[0]; B.centre(c ? c.i : (s.n * s.n) >> 1, z); }
  function load(state) {
    run++; noSave = false; s = state; busy = false; warned = false; sel = null; focus = -1; mail = {}; pickTech = null; me = s.players.findIndex((p) => p.human);
    // The optional inbox belongs to the UI, outside the rules state.
    if (s.pendingNews) {
      s.players.forEach((p,i) => {
        const list = s.pendingNews[i];
        if (p.human && p.alive && Array.isArray(list)) mail[i] = list.filter(t => typeof t === 'string').slice(-8);
      });
      delete s.pendingNews;
    }
    if (online) me = online.me; else for (let k = s.players.length - 1; k >= 0; k--) { const q = (s.cur + s.players.length - k) % s.players.length; if (s.players[q].human && s.players[q].alive) me = q; } // whoever played last
    $('#hud').hidden = false; $('#board').style.visibility = ''; $('#toasts').replaceChildren(); shut(); B.setState(s, me); lookHome(innerWidth < 860 ? .8 : 1.05); save();
    if (online) { if (s.over) return; return s.cur === me ? letters() : settle(); }
    if (!s.players[s.cur].human) { if (humans() > 1) { $('#board').style.visibility = 'hidden'; $('#hud').hidden = true; } robots(); } else if (humans() > 1) pass(); else letters();
  }
  function pass() {
    const p = s.players[s.cur]; me = s.cur; sel = null; focus = -1; $('#board').style.visibility = 'hidden'; $('#hud').hidden = true; $('#toasts').replaceChildren();
    sheet('pass', (n) => { const c = pic('badge', p.people); c.style.width = '64px'; n.append(c, el('h2', { html: `${esc(p.name)}, your turn` }), el('p', { html: 'Hand over the device, then press Ready.' + (noSave ? ' ' + saveWarning : '') }), btn('Ready', () => { $('#board').style.visibility = ''; $('#hud').hidden = false; shut(); B.setState(s, me); lookHome(); letters(); }, 'go')); });
  }
  function letters() { // what happened to this person while others played
    const L = mail[me] || []; if (!L.length) return settle(); refresh();
    sheet('mail', (n) => n.append(el('h2', { html: 'Since your last turn' }), el('ul', { html: L.slice(-8).map((t) => `<li>${esc(t)}</li>`).join('') }), btn('Continue', () => { delete mail[me]; save(); shut(); settle(); }, 'go')));
  }
  const settle = () => { Sound.music(s.players[me].people); refresh(); if (screen === 'tech') return tech(); if (!reward()) offers(); };

  // ---- turn flow
  async function act(a) {
    if (!mine()) return; const ok = E.check(s, a); if (!ok.ok) { Sound.play('no'); return toast(ok.why); }
    if (a.a === 'end' && opt.warn && !warned && idle().length) { warned = true; warnedAt = performance.now(); Sound.play('no'); return refresh(); }
    if (a.a === 'end' && warned && performance.now() - warnedAt < 500) return; // a double click is not a yes
    const id = run; busy = true; warned = false;
    $('#bEnd').disabled = $('#bNext').disabled = true;
    $('#card').inert = true;
    B.moves = B.hits = B.cues = null;
    if (a.a === 'end') { sel = null; focus = -1; B.sel = null; Sound.play('end'); } if (a.a === 'research') Sound.play('research'); if (a.a === 'upgrade') Sound.play('reward');
    const ev = E.apply(s, a); if (online) { online.n++; online.link.send({ t: 'act', n: online.n, a, h: print() }); } news(ev); save(); B.speed = 1.25; await B.play(ev, Sound.play); if (id !== run) return; busy = false;
    if (sel != null) { if (s.units[sel]) focus = s.units[sel].i; else sel = null; }
    if (s.over) return finale(); if (a.a === 'end') return next(); settle();
  }
  const PEACE = 'At peace, neither side can attack the other or enter its land. Either side can end it with 2 turns of notice.';
  function offers() {
    if (!mine() || screen) return; const o = s.offers.find((x) => x.to === me); if (!o) return; Sound.play('peace');
    sheet('offer', (n) => { const c = pic('badge', s.players[o.from].people); c.style.width = '64px'; n.append(c, el('h2', { html: `The ${does(o.from, 'offers', 'offer')} peace` }), el('p', { html: PEACE }), el('div', { class: 'row' }, btn('No', () => { shut(); act({ a: 'decline', to: o.from }); }), btn('Accept peace', () => { shut(); act({ a: 'accept', to: o.from }); }, 'go'))); });
  }
  function news(ev) {
    s.players.forEach((q, p) => { if (q.human && q.alive && (!online || p === me)) newsFor(p, ev, (t) => { if (p === me && (humans() < 2 || s.cur === me)) toast(t); else mail[p] = [...(mail[p] || []), t].slice(-8); }); });
  }
  function newsFor(me, ev, toast) {
    for (const e of ev) {
      if (e.e === 'meet' && e.p === me) toast(`You met the ${s.players[e.q].name}`);
      if (e.e === 'out' && e.p !== me) toast(`The ${does(e.p, 'is', 'are')} out of the game`);
      if (e.e === 'capture' && e.old === me) toast(`${s.cities[e.c].name} was taken by the ${s.players[e.p].name}`);
      if (e.e === 'research' && e.p === me && e.free) toast(`${E.TECHS[e.id].name} learned for free`);
      if (e.e === 'landmark' && e.p === me) toast(`Landmark earned: ${E.LANDMARKS[e.k].name}. ${E.has(s, me, 'architecture') ? 'Tap a free tile in your borders to build it.' : 'Learn Architecture to build it.'}`);
      const pal = e.p === me ? s.players[e.q] : e.q === me ? s.players[e.p] : null;
      if (e.e === 'peace' && pal) toast(`You are at peace with the ${pal.name}`);
      if (e.e === 'war' && pal) toast(`Peace with the ${pal.name} has ended`);
      if (e.e === 'break' && pal) toast(`Peace with the ${pal.name} ends on turn ${e.end}`);
      if (e.e === 'offer' && e.p === me) toast('Offer sent. They answer on their turn.');
      if (e.e === 'decline' && e.q === me) toast(`The ${pal.name} turned down your offer`);
      if (e.e === 'ambush' && e.p === me) toast('A hidden Spy blocked the way');
      if (e.e === 'sabotage' && E.ownerOf(s, e.i) === me) toast('A Spy shut down one of your buildings');
    }
  }
  function next() {
    if (s.over) return finale(); if (!s.players[s.cur].human) return robots();
    if (online && me !== s.cur) return settle();
    if (humans() > 1 || me !== s.cur) return pass();
    $('#board').style.visibility = ''; $('#hud').hidden = false;
    Sound.play('turn'); letters();
  }
  async function robots() {
    const id = run, cam = { ...B.cam }; busy = true; B.speed = 1.8; refresh();
    while (!s.over && !s.players[s.cur].human) {
      const quiet = !s.players[me].alive; let t0 = performance.now();
      for (const a of AI.turn(s)) {
        const ev = E.apply(s, a); if (!quiet) await B.play(ev, Sound.play); if (id !== run) return; news(ev);
        if (performance.now() - t0 > 25) { await new Promise((r) => setTimeout(r, 0)); if (id !== run) return; t0 = performance.now(); }
        if (s.over) break;
      }
      save(); if (!humans()) break;
    }
    B.sync(); busy = false; if (humans() === 1 && me === s.cur) Object.assign(B.cam, cam); if (s.over || !humans()) finale(); else next();
  }
  function reward() { // choice after a level-up
    if (!s || s.over || s.cur !== me) return false; const c = E.citiesOf(s, me).find((q) => q.pend.length); if (!c) return false; const l = c.pend[0];
    sheet('reward', (n) => n.append(el('h2', { html: `${c.name} reached level ${l}` }), el('p', { html: 'It earns 1 more gold each turn and supports 1 more unit. Choose a reward:' }), el('div', { class: 'pick' }, ...E.upgradeChoices(s, c).map((k) => btn(`${E.UPGRADES[k].name}<small>${E.UPGRADES[k].text}</small>`, () => { shut(); act({ a: 'upgrade', c: c.id, pick: k }); })))));
    return true;
  }
  function finale(again) {
    $('#hud').hidden = false;
    $('#board').style.visibility = '';
    busy = false; const lost = !humans(), w = s.over ? s.players[s.over.winner] : null, won = online ? !!s.over && s.over.winner === me : !!(w && w.human); store.del(online ? NET : KEY); sel = null; focus = -1; refresh(); if (!again) Sound.play(won ? 'win' : 'lose');
    sheet('over', (n) => n.append(el('h2', { html: won ? (!online && s.players.filter((p) => p.human).length > 1 ? `The ${does(s.over.winner, 'wins', 'win')}!` : 'You win!') : lost ? 'Your last city has fallen' : `The ${does(s.over.winner, 'wins', 'win')}` }), el('p', { html: s.over ? (s.over.why === 'time' ? `Best score after ${s.limit} turns.${s.over.scores[s.over.rank[0]] === s.over.scores[s.over.rank[1]] ? ' ' + tieReason(s) : ''}` : lost ? `You held out until turn ${s.round}.` : 'Every rival has been defeated.') : `You held out until turn ${s.round}.` }), ranks(true), el('p', { html: '' }), el('div', { class: 'row' }, btn('Look at the map', shut), btn('New game', home, 'go'))));
  }
  function ranks(all) {
    const t = el('table', { html: '<tr><th>Country</th><th class="n">Cities</th><th class="n">Score</th></tr>' });
    for (const r of s.players.map((p, i) => ({ p, i, v: E.score(s, i), known: all || i === me || s.players[me].met.includes(i) })).sort((a, b) => s.over ? s.over.rank.indexOf(a.i) - s.over.rank.indexOf(b.i) : b.v - a.v)) {
      const td = el('td', {}); if (r.known) td.append(pic('badge', r.p.people)); td.append(` ${r.known ? r.p.name : 'Not met yet'}${r.i === me ? ' (you)' : ''}${r.p.alive ? '' : ', defeated'}`);
      t.append(el('tr', {}, td, el('td', { class: 'n', html: r.known ? E.citiesOf(s, r.i).length : '?' }), el('td', { class: 'n', html: r.v })));
    } return t;
  }

  // ---- in-game sheets
  function volumes() { // music and effects sliders
    const one = (label, key) => { const i = el('input', { type: 'range', min: 0, max: 100, step: 5, 'aria-label': label + ' volume' }); i.value = Math.round(Sound[key] * 100); i.oninput = () => { Sound[key] = i.value / 100; }; i.onchange = () => Sound.play('tap'); return el('label', {}, el('span', { html: label }), i); };
    return el('div', { class: 'vol' }, one('Music', 'musicVolume'), one('Effects', 'effectsVolume'));
  }
  // ---- dev mode: tools for testing a game. Changes go straight into the current game.
  const devSwitch = (again) => btn(`Dev mode: ${opt.dev ? 'on' : 'off'}`, () => { opt.dev = !opt.dev; saveOpt(); showDev(); screen = ''; again(); });
  function showDev() { $('#bDev').hidden = !opt.dev || !!online; B.reveal = opt.dev && opt.reveal && !online; if (s) B.sync(); }
  function devDone(text) { E.audit(s); save(); B.sync(); refresh(); dev(); toast(text); }
  async function autoTurns(n) { // the computer plays for you
    shut(); const id = run;
    for (let k = 0; k < n && !s.over && mine(); k++) {
      busy = true; const from = s.cur; for (const a of AI.turn(s)) { E.apply(s, a); if (s.over || a.a === 'end') break; }
      while (!s.over && s.cur !== from) for (const a of AI.turn(s)) { E.apply(s, a); if (s.over || a.a === 'end') break; }
      busy = false; B.sync(); refresh(); await new Promise((r) => setTimeout(r, 0)); if (id !== run) return; if (!s.players[me].alive) break;
    }
    sel = null; focus = -1; save(); B.setState(s, me); if (s.over) finale(); else settle();
  }
  function dev() {
    if (!s || busy || online) return; const p = s.players[me], i = focus >= 0 ? focus : -1, T = i >= 0 ? s.tiles[i] : null, u = T && s.units[T.u], c = T && T.c >= 0 ? s.cities[T.c] : null, solo = humans() === 1, ok = mine() && !finished();
    sheet('dev', (n) => {
      const kind = el('select', { 'aria-label': 'Troop', html: Object.keys(E.UNITS).filter((k) => E.UNITS[k].only !== 'none').map((k) => `<option value="${k}">${E.UNITS[k].name}</option>`).join('') }), who = el('select', { 'aria-label': 'Country', html: s.players.map((q, j) => q.alive ? `<option value="${j}">${esc(q.name)}</option>` : '').join('') }); who.value = String(me);
      n.append(el('div', { class: 'top' }, el('h2', { html: 'Dev mode' }), btn('Close', close)),
        el('p', { html: `Seed ${s.seed}, ${E.SIZES[s.size].name}, turn ${s.round}. ${i >= 0 ? `Tile ${i % s.n}, ${(i / s.n) | 0}: ${T.t}${T.r ? ', ' + T.r : ''}${c ? ', ' + c.name : ''}${u ? ', ' + E.UNITS[u.k].name : ''}.` : 'Tap a tile first to use the tile tools.'}` }),
        el('h3', { html: 'View' }), el('div', { class: 'stack' }, btn(`Show whole map: ${opt.reveal ? 'on' : 'off'}`, () => { opt.reveal = !opt.reveal; saveOpt(); showDev(); dev(); }, opt.reveal ? 'go' : ''), btn('Explore the map for real', () => { p.seen.fill(1); devDone('Everything is explored'); }, '', !ok)),
        el('h3', { html: 'Your country' }), el('div', { class: 'stack' }, btn('Add 50 gold', () => { p.gold += 50; devDone('50 gold added'); }, '', !ok), btn('Learn every skill', () => { p.techs = Object.keys(E.TECHS); devDone('All skills learned'); }, '', !ok), btn('Heal and ready all troops', () => { for (const q of E.unitsOf(s, me)) { q.hp = E.maxHp(q); q.moved = q.acted = q.fled = q.busy = false; } devDone('Troops are ready'); }, '', !ok)),
        el('h3', { html: 'Chosen tile' }), el('div', { class: 'row' }, kind, who), el('div', { class: 'stack' }, btn('Place this troop', () => {
          const d = E.UNITS[kind.value], q = Number(who.value), home = E.citiesOf(s, q)[0]; if (!home) return toast('That country has no city');
          if (u || E.isWater(T.t) !== !!d.ship || (kind.value === 'elephant' && T.t !== 'grass') || (T.t === 'mountain' && !E.has(s, q, 'mining')) || (T.t === 'ocean' && !E.has(s, q, 'charts'))) return toast(u ? 'That tile is taken' : 'That troop cannot stand there');
          const id = s.nextId++; s.units[id] = { id, p: q, k: kind.value, i, hp: d.hp, home: home.id, moved: false, acted: false, fled: false, busy: false, kills: 0, vet: false, run: 0, cargo: null, plus: 0 }; T.u = id; devDone(d.name + ' placed'); }, '', !ok || i < 0),
          btn('Remove the troop here', () => { delete s.units[u.id]; T.u = 0; sel = null; devDone('Troop removed'); }, '', !ok || !u), btn('Grow this city', () => { c.pop = 0; c.lvl++; if (c.p === me) c.pend.push(c.lvl); devDone(c.name + ' is level ' + c.lvl); }, '', !ok || !c)),
        el('h3', { html: 'Skip ahead' }), el('p', { html: solo ? 'The computer plays your turns too.' : 'Only works with one person playing.' }), el('div', { class: 'row' }, ...[1, 5, 10].map((k) => btn(`${k} turn${k > 1 ? 's' : ''}`, () => autoTurns(k), '', !ok || !solo))));
    });
  }
  function menu() { sheet('menu', (n) => n.append(el('h2', { html: 'Menu' }), el('p', { html: finished() ? 'This match has ended.' : noSave ? saveWarning : online ? `Online game, code ${online.code}. If you quit, you can both rejoin later from Play online.` : 'Your game saves by itself after every move.' }), el('div', { class: 'stack' }, btn(finished() ? 'Back to map' : 'Keep playing', close, 'go'), btn(`Warn when units can still act: ${opt.warn ? 'on' : 'off'}`, () => { opt.warn = !opt.warn; saveOpt(); menu(); }), btn('How to play', () => help(menu)), online ? null : devSwitch(menu), btn(opt.mute ? 'Sound: off' : 'Sound: on', () => { mute(); screen = ''; menu(); }), volumes(), btn('Quit to title', () => { run++; busy = false; sel = null; focus = -1; $('#hud').hidden = true; home(); })))); }
  function players() { sheet('rank', (n) => n.append(el('h2', { html: 'Players' }), el('p', { html: s.mode === 'score' ? `Turn ${s.round} of ${s.limit}. The best score at the end wins.` : `Turn ${s.round}. Take every rival city to win. After turn ${s.limit}, the best score wins.` }), ranks(false), ...ties(), el('h3', { html: 'Landmarks' }), el('div', { class: 'marks' }, ...Object.keys(E.LANDMARKS).map((k) => { const m = s.players[me].marks[k], d = el('div', { class: m ? 'on' : '' }); d.append(pic('landmark', k), el('span', { html: `<b>${E.LANDMARKS[k].name}</b><small>${m === 2 ? 'Built' : m ? 'Earned, ready to build' : E.LANDMARKS[k].goal}</small>` })); return d; })), el('p', { html: 'Score comes from cities and their levels, land, research, units, enemies beaten, landmarks and map explored.' }), btn('Close', close, 'go'))); }
  function ties() { // peace with each country you have met
    if (finished()) return [];
    const out = s.players.map((q, i) => i).filter((i) => i !== me && s.players[i].alive && s.players[me].met.includes(i)); if (!out.length) return [];
    return [el('h3', { html: 'Peace' }), el('p', { html: PEACE }), ...out.map((i) => {
      const x = E.pactOf(s, me, i), a = { a: x ? 'break' : 'offer', to: i }, last = !x && !s.players[i].human && s.players.filter((q) => q.alive).length < 3, c = last ? { ok: false, why: 'Will not agree while only you two are left' } : mine() ? E.check(s, a) : { ok: false, why: 'Wait for your turn' };
      const row = el('div', { class: 'tie' }); row.append(pic('badge', s.players[i].people), el('span', { html: `${esc(s.players[i].name)}<small>${x ? (x.end ? `Peace ends on turn ${x.end}` : 'At peace') : c.ok ? 'No peace' : c.why}</small>` }), btn(x ? 'End peace' : 'Offer peace', () => { close(); act(a); }, '', !c.ok)); return row;
    })];
  }
  function tieReason(state) {
    const [a, b] = state.over.rank.map(i => state.players[i]);
    if (a.gold !== b.gold) return 'Scores tied. More gold decided the winner.';
    if (a.out !== b.out) return 'Scores and gold tied. The country that survived longer won.';
    return 'Scores and gold tied. Starting order decided the winner.';
  }
  const CREDITS = [["WW2 German Wehrmacht Soldier by Tactical_Beard","https://sketchfab.com/3d-models/ww2-german-wehrmacht-soldier-8f519608b01247fbb9d7bc119ce961ff"],["WWII British Soldier by patromes","https://sketchfab.com/3d-models/wwii-british-soldier-9af571fa416546f08dfc2ba95e604083"],["Churchill Tank by moltentoastwizzard","https://sketchfab.com/3d-models/churchill-tank-278e198e0e454e27af7298aa2a6b9d57"],["Type 97 Chi-Ha by Sashha","https://sketchfab.com/3d-models/type-97-chi-ha-065a12f663a3437da8b3c5a7d4504767"],["Ex-Fletcher Chung Mu by shangus930","https://sketchfab.com/3d-models/south-korean-destroyer-chung-mu-9cf33c04f8d244638806b8dc37de098f"],["British V-class Destroyer WW1 by fabirbige","https://sketchfab.com/3d-models/british-v-class-destroyer-ww1-31c8572cc5e64244b15b0963edbe99cb"],["Samidare destroyer by everlasting17th","https://sketchfab.com/3d-models/samidare-destroyer-b37939147c854e61857f5b248f9efd29"],["USS Arizona by martyn169","https://sketchfab.com/3d-models/uss-arizona-ce2862b9e3994c2ea108c2cf2419b5c5"],["Lowpoly HMS Hood by SIpriv","https://sketchfab.com/3d-models/lowpoly-hms-hood-e08f6df07350462aaa4a2d91c3180e14"],["Yamato by maya2023","https://sketchfab.com/3d-models/battleship-yamato-7ba282462fb84ce5aaf7713c39b96c41"],["Bismarck by Donnacha Fallon","https://sketchfab.com/3d-models/german-bismarck-battleship-96fbc0484c0d4f028f1745c6c1a8a242"]];
  function credits() { sheet('credits', (n) => n.append(el('h2', { html: 'Credits' }), el('p', { html: 'These 3D models are shown as pictures, resized and sometimes recoloured. Used under CC BY 4.0 (creativecommons.org/licenses/by/4.0).' }), el('ul', { html: CREDITS.map(([c, u]) => `<li><b>${c}</b><br><small style="overflow-wrap:anywhere">${u}</small></li>`).join('') }), el('p', { html: 'The other soldier and the Soviet battleship are by Mint (CC0). Ground, trees and nature photos are free-use pictures from ambientCG, Poly Haven, StockSnap, rawpixel, iNaturalist and others. Historical photos are in the public domain or CC0.' }), btn('Back', home, 'go')), true); }
  function help(back) { sheet('help', (n) => n.append(el('h2', { html: 'How to play' }), el('ul', { html: '<li><b>Explore.</b> Tap a unit, then a white tile. Pale tiles are unexplored. Once a tile is explored you always see everything on it, except a hidden Spy.</li><li><b>Capture villages.</b> Move a unit onto a village. Next turn, press Capture. It becomes your city.</li><li><b>Grow cities.</b> Tiles with a yellow + can be harvested or built on now. That adds people. Enough people raises the city level, and you pick one of two rewards. Which ones depends on the land and buildings around the city.</li><li><b>Earn gold.</b> Every city pays gold each turn, unless an enemy stands on it.</li><li><b>Research.</b> Each step unlocks a unit, a building, a harvest or an ability. Each skill gives two things. Prices rise as you gain cities.</li><li><b>Fight.</b> Red tiles show exactly how much damage you will do and take. Hurt units hit softer. Forests, mountains and cities protect the defender. Two wins make a veteran. Moving next to an enemy ends the move.</li><li><b>Make peace</b> from the Players screen once you know Diplomacy. Landmark goals are there too.</li><li><b>Win.</b> Best score: highest score after 30 turns. Take every city: beat every rival, or have the best score when turn 80 ends.</li><li><b>Rest.</b> A unit that does nothing for a turn heals.</li><li><b>Take cities</b> like villages: stand on one, then capture it next turn.</li>' }), el('p', { html: 'Drag to move the map, scroll or pinch to zoom. Keys: Space next unit, R research, E end turn, Esc cancel.' }), el('div', { class: 'row' }, btn('Got it', back, 'go')))); }
  const pics = (t, cls) => el('span', { class: cls }, ...t.pics.map(([k, v]) => k === 'unit' ? pic('unit', s.players[me].people, v) : pic(k, v)));
  function tech() { // five branch panels, plus one panel that explains the chosen skill
    if (!s) return; const review = finished(), pl = s.players[me], ids = Object.keys(E.TECHS);
    if (!E.TECHS[pickTech]) pickTech = ids.find((id) => E.techOpen(s, me, id) && E.techCost(s, me, id) <= pl.gold) || ids[0];
    sheet('tech', (n) => {
      n.append(el('div', { class: 'top' }, el('div', {}, el('h2', { html: 'Skills' }), el('div', { class: 'keys', html: `<span>${coin} <b>${pl.gold}</b> gold</span><span class="known">Known</span>${review ? '<span class="open">Not learned</span>' : '<span class="can">Can buy now</span><span class="open">Needs gold</span>'}<span class="far">Locked</span>` })), btn('Close', close)));
      const box = el('div', { id: 'tree' }), path = E.pathOf(s, me, pickTech), wires = [], cols = [el('div', { class: 'col' }), el('div', { class: 'col' })]; box.append(...cols);
      for (const b in E.BRANCHES) {
        const own = ids.filter((id) => E.TECHS[id].branch === b), lane = el('div', { class: 'grid', style: `--c:${Math.max(...own.map((id) => E.TECHS[id].tier))}` }), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), at = {}; lane.append(svg);
        for (const id of own) {
          const t = E.TECHS[id], known = E.has(s, me, id), open = E.techOpen(s, me, id), cost = E.techCost(s, me, id), st = known ? 'known' : open && !review && pl.gold >= cost ? 'can' : open ? 'open' : 'far';
          at[id] = el('button', { class: `${st}${path.includes(id) ? ' path' : ''}`, style: `grid-column:${t.tier};grid-row:${t.row + 1}`, 'aria-pressed': String(id === pickTech), 'data-tech': id, 'aria-label': `${t.name}, ${known ? 'known' : cost + ' gold' + (open ? '' : ', locked')}`, onclick: () => { Sound.play('tap'); pickTech = id; tech(); } }, pics(t, 'pp'), el('b', { html: t.name }), el('small', { html: known ? '&#10003;' : `${cost} ${coin}` })); lane.append(at[id]);
        }
        wires.push(() => { const r0 = lane.getBoundingClientRect(); svg.innerHTML = own.filter((id) => E.TECHS[id].from).map((id) => { const p = at[E.TECHS[id].from].getBoundingClientRect(), q = at[id].getBoundingClientRect(), x1 = p.right - r0.left, y1 = p.top + p.height / 2 - r0.top, x2 = q.left - r0.left, y2 = q.top + q.height / 2 - r0.top, m = (x1 + x2) / 2, hot = path.includes(id); return `<path d="M${x1} ${y1}H${m}V${y2}H${x2}" fill="none" stroke="${E.has(s, me, id) ? '#5f7440' : hot ? '#d99a00' : '#a9b7c4'}" stroke-width="${hot ? 4.5 : 3}" stroke-linejoin="round"/>`; }).join(''); });
        cols[b === 'stone' || b === 'horse' ? 1 : 0].append(el('section', { class: 'lane ' + b }, el('h3', { html: E.BRANCHES[b] }), lane));
      }
      const t = E.TECHS[pickTech], next = path[0], total = path.reduce((v, id) => v + E.techCost(s, me, id), 0), c = next ? (mine() ? E.check(s, { a: 'research', id: next }) : { ok: false, why: 'Wait for your turn' }) : null;
      box.append(el('section', { class: 'lane about' }, el('div', { class: 'what' }, pics(t, 'big'), el('div', {}, el('h3', { html: t.name }), el('p', { html: t.text }))),
        path.length > 1 ? el('p', { class: 'steps', html: `${path.map((id) => `<b>${E.TECHS[id].name}</b> ${E.techCost(s, me, id)}`).join(' &rarr; ')}<br>Total ${total} ${coin}` }) : null,
        next && review ? el('p', { html: 'This match has ended.' }) : next ? btn(`${path.length > 1 ? 'Start with ' + E.TECHS[next].name : 'Learn ' + t.name}, ${E.techCost(s, me, next)} ${coin}${c.ok ? '' : `<small>${c.why}</small>`}`, async () => { await act({ a: 'research', id: next }); if (screen === 'tech') tech(); }, 'go', !c.ok) : el('p', { class: 'have', html: 'You know this skill.' })));
      n.append(box); const wire = () => { if (box.isConnected) wires.forEach((f) => f()); }; wire(); setTimeout(wire, 80);
    }, true);
  }

  // ---- what the player can do now
  const landings = (u) => u.cargo ? E.near(s, u.i).filter((to) => E.check(s, { a: 'unload', u: u.id, to }).ok) : [];
  function readyUnit(u) {
    if (E.targets(s, u).length || landings(u).length) return true;
    if (E.allowance(s, u) && E.reach(s, u).size) return true;
    if (u.acted) return false;
    if (E.check(s, { a: 'capture', u: u.id }).ok || E.check(s, { a: 'heal', u: u.id }).ok) return true;
    return E.near(s, u.i).some(i => {
      if (u.k === 'saboteur' && E.check(s, { a: 'sabotage', u: u.id, i }).ok) return true;
      const boat = E.unitAt(s, i);
      return boat && boat.k === 'canoe' && E.check(s, { a: 'board', u: u.id, t: boat.id }).ok;
    });
  }
  const idle = () => E.unitsOf(s, me).filter(readyUnit);
  function jobs() { // tiles with an affordable harvest or building
    const out = []; s.tiles.forEach((t, i) => { if (E.ownerOf(s, i) !== me) return; if (E.HARVEST[t.r] ? E.check(s, { a: 'harvest', i }).ok : Object.keys(E.BUILDS).some((b) => b !== 'road' && b !== 'market' && E.check(s, { a: 'build', b, i }).ok)) out.push({ i }); }); return out;
  }
  function refresh() {
    if (!s) return; const pl = s.players[me], my = mine();
    if (sel != null && !s.units[sel]) sel = null; const u = sel != null ? s.units[sel] : null;
    $('#stats').replaceChildren(pic('badge', pl.people), el('div', { html: `<b>${coin} ${pl.gold}</b><small>+${E.income(s, me)} a turn</small>` }), el('div', { html: `<b>${s.round}/${s.limit}</b><small>Turn</small>` }), el('div', { html: `<b>${E.score(s, me)}</b><small>Score</small>` }));
    B.sync(); B.sel = my ? sel : null; B.focus = focus; B.moves = B.hits = B.cues = null;
    if (my && u && u.p === me) { const r = [...E.reach(s, u).keys(), ...landings(u)], h = E.targets(s, u).map((t) => ({ i: t.i, id: t.id, ...E.forecast(s, u, t) })); B.moves = r.length ? r : null; B.hits = h.length ? h : null; }
    if (my) B.cues = [...jobs().filter((q) => !(B.moves && B.moves.includes(q.i))), ...E.unitsOf(s, me).filter((q) => E.check(s, { a: 'capture', u: q.id }).ok).map((q) => ({ i: q.i, t: '!', c: '#ff9d5c' }))];
    const left = my ? idle().length : 0, open = Object.keys(E.TECHS).filter((id) => E.techOpen(s, me, id)), can = my ? open.filter((id) => E.techCost(s, me, id) <= pl.gold).length : 0;
    const bt = $('#bTech'), bn = $('#bNext'), be = $('#bEnd');
    bt.innerHTML = finished() ? 'Research<small>Review</small>' : `Research<small>${can ? can + ' affordable' : open.length ? 'From ' + Math.min(...open.map((id) => E.techCost(s, me, id))) + ' gold' : 'All known'}</small>`; bt.className = can ? 'can' : '';
    bn.innerHTML = `Next unit<small>${left ? left + ' ready' : 'All done'}</small>`; bn.disabled = !left;
    const done = !busy && (s.over || !humans()); be.disabled = !my && !done; be.innerHTML = my ? 'End turn' : done ? 'See result' : online && !online.up ? 'Reconnecting<small>Your game is safe</small>' : `Waiting<small>${online || pl.met.includes(s.cur) ? esc(s.players[s.cur].name) : 'A rival'}</small>`; be.className = my && !left ? 'ready' : '';
    if (my && warned && left) { be.innerHTML = `End anyway<small>${left} can still act</small>`; be.className = 'warn'; bn.innerHTML = `Show me<small>${left} can still act</small>`; }
    card(my); const c = $('#card'), phone = innerWidth < 860; B.insets = { t: 64, l: 0, r: phone ? 0 : 190, b: phone ? 76 + (c.hidden ? 0 : c.offsetHeight) : c.hidden ? 0 : c.offsetHeight }; B.redraw();
  }
  // what adding people does to a city: "fills 2 of 3" or "reaches level 3"
  function gain(c, v) { let pop = c.pop + v, l = c.lvl; while (pop >= E.need(l)) { pop -= E.need(l); l++; } return l > c.lvl ? `reaches level ${l}` : `fills ${pop} of ${E.need(l)}`; }
  const TERR = { grass: ['Grassland', 'Easy to cross.'], forest: ['Forest', 'Protects defenders. Ends a move unless you know Woodcraft.'], mountain: ['Mountain', 'Strong defence and a longer view. Needs Mining to cross.'], shallow: ['Shallow water', 'Crossed by ships, and by rafts with Sailing.'], ocean: ['Ocean', 'Crossing it takes Ocean Charts.'] };
  function head(img, title, sub, chips) { return el('header', {}, img, el('div', { html: `<h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}${chips ? `<div class="chips">${chips.map((c) => `<span>${c}</span>`).join('')}</div>` : ''}` }), el('button', { class: 'x', html: 'Close', onclick: () => { sel = null; focus = -1; refresh(); } })); }
  function action(label, sub, a, cls) { const ok = E.check(s, a); return btn(`${label}<small>${ok.ok ? sub : ok.why}</small>`, () => act(a), cls != null ? cls : ok.ok ? 'go' : '', !ok.ok); }
  function trainRow(i, kinds, my) { const c = s.cities[s.tiles[i].o], g = el('div', { class: 'units' }); for (const k of kinds) { const b = el('button', { disabled: !my || !E.check(s, { a: 'train', k, i }).ok, title: E.UNITS[k].text, 'data-train': k, onclick: () => { sel = null; act({ a: 'train', k, i }); } }); b.append(pic('unit', s.players[me].people, k), el('span', { html: `${E.UNITS[k].name}<br>${E.unitCost(s, c, k)} ${coin}` })); g.append(b); } return g; }
  const trainable = (ship) => Object.keys(E.UNITS).filter((k) => !!E.UNITS[k].ship === ship && !E.UNITS[k].gift && E.has(s, me, E.UNITS[k].tech) && (!E.UNITS[k].only || E.UNITS[k].only === s.players[me].people));
  function card(my) {
    const n = $('#card'); n.inert = busy; n.replaceChildren(); n.hidden = focus < 0 || !!s.over; if (n.hidden) return; const i = focus, t = s.tiles[i], u = sel != null ? s.units[sel] : null, own = E.ownerOf(s, i) === me;
    if (!s.players[me].seen[i] && !B.reveal) return n.append(head(pic('tile', 'grass'), 'Unexplored', 'Send a unit closer to see what is here.'));
    if (u) {
      const d = E.UNITS[u.k], pl = s.players[u.p], power = E.strikePower(s, u);
      n.append(head(pic('unit', pl.people, u.k, u.vet), `${u.vet ? 'Veteran ' : ''}${d.name}${u.p === me ? '' : ', ' + esc(pl.name)}`, E.afloat(s, u) ? 'On a raft: defence 2. Cannot attack until ' + (E.has(s, u.p, 'landing') ? 'it lands.' : 'the turn after landing.') : d.text, [`Health ${u.hp}/${E.maxHp(u)}`, `Attack ${power}`, `Defence ${E.afloat(s, u) ? 2 : d.def}`, `Moves ${E.allowance(s, { ...u, moved: false, acted: false })}`, ...(d.rng > 1 ? [`Range ${E.rangeOf(s, u)}`] : []), ...(u.cargo ? [`Carrying ${E.UNITS[u.cargo.k].name}`] : [])]));
      if (B.hits && u.p === me) n.append(el('div', { class: 'fights' }, ...B.hits.map(h => {
        const t = s.units[h.id], notes = [];
        if (h.defenderHp > t.hp) notes.push(`Enemy promoted and healed to ${h.defenderHp} HP`);
        if (h.attackerHp > u.hp) notes.push(`Your unit promoted and healed to ${h.attackerHp} HP`);
        if (power > d.atk + (h.run || 0) * 2) notes.push(`Attack with bonuses: ${power}`);
        if (h.run) notes.push(`Straight ride: +${h.run * 2} attack`);
        if (h.notes.length) notes.push('Changes its defence: ' + h.notes.join(', '));
        const outcome = `${E.UNITS[t.k].name}: ${t.hp} to ${h.defenderHp}. You: ${u.hp} to ${h.attackerHp}`;
        return btn(`${outcome}<small>${notes.join('. ') || 'No bonuses'}</small>`, () => act({ a: 'attack', u: u.id, t: h.id }));
      })));
      if (u.p !== me || !my) return; const acts = el('div', { class: 'acts' });
      if (t.site === 'village' || (t.c >= 0 && !own)) acts.append(action(t.c >= 0 ? 'Capture city' : 'Capture village', 'It joins your country', { a: 'capture', u: u.id }));
      if (u.k === 'medic') acts.append(action('Heal', 'Friends next to it get 4', { a: 'heal', u: u.id }));
      if (u.k === 'saboteur') for (const j of E.near(s, u.i)) if (E.check(s, { a: 'sabotage', u: u.id, i: j }).ok) acts.append(action(`Shut down ${E.BUILDS[s.tiles[j].b].name}`, 'Stops it for 2 turns', { a: 'sabotage', u: u.id, i: j }));
      for (const q of E.unitsOf(s, me)) if (q.k === 'canoe' && E.check(s, { a: 'board', u: u.id, t: q.id }).ok) acts.append(action('Board Canoe', 'Lands from the next turn', { a: 'board', u: u.id, t: q.id }));
      if (u.cargo) n.append(el('p', { html: landings(u).length ? 'Tap a white land tile to land the unit.' : u.cargo.busy ? 'Its passenger can land next turn.' : 'Move next to free land to land the unit.' }));
      if (E.check(s, { a: 'disband', u: u.id }).ok) { let sure = false; const b = el('button', { class: 'quiet', html: `Disband<small>Get ${Math.floor(d.cost / 2)} gold</small>`, onclick: () => { if (sure) return act({ a: 'disband', u: u.id }); sure = true; Sound.play('tap'); b.innerHTML = 'Really disband?<small>Press again</small>'; } }); acts.append(b); }
      if (t.c >= 0 && own) acts.append(btn(`Open ${s.cities[t.c].name}<small>Train units</small>`, () => { sel = null; refresh(); }));
      if (acts.children.length) n.append(acts); return;
    }
    if (t.c >= 0) {
      const c = s.cities[t.c], pl = s.players[c.p], st = E.besieged(s, c) ? 'Enemy inside: earning nothing' : c.unrest ? 'Just captured: earns nothing next turn' : `Earns ${E.cityIncome(s, c)} gold a turn`;
      n.append(head(pic('city', pl.people, c.lvl, c.up.includes('fort') ? 1 : 0), `${c.name}, level ${c.lvl}`, own ? `${st}. ${E.need(c.lvl) - c.pop} more to level ${c.lvl + 1}. Next reward, as things stand: ${E.upgradeChoices(s, c).map((k) => `${E.UPGRADES[k].name} (${E.UPGRADES[k].why})`).join(' or ')}.` : `City of the ${esc(pl.name)}.`, own ? [`Units ${E.housed(s, c)}/${E.slots(s, c)}`, ...c.up.map((k) => E.UPGRADES[k].name)] : null));
      if (own) { n.append(trainRow(i, [...trainable(false), ], my)); const w = E.check(s, { a: 'train', k: 'spearman', i }); if (my && !w.ok && w.why !== 'Not enough gold') n.append(el('p', { html: w.why + '.' })); } return;
    }
    const T = TERR[t.t].slice(), knows = (id) => E.has(s, me, id); if (t.t === 'forest' && knows('woodcraft')) T[1] = 'Protects defenders. Your units cross it freely.'; if (t.t === 'mountain' && (knows('mining'))) T[1] = 'Strong defence and a longer view.'; if (t.t === 'shallow' && knows('sailing')) T[1] = 'Your ships and rafts can cross it.'; if (t.t === 'ocean' && knows('charts')) T[1] = 'Your ships and rafts can cross it.';
    const name = t.site === 'village' ? 'Village' : t.b === 'landmark' ? E.LANDMARKS[t.lm].name : t.b ? E.BUILDS[t.b].name : t.r ? E.RESOURCES[t.r] : T[0];
    const sub = t.site === 'village' ? 'Move a unit here, then capture it next turn to gain a city.' : t.b === 'market' && !t.off ? 'Pays 1 gold for each active building next to it, excluding markets, up to 4.' : t.off ? 'Shut down by a Spy. It reopens by itself.' : t.b ? `Belongs to ${s.cities[t.o].name}.` : t.r && !own ? 'Usable once it is inside your borders.' : T[1];
    n.append(head(t.b === 'landmark' ? pic('landmark', t.lm) : pic('tile', t.t, t.r, t.b, t.site), name + (t.rd ? ', with road' : ''), sub)); if (!my) return; const acts = el('div', { class: 'acts' }), ppl = (v) => `+${v} ${v === 1 ? 'person' : 'people'}${t.o >= 0 ? ', ' + gain(s.cities[t.o], v) : ''}`;
    if (own && E.HARVEST[t.r]) { const h = E.HARVEST[t.r]; acts.append(action(`${h.verb}, ${h.cost ? h.cost + ' ' + coin : 'free'}`, h.gold ? `+${h.gold} gold` : ppl(h.pop), { a: 'harvest', i })); }
    for (const k in E.LANDMARKS) if (E.check(s, { a: 'build', b: 'landmark', k, i }).ok) acts.append(action(`${E.LANDMARKS[k].name}, free`, `${ppl(3)}, +60 score`, { a: 'build', b: 'landmark', k, i }));
    for (const b in E.BUILDS) {
      if (b === 'landmark') continue;
      const d = E.BUILDS[b], ok = E.check(s, { a: 'build', b, i }), fits = own && !t.b && (t.r === d.on || (!t.r && t.t === d.on && b !== 'market'));
      if (!ok.ok && ok.why !== 'Not enough gold' && !(fits && ok.why.startsWith('Needs'))) continue;
      acts.append(action(`${d.name}, ${E.buildCost(s, me, b)} ${coin}`, b === 'market' ? `${ppl(1)}, earns ${Math.min(4, E.near(s, i).filter((j) => s.tiles[j].b && s.tiles[j].b !== 'market' && !s.tiles[j].off).length)} gold` : b === 'road' ? 'Faster travel, links cities' : ppl(d.pop) + (t.r && t.r !== d.on ? '. Removes the ' + E.RESOURCES[t.r].toLowerCase() : ''), { a: 'build', b, i }, b === 'road' ? '' : null));
    }
    if (t.b === 'harbor' && own) n.append(trainRow(i, trainable(true), my)); if (acts.children.length) n.append(acts);
  }

  // ---- input
  function click(i) {
    if (!s || screen || busy) return; if (i < 0) { sel = null; focus = -1; return refresh(); }
    const cur = sel != null ? s.units[sel] : null, o = E.unitAt(s, i), u = o && B.units.has(o.id) ? o : null;
    if (mine() && cur && cur.p === me) { const h = B.hits && B.hits.find((q) => q.i === i); if (h) return act({ a: 'attack', u: cur.id, t: h.id }); if (B.moves && B.moves.includes(i)) return act(landings(cur).includes(i) ? { a: 'unload', u: cur.id, to: i } : { a: 'move', u: cur.id, to: i }); }
    Sound.play(u && sel !== u.id ? 'select' : 'tap');
    if (u && sel !== u.id) sel = u.id; // first tap picks the unit, the next one the tile under it
    else if (focus === i && sel == null) { focus = -1; return refresh(); } else sel = null;
    focus = i; refresh();
  }
  function nextUnit() { if (!mine() || screen) return; const l = idle(); if (!l.length) return; const u = l[(l.findIndex((q) => q.id === sel) + 1) % l.length]; sel = u.id; focus = u.i; refresh(); B.glide(u.i); }
  const endTurn = () => { if (s && !busy && !screen && (s.over || !humans())) return finale(true); if (mine() && !screen) act({ a: 'end' }); };
  const cv = $('#board'), ptr = new Map(); let moved = 0, pinch = 0;
  cv.addEventListener('pointerdown', (e) => { try { cv.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) moved = 0; pinch = 0; });
  cv.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId); if (!p || !s) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (ptr.size === 1) { const was = moved; moved += Math.abs(dx) + Math.abs(dy); if (was > 8) { B.pan(dx, dy); cv.style.cursor = 'grabbing'; } } p[0] = e.clientX; p[1] = e.clientY;
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) B.zoom(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; moved = 99; }
  });
  const up = (e) => { if (!ptr.delete(e.pointerId)) return; cv.style.cursor = ''; if (e.type === 'pointerup' && moved <= 8 && !ptr.size && s) click(B.pick(e.clientX, e.clientY)); if (ptr.size) moved = 99; pinch = 0; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', (e) => { e.preventDefault(); if (s) B.zoom(Math.exp(-e.deltaY * .0012), e.clientX, e.clientY); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !s || $('#hud').hidden || e.target.tagName === 'SELECT') return; const k = e.key.toLowerCase();
    if (k === 'escape' || (k === 'r' && screen === 'tech')) { if (['tech', 'menu', 'rank', 'help', 'dev'].includes(screen)) close(); else if (!screen) { sel = null; focus = -1; refresh(); } return; } if (screen) return;
    const mv = { arrowleft: [60, 0], arrowright: [-60, 0], arrowup: [0, 60], arrowdown: [0, -60] }[k]; if (mv) return B.pan(...mv); if (k === ' ') { e.preventDefault(); nextUnit(); } if (k === 'r') tech(); if (k === 'd' && opt.dev) dev(); if (k === 'e' && !e.repeat) endTurn();
  });
  for (const [id, f] of [['#bDev', dev], ['#bMenu', menu], ['#bRank', players], ['#bTech', tech], ['#bNext', nextUnit], ['#bEnd', endTurn]]) $(id).onclick = () => { if (id !== '#bEnd') Sound.play('tap'); f(); $(id).blur(); };
  addEventListener('resize', () => { if (s && !$('#hud').hidden) refresh(); if (screen === 'tech') tech(); });
  B.init(cv); const demo = E.create({ seed: 11, size: 'small', players: [{ people: 'usa' }, { people: 'japan' }] }); demo.players[0].seen.fill(1); B.setState(demo, 0); B.centre(60, Math.max(.75, innerWidth / 1500));
  showDev(); home(); { const m = /^#join=([A-Za-z]{5})$/.exec(location.hash); if (m) { history.replaceState(null, '', location.pathname + location.search); lobby('', m[1].toUpperCase()); } }
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.TF = { get s() { return s; }, get me() { return me; }, get busy() { return busy; }, get screen() { return screen; }, get online() { return online; }, load, act, tech, click, home }; // for local testing
})();
