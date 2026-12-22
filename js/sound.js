/* Tiny Frontiers sound: every effect and all music is synthesized here with Web Audio.
   No audio files. All motifs are original; the background music is generated as it plays.

   Sound.play(name)         play an effect (safe to pass around as a bare callback)
   Sound.music(kingdom)     choose the background theme: 'red', 'blue', ... or 'title'
   Sound.muted              true or false, silences everything (not saved here, ui.js saves it)
   Sound.musicVolume        0 to 1, saved
   Sound.effectsVolume      0 to 1, saved
   Sound.names              list of effect names
   Sound.render(opts)       offline render for tests, returns a Promise of an AudioBuffer */
(function (root) {
  'use strict';
  const KEY = 'tiny-frontiers-sound', doc = root.document, MAX = 12;
  const S = {}, vol = { music: 0.5, effects: 0.8 };
  let muted = false, unlocked = false, dead = false, live = null, timer = 0, asked = -1e9, themeName = 'title';

  // ---- saved volumes
  const clamp = (v, d) => (typeof v === 'number' && isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
  try { const o = JSON.parse(root.localStorage.getItem(KEY)) || {}; vol.music = clamp(o.music, vol.music); vol.effects = clamp(o.effects, vol.effects); } catch (e) { /* blocked or damaged storage: keep defaults */ }
  const saveVol = () => { try { root.localStorage.setItem(KEY, JSON.stringify(vol)); } catch (e) { /* private mode */ } };
  const loud = (v) => v * v; // sliders feel even when gain is squared

  // ---- background themes. root: MIDI note. chords: 7-note scale. lead: melody notes. prog: chord degrees, two bars each.
  const THEMES = {
    title: { root: 62, chords: [0, 2, 4, 5, 7, 9, 11], lead: [0, 2, 4, 7, 9], prog: [[0, 3, 5, 1], [0, 2, 3, 0]], bpm: 66, inst: 'harp', second: 'harp', up: 12 },
    ussr: { root: 57, chords: [0, 2, 3, 5, 7, 9, 10], lead: [0, 2, 3, 7, 10], prog: [[0, 3, 6, 0], [0, 6, 2, 3]], bpm: 70, inst: 'reed', second: 'lute', up: 12, drum: true },
    uk: { root: 65, chords: [0, 2, 4, 6, 7, 9, 11], lead: [0, 2, 4, 7, 11], prog: [[0, 1, 0, 4], [0, 5, 1, 2]], bpm: 56, inst: 'glass', second: 'bell', up: 12 },
    usa: { root: 55, chords: [0, 2, 4, 5, 7, 9, 11], lead: [0, 2, 4, 7, 9], prog: [[0, 5, 1, 3], [0, 3, 0, 2]], bpm: 64, inst: 'flute', second: 'marimba', up: 24 },
    germany: { root: 64, chords: [0, 2, 4, 5, 7, 9, 10], lead: [0, 2, 5, 7, 10], prog: [[0, 6, 3, 0], [0, 4, 6, 3]], bpm: 74, inst: 'lute', second: 'marimba', up: 12 },
  };
  const SPARE = [ // any kingdom without its own entry above gets one of these, always the same one
    { root: 60, chords: [0, 2, 3, 5, 7, 8, 10], lead: [0, 3, 5, 7, 10], prog: [[0, 5, 2, 6], [0, 3, 5, 0]], bpm: 60, inst: 'bell', second: 'harp', up: 12 },
    { root: 58, chords: [0, 2, 4, 5, 7, 9, 10], lead: [0, 2, 5, 7, 9], prog: [[0, 3, 1, 0], [0, 6, 0, 3]], bpm: 68, inst: 'marimba', second: 'flute', up: 24 },
    { root: 61, chords: [0, 1, 3, 5, 7, 8, 10], lead: [0, 3, 5, 7, 8], prog: [[0, 1, 0, 6], [0, 5, 1, 0]], bpm: 62, inst: 'harp', second: 'glass', up: 12, drum: true },
    { root: 63, chords: [0, 2, 3, 5, 7, 9, 10], lead: [0, 2, 5, 7, 10], prog: [[0, 2, 3, 6], [0, 3, 0, 1]], bpm: 58, inst: 'flute', second: 'bell', up: 12 },
  ];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function themeOf(k) { if (own(THEMES, k)) return THEMES[k]; let h = 0; for (const c of String(k)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return SPARE[h % SPARE.length]; }
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const seeded = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---- effects: [level, make]. g: graph, t: start time, v: small random pitch change. g.n(k): k semitones above the key of the music.
  const FX = {
    // interface
    tap: [.5, (g, t, v) => { g.tone(t, 610 * v, 700 * v, .05, .22, 'sine'); }],
    select: [.8, (g, t, v) => { g.tone(t, 430 * v, 450 * v, .07, .24, 'triangle'); g.tone(t + .055, 655 * v, 640 * v, .11, .2, 'triangle'); }],
    no: [.9, (g, t) => { g.tone(t, 158, 150, .09, .3, 'square', 520); g.tone(t + .12, 134, 122, .15, .3, 'square', 440); }],
    end: [.8, (g, t) => { g.inst('harp', t, g.n(2), .4, .2); g.inst('harp', t + .11, g.n(-5), .55, .2); }],
    turn: [.9, (g, t) => { g.inst('bell', t, g.n(7), .8, .16); g.inst('bell', t + .16, g.n(14), .8, .16); g.inst('bell', t + .34, g.n(12), 1.2, .2); }],
    // movement
    move: [.8, (g, t, v) => { for (const [d, k] of [[0, 1], [.085, .8]]) { g.noise(t + d, 'lowpass', 700 * v, 260, .06, .5 * k); g.tone(t + d, 150 * v, 92, .07, .26 * k, 'sine'); } }],
    sail: [.8, (g, t, v) => { g.noise(t, 'bandpass', 420 * v, 1500, .2, .5, 1.1, .08); g.noise(t + .15, 'bandpass', 1300 * v, 380, .28, .42, 1.1, .05); g.tone(t + .07, 300 * v, 560 * v, .08, .13, 'sine'); g.tone(t + .19, 250 * v, 430 * v, .09, .1, 'sine'); }],
    // fighting
    hit: [1, (g, t, v) => { g.noise(t, 'bandpass', 2100 * v, 700, .09, .8, .8); g.tone(t, 215 * v, 68, .16, .45, 'triangle'); g.tone(t, 1270 * v, 1240 * v, .1, .07, 'square', 3200); g.tone(t, 1935 * v, 1900 * v, .07, .05, 'sine'); }],
    shoot: [.9, (g, t, v) => { g.tone(t, 262 * v, 176 * v, .12, .28, 'sawtooth', 1700); g.noise(t + .02, 'bandpass', 3400 * v, 1200, .2, .42, 2.2, .04); }],
    cannon: [1, (g, t, v) => { g.noise(t, 'highpass', 1800, 1400, .03, .4); g.noise(t, 'lowpass', 1500 * v, 90, .62, 1, .5); g.tone(t, 128 * v, 34, .5, .7, 'sine'); }],
    shove: [1, (g, t, v) => { g.tone(t, 165 * v, 285 * v, .17, .26, 'sawtooth', 900, .03); g.tone(t + .16, 285 * v, 190 * v, .2, .22, 'sawtooth', 760, .01); g.tone(t + .13, 92, 38, .3, .65, 'sine'); g.noise(t + .13, 'lowpass', 520, 120, .22, .7); }],
    fall: [.9, (g, t, v) => { for (let i = 0; i < 3; i++) g.tone(t + i * .085, (345 - i * 75) * v, (290 - i * 72) * v, .12, .25, 'triangle'); g.noise(t + .26, 'lowpass', 850, 180, .24, .45, .6, .02); }],
    // cities and land
    harvest: [.9, (g, t, v) => { g.noise(t, 'bandpass', 3000 * v, 4400, .08, .34, .9, .02); g.noise(t + .1, 'bandpass', 2500 * v, 3900, .09, .3, .9, .02); g.inst('marimba', t + .12, g.n(9), .3, .24); g.inst('marimba', t + .21, g.n(14), .35, .24); }],
    gold: [.8, (g, t, v) => { [1510, 1735, 1420].forEach((f, i) => { g.tone(t + i * .06, f * v, f * v, .13 + i * .06, .13, 'triangle'); g.tone(t + i * .06, f * 2.63 * v, f * 2.63 * v, .07, .05, 'sine'); }); }],
    build: [.9, (g, t, v) => { [410, 395, 545].forEach((f, i) => { const at = t + [0, .13, .3][i]; g.noise(at, 'bandpass', 1500 * v, 900, .045, .62, 1.4); g.tone(at, f * v, f * .93 * v, .09, .24, 'triangle'); }); }],
    train: [.9, (g, t) => { for (let i = 0; i < 4; i++) g.noise(t + i * .05, 'bandpass', 1900, 1500, .05, .16 + i * .07, .7); g.inst('horn', t + .2, g.n(-5), .2, .2); g.inst('horn', t + .36, g.n(2), .32, .22); }],
    village: [1, (g, t) => { g.duck(t, .45, 1.1); g.drum(t, .35); [[0, 0], [.13, 4], [.26, 2], [.42, 9]].forEach(([d, k]) => g.inst('harp', t + d, g.n(k), .7, .22)); g.inst('pad', t + .1, g.n(-12), 1.1, .1); g.inst('pad', t + .1, g.n(-5), 1.1, .08); }],
    capture: [1, (g, t) => { g.duck(t, .35, 1.5); g.drum(t, .7); g.drum(t + .16, .45); g.drum(t + .48, .7); [[0, -5, .16], [.17, 2, .28], [.48, 0, .16], [.64, 5, .8]].forEach(([d, k, l]) => { g.inst('horn', t + d, g.n(k), l, .2); g.inst('horn', t + d, g.n(k - 12), l, .14); }); g.noise(t + .64, 'highpass', 5200, 3800, .6, .1); }],
    level: [.9, (g, t) => { g.duck(t, .5, .9); [[0, 0], [.09, 5], [.18, 2], [.31, 9]].forEach(([d, k]) => g.inst('marimba', t + d, g.n(k + 12), .45, .24)); g.inst('bell', t + .31, g.n(21), .7, .08); }],
    reward: [.9, (g, t) => { g.duck(t, .45, 1.2); [[0, 21], [.07, 16], [.14, 19], [.21, 14], [.34, 26]].forEach(([d, k], i) => g.inst('bell', t + d, g.n(k), i === 4 ? 1.1 : .5, i === 4 ? .16 : .12)); g.inst('harp', t + .34, g.n(2), .8, .16); }],
    research: [.9, (g, t) => { g.duck(t, .45, 1.2); [[0, 2], [.15, 4], [.3, 11], [.52, 9]].forEach(([d, k], i) => g.inst('glass', t + d, g.n(k + 5), i === 3 ? .9 : .4, .19)); g.noise(t + .5, 'bandpass', 5200, 7400, .5, .07, 2, .15); }],
    peace: [1, (g, t) => { g.duck(t, .4, 1.9); [[0, 7, .4], [.36, 9, .3], [.62, 4, .95]].forEach(([d, k, l]) => { g.inst('flute', t + d, g.n(k), l, .2); g.inst('flute', t + d, g.n(k - 5), l, .13); }); g.inst('pad', t, g.n(-12), 1.5, .1); }],
    // endings
    win: [1, (g, t) => { g.duck(t, .12, 4); [[0, 0], [.2, 5], [.4, 2], [.7, 9], [.9, 7], [1.1, 12], [1.5, 14]].forEach(([d, k]) => { g.inst('horn', t + d, g.n(k), d === 1.5 ? 1.5 : .26, .17); g.inst('harp', t + d, g.n(k + 12), .8, .15); }); for (const d of [0, .7, 1.1, 1.5]) g.drum(t + d, .5); [-12, -5, 4, 9].forEach((k) => g.inst('pad', t + 1.5, g.n(k), 1.8, .09)); [21, 26, 28, 33].forEach((k, i) => g.inst('bell', t + 1.7 + i * .12, g.n(k), .8, .07)); }],
    lose: [1, (g, t) => { g.duck(t, .12, 4); [[0, 7, .5], [.48, 3, .5], [.96, 5, .4], [1.36, -2, .5], [1.9, 0, 1.4]].forEach(([d, k, l]) => g.inst('reed', t + d, g.n(k - 5), l, .2)); [[0, -17], [.96, -14], [1.9, -17]].forEach(([d, k]) => { g.inst('pad', t + d, g.n(k), 1.4, .15); g.inst('pad', t + d, g.n(k + 7), 1.4, .1); }); g.drum(t + 1.9, .4); }],
  };
  const BIG = { win: 1, lose: 1, capture: 1, village: 1, turn: 1, peace: 1 }; // still allowed when many sounds overlap

  // ---- one complete sound graph on any context (live or offline)
  function graph(ctx, seed) {
    const g = { ctx }, rnd = seeded(seed), gain = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    // Everything ends in a soft limiter. The curve is flat past its ends, so output can never pass .92.
    const shaper = ctx.createWaveShaper(), N = 4097, curve = new Float32Array(N), DRIVE = 8;
    for (let i = 0; i < N; i++) { const x = (i / (N - 1) * 2 - 1) * DRIVE, a = Math.abs(x); curve[i] = Math.sign(x) * (a < .6 ? a : .6 + .32 * Math.tanh((a - .6) / .32)); }
    shaper.curve = curve; shaper.connect(ctx.destination);
    g.master = gain(1); g.master.connect(gain(1 / DRIVE, shaper));
    const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -12; squash.knee.value = 8; squash.ratio.value = 8; squash.attack.value = .002; squash.release.value = .16;
    squash.connect(gain(.66, g.master)); // cancels most of the compressor's built-in make-up gain
    g.fx = gain(loud(vol.effects), squash); g.duckBus = gain(1, g.master); g.mus = gain(loud(vol.music), g.duckBus);
    // one shared echo each for music and effects, instead of a costly reverb
    const echo = (to, time, back, wet) => { const inp = gain(wet), d = ctx.createDelay(1), f = ctx.createBiquadFilter(), fb = gain(back); d.delayTime.value = time; f.type = 'lowpass'; f.frequency.value = 1800; inp.connect(d); d.connect(f); f.connect(fb); fb.connect(d); f.connect(to); return inp; };
    const room = echo(g.mus, .37, .34, .3), hall = echo(g.fx, .13, .22, .16);
    // one second of noise, made once and reused
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;

    let out = null, wet = null; // where the voice being built goes
    const free = (src, last) => { src.onended = () => { try { last.disconnect(); } catch (e) { /* already gone */ } }; };
    function env(t, len, v, att) { const n = gain(0), a = Math.min(att || .004, len * .6); n.gain.setValueAtTime(0, t); n.gain.linearRampToValueAtTime(v, t + a); n.gain.exponentialRampToValueAtTime(v * .001, t + len); n.gain.linearRampToValueAtTime(0, t + len + .01); return n; }
    function hold(t, len, v, att, rel) { const n = gain(0), a = Math.min(att, len * .5); n.gain.setValueAtTime(0, t); n.gain.linearRampToValueAtTime(v, t + a); n.gain.setValueAtTime(v, t + Math.max(a, len - rel * .3)); n.gain.linearRampToValueAtTime(0, t + len + rel); return n; }
    const send = (n, echoed) => { n.connect(out); if (echoed && wet) n.connect(wet); };
    function osc(t, end, f, type, to) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(end); return o; }
    g.tone = (t, f, to, len, v, type, lp, att) => {
      const n = env(t, len, v, att); let head = n; if (lp) { head = ctx.createBiquadFilter(); head.type = 'lowpass'; head.frequency.value = lp; head.connect(n); }
      const o = osc(t, t + len + .02, f, type, head); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len); send(n); free(o, n);
    };
    g.noise = (t, type, f, to, len, v, q, att) => {
      const n = env(t, len, v, att || .002), b = ctx.createBiquadFilter(), s = ctx.createBufferSource(); b.type = type; b.Q.value = q || .7; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + len);
      s.buffer = nb; s.loop = true; s.connect(b); b.connect(n); send(n); s.start(t, rnd() * .9); s.stop(t + len + .02); free(s, n);
    };
    g.drum = (t, v) => { g.tone(t, 118, 52, .26, v, 'sine'); g.noise(t, 'lowpass', 420, 160, .06, v * .5); };
    // small instruments
    const parts = (t, f, len, v, list, att) => list.forEach(([r, a, l, type]) => { const n = env(t, len * l, v * a, att), o = osc(t, t + len * l + .02, f * r, type || 'sine', n); send(n, 1); free(o, n); });
    const sung = (t, f, len, v, type, lp, att, rel, vib) => {
      const n = hold(t, len, v, att, rel), b = ctx.createBiquadFilter(), end = t + len + rel + .02; b.type = 'lowpass'; b.frequency.value = lp; b.connect(n); const o = osc(t, end, f, type, b); send(n, 1); free(o, n);
      if (vib) { const d = gain(0); d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(f * vib, t + Math.min(.5, len)); d.connect(o.frequency); osc(t, end, 4.8, 'sine', d); }
    };
    const INST = {
      harp: (t, f, l, v) => parts(t, f, l, v, [[1, 1, 1, 'triangle'], [2, .28, .55]]),
      marimba: (t, f, l, v) => parts(t, f, l, v, [[1, 1, 1], [3.93, .3, .22]]),
      bell: (t, f, l, v) => parts(t, f, l, v, [[1, 1, 1], [2.74, .3, .5], [5.37, .1, .22]]),
      glass: (t, f, l, v) => parts(t, f, l, v, [[1, .6, 1], [1.004, .5, 1], [3, .09, .5]], .045),
      lute: (t, f, l, v) => { const n = env(t, l, v), b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.Q.value = 2; b.frequency.setValueAtTime(2600, t); b.frequency.exponentialRampToValueAtTime(420, t + l * .6); b.connect(n); const o = osc(t, t + l + .02, f, 'sawtooth', b); send(n, 1); free(o, n); },
      flute: (t, f, l, v) => sung(t, f, l, v, 'triangle', Math.min(2600, f * 2.4), .07, .16, .006),
      reed: (t, f, l, v) => sung(t, f, l, v, 'sawtooth', Math.min(1500, f * 2.6), .09, .2, .005),
      horn: (t, f, l, v) => sung(t, f, l, v, 'sawtooth', Math.min(2200, f * 3.6), .025, .12, .003),
      pad: (t, f, l, v) => sung(t, f, l, v, 'triangle', 700, l * .3, l * .35, 0),
    };
    g.inst = (k, t, f, len, v) => INST[k](t, f, len, v);

    // effects
    let shift = 0, ends = [], ducked = -1; const last = {};
    g.n = (k) => hz(62 + shift + k);
    g.duck = (t, to, len) => { if (t + len < ducked) return; ducked = t + len; const p = g.duckBus.gain; p.cancelScheduledValues(t); p.setTargetAtTime(to, t, .05); p.setTargetAtTime(1, t + len, .45); };
    g.play = (k, t) => {
      ends = ends.filter((e) => e > t); if (t - (own(last, k) ? last[k] : -9) < .045 || ends.length >= (BIG[k] ? MAX + 4 : MAX)) return false;
      last[k] = t; shift = (((g.tune ? g.tune.th.root : 62) - 62 + 126) % 12) - 6; // jingles follow the key of the music
      const [level, make] = FX[k]; out = gain(level, g.fx); wet = hall; ends.push(t + .35); make(g, t, .97 + rnd() * .06); return true;
    };

    // music: chords change every two bars; a freshly invented motif is repeated and varied, with regular rests
    g.theme = (th, t) => {
      if (g.tune) { const p = g.tune.bus.gain; p.cancelScheduledValues(t); p.setTargetAtTime(0, t, .25); }
      const bus = gain(0, g.mus); bus.gain.setValueAtTime(0, t); bus.gain.linearRampToValueAtTime(1, t + 1.5); bus.connect(room);
      g.tune = { th, bus, step: 0, next: t + .15, motif: null, prog: null, at: 2 };
    };
    const pick = (a) => a[(rnd() * a.length) | 0], deg = (sc, d) => sc[((d % sc.length) + sc.length) % sc.length] + 12 * Math.floor(d / sc.length);
    function invent(size, from) { const m = []; let d = from, at = pick([0, 0, 1, 2]); while (at < 13 && m.length < 6) { const l = pick([1, 2, 2, 3, 4]); m.push([at, d, l]); at += l; let j = pick([-2, -1, -1, 1, 1, 2, 3]); if (d + j < 0 || d + j > size + 2) j = -j; d += j; } return m; }
    function step() {
      const T = g.tune, th = T.th, eighth = 30 / th.bpm, i = T.step % 64, t = T.next, half = i % 16, block = i >> 4; out = T.bus; wet = null;
      if (i === 0) { T.prog = pick(th.prog); T.motif = invent(th.lead.length, T.at); T.quiet = T.step > 0 && rnd() < .25; }
      const c = T.prog[block], base = th.root - 12;
      if (half === 0) {
        [[c, .085], [c + 4, .06], [c + 9, .05]].forEach(([d, v]) => g.inst('pad', t, hz(base + deg(th.chords, d)), eighth * 14, v)); g.inst('harp', t, hz(base + deg(th.chords, c)), 1.8, .1);
        const m = T.motif; T.line = block === 2 || T.quiet ? [] : block === 1 ? m.map(([a, d, l], k) => [a, k > m.length - 3 ? d + 1 : d, l]) : block === 3 ? m.slice(0, 3).filter((x) => x[0] < 9).concat([[10, pick([0, 3]), 5]]) : m;
      }
      const note = T.line.find((m) => m[0] === half - 2);
      if (note) { const len = Math.max(.35, note[2] * eighth * .95), sung_ = /flute|reed/.test(th.inst); g.inst(th.inst, t + rnd() * .012, hz(base + th.up + deg(th.lead, note[1])), sung_ ? len : Math.max(1.1, len * 1.6), (.11 + rnd() * .03) * (th.inst === 'reed' ? .7 : 1)); T.at = Math.min(4, Math.max(1, note[1])); }
      else if (half % 2 === 0 && half > 0 && rnd() < (T.line.length ? .22 : .5)) g.inst(th.second, t, hz(th.root + deg(th.chords, c + pick([0, 2, 4, 7]))), th.second === 'flute' ? eighth * 1.8 : .9, .05 + rnd() * .02);
      if (th.drum && (half === 0 || half === 10)) g.tone(t, 96, 58, .22, half ? .07 : .11, 'sine');
      T.step++; T.next += eighth * (T.step % 2 ? 1.04 : .96);
    }
    g.fill = (until) => { if (!g.tune) return; if (g.tune.next < ctx.currentTime) g.tune.next = ctx.currentTime + .1; while (g.tune.next < until) step(); };
    return g;
  }

  // ---- live playback
  const wanted = () => unlocked && !dead && !muted && !(doc && doc.hidden) && (vol.music > 0 || vol.effects > 0);
  function pump() { if (!live || !wanted() || vol.music <= 0 || live.ctx.state !== 'running') return; try { live.fill(live.ctx.currentTime + 1.2); } catch (e) { clearInterval(timer); timer = 0; } }
  const rest = (c) => { if (c.state !== 'suspended') c.suspend().catch(() => {}); };
  function sync() { // make the audio context match what is wanted right now
    if (dead) return; const on = wanted();
    try {
      if (on && !live) { const C = root.AudioContext || root.webkitAudioContext; if (!C) { dead = true; return; } live = graph(new C({ latencyHint: 'interactive' }), (Math.random() * 2 ** 31) | 0); live.theme(themeOf(themeName), live.ctx.currentTime); live.ctx.onstatechange = pump; }
      if (!live) return; const c = live.ctx;
      if (on) { live.master.gain.cancelScheduledValues(0); live.master.gain.setTargetAtTime(1, c.currentTime, .012); if (c.state !== 'running') { asked = Date.now(); const p = c.resume(); if (p) p.then(() => { if (!wanted()) sync(); }, () => {}); } }
      else if (doc && doc.hidden) rest(c);
      else { live.master.gain.setTargetAtTime(0, c.currentTime, .012); setTimeout(() => { if (!wanted()) rest(c); }, 90); }
      const run = on && vol.music > 0; if (run && !timer) { timer = setInterval(pump, 400); pump(); } if (!run && timer) { clearInterval(timer); timer = 0; }
    } catch (e) { dead = !live; }
  }
  function touched(e) { if (e.isTrusted === false) return; const a = root.navigator && root.navigator.userActivation; if (a && !a.hasBeenActive) return; if (unlocked && (!live || live.ctx.state === 'running')) return; unlocked = true; sync(); }
  if (doc && root.addEventListener) {
    for (const k of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) root.addEventListener(k, touched, { capture: true, passive: true });
    doc.addEventListener('visibilitychange', sync);
  }

  S.play = (k) => {
    if (!own(FX, k) || !wanted() || vol.effects <= 0 || !live) return;
    try { const c = live.ctx; if (c.state !== 'running' && Date.now() - asked > 400) { sync(); return; } live.play(k, c.currentTime + .004); } catch (e) { /* a missed sound must never stop the game */ }
  };
  S.music = (k) => { k = k == null ? 'title' : String(k); if (k === themeName) return; themeName = k; if (live) try { live.theme(themeOf(k), live.ctx.currentTime); pump(); } catch (e) { /* keep the old theme */ } };
  Object.defineProperty(S, 'muted', { enumerable: true, get: () => muted, set: (v) => { v = !!v; if (v !== muted) { muted = v; sync(); } } });
  for (const [name, k, bus] of [['musicVolume', 'music', 'mus'], ['effectsVolume', 'effects', 'fx']]) Object.defineProperty(S, name, { enumerable: true, get: () => vol[k], set: (v) => { vol[k] = clamp(Number(v), vol[k]); saveVol(); try { if (live) live[bus].gain.setTargetAtTime(loud(vol[k]), live.ctx.currentTime, .02); } catch (e) { /* ignore */ } sync(); } });
  S.names = Object.keys(FX);
  S.themes = Object.keys(THEMES);
  // opts: { seconds, play: [[time, name], ...], music: 'red', seed }. Uses the current volumes, touches nothing live.
  S.render = (o) => { const rate = 44100, C = root.OfflineAudioContext || root.webkitOfflineAudioContext, c = new C(1, Math.ceil(rate * o.seconds), rate), g = graph(c, o.seed || 1); if (o.music) { g.theme(themeOf(o.music), 0); g.fill(o.seconds); } let made = 0; for (const [t, k] of o.play || []) if (g.play(k, t)) made++; S.render.made = made; return c.startRendering(); };
  S.state = () => ({ context: live ? live.ctx.state : 'none', time: live ? live.ctx.currentTime : 0, unlocked, music: themeName }); // for local testing
  root.Sound = S;
})(typeof self !== 'undefined' ? self : globalThis);
