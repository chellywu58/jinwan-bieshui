/* 連線。沒有遊戲伺服器：房主的瀏覽器跑規則，其他人直接連到房主（WebRTC，由 PeerJS 公用服務配對）。
   房主不見了，下一個人用同樣的狀態接手，房號不變。
   每換一次房主 epoch 加一，配對用的名字也跟著換，所以不用等舊名字過期。 */
const Net = (() => {
  const PRE = 'jinwan-bieshui-1-', SLOT = 8, ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ', sleep = ms => new Promise(r => setTimeout(r, ms));
  const pid = (code, e) => PRE + code + '-' + ((e % SLOT) + SLOT) % SLOT;
  const newPeer = id => { const o = { debug: 0, ...(window.PEER_OPT || {}) }; return id ? new Peer(id, o) : new Peer(o); };
  const opened = (p, ms) => new Promise(r => { const t = setTimeout(() => r('timeout'), ms); p.on('open', () => { clearTimeout(t); r(''); }); p.on('error', e => { clearTimeout(t); r(e.type || 'error'); }); });
  const newCode = () => Array.from({ length: 4 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
  const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const cut = c => { try { c.close(); } catch (e) {} }, kill = p => { try { p && p.destroy(); } catch (e) {} };

  /* 對方傳來的狀態：只留認得的人，名字當純文字 */
  function clean(s) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.players) || !['lobby', 'intro', 'play', 'result', 'end'].includes(s.phase)) return null;
    s.players = s.players.slice(0, Engine.MAX).filter(p => p && /^[\w-]{4,40}$/.test(p.id)).map(p => ({ ...p, name: Engine.cleanName(p.name) || '無名氏', face: Math.abs(p.face | 0) % 10, score: +p.score || 0, bot: !!p.bot, on: !!p.on }));
    if (s.g && !Engine.GAMES[s.g.id]) return null; return s;
  }

  /* on: state(st)、rt(資料)、fx(訊息)、status(文字代號) */
  function room(me, on) {
    let role = '', eng = null, st = null, off = 0, peer = null, up = null, code = '', epoch = 0, closed = false, seen = 0, rtts = [], busy = false, hid = 0, solo = false, aloneAt = 0;
    const conns = new Map(), rate = new Map();
    const now = () => Date.now() + off, send = (c, m) => { try { if (c && c.open) c.send(m); } catch (e) {} }, all = m => { for (const c of conns.keys()) send(c, m); };
    const status = s => { if (!closed) on.status(s); };
    const lead = () => !!st && (st.boss === me.id || (role !== 'guest' && !st.players.some(p => p.id === st.boss && p.on)));

    /* ---- 房主 ---- */
    function flush() { if (!eng) return; if (eng.take()) { st = eng.st; all({ k: 'st', s: st, h: Date.now() }); on.state(st); } const r = eng.takeRt(); if (r) { all({ k: 'rt', r }); on.rt(r); } }
    function fx(m) { const t = Date.now(), l = rate.get(m.by) || 0; if (t - l < 220) return; rate.set(m.by, t); all({ k: 'fx', m }); on.fx(m); }
    function hear(c, m) {
      const v = conns.get(c); if (!v || !m || typeof m !== 'object') return; v.at = Date.now();
      if (m.k === 'ping') return send(c, { k: 'pong', t: m.t, h: Date.now() });
      if (m.k === 'hi') { const e = eng.join({ id: m.id, name: m.name, face: m.face }); if (e) { send(c, { k: 'no', why: e }); return setTimeout(() => drop(c), 400); } for (const [d, w] of [...conns]) if (d !== c && w.id === m.id) { w.id = ''; drop(d); } v.id = m.id; send(c, { k: 'st', s: eng.st, h: Date.now() }); return flush(); }
      if (!v.id) return;
      if (m.k === 'act') { eng.act(v.id, m.v, Date.now()); flush(); }
      if (m.k === 'cmd' && v.id === eng.st.boss) cmd(m);
      if (m.k === 'fx') fx({ by: v.id, say: Number.isInteger(m.say) ? m.say : undefined, to: typeof m.to === 'string' ? m.to.slice(0, 40) : undefined });
      if (m.k === 'bye') { const id = v.id; v.id = ''; drop(c); eng.online(id, false, Date.now()); if (eng.st.phase === 'lobby') eng.remove(id); flush(); }
    }
    function cmd(m) {
      const t = Date.now(); if (m.c === 'start') eng.start(m.len, t); if (m.c === 'skip') eng.skip(t); if (m.c === 'bot') eng.addBot(); if (m.c === 'lobby') eng.lobby();
      if (m.c === 'kick' && m.id !== me.id) { for (const [c, v] of [...conns]) if (v.id === m.id) { send(c, { k: 'no', why: 'kick' }); v.id = ''; setTimeout(() => drop(c), 400); } eng.remove(m.id); } flush();
    }
    function drop(c) { const v = conns.get(c); if (!v) return; conns.delete(c); cut(c); if (v.id && eng) { eng.online(v.id, false, Date.now()); flush(); } }
    function accept(c) { if (conns.size > 14) return cut(c); c.on('open', () => conns.set(c, { id: '', at: Date.now() })); c.on('data', m => hear(c, m)); c.on('close', () => drop(c)); c.on('error', () => drop(c)); }
    function serve(p) {
      peer = p; role = 'host'; off = 0; up = null; aloneAt = Date.now(); p.on('connection', accept);
      p.on('disconnected', async () => { for (let k = 0; !closed && peer === p && p.disconnected && !p.destroyed; k++) { try { p.reconnect(); } catch (e) {} await sleep(Math.min(8000, 1200 + k * 1200)); } });
      p.on('error', e => { if (peer === p && e.type === 'unavailable-id') rename(p); });
    }
    /* 斷線太久，原本的名字還被佔著：換下一個名字繼續開 */
    async function rename(old) { if (closed || peer !== old) return; const p = newPeer(pid(code, epoch + 1)); if (await opened(p, 9000) || closed || peer !== old) return kill(p); epoch++; eng.st.epoch = epoch; for (const c of [...conns.keys()]) drop(c); kill(old); serve(p); flush(); }

    /* ---- 客人 ---- */
    /* 同時敲幾個可能的房間名字，回傳最新的那一間 */
    async function dial(list, ms) {
      let p = peer && role !== 'host' && !peer.destroyed && !peer.disconnected ? peer : null;
      if (!p) { if (role !== 'host') kill(peer); p = newPeer(); const e = await opened(p, 9000); if (e || closed) { kill(p); return { why: closed ? 'closed' : 'service' }; } if (role !== 'host') peer = p; }
      const got = [], cs = []; let gone = 0, no = '', miss;
      await new Promise(done => {
        const t = setTimeout(done, ms), f = miss = e => { if (e.type === 'peer-unavailable' && list.some(n => String(e.message).includes(pid(code, n))) && ++gone >= list.length) { clearTimeout(t); done(); } }; p.on('error', f);
        for (const n of list) { const c = p.connect(pid(code, n), { reliable: true, serialization: 'json' }); if (!c) continue; cs.push(c);
          c.on('open', () => send(c, { k: 'hi', id: me.id, name: me.name, face: me.face }));
          c.once('data', m => { if (m && m.k === 'no') { no = m.why; clearTimeout(t); return done(); } const s = m && m.k === 'st' && clean(m.s); if (!s) return; got.push({ c, s, h: m.h }); clearTimeout(t); setTimeout(done, list.length > 1 ? 700 : 0); }); }
      });
      p.off('error', miss); got.sort((a, b) => b.s.epoch - a.s.epoch); for (const c of cs) if (c !== got[0]?.c) cut(c);
      return got[0] ? { ...got[0], p } : { why: no || (gone >= list.length ? 'gone' : 'blocked'), p };
    }
    function follow({ c, s, h, p }) {
      if (role === 'host') { for (const k of conns.keys()) cut(k); conns.clear(); if (peer !== p) kill(peer); eng = null; } peer = p;
      role = 'guest'; up = c; epoch = s.epoch; seen = Date.now(); rtts = []; off = h - Date.now(); st = s;
      const bye = () => { if (up === c) lost(); }; c.on('data', m => { if (up === c) listen(m); }); c.on('close', bye); c.on('error', bye); ping(); status('ok'); on.state(st);
    }
    function listen(m) {
      if (!m || typeof m !== 'object') return; seen = Date.now();
      if (m.k === 'st') { const s = clean(m.s); if (s) { st = s; epoch = s.epoch; on.state(st); } }
      if (m.k === 'rt') on.rt(m.r); if (m.k === 'fx' && m.m) on.fx(m.m);
      if (m.k === 'pong') { const t = Date.now(), r = t - m.t; rtts.push([r, m.h + r / 2 - t]); if (rtts.length > 10) rtts.shift(); off = rtts.reduce((a, b) => b[0] < a[0] ? b : a)[1]; }
      if (m.k === 'gone') lost();
      if (m.k === 'no') { close(); on.status(m.why); }
    }
    const ping = () => send(up, { k: 'ping', t: Date.now() });
    async function lost() {
      if (closed || busy || role !== 'guest') return; busy = true; role = 'lost'; const c = up; up = null; if (c) cut(c); const t0 = Date.now(); let told = false;
      const line = st.players.filter(p => !p.bot && p.on && p.id !== st.host).map(p => p.id), turn = Math.max(0, line.indexOf(me.id));
      while (!closed && role === 'lost') {
        if (!told && Date.now() - t0 > 900) { told = true; status('lost'); }
        const r = await dial([epoch, epoch + 1, epoch + 2], 3200); if (closed) break; if (r.c) { busy = false; return follow(r); } if (r.why === 'full' || r.why === 'kick') { close(); return on.status(r.why); }
        if (r.why === 'service') { status('lost'); await sleep(1500); continue; }
        if (Date.now() - t0 > turn * 3000) { const p = newPeer(pid(code, epoch + 1)), e = await opened(p, 8000); if (closed) { kill(p); break; } if (!e) { kill(peer); epoch++; eng = Engine.create({ state: st }); eng.adopt(me.id, epoch, Date.now()); serve(p); busy = false; status('host'); return flush(); } kill(p); }
        await sleep(500);
      }
      busy = false;
    }
    /* 房主回到畫面，或一直沒有人連著：看看是不是已經有人接手 */
    async function yieldCheck() { if (closed || busy || role !== 'host') return; busy = true; const l = [epoch + 1, epoch + 2]; if (epoch && !conns.size) l.push(epoch - 1); const r = await dial(l, 3000); busy = false; if (closed) return; if (r.c && role === 'host') return follow(r); if (r.p && r.p !== peer) kill(r.p); if (role === 'host' && peer.destroyed) rename(peer); }

    /* ---- 時鐘 ---- */
    const tick = setInterval(() => { if (role === 'host' || solo) { eng.tick(Date.now()); flush(); } }, 80);
    const beat = setInterval(() => {
      const t = Date.now(); if (role === 'guest') { if (t - seen > 6500) return lost(); ping(); }
      if (role === 'host') { for (const [c, v] of [...conns]) if (t - v.at > 7500) drop(c); if (conns.size || !eng.st.players.some(p => !p.bot && p.id !== me.id)) aloneAt = t; else if (t - aloneAt > 7000) { aloneAt = t; yieldCheck(); } }
    }, 1500);
    const wake = () => { if (closed) return; if (document.hidden) { hid = Date.now(); return; } const gone = hid ? Date.now() - hid : 0; hid = 0; if (role === 'guest') { ping(); const s = seen; setTimeout(() => { if (role === 'guest' && seen === s) lost(); }, 2200); } if (role === 'host' && gone > 2500) { yieldCheck(); if (peer && !peer.disconnected && gone > 15000) try { peer.disconnect(); } catch (e) {} } };
    const hide = () => { if (role === 'host') all({ k: 'gone' }); kill(peer); };
    document.addEventListener('visibilitychange', wake); addEventListener('pageshow', wake); addEventListener('online', wake); addEventListener('pagehide', hide);
    function close() { if (closed) return; if (role === 'guest') send(up, { k: 'bye' }); closed = true; clearInterval(tick); clearInterval(beat); document.removeEventListener('visibilitychange', wake); removeEventListener('pageshow', wake); removeEventListener('online', wake); removeEventListener('pagehide', hide); const p = peer; setTimeout(() => kill(p), 250); }

    return {
      now, close, lead, get st() { return st; }, get code() { return code; }, get role() { return role; }, get solo() { return solo; },
      alone(bots = 3) { solo = true; role = 'solo'; eng = Engine.create(); eng.join(me); eng.st.boss = eng.st.host = me.id; for (let i = 0; i < bots; i++) eng.addBot(); flush(); },
      async create() { for (let k = 0; k < 5 && !closed; k++) { code = newCode(); const p = newPeer(pid(code, 0)), e = await opened(p, 10000); if (closed) return kill(p); if (!e) { eng = Engine.create(); eng.join(me); Object.assign(eng.st, { code, boss: me.id, host: me.id }); serve(p); flush(); return ''; } kill(p); if (e !== 'unavailable-id') return 'service'; } return 'service'; },
      /* 房主可能正切到別的 App 傳連結，所以找不到就繼續等 */
      async join(c, tell) { code = cleanCode(c); for (let k = 0; !closed && k < 40; k++) { const r = await dial([0, 1, 2, 3, 4, 5, 6, 7], k ? 6000 : 8000); if (closed) return 'closed'; if (r.c) { follow(r); return ''; } if (r.why === 'full' || r.why === 'kick') return r.why; tell(r.why, k); await sleep(1500); } return 'gone'; },
      act(v) { if (eng && role !== 'guest') { eng.act(me.id, v, Date.now()); flush(); } else send(up, { k: 'act', v }); },
      cmd(c, x = {}) { if (!lead()) return; if (eng && role !== 'guest') cmd({ c, ...x }); else send(up, { k: 'cmd', c, ...x }); },
      fx(m) { if (eng && role !== 'guest') fx({ by: me.id, ...m }); else send(up, { k: 'fx', ...m }); },
      profile() { if (eng && role !== 'guest') { eng.join(me); flush(); } else send(up, { k: 'hi', id: me.id, name: me.name, face: me.face }); },
    };
  }
  return { room, cleanCode };
})();
