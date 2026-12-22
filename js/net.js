/* Links two browsers directly (WebRTC). A public PeerJS broker only introduces them: it passes on the connection details, never the game.
   Net.open({ code, host, token, gid, status, message }) returns { send(object), close() }.
   status: ready (code works), linked, lost, missing (nobody has that code), full, taken (code in use), offline (no internet or blocked). */
(function (root) {
  'use strict';
  const BROKER = 'wss://0.peerjs.com/peerjs', NAME = 'tinyfrontiers1-', ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
  const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', PIECE = 12000, LIMIT = 4e6;
  const pick = (n, set) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => set[x % set.length]).join('');
  // the broker only passes on messages in the PeerJS layout
  const wrap = (type, sdp, gid, more) => ({ sdp: { type, sdp }, type: 'data', connectionId: 'dc_' + gid.slice(0, 12), label: 'game', serialization: 'json', reliable: true, metadata: { gid, ...more } });
  const unwrap = (m) => m && m.sdp && typeof m.sdp.sdp === 'string' && m.metadata && typeof m.metadata.gid === 'string' ? { sdp: m.sdp.sdp, gid: m.metadata.gid, full: m.metadata.full === true } : null;
  const Net = { works: () => !!(root.RTCPeerConnection && root.WebSocket), code: () => pick(5, LETTERS), secret: () => pick(20, 'abcdefghijklmnopqrstuvwxyz0123456789'), tidy: (t) => String(t).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) };
  Net.open = ({ code, host, token, gid, status, message }) => {
    const id = NAME + (host ? code : 'g-' + gid), target = NAME + code; let ws = null, pc = null, ch = null, other = '', shut = false, heard = 0, parts = '', timer = 0, tries = 0, opened = false;
    const tell = (x) => { if (!shut) status(x); }, post = (type, dst, payload) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type, dst, payload })); };
    function drop(quiet) { const had = ch && ch.live; const p = pc; pc = ch = null; parts = ''; if (p) p.close(); if (had && !quiet) tell('lost'); if (had && !host && !shut) again(600); }
    function again(ms) { clearTimeout(timer); if (!shut) timer = setTimeout(call, ms); }
    // connection details are sent in one piece, once the browser has gathered them
    const gathered = (p) => new Promise((ok) => { if (p.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 2500); p.addEventListener('icegatheringstatechange', () => { if (p.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });
    function make() { drop(true); const p = pc = new RTCPeerConnection({ iceServers: ICE }); p.onconnectionstatechange = () => { if (p === pc && (p.connectionState === 'failed' || p.connectionState === 'closed')) { drop(); if (!host) again(1500); } }; return p; }
    function use(c) {
      ch = c; c.live = false;
      c.onopen = () => { if (c !== ch) return; c.live = true; heard = Date.now(); tries = 0; clearTimeout(timer); tell('linked'); };
      c.onclose = () => { if (c === ch) drop(); };
      c.onmessage = (e) => { if (c !== ch || typeof e.data !== 'string') return; heard = Date.now(); if (e.data === '.') return; parts += e.data.slice(1); if (parts.length > LIMIT) return drop(); if (e.data[0] === '+') return; const text = parts; parts = ''; let m; try { m = JSON.parse(text); } catch (x) { return; } if (m && typeof m === 'object' && !shut) message(m); };
    }
    async function call() { // the guest asks the host to connect
      if (shut || host || (ch && ch.live)) return; if (!ws || ws.readyState > 1) return broker(); if (ws.readyState !== 1 || !opened) return;
      const p = make(); use(p.createDataChannel('game'));
      try { await p.setLocalDescription(await p.createOffer()); await gathered(p); } catch (e) { return; }
      if (p !== pc) return; post('OFFER', target, wrap('offer', p.localDescription.sdp, gid)); again(tries++ < 1 ? 9000 : 12000); if (tries > 1) tell('missing');
    }
    async function answer(from, x) {
      if (!x) return; if (other && x.gid !== other) return post('ANSWER', from, wrap('answer', 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n', x.gid, { full: true }));
      other = x.gid; const p = make(); p.ondatachannel = (e) => { if (p === pc) use(e.channel); };
      try { await p.setRemoteDescription({ type: 'offer', sdp: x.sdp }); await p.setLocalDescription(await p.createAnswer()); await gathered(p); } catch (e) { return; }
      if (p === pc) post('ANSWER', from, wrap('answer', p.localDescription.sdp, x.gid));
    }
    function broker() {
      if (shut) return; opened = false; let w; try { w = ws = new WebSocket(`${BROKER}?key=peerjs&id=${id}&token=${token}&version=1.5.4`); } catch (e) { return tell('offline'); }
      w.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (w !== ws || shut) return;
        if (m.type === 'OPEN') { opened = true; tell('ready'); if (!host) call(); }
        if (m.type === 'ID-TAKEN') { w.taken = true; tell('taken'); }
        if (m.type === 'OFFER' && host) answer(m.src, unwrap(m.payload));
        const x = m.type === 'ANSWER' && !host && m.src === target && pc ? unwrap(m.payload) : null;
        if (x) { if (x.full) { tell('full'); return api.close(); } if (pc.signalingState === 'have-local-offer') pc.setRemoteDescription({ type: 'answer', sdp: x.sdp }).catch(() => {}); }
        if (m.type === 'EXPIRE' && !host && !(ch && ch.live)) { tell('missing'); again(4000); } };
      w.onclose = () => { if (w !== ws || shut) return; if (!opened && !w.taken) tell('offline'); setTimeout(() => { if (w === ws) broker(); }, 3000); };
    }
    const beat = setInterval(() => { post('HEARTBEAT'); if (!ch || !ch.live) return; if (Date.now() - heard > 14000) return drop(); try { ch.send('.'); } catch (e) { drop(); } }, 4000);
    const api = {
      send(m) { if (!ch || !ch.live) return false; const t = JSON.stringify(m); try { for (let i = 0; i < t.length; i += PIECE) ch.send((i + PIECE < t.length ? '+' : '=') + t.slice(i, i + PIECE)); return true; } catch (e) { drop(); return false; } },
      close() { shut = true; clearInterval(beat); clearTimeout(timer); const p = pc, w = ws; pc = ch = ws = null; setTimeout(() => { if (p) p.close(); }, 300); if (w) w.close(); },
      cut() { drop(); }, // for tests: lose the connection
      forget() { other = ''; },
    };
    broker(); return api;
  };
  root.Net = Net;
})(self);
