/* 畫面：收到狀態就畫出來。規則在 engine.js，連線在 net.js */
{
const $ = s => document.querySelector(s), esc = kit.esc, app = $('#app'), kidsBox = $('#kids'), props = $('#props'), pane = $('#pane'), stage = $('#stage');
const ONLINE = typeof Peer !== 'undefined', calm = matchMedia('(prefers-reduced-motion:reduce)').matches, I = Art.icon, G = Engine.GAMES;
const SAYS = ['哈哈哈', '不要砸我', '是你吧', '晚安'];
const store = (o, k, v) => { try { if (v === undefined) return o()[k]; if (v === null) o().removeItem(k); else o()[k] = v; } catch (e) {} }, L = () => localStorage, T = () => sessionStorage;
const buzz = n => { try { navigator.vibrate && navigator.vibrate(n); } catch (e) {} };

/* 同一個瀏覽器重開可以接回原本的位子；同時開兩個分頁就當兩個人 */
const newId = () => 'u' + Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join('');
let myId = store(T, 'bs.id'); if (!myId) { const old = store(L, 'bs.id'); myId = old && Date.now() - (+store(L, 'bs.alive') || 0) > 5000 ? old : newId(); store(T, 'bs.id', myId); }
const alive = () => { store(L, 'bs.id', myId); store(L, 'bs.alive', String(Date.now())); }; alive(); setInterval(alive, 2000); addEventListener('pagehide', () => store(L, 'bs.alive', '0'));
const me = { id: myId, name: store(L, 'bs.name') || '', face: Math.min(9, Math.max(0, parseInt(store(L, 'bs.face') ?? Math.floor(Math.random() * 10)) || 0)) };

let room = null, st = null, view = 'home', paneKey = '', stepKey = '', mode = null, invite = Net.cleanCode(location.hash.slice(1)), lastPhase = '', total = 1, W = 1, H = 1, busy = false;
if (invite.length !== 4) invite = '';
const now = () => room ? room.now() : Date.now(), P = id => st.players.find(p => p.id === id), nameOf = id => P(id)?.name || '有人', mine = id => id === me.id;

/* ---------- 人物 ---------- */
const kids = new Map();
function kidEl(p) {
  let k = kids.get(p.id); if (k && k.face !== p.face) { k.el.remove(); kids.delete(p.id); k = null; }
  if (!k) { const el = document.createElement('button'); el.type = 'button'; el.className = 'kid now'; el.dataset.id = p.id; el.style.setProperty('--d', (-Math.random() * 3).toFixed(2) + 's'); el.innerHTML = `<span class="fig">${Art.kid(p.face)}</span><span class="tag"><b></b></span>`; kidsBox.append(el); k = { el, face: p.face, x: 0, y: 0, s: 80, cls: '', hp: null, hpShown: -1, sum: '' }; kids.set(p.id, k); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('now'))); }
  const b = k.el.querySelector('.tag b'); if (b.textContent !== p.name) b.textContent = p.name; k.el.classList.toggle('me', mine(p.id)); k.el.classList.toggle('off', !p.on && !p.bot); return k;
}
function cast(list) { const ids = new Set(list.map(p => p.id)); for (const [id, k] of kids) if (!ids.has(id)) { k.el.remove(); kids.delete(id); } list.forEach(kidEl); }
const setPose = (id, pose) => { const k = kids.get(id); if (!k) return; for (const c of ['load', 'hide', 'zz', 'joy', 'walk']) k.el.classList.toggle(c, pose === c); };
const flash = (id, c, ms) => { const k = kids.get(id); if (!k) return; k.el.classList.remove(c); void k.el.offsetWidth; k.el.classList.add(c); setTimeout(() => k.el.classList.remove(c), ms); };
function setTag(id, icon) { const t = kids.get(id)?.el.querySelector('.tag'); if (!t) return; const has = t.querySelector('svg'); if (!!has !== !!icon) { if (has) has.remove(); else t.insertAdjacentHTML('afterbegin', icon); } }
function setHp(id, hp, max) { const k = kids.get(id); if (!k) return; let h = k.el.querySelector('.hp'); if (hp === null) { h?.remove(); k.hp = null; return; } if (!h || h.children.length !== max) { h?.remove(); k.el.insertAdjacentHTML('beforeend', `<span class="hp">${Art.heart.repeat(max)}</span>`); h = k.el.querySelector('.hp'); } [...h.children].forEach((s, i) => s.classList.toggle('no', i >= hp)); h.setAttribute('role', 'img'); h.setAttribute('aria-label', `剩 ${hp} 顆心`); k.hp = hp; }
function setSum(id, html) { const k = kids.get(id); if (!k || k.sum === html) return; k.sum = html; k.el.querySelector('.sum')?.remove(); if (html) k.el.insertAdjacentHTML('beforeend', `<span class="sum">${html}</span>`); }
function deco(id, c, html) { const k = kids.get(id); if (!k) return; const e = k.el.querySelector('.' + c); if (!html) return e?.remove(); if (!e) k.el.insertAdjacentHTML('beforeend', `<span class="${c}">${html}</span>`); }
function say(id, text, ms = 2200) { const k = kids.get(id); if (!k) return; k.el.querySelector('.bub')?.remove(); const b = document.createElement('span'); b.className = 'bub'; b.textContent = text; k.el.append(b); const z = k.el.style.zIndex; setTimeout(() => b.remove(), ms); const r = b.getBoundingClientRect(), w = stage.getBoundingClientRect(); const d = r.left < w.left + 6 ? w.left + 6 - r.left : r.right > w.right - 6 ? w.right - 6 - r.right : 0; if (d) b.style.marginLeft = d + 'px'; }
function place(id, x, y, s, slot) { const k = kids.get(id); if (!k) return; k.x = x; k.y = y; k.s = s; const e = k.el.style; e.setProperty('--s', s + 'px'); e.setProperty('--x', (x - s / 2).toFixed(1)); e.setProperty('--y', (y - s * 1.09).toFixed(1)); if (slot) e.setProperty('--slot', slot); e.zIndex = Math.round(y / 2) + 10; }

/* 坐在床上：人數決定幾排 */
const ROWS = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [3, 4], 8: [4, 4], 9: [3, 3, 3], 10: [3, 4, 3] };
function sit(ids, box = {}) {
  const { x = 0, y = .3, h = .7, below = 24, cap = 150, head = 1.06, flat = false, one = false } = box, w = Math.min(box.w || W, 980), ox = x + ((box.w || W) - w) / 2, n = ids.length; if (!n) return;
  const wide = w > 620, rows = one || wide && flat ? [n] : wide || flat ? n <= 5 ? [n] : [Math.floor(n / 2), Math.ceil(n / 2)] : ROWS[n], top = y * H, rh = h * H / rows.length, cols = Math.max(...rows), s = Math.max(38, Math.min(cap, w / cols * .96, (rh - below) / head)); let i = 0;
  rows.forEach((c, r) => { const slot = w / Math.max(c, cols - .5); for (let q = 0; q < c; q++) place(ids[i++], ox + w / 2 + (q - (c - 1) / 2) * slot, top + rh * (r + 1) - below, s, Math.floor(slot - 6)); });
}
const line = (ids, y, s0 = 74, x0 = 0, w = W) => { const n = ids.length, two = w / n < 56 && n > 5, per = two ? Math.ceil(n / 2) : n, slot = Math.min(130, w / per), s = Math.min(s0, slot * .98); ids.forEach((id, i) => { const r = two ? Math.floor(i / per) : 0, c = r ? n - per : per; place(id, x0 + w / 2 + (i % per - (c - 1) / 2) * slot, y - (two ? (1 - r) * (s * 1.06 + 20) : 0), s, slot - 2); }); };

/* ---------- 羽毛 ---------- */
const cv = $('#fx'), cx = cv.getContext('2d'); let bits = [], dpr = 1;
function feathers(x, y, n = 14, power = 1, cols = ['#fff', '#fff7e8', '#ffe0c0']) { if (calm) n = Math.ceil(n / 3); for (let i = 0; i < n && bits.length < 260; i++) { const a = Math.random() * 6.28, v = (60 + Math.random() * 190) * power; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70 * power, r: Math.random() * 6.28, w: (Math.random() - .5) * 7, l: 1, d: .5 + Math.random() * .5, s: 5 + Math.random() * 8, c: cols[i % cols.length] }); } }
function drawBits(dt) { if (!bits.length) { if (cv.dirty) { cx.clearRect(0, 0, W, H); cv.dirty = false; } return; } cv.dirty = true; cx.clearRect(0, 0, W, H); for (const b of bits) { b.vx *= 1 - 2.4 * dt; b.vy = b.vy * (1 - 2.4 * dt) + 120 * dt; b.x += (b.vx + Math.sin(b.r * 2) * 26) * dt; b.y += b.vy * dt; b.r += b.w * dt; b.l -= dt * b.d; if (b.l <= 0) continue; cx.save(); cx.globalAlpha = Math.min(1, b.l * 2); cx.translate(b.x, b.y); cx.rotate(b.r); cx.fillStyle = b.c; cx.beginPath(); cx.ellipse(0, 0, b.s, b.s * .36, 0, 0, 7); cx.fill(); cx.restore(); } bits = bits.filter(b => b.l > 0); }
const shake = n => { if (!calm) stage.animate([{ translate: '0' }, { translate: `${n}px ${-n / 2}px` }, { translate: `${-n}px ${n / 2}px` }, { translate: `${n / 2}px 0` }, { translate: '0' }], { duration: 260 }); };
const mid = id => { const k = kids.get(id); return k ? [k.x, k.y - k.s * .55] : [W / 2, H / 2]; };
/* 丟枕頭。r：hit 打中、block 被擋、pierce 打穿、clash 相撞、swept 被撞飛 */
function toss(from, to, { big = false, r = 'hit', done } = {}) {
  const [x0, y0] = mid(from), [x1, y1] = mid(to), k = kids.get(from), e = document.createElement('span'), w = (k?.s || 80) * (big ? .95 : .62); e.className = 'fly'; e.style.setProperty('--w', w + 'px'); e.innerHTML = Art.pillow(big); props.append(e); flash(from, 'toss', 380); Sound.play('whoosh');
  const half = r === 'clash' || r === 'swept', ex = half ? (x0 + x1) / 2 : x1, ey = half ? (y0 + y1) / 2 : y1, up = Math.min(130, 40 + Math.hypot(x1 - x0, y1 - y0) * .28) * (half ? .6 : 1), F = [], N = 10; for (let i = 0; i <= N; i++) { const t = i / N; F.push({ transform: `translate(${x0 + (ex - x0) * t}px,${y0 + (ey - y0) * t - Math.sin(t * 3.14) * up}px) rotate(${t * (big ? 340 : 520) * (x1 < x0 ? -1 : 1)}deg)` }); }
  e.animate(F, { duration: half ? 260 : 400, easing: 'linear' }).onfinish = () => {
    if (r === 'hit' || r === 'pierce') { feathers(ex, ey, big ? 34 : 16, big ? 1.5 : 1); Sound.play(big ? 'big' : 'hit'); flash(to, 'ouch', 480); if (big) shake(7); e.remove(); }
    else { const s = Math.random() < .5 ? -1 : 1; if (r === 'clash') { feathers(ex, ey, 9); Sound.play('clash'); } else if (r === 'swept') Sound.play('clash'); else { Sound.play('block'); flash(to, 'hit2', 300); } e.animate([{ transform: `translate(${ex}px,${ey}px) rotate(0)` }, { transform: `translate(${ex + s * 60}px,${ey - 70}px) rotate(${s * 200}deg)`, offset: .45 }, { transform: `translate(${ex + s * 100}px,${ey + 60}px) rotate(${s * 420}deg)`, opacity: 0 }], { duration: 520, easing: 'ease-out' }).onfinish = () => e.remove(); }
    done?.();
  };
}
function big(t) { const b = $('#big'); b.textContent = t; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }

/* ---------- 操作區 ---------- */
function setPane(key, html) { if (key === paneKey) return false; const f = document.activeElement?.id; paneKey = key; pane.innerHTML = html; if (f && f !== 'nm') document.getElementById(f)?.focus({ preventScroll: true }); measure(); return true; }
const btn = (act, text, cls = '', x = '') => `<button type="button" class="k-btn ${cls}" data-act="${act}" ${x}>${text}</button>`;
const says = () => room.solo ? '' : `<div class="says">${SAYS.map((s, i) => `<button type="button" class="pill" data-say="${i}">${s}</button>`).join('')}</div>`;
const timeBar = '<div id="time"><i></i></div>';
function scene(s) { if (app.dataset.scene !== s) app.dataset.scene = s; }
function clearProps() { props.replaceChildren(); }

/* 首頁 */
let demo = 0; const DEMO = [0, 5, 8, 2, 3, 6].map((f, i) => ({ id: 'demo-' + i, name: '', face: f, on: true, bot: true, score: 0 }));
function home() {
  view = 'home'; app.classList.add('home'); st = null; mode = null; stepKey = ''; lastPhase = ''; scene('bed'); clearProps(); $('#logo').hidden = false; $('#title').textContent = ''; $('#back').style.visibility = 'hidden'; $('#win').style.setProperty('--prog', 0); app.style.setProperty('--bedtop', '37%'); $('#net').hidden = true; Sound.mood('home');
  kids.forEach(k => k.el.remove()); kids.clear(); cast(DEMO); kids.forEach((k, id) => { k.el.querySelector('.tag').hidden = true; k.el.tabIndex = -1; });
  const go = invite ? btn('join', `進房間 ${invite}`, 'main') + btn('decline', '不進去，自己開一間') : ONLINE ? btn('create', '開房間，找朋友', 'main') + `<div class="row">${btn('code', '輸入房號')}${btn('solo', '先跟電腦玩')}</div>` : btn('solo', '跟電腦玩', 'main') + '<p class="dim">這裡是試玩版，和朋友連線要用網站版</p>';
  setPane('home' + invite, `<input id="nm" maxlength="12" autocomplete="off" enterkeyhint="done" placeholder="你叫什麼名字" aria-label="你的名字" value="${esc(me.name)}"><div class="faces" role="radiogroup" aria-label="選角色">${Art.KIDS.map((k, i) => `<button type="button" role="radio" aria-checked="${i === me.face}" tabindex="${i === me.face ? 0 : -1}" data-face="${i}" aria-label="${k[0]}">${Art.kid(i)}</button>`).join('')}</div>${go}`);
  resize(); face(me.face, false);
}
function face(i, tell = true) { me.face = i; store(L, 'bs.face', String(i)); const f = pane.querySelectorAll('.faces button'); f.forEach((b, j) => { b.setAttribute('aria-checked', j === i); b.tabIndex = j === i ? 0 : -1; }); const b = f[i], box = b?.parentNode; if (box) box.scrollTo({ left: b.offsetLeft - box.clientWidth / 2 + 31, behavior: tell && !calm ? 'smooth' : 'auto' }); if (tell) Sound.play('pop'); }
const takeName = () => { const i = $('#nm'); if (i) { me.name = Engine.cleanName(i.value); store(L, 'bs.name', me.name); } if (!me.name) me.name = Art.KIDS[me.face][0]; };

/* 進房間 */
function open() { room?.close(); clearProps(); const r = Net.room(me, { state: s => { if (room === r) { st = s; draw(); } }, rt: d => { if (room === r) mode?.rt?.(d); }, fx: m => { if (room === r) onFx(m); }, status: s => { if (room === r) onStatus(s); } }); room = r; view = 'game'; app.classList.remove('home'); app.style.setProperty('--bedtop', '16%'); $('#logo').hidden = true; $('#back').style.visibility = ''; return r; }
function solo() { takeName(); open().alone(3); }
async function create() { takeName(); const r = open(); view = 'wait'; cast([{ ...me, on: true }]); resize(); setPane('wait', '<div class="min"><h2>正在鋪床</h2><p class="dim">連上配對服務，大約幾秒</p></div>'); const e = await r.create(); if (room !== r) return; if (e) { leave(); return kit.toast('現在連不上配對服務。檢查網路後再試，或先跟電腦玩', null, app); } view = 'game'; keep(r.code); draw(); }
async function join(code) {
  takeName(); const r = open(); view = 'wait'; cast([{ ...me, on: true }]); resize(); const say = (h, p) => { setPane('join' + h, `<div class="min"><h2>${h}</h2><p class="dim">${p}</p>${btn('cancel', '取消')}</div>`); }; say(`正在找房間 ${code}`, '第一次連線可能要十秒左右');
  const e = await r.join(code, why => { if (room === r) why === 'gone' ? say(`等開房間的人回來`, `房間 ${code} 現在沒有回應。對方可能正在傳連結，請他把遊戲開在畫面上`) : why === 'service' ? say('網路不太順', '連不上配對服務，正在重試') : say('找到了，還在連', '兩邊的網路接不起來。換成 Wi-Fi 或行動網路通常會好'); });
  if (room !== r) return; if (e && e !== 'closed') { leave(); return kit.toast({ full: '這間已經滿十個人，或遊戲已經開始而且沒空位', kick: '你已經離開這個房間' }[e] || '找不到這個房間，確認一下房號', null, app); } if (!e) { view = 'game'; keep(code); draw(); }
}
function keep(code) { store(T, 'bs.in', code); history.replaceState(null, '', '#' + code); awake(); }
function leave() { room?.close(); room = null; invite = ''; store(T, 'bs.in', null); history.replaceState(null, '', location.pathname + location.search); home(); }
function onStatus(s) { const n = $('#net'); if (s === 'lost') { n.textContent = '斷線了，正在接回來'; n.hidden = false; } else if (s === 'ok') n.hidden = true; else if (s === 'host') { n.hidden = true; kit.toast('開房間的人不見了，由你接手，分數都還在', null, app); } else if (s === 'kick' || s === 'full') { leave(); kit.toast(s === 'full' ? '房間滿了' : '你已經離開這個房間', null, app); } }
let lock = null; async function awake() { try { if (navigator.wakeLock && !document.hidden && room && !room.solo) lock = await navigator.wakeLock.request('screen'); } catch (e) {} } document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); });
const link = () => location.origin + location.pathname + '#' + room.code;
async function share() { const t = `今晚別睡，來我房間玩：房號 ${room.code}`; if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title: '今晚別睡', text: t, url: link() }); return; } catch (e) { if (e.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(link()); kit.toast('連結複製好了，貼給朋友', null, app); } catch (e) { qr(); } }
function qr() {
  const q = qrcode(0, 'M'); q.addData(link()); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  const g = document.createElement('dialog'); g.className = 'k-dlg k-ask'; g.dataset.skin = 'party'; g.setAttribute('aria-labelledby', 'qrt'); g.innerHTML = `<h2 id="qrt" tabindex="-1" autofocus>用相機掃這個</h2><svg id="qr" viewBox="-1 -1 ${n + 2} ${n + 2}" role="img" aria-label="房間連結的 QR 碼"><path d="${d}" fill="#2a0a14" shape-rendering="crispEdges"/></svg><p>或輸入房號 ${esc(room.code)}</p><footer style="justify-content:center"><button type="button" class="k-btn main">好了</button></footer>`; document.body.append(g); g.querySelector('button').onclick = () => g.close(); g.onclick = e => { if (e.target === g) g.close(); }; g.onclose = () => g.remove(); g.showModal();
}
function codeBox() { const g = document.createElement('dialog'); g.className = 'k-dlg k-ask'; g.dataset.skin = 'party'; g.setAttribute('aria-labelledby', 'cdt'); g.innerHTML = '<form><h2 id="cdt">房號是哪四個字母</h2><input id="cd" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-label="房號" placeholder="ABCD" autofocus><p id="cde" class="dim" role="status" style="min-height:1.6em"></p><footer><button type="button" class="k-btn line">先不要</button><button class="k-btn main">進去</button></footer></form>'; document.body.append(g); const i = g.querySelector('input'); g.querySelector('.line').onclick = () => g.close(); g.querySelector('form').onsubmit = e => { e.preventDefault(); const c = Net.cleanCode(i.value); if (c.length !== 4) { g.querySelector('#cde').textContent = '房號是四個英文字母'; return i.focus(); } g.close(); join(c); }; g.onclose = () => g.remove(); g.showModal(); }

/* ---------- 每個階段 ---------- */
function draw() {
  if (!st || !room || view !== 'game') return; const g = st.g, fresh = st.phase + st.round + (g?.id || '') + st.epoch;
  if (fresh !== stepKey) { mode?.leave?.(); mode = null; stepKey = fresh; clearProps(); app.classList.remove('warn', 'look'); $('#hall').className = ''; kids.forEach((k, id) => { setPose(id, ''); setHp(id, null); setSum(id, ''); setTag(id, ''); for (const c of ['aim', 'itch', 'crown', 'bub']) deco(id, c, ''); }); total = Math.max(1, st.until - now()); enter(); lastPhase = st.phase; }
  const who = g && st.phase !== 'intro' ? st.players.filter(p => g.who.includes(p.id)) : st.players; cast(who); kids.forEach(k => { k.el.tabIndex = 0; k.el.querySelector('.tag').hidden = false; });
  const n = st.plan.length; $('#title').innerHTML = st.phase === 'lobby' ? '' : st.phase === 'end' ? '' : n > 1 ? `<b>${G[g.id].name}</b><br>第 ${st.round + 1} 局，共 ${n} 局` : `<b>${G[g.id].name}</b>`;
  $('#win').style.setProperty('--prog', st.phase === 'end' ? 1 : n > 1 ? (st.round / n).toFixed(2) : 0);
  if (g && st.phase === 'play' && !g.who.includes(me.id)) { setPane('watch' + g.id, '<div class="min"><h2>這局先看熱鬧</h2><p class="dim">下一局開始就會有你</p></div>'); }
  SHOW[st.phase](g); layout();
}
function enter() {
  const p = st.phase, g = st.g; const s = p === 'play' ? { pudding: 'hall', sheep: 'field' }[g.id] || 'bed' : p === 'end' ? 'morning' : 'bed'; scene(s); app.style.setProperty('--bedtop', p === 'lobby' ? '16%' : '12%');
  Sound.mood(p === 'play' ? ['pudding', 'sheep', 'alarm', 'tug', 'snore', 'peek'].includes(g.id) ? 'tense' : 'game' : p === 'end' ? 'end' : 'home');
  if (p === 'play') { mode = MODES[g.id]?.() || null; Sound.play('go'); }
  if (p === 'result') { const top = Object.keys(st.res.rank).filter(id => st.res.rank[id] === 1); setTimeout(() => { if (st?.phase === 'result') top.forEach(id => { const [x, y] = mid(id); feathers(x, y, 20, 1.3, ['#ffd34e', '#fff', '#ff8fa9']); }); }, 650); Sound.play(top.includes(me.id) ? 'win' : 'go', .15); if (top.includes(me.id)) buzz([40, 50, 80]); }
  if (p === 'end') { Sound.play('win', .2); for (let i = 0; i < 7; i++) setTimeout(() => st?.phase === 'end' && feathers(Math.random() * W, H * .2, 16, 1.4, ['#ffd34e', '#fff', '#ff8fa9', '#8fd0f5']), i * 420); }
}
const order = () => [...st.players].sort((a, b) => b.score - a.score);
const wait = () => { const b = P(st.boss); return b && b.on ? b.name : P(st.host)?.name || '房主'; };
const SHOW = {
  lobby() {
    const n = st.players.length, bots = st.players.filter(p => p.bot).length, lead = room.lead(), len = [['short', '三局'], ['full', '六局'], ['all', '全部玩'], ['pillow', '只打枕頭']];
    const head = room.solo ? '<h2>跟電腦玩</h2>' : `<div class="code"><strong><small>房號</small>${esc(room.code)}</strong><button type="button" class="ic" data-act="qr" aria-label="顯示 QR 碼" style="background:var(--well)">${I.qr}</button>${btn('share', I.share + '找朋友')}</div>`;
    const ctl = lead ? `<div class="step"><span>電腦玩家</span><span><button type="button" class="ic" id="botless" data-act="botless" aria-label="少一個電腦玩家" ${bots ? '' : 'disabled'}><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg></button><output>${bots}</output><button type="button" class="ic" id="botmore" data-act="bot" aria-label="多一個電腦玩家" ${n < 10 ? '' : 'disabled'}>${I.plus}</button></span></div>${kit.seg('玩多久', len, st.len = lenPick || st.len)}${n < 2 ? '<p>再來一個人，或加個電腦玩家就能開始</p>' : btn('start', `開始，${n} 個人`, 'main', 'id="go"')}` : `<div class="min" style="min-height:120px"><h2>等${esc(wait())}按開始</h2><p class="dim">${n} 個人在床上。點別人可以丟枕頭</p></div>${says()}`;
    setPane(['lobby', n, bots, lead, wait(), room.code].join(), head + ctl);
    if (lastPhase !== 'lobby') lastPhase = 'lobby';
  },
  intro(g) {
    const hs = g.who.filter(id => !P(id)?.bot && P(id)?.on), ok = g.ready.includes(me.id), left = hs.filter(id => !g.ready.includes(id)); g.who.forEach(id => setTag(id, g.ready.includes(id) || P(id)?.bot ? I.check : ''));
    setPane(['intro', st.round, ok, ok && left.length].join(), `<h2>${G[g.id].name}${st.plan.length > 1 && st.round === st.plan.length - 1 ? '，最後一局分數兩倍' : ''}</h2><ul class="how">${G[g.id].how.map(h => `<li>${I.pillow}<span>${h}</span></li>`).join('')}</ul>${timeBar}${ok ? `<p style="min-height:54px;display:grid;place-items:center">${left.length ? '等' + esc(left.slice(0, 3).map(nameOf).join('、')) + (left.length > 3 ? '他們' : '') : '開始'}</p>` : btn('ready', '準備好了', 'main', 'id="rdy"')}`);
  },
  play(g) { mode?.draw?.(g); },
  result(g) {
    const r = st.res, top = Object.keys(r.rank).filter(id => r.rank[id] === 1), n = Object.keys(r.rank).length, all = top.length === n; for (const id in r.rank) { setPose(id, r.rank[id] === 1 ? 'joy' : g.id === 'pillow' ? 'zz' : ''); setSum(id, `<b>+${r.gain[id] | 0}</b>，共 ${P(id)?.score | 0}`); deco(id, 'crown', r.rank[id] === 1 && !all ? Art.thing.crown : ''); }
    const t = all ? n === 2 ? '你們平手' : '大家平手' : g.id === 'tug' ? top.includes(me.id) ? '你這隊贏了' : `${nameOf(top[0])}那隊贏了` : top.length > 2 ? `${top.length} 個人並列第一` : top.includes(me.id) ? top.length > 1 ? `你和${nameOf(top.find(x => !mine(x)))}並列第一` : '你贏了' : top.length > 1 ? `${top.map(nameOf).join('和')}並列第一` : `${nameOf(top[0])}贏了`, last = r.last, my = r.rank[me.id];
    setPane('res' + st.round + room.lead(), `<h2>${esc(t)}</h2><p class="dim">${all ? '每個人拿一樣的分數' : my && my > 1 ? `你是第 ${my} 名` : r.k > 1 ? '最後一局，分數兩倍' : '下一局繼續'}</p>${timeBar}${room.lead() ? btn('skip', last ? '看總結果' : '下一局', 'main', 'id="nx"') : ''}${says()}`);
  },
  end() {
    const o = order(), best = o.filter(p => p.score === o[0].score); o.forEach(p => { setPose(p.id, best.includes(p) ? 'joy' : 'zz'); setSum(p.id, `<b>${p.score}</b> 分`); deco(p.id, 'crown', best.includes(p) ? Art.thing.crown : ''); });
    const t = best.length > 2 ? `${best.length} 個人都沒睡` : best.some(p => mine(p.id)) ? best.length > 1 ? `你和${best.find(p => !mine(p.id)).name}撐到最後` : '天亮了，你撐到最後' : `天亮了，${best.map(p => p.name).join('和')}撐到最後`;
    if (setPane('end' + room.lead(), `<h2>${esc(t)}</h2><ul class="aw">${(st.res.awards || []).slice(0, 5).map(a => P(a.id) ? `<li>${Art.kid(P(a.id).face)}<span>${esc(a.name)}<br><small>${esc(P(a.id).name)}</small></span><small>${esc(a.say)}</small></li>` : '').join('')}</ul>${room.lead() ? btn('skip', '再玩一晚', 'main', 'id="nx"') : `<p class="dim">等${esc(wait())}再開一局</p>`}${says()}`)) lenPick = '';
  },
};
let lenPick = '';
const MODES = {};
/* 枕頭大戰 */
MODES.pillow = () => {
  let turn = 0, shown = 0, pickd = null, timers = [];
  const later = (f, ms) => timers.push(setTimeout(f, ms)), rest = g => { for (const id of g.who) setPose(id, g.hp[id] <= 0 ? 'zz' : g.big[id] ? 'load' : ''); }, aims = () => { kids.forEach((k, id) => deco(id, pickd?.a === 'bite' ? 'itch' : 'aim', '')); };
  const panel = g => {
    const dead = !(g.hp[me.id] > 0), big = g.big[me.id], itch = g.itch === me.id, hid = g.hid[me.id] === g.turn - 1; if (!g.who.includes(me.id)) return;
    if (g.step === 'pick') {
      if (dead) return setPane(['pz', g.turn, pickd?.to].join(), `<div class="min"><h2>你睡著了</h2><p>${pickd ? `蚊子飛去叮${esc(nameOf(pickd.to))}，他下回合不能躲` : '點一個人，派蚊子去叮，讓他下回合不能躲'}</p>${timeBar}${says()}</div>`);
      const h = pickd ? pickd.a === 'throw' ? `${big ? '大枕頭' : '枕頭'}要丟${esc(nameOf(pickd.to))}` : pickd.a === 'hide' ? '準備躲進被子' : '準備拿大枕頭' : big ? '大枕頭在手，要砸誰' : '點一個人丟枕頭';
      setPane(['pk', g.turn, pickd?.a, pickd?.to].join(), `<div class="min"><h2>${h}</h2><p class="dim">${pickd ? '還可以改，等大家決定好' : g.dawn ? '天快亮了，每一下多痛一點' : itch ? '你被蚊子叮，這回合不能躲' : hid ? '剛躲過，這回合不能躲' : `第 ${g.turn} 回合`}</p>${timeBar}<div class="row">${btn('hide', I.blanket + '躲被子', '', `id="bh" aria-pressed="${pickd?.a === 'hide'}" ${itch || hid ? 'disabled' : ''}`)}${btn('load', I.pillow + (big ? '已經拿好' : '拿大枕頭'), '', `id="bl" aria-pressed="${pickd?.a === 'load'}" ${big ? 'disabled' : ''}`)}</div></div>`);
    }
  };
  const act = v => { const g = st.g; if (g.step !== 'pick') return; pickd = v; aims(); if (v.to) deco(v.to, v.a === 'bite' ? 'itch' : 'aim', v.a === 'bite' ? Art.thing.mosquito : Art.pillow(g.big[me.id])); Sound.play('ready'); buzz(12); panel(g); room.act({ g: 'pillow', ...v }); };
  return {
    act, leave() { timers.forEach(clearTimeout); },
    tap(id) { const g = st.g; if (id === me.id || !(g.hp[id] > 0) || !g.who.includes(me.id)) return; act({ a: g.hp[me.id] > 0 ? 'throw' : 'bite', to: id }); },
    draw(g) {
      if (g.step === 'pick') {
        if (turn !== g.turn) { turn = g.turn; pickd = null; timers.forEach(clearTimeout); timers = []; kids.forEach((k, id) => { deco(id, 'aim', ''); deco(id, 'itch', ''); setTag(id, ''); setHp(id, g.hp[id], g.max); }); rest(g); if (g.itch) deco(g.itch, 'itch', Art.thing.mosquito); total = st.until - now(); if (g.turn === 8) big('天快亮了'); kids.forEach((k, id) => k.el.classList.toggle('can', id !== me.id && g.hp[id] > 0)); }
        g.who.forEach(id => setTag(id, g.ready.includes(id) && g.hp[id] > 0 ? I.check : '')); panel(g);
      } else if (shown !== g.turn) {
        shown = g.turn; turn = g.turn; const l = g.log, hp = {}, hits = l.hits; for (const id of g.who) hp[id] = l.was[id] | 0;
        kids.forEach((k, id) => { deco(id, 'aim', ''); deco(id, 'itch', ''); setTag(id, ''); if (hp[id] !== undefined) setHp(id, hp[id], g.max); });
        for (const id in l.act) { const a = l.act[id]; if (a === 'hide') setPose(id, 'hide'); else if (a === 'load' || hits.some(h => h.from === id && h.big)) setPose(id, 'load'); else setPose(id, g.big[id] ? 'load' : ''); if (a === 'doze') say(id, '發呆', 1500); } Sound.play('pop');
        hits.forEach((h, i) => later(() => { if (h.big) setPose(h.from, ''); toss(h.from, h.to, { big: h.big, r: h.r, done: () => { if (h.n) { hp[h.to] -= h.n; setHp(h.to, Math.max(0, hp[h.to]), g.max); if (h.to === me.id) buzz(h.big ? 90 : 45); } } }); }, 620 + i * 170));
        const end = 1100 + hits.length * 170; if (l.gone.length) later(() => { l.gone.forEach(id => { setPose(id, 'zz'); setHp(id, 0, g.max); }); Sound.play('sleep'); if (l.gone.includes(me.id)) big('你睡著了'); }, end); if (l.itch) later(() => { deco(l.itch, 'itch', Art.thing.mosquito); say(l.itch, '好癢', 1300); }, end + 200);
        const got = hits.filter(h => h.to === me.id && h.n), blk = hits.filter(h => h.to === me.id && h.r === 'block').length, a = l.act[me.id], out = hits.find(h => h.from === me.id); let t = '一起出手', p = '';
        if (g.who.includes(me.id)) { p = got.length ? `你被${got.slice(0, 3).map(h => nameOf(h.from)).join('、')}${got.length > 3 ? '他們' : ''}砸中` : blk ? `被子擋下 ${blk} 顆枕頭` : a === 'load' ? '沒人打你，大枕頭拿到了' : a === 'hide' ? '沒人丟你，白躲了' : a ? '沒有人打中你' : ''; if (out) p = { hit: `你砸中${nameOf(out.to)}`, pierce: `你打穿了${nameOf(out.to)}的被子`, block: `${nameOf(out.to)}躲在被子裡`, clash: `你和${nameOf(out.to)}的枕頭撞在一起`, swept: `你的枕頭被${nameOf(out.to)}的大枕頭撞飛` }[out.r] + (p ? '，' + p : ''); }
        setPane('ps' + g.turn, `<div class="min"><h2>${t}</h2><p id="told" style="min-height:3em"></p></div>`); later(() => { const e = $('#told'); if (e) e.textContent = p; }, end - 200);
      }
    },
  };
};
/* 半夜偷布丁：每個人在自己手機上算，再告訴房主走到哪 */
MODES.pudding = () => {
  const g0 = st.g, plan = Engine.puddingPlan(g0.seed), my = { x: 0, run: 0, c: 0, stun: 0 }, pos = {}; let hold = false, sent = 0, state = '', was = 0, ate = 0, said = '';
  const set = v => { if (v && !hold) { buzz(8); } hold = v; const b = $('#hold'); b?.classList.toggle('down', v); }, laneY = i => { const n = st.g.who.length, a = .5, b = .97; return H * (n === 1 ? .8 : a + (b - a) * (i + .5) / n) + 8; }, size = () => Math.max(46, Math.min(96, H * .5 / st.g.who.length * 1.5, W * .17)), xOf = x => { const s = size(), a = s * .62, b = W - Math.min(130, Math.max(74, W * .2)) - s * .2; return a + (b - a) * x; };
  const lay = () => st.g.who.forEach((id, i) => { const p = id === me.id ? my.x : pos[id]?.x || 0; place(id, xOf(p), laneY(i), size(), W * .3); kids.get(id)?.el.classList.toggle('far', p > .45); });
  return {
    lay, hold: set, rt(d) { for (const id in d.p) { const a = d.p[id], o = pos[id] ||= { x: 0, t: 0, c: 0, m: 0 }; o.t = +a[0] || 0; o.m = a[1]; if (a[2] > o.c && id !== me.id) { say(id, '被抓到了', 1200); flash(id, 'ouch', 480); } o.c = a[2] | 0; } if (!my.init) { my.init = 1; const a = d.p[me.id]; if (a) { my.x = +a[0] || 0; my.c = a[2] | 0; } } },
    draw(g) { if (g.who.includes(me.id)) setPane('pud', '<div class="min"><button type="button" class="hold" id="hold">按住往前走<small>放開就停</small></button></div>'); if (g.fin.length && !ate) { ate = 1; big(mine(g.fin[0]) ? '你先吃到了' : nameOf(g.fin[0]) + '吃到了'); } g.fin.forEach((id, i) => { setPose(id, 'joy'); setTag(id, `<svg viewBox="0 0 20 20"><text x="10" y="16" text-anchor="middle" font-size="17" fill="currentColor">${i + 1}</text></svg>`); if (!pos[id]) pos[id] = { x: 1, t: 1, c: 0, m: 0 }; pos[id].t = 1; }); },
    frame(dt) {
      const g = st.g, t = now() - g.t0, i = plan.findIndex(s => t < s.end), s = plan[Math.max(0, i)], look = t >= s.stop, warn = !look && t >= s.warn, k = t < 0 ? '' : look ? 'look' : warn ? 'warn' : '';
      if (t < 0) { const n = Math.ceil(-t / 1000); if (n !== was) { was = n; big(String(n)); Sound.play('tick'); } }
      else if (was) { was = 0; big('走'); }
      if (k !== state) { state = k; $('#hall').className = k; if (k === 'look') { Sound.play('door'); } if (k === 'warn') for (let j = 0; j < 3; j++) Sound.play('step', j * .19); }
      const done = g.fin.includes(me.id) || my.x >= 1, b = $('#hold'), stun = t < my.stun, txt = done ? '吃到布丁了' : stun ? '被抓回來了' : look ? '別動' : warn ? '有腳步聲' : '按住往前走'; if (b && txt !== said) { said = txt; b.firstChild.data = txt; b.classList.toggle('bad', look || warn || stun); b.disabled = done; }
      if (g.who.includes(me.id) && !done && t > 0) {
        const go = hold && !stun; if (go && look && t > s.stop + 140) { my.x = Math.max(0, my.x - .2); my.c++; my.stun = t + 1300; my.run = 0; sent = 0; Sound.play('caught'); buzz([60, 40, 60]); flash(me.id, 'ouch', 480); say(me.id, '被抓到了', 1200); shake(5); }
        else { my.run = go ? my.run + dt * 1000 : 0; if (go) my.x = Math.min(1, my.x + Engine.speed(my.run) * dt * 1000); } setPose(me.id, go && my.stun < t ? 'walk' : '');
        if (Date.now() - sent > 150 || my.x >= 1) { sent = Date.now(); room.act({ g: 'pudding', x: +my.x.toFixed(4), m: go ? 1 : 0, c: my.c }); if (my.x >= 1) { Sound.play('win'); buzz(80); } }
      }
      for (const id of g.who) if (id !== me.id) { const p = pos[id]; if (!p) continue; p.x += (p.t - p.x) * Math.min(1, dt * 9); if (!g.fin.includes(id)) setPose(id, p.m ? 'walk' : ''); } lay();
    }, leave() { $('#hall').className = ''; },
  };
};
/* 數羊 */
MODES.sheep = () => {
  const p = Engine.sheepPlan(st.g.seed), J = p.l.map(() => null); let pick = 0;
  app.style.setProperty('--ground', (stage.offsetTop + H * gnd()) + 'px'); const lay = () => line(st.g.who, H * .99 - 26, Math.min(74, H * .19));
  return {
    lay, pick(n) { pick = n; pane.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n)); Sound.play('ready'); room.act({ g: 'sheep', n }); },
    draw(g) {
      if (g.step === 'watch') { if (g.who.includes(me.id)) setPane('sh1', '<div class="min"><h2>有幾隻羊</h2><p class="dim">豬和鴨不算，有些會跳回來，也要再算一次</p></div>'); return; } clearProps(); g.who.forEach(id => setTag(id, g.step === 'ask' && g.ready.includes(id) ? I.check : ''));
      if (g.step === 'ask' && g.who.includes(me.id)) { if (setPane('sh2', `<h2>剛剛有幾隻羊</h2>${timeBar}<div class="nums">${Array.from({ length: 12 }, (_, i) => btn('n', i + 7, '', `data-n="${i + 7}" aria-pressed="false"`)).join('')}</div>`)) total = st.until - now(); }
      if (g.step === 'tell') { const d = g.ans[me.id] ? Math.abs(g.ans[me.id] - g.n) : -1; for (const id of g.who) { say(id, g.ans[id] ? String(g.ans[id]) : '睡著了', 4000); setPose(id, g.ans[id] === g.n ? 'joy' : ''); } if (setPane('sh3', `<div class="min"><h2>答案是 ${g.n | 0} 隻</h2><p>${!g.who.includes(me.id) ? '' : d < 0 ? '你數到睡著了' : d ? `你差了 ${d} 隻` : '你數對了'}</p></div>`)) Sound.play(d ? 'pop' : 'win'); }
    },
    frame() { const g = st.g; if (g.step !== 'watch') return; const t = now() - g.t0; p.l.forEach((a, i) => { const q = (t - a.t) / 1750; if (q < 0 || q > 1) { if (J[i]) { J[i].remove(); J[i] = 0; } return; } const w = Math.min(120, W * .23) * (.86 + a.s * .22); if (J[i] === null) { const e = document.createElement('span'); e.className = 'jump' + (a.back ? ' back' : ''); e.style.setProperty('--w', w + 'px'); e.innerHTML = Art.thing[a.k]; props.append(e); J[i] = e; Sound.play(a.k === 'sheep' ? 'baa' : 'pop'); } if (!J[i]) return; const z = Math.max(0, 1 - ((q - .5) / .24) ** 2), x = (a.back ? 1 - q : q) * (W + w * 2) - w * 1.5, y = groundY() - w * .8 - z * (74 + a.h * 34) - Math.abs(Math.sin(q * 18)) * 7 * (z ? 0 : 1); J[i].style.transform = `translate(${x}px,${y}px) rotate(${z ? (a.back ? -1 : 1) * (q - .5) * 70 : 0}deg)`; }); },
  };
};
/* 看完再答的五個遊戲共用的框架：上面演、下面一排是玩家。畫面完全由時間算出來，重新整理也接得上 */
const zoneOf = () => { const n = st.g.who.length, two = W / n < 56 && n > 5, s = Math.min(62, H * .135), y = H * .99 - 26, t = Math.max(6, sheetTop() - 22), w = Math.min(W, 860); return { s, y, x: (W - w) / 2, w, t, h: Math.max(60, y - s * 1.09 - (two ? s * 1.06 + 20 : 0) - (n > 5 ? 14 : 36) - t) }; };
/* n 個東西排進區域裡，挑格子最大的排法 */
const grid = (z, n, ratio = 1) => { let best = null; for (let c = 1; c <= n; c++) { const rows = Math.ceil(n / c), s = Math.min(z.w / c, z.h / rows / ratio); if (!best || s > best.s + .5) best = { s, c, rows }; } const { s, c, rows } = best, cw = Math.min(z.w / c, s * 1.35), ch = Math.min(z.h / rows, s * ratio * 1.2); return { s, at: i => { const r = Math.floor(i / c), k = r === rows - 1 ? n - r * c : c; return [z.x + z.w / 2 + (i % c - (k - 1) / 2) * cw, z.t + z.h / 2 + (r - (rows - 1) / 2) * ch]; } }; };
const ob = (html, cls = '', box = props) => { const e = document.createElement('span'); e.className = 'ob ' + cls; e.innerHTML = html; box.append(e); return e; };
const put = (e, x, y, w, more = '') => { e.style.width = w + 'px'; e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) ${more}`; }, ease = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const animal = i => Art.KIDS[i][0], item = i => Engine.ITEMS[i];
const pics = l => `<div class="pics" style="--n:${l.length > 5 ? 4 : l.length}">${l.map((h, o) => `<button type="button" class="pic" data-act="o" data-o="${o}" aria-pressed="false">${h}</button>`).join('')}</div>`;
function quiz(id, make) {
  MODES[id] = () => {
    let i = -1, step = '', p = null, v = null, since = 0, picked = -1, seq = [], z = zoneOf();
    const lay = () => { z = zoneOf(); app.classList.toggle('low', st.g.who.length > 5); line(st.g.who, z.y, z.s); v?.lay(z); };
    const mark = () => pane.querySelectorAll('[data-o]').forEach(b => { b.disabled = picked >= 0; b.setAttribute('aria-pressed', +b.dataset.o === picked && id !== 'snore'); });
    return {
      lay,
      pick(o) {
        if (step !== 'ask' || picked >= 0) return;
        if (id !== 'snore') { picked = o; mark(); Sound.play('ready'); buzz(12); return room.act({ g: id, o, ms: Math.round(performance.now() - since) }); }
        seq.push(o); const k = seq.length - 1, ok = p.seq[k] === o; v.hit(o); if (ok) Sound.play('snore' + o); else { Sound.play('no'); buzz([50, 40, 50]); flash(me.id, 'ouch', 480); } if (!ok || seq.length === p.seq.length) { picked = o; mark(); if (ok) setTimeout(() => Sound.play('good'), 260); }
        const d = $('#dots'); if (d) d.children[k].className = ok ? 'y' : 'n'; room.act({ g: id, s: seq });
      },
      draw(g) {
        if (g.i !== i) { i = g.i; step = ''; picked = -1; seq = []; clearProps(); p = Engine.PLANS[id](g.seed, i); v = make(p); kids.forEach((k, x) => { setPose(x, ''); deco(x, 'bub', ''); }); lay(); }
        const inn = g.who.includes(me.id), round = `第 ${i + 1} 輪，共 3 輪`; g.who.forEach(x => setTag(x, g.step === 'ask' && g.ready.includes(x) ? I.check : ''));
        if (step === g.step) return; step = g.step; since = performance.now(); if (step === 'watch') { if (inn) setPane('qw' + i, `<div class="min"><h2>${v.watch}</h2><p class="dim">${round}</p></div>`); return; }
        if (step === 'ask') { if (inn && setPane('qa' + i, `<div class="min"><h2>${v.ask}</h2>${id === 'snore' ? `<div id="dots" aria-hidden="true">${'<i></i>'.repeat(p.seq.length)}</div>` : ''}${timeBar}${pics(v.opts)}</div>`)) { total = st.until - now(); if (g.ready.includes(me.id)) { picked = 99; mark(); } } return; }
        for (const x of g.who) { const a = g.ans[x], win = id === 'snore' ? a === p.seq.length : a === p.right; setPose(x, win ? 'joy' : ''); say(x, id === 'snore' ? `${a | 0} 個` : a === undefined ? '睡著了' : v.name(a), 4300); }
        const n = g.got[me.id] | 0, a = g.ans[me.id], t = id === 'snore' ? n === p.seq.length ? '順序全對' : `你記對 ${n} 個，共 ${p.seq.length} 個` : n === 3 ? '你最快答對，拿 3 分' : n ? `你答對了，拿 2 分` : a === undefined ? '你來不及選' : `你選了${id === 'cups' ? ' ' : ''}${v.name(a)}`;
        if (inn) { setPane('qt' + i, `<div class="min"><h2>${id === 'snore' ? t : v.tell}</h2><p>${id === 'snore' ? '' : t + '，'}目前 ${g.sum[me.id] | 0} 分</p><p class="dim">${round}</p></div>`); Sound.play(n ? n === 3 || id === 'snore' && n === p.seq.length ? 'win' : 'good' : 'pop'); }
      },
      frame() { if (v && step) v.frame(step === 'watch' ? now() - st.g.t0 : 1e9, step, performance.now() - since, z); }, leave() { app.classList.remove('low'); },
    };
  };
}
/* 布丁在哪 */
quiz('cups', p => {
  const pud = ob(Art.thing.pudding), L = Array.from({ length: p.n }, () => ob(Art.pillow(true) + '<b></b>', 'cup')); let j0 = -1;
  return {
    watch: '盯緊有布丁的枕頭', ask: '布丁在幾號底下', opts: L.map((_, i) => `<b>${i + 1}</b>`), tell: `布丁在 ${p.right + 1} 號`, name: a => `${a + 1} 號`, lay() {},
    frame(t, step, tt, z) {
      const gap = Math.min(z.w / p.n, 190), w = Math.min(gap * .9, z.h * .62), cy = z.t + z.h * .6, X = i => z.x + z.w / 2 + (i - (p.n - 1) / 2) * gap, pos = L.map((_, i) => i), at = L.map((_, i) => [X(i), cy]);
      const j = Math.min(p.swaps.length, Math.floor((t - p.t0) / p.d)); for (let k = 0; k < j; k++) { const [a, b] = p.swaps[k]; [pos[a], pos[b]] = [pos[b], pos[a]]; }
      for (let i = 0; i < p.n; i++) at[pos[i]] = [X(i), cy, 1]; if (t >= p.t0 && j < p.swaps.length) { const [a, b] = p.swaps[Math.max(0, j)], k = ease((t - p.t0 - j * p.d) / p.d), up = Math.min(z.h * .24, 18 + Math.abs(a - b) * gap * .3) * Math.sin(k * Math.PI), dx = (X(b) - X(a)) * k; at[pos[a]] = [X(a) + dx, cy - up, 0]; at[pos[b]] = [X(b) - dx, cy + up * .8, 2]; if (j !== j0) { j0 = j; Sound.play('slide'); } }
      const lift = step === 'tell' ? ease(tt / 350) : step === 'watch' ? 1 - ease((t - 1500) / 450) : 0; L.forEach((e, i) => { const me = i === p.from, l = lift * (me || step === 'watch' ? 1 : 0), o = pos.indexOf(i) + 1; put(e, at[i][0], at[i][1] - l * w * .62, w, l ? `rotate(${-9 * l}deg)` : ''); e.style.zIndex = 5 + (at[i][2] ?? 1); const b = e.lastChild, s = step === 'watch' ? '' : String(o); if (b.textContent !== s) b.textContent = s; });
      const show = step === 'tell' || t < 2200; pud.style.visibility = show ? '' : 'hidden'; put(pud, step === 'tell' ? X(p.right) : X(p.from), cy + w * .05, w * .56);
    },
  };
});
/* 少了什麼 */
quiz('gone', p => {
  const E = new Map(p.before.map(k => [k, ob(Art.thing[item(k)[0]])])), dark = document.createElement('div'); dark.className = 'dark'; props.append(dark); let off = false, g = null;
  return {
    watch: '記住床上的東西', ask: '少了什麼', opts: p.opts.map(k => `${Art.thing[item(k)[0]]}<span>${item(k)[1]}</span>`), tell: `少了${item(p.gone)[1]}`, name: a => item(p.opts[a])[1], lay() { g = null; },
    frame(t, step, tt, z) {
      const swap = t > p.show + 500, d = t > p.show && step === 'watch'; if (!g || g.swap !== swap) { g = grid(z, p.before.length); g.swap = swap; } if (d !== off) { off = d; dark.classList.toggle('on', d); Sound.play('light'); }
      (swap ? p.after : p.before).forEach((k, i) => put(E.get(k), ...g.at(i), g.s * .8)); const e = E.get(p.gone); if (swap) { e.classList.toggle('ring', step === 'tell'); e.style.visibility = step === 'tell' ? '' : 'hidden'; put(e, ...g.at(p.before.length - 1), g.s * .8, `scale(${step === 'tell' ? ease(tt / 300) : 0})`); }
    },
  };
});
/* 窗外有誰 */
quiz('window', p => {
  const box = document.createElement('div'); box.className = 'glass'; box.innerHTML = '<i></i><i></i><i></i>'; props.append(box); const E = p.seq.map(() => null), a = animal(p.opts[p.right]), w0 = p.who < 0 ? '' : animal(p.who); let ans = null, zz = null;
  return {
    watch: '看清楚誰經過', ask: { none: '誰沒有經過', twice: '誰來了兩次', last: '最後一隻是誰', first: '第一隻是誰', after: `${w0}的下一隻是誰` }[p.ask], opts: p.opts.map(k => `${Art.kid(k)}<span>${animal(k)}</span>`), tell: { none: `${a}沒有經過`, twice: `${a}來了兩次`, last: `最後一隻是${a}`, first: `第一隻是${a}`, after: `${w0}的下一隻是${a}` }[p.ask], name: k => animal(p.opts[k]),
    lay(z) { zz = z; const w = Math.min(z.w - 28, 620); box.style.cssText = `left:${z.x + (z.w - w) / 2}px;top:${z.t + 8}px;width:${w}px;height:${z.h - 22}px`; box.w = w; box.h = z.h - 22; },
    frame(t, step, tt) {
      const w = Math.min(120, box.h * .68), y = box.h - w * .6; if (step === 'watch') p.seq.forEach((k, i) => { const q = (t - 500 - i * p.gap) / p.dur; if (q < 0 || q > 1) { E[i]?.remove(); E[i] = null; return; } if (!E[i]) { E[i] = ob(Art.kid(k), '', box); Sound.play('step'); } put(E[i], -w * .6 + (p.back ? 1 - q : q) * (box.w + w * 1.2), y - Math.abs(Math.sin(t / 95 + i)) * w * .09, w, `rotate(${Math.sin(t / 95 + i) * 6}deg)`); });
      else { E.forEach((e, i) => { e?.remove(); E[i] = null; }); if (step === 'tell') { ans ||= ob(Art.kid(p.opts[p.right]), 'yes', box); put(ans, box.w / 2, y + (1 - ease(tt / 300)) * w, w); } }
    },
  };
});
const sleeper = k => ob(`${Art.kid(k)}<i></i><b>Z</b>`, 'slp' + (k === 3 ? ' frog' : ''));
/* 誰在裝睡 */
quiz('peek', p => {
  const L = p.opts.map(sleeper); let g = null;
  return {
    watch: '有一隻在裝睡', ask: '誰偷偷睜開眼睛', opts: p.opts.map(k => `${Art.kid(k)}<span>${animal(k)}</span>`), tell: `${animal(p.opts[p.right])}在裝睡`, name: a => animal(p.opts[a]), lay(z) { g = grid(z, p.n, 1.02); },
    frame(t, step) { L.forEach((e, i) => { let r = 0; if (step === 'watch') for (const u of p.turns) if (u.i === i && t > u.t && t < u.t + 480) r = Math.sin((t - u.t) / 480 * Math.PI * 2) * 11; put(e, ...g.at(i), g.s * .84, r ? `rotate(${r}deg)` : ''); e.classList.toggle('up', i === p.right && (step === 'tell' || t >= p.at && t < p.at + p.d)); }); },
  };
});
/* 打呼接龍 */
quiz('snore', p => {
  const L = p.opts.map(sleeper), till = [0, 0, 0, 0]; let g = null, was = -1;
  return {
    watch: '記住打呼的順序', ask: '照順序點一遍', opts: p.opts.map(k => `${Art.kid(k)}<span>${animal(k)}</span>`), lay(z) { g = grid(z, 4, 1.02); }, hit(o) { till[o] = performance.now() + 300; },
    frame(t, step) { const k = Math.floor((t - 700) / p.step), on = step === 'watch' && k >= 0 && k < p.seq.length && (t - 700) % p.step < p.step * .74 ? p.seq[k] : -1; if (step === 'watch' && k !== was && p.seq[k] !== undefined) { was = k; Sound.play('snore' + p.seq[k]); } L.forEach((e, i) => { const h = i === on || till[i] > performance.now(); put(e, ...g.at(i), g.s * .8, h ? 'scale(1.16)' : ''); e.classList.toggle('loud', h); }); },
  };
});
const gnd = () => st?.g?.id === 'sheep' && st.g.who.length > 5 && W < 620 ? .5 : .66, groundY = () => H * gnd() + 30, sheetTop = () => app.clientHeight * .12 + Math.min(80, Math.max(44, innerHeight * .08)) - stage.offsetTop;
/* 搶棉被 */
MODES.tug = () => {
  const g0 = st.g, side = g0.team[1].includes(me.id) ? 1 : 0; let at = 0, pos = 0, to = 0, done = -1, played = -1, last = ''; const el = document.createElement('div'), m = document.createElement('div'); el.className = 'rope'; m.className = 'mid'; props.append(m, el); props.style.zIndex = 5;
  const lay = () => { const y0 = H * .3, h = H * .68, w = W * .4, d = pos * W * .1; g0.team.forEach((t, i) => { const two = t.length > 2, cols = two ? 2 : 1, rows = Math.ceil(t.length / cols), s = Math.min(112, w / cols * (two ? 1.08 : .8), (h / rows - 22) / 1.02); t.forEach((id, j) => { const c = j % cols, r = Math.floor(j / cols), x = i ? W - w / 2 : w / 2; place(id, x + (cols > 1 ? (c - .5) * s * .84 * (i ? 1 : -1) : 0) + d, y0 + h * (r + 1) / rows - 24, s, two ? s * .9 : w); }); }); const rh = Math.max(56, Math.min(170, h * (Math.max(...g0.team.map(t => t.length)) > 1 ? .42 : .24))), ry = y0 + h / 2 - rh / 2; el.style.cssText = `left:${W * .22}px;width:${W * .56}px;top:${ry}px;height:${rh}px;transform:translateX(${d * 1.6}px)`; m.style.cssText = `left:${W / 2 - 2}px;top:${ry - 24}px;height:${rh + 48}px`; };
  return {
    lay, rt(d) { to = +d.pos || 0; for (const id in d.m) { if (d.m[id] >= 1) { if (id !== me.id) flash(id, 'hit2', 300); } else if (d.m[id] < 0 && id !== me.id) flash(id, 'ouch', 400); } },
    draw(g) { if (g.who.includes(me.id)) setPane('tug', '<div class="beatbox"><button type="button" class="beat" id="beat">拉<i></i></button><span id="judge" role="status"></span></div>'); },
    beat() { const t = now() - g0.t0 - 25; let b = 0; while (b < Engine.BEATS - 1 && Math.abs(Engine.beatAt(b + 1) - t) < Math.abs(Engine.beatAt(b) - t)) b++; if (b <= done || t < 600) return; const e = Math.abs(Engine.beatAt(b) - t), q = e <= 85 ? 1 : e <= 170 ? .6 : -.3; done = b; const j = $('#judge'); if (j) { j.textContent = q === 1 ? '剛剛好' : q > 0 ? '有拉到' : Engine.beatAt(b) > t ? '太早' : '太晚'; j.animate([{ scale: 1.4 }, { scale: 1 }], 180); } Sound.play(q === 1 ? 'good' : q > 0 ? 'meh' : 'no'); buzz(q === 1 ? 20 : 8); flash(me.id, q > 0 ? 'hit2' : 'ouch', 300); room.act({ g: 'tug', b, q }); },
    frame(dt) { pos += (to - pos) * Math.min(1, dt * 7); lay(); const t = now() - g0.t0, ring = pane.querySelector('.beat i'); let b = 0; while (b < Engine.BEATS && Engine.beatAt(b) < t - 60) b++; if (ring) { const d = b < Engine.BEATS ? Math.max(0, Engine.beatAt(b) - t) : 9999; ring.style.scale = 1 + Math.min(1, d / 800) * .75; ring.style.opacity = d > 800 ? 0 : 1 - d / 1000; } if (b - 1 > played) { played = b - 1; Sound.play('beat'); } },
    leave() { props.style.zIndex = ''; },
  };
};
/* 同一個夢 */
MODES.dream = () => {
  let pick = -1, i = -1, up = false;
  const lay = () => { const g = st.g; if (g.step !== 'show') return sit(g.who, { y: .2, h: .8 }); const col = [0, 1, 2, 3].map(o => g.who.filter(id => g.ans[id] === o).sort((a, b) => (a === me.id) - (b === me.id))), non = g.who.filter(id => !(id in g.ans)), w = Math.min(W, 860), ox = (W - w) / 2, y0 = sheetTop() + 74, h = H - y0 - 6; col.forEach((l, o) => { const s = Math.min(96, w / 4 * .86, l.length ? (h / l.length) * (l.length > 3 ? 1.15 : .8) : 90); l.forEach((id, j) => { kids.get(id)?.el.classList.toggle('nt', l.length > 3); place(id, ox + w / 4 * (o + .5), y0 + s * 1.05 + j * (l.length > 1 ? (h - s * 1.05 - 24) / Math.max(l.length - 1, 1.6) : 0), s, w / 4 - 4); }); }); line(non, H - 24, 50); };
  return {
    lay, pick(o) { pick = o; pane.querySelectorAll('[data-o]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.o === o)); Sound.play('ready'); room.act({ g: 'dream', o }); },
    draw(g) {
      if (g.i !== i) { i = g.i; pick = -1; up = false; clearProps(); kids.forEach((k, id) => { setPose(id, ''); setSum(id, ''); k.el.classList.remove('nt'); }); total = st.until - now(); }
      if (g.step === 'pick') { g.who.forEach(id => setTag(id, g.ready.includes(id) ? I.check : '')); if (g.who.includes(me.id)) setPane('dr' + g.i, `<h2>${esc(g.q[0])}</h2>${timeBar}<div class="opts">${[0, 1, 2, 3].map(o => btn('o', esc(g.q[o + 1]), '', `data-o="${o}" aria-pressed="false"`)).join('')}</div>`); return; }
      if (up) return; up = true; const n = [0, 1, 2, 3].map(o => g.who.filter(id => g.ans[id] === o).length), mx = Math.max(...n), w = Math.min(W, 860), ox = (W - w) / 2; n.forEach((c, o) => { const e = document.createElement('div'); e.className = 'opt' + (c === mx && c > 1 ? ' top' : ''); e.style.cssText = `left:${ox + w / 4 * (o + .5)}px;top:${sheetTop() + 10}px;width:${w / 4 - 8}px`; e.innerHTML = `<b>${c}</b>${esc(g.q[o + 1])}`; props.append(e); }); kids.forEach((k, id) => { setTag(id, ''); setPose(id, n[g.ans[id]] > 1 ? 'joy' : ''); }); const s = n[g.ans[me.id]] - 1; if (g.who.includes(me.id)) setPane('dq' + g.i, `<div class="min"><h2>${s > 0 ? `${s} 個人跟你想的一樣` : pick < 0 && !(me.id in g.ans) ? '你沒有選' : '只有你這樣想'}</h2><p class="dim">你目前 ${g.sum[me.id] | 0} 分，第 ${g.i + 1} 題，共 3 題</p></div>`); Sound.play(s > 0 ? 'good' : 'pop');
    }, leave() { kids.forEach(k => k.el.classList.remove('nt')); },
  };
};
/* 關鬧鐘 */
MODES.alarm = () => {
  let i = -1, plan = null, cur = '', hit = false, ringAt = 0, shown = ''; const SND = { phone: 'phone', door: 'dingdong', cat: 'meow', micro: 'micro' }, obj = document.createElement('div'); obj.className = 'obj'; const stand = document.createElement('div'); stand.className = 'stand'; props.append(stand, obj); const put = (k, r) => { if (cur !== k) { cur = k; obj.innerHTML = k ? Art.thing[k] : ''; } obj.classList.toggle('rings', r); };
  const lay = () => { const n = st.g.who.length; app.classList.toggle('low', n > 5); sit(st.g.who, { y: .12, h: .44, below: 22, cap: 96, flat: true, head: n > 5 ? 1.3 : 1.45 }); };
  return {
    lay, stop() { const g = st.g; if (g.step !== 'wait' || hit || !g.who.includes(me.id)) return; const t = now() - g.t0; if (t < 200) return; hit = true; const b = $('#off'), ok = ringAt > 0, ms = ok ? Math.max(80, Math.round(performance.now() - ringAt)) : -1; room.act({ g: 'alarm', ms }); if (b) { b.disabled = true; b.innerHTML = ok ? `${(ms / 1000).toFixed(2)} 秒<small>等其他人</small>` : '按太早了<small>這一輪沒分</small>'; } Sound.play(ok ? 'good' : 'no'); buzz(ok ? 25 : [50, 40, 50]); if (!ok) flash(me.id, 'ouch', 480); },
    draw(g) {
      if (g.i !== i) { i = g.i; plan = Engine.alarmPlan(g.seed, g.i); hit = false; ringAt = 0; shown = ''; put('', false); kids.forEach((k, id) => { setPose(id, ''); setSum(id, ''); }); if (g.who.includes(me.id)) setPane('al' + i, `<div class="min"><button type="button" class="hold" id="off">關掉<small>第 ${i + 1} 次，共 4 次。只有鬧鐘才按</small></button></div>`); }
      if (g.step === 'show' && shown !== 'y') { shown = 'y'; put('clock', false); for (const id of g.who) { const m = g.ms[id]; say(id, m > 0 ? (m / 1000).toFixed(2) + ' 秒' : m < 0 ? '按錯了' : '睡死了', 3400); setPose(id, id === g.first ? 'joy' : ''); } const m = g.ms[me.id]; if (g.who.includes(me.id)) setPane('as' + i, `<div class="min"><h2>${g.first ? (mine(g.first) ? '你最快' : esc(nameOf(g.first)) + '最快') : '大家都沒關到'}</h2><p class="dim">${m > 0 ? `你用了 ${(m / 1000).toFixed(2)} 秒` : m < 0 ? '你按錯了，這一輪沒分' : '你沒按到'}，目前 ${g.sum[me.id] | 0} 分</p></div>`); if (g.first === me.id) Sound.play('win'); }
    },
    frame() { const g = st.g; if (g.step !== 'wait') return; const t = now() - g.t0; if (t >= plan.ring) { if (!ringAt) { put('clock', true); ringAt = performance.now(); Sound.play('clock'); buzz([30, 30, 30, 30, 30]); } else if (t > plan.ring + 1000 && !shown) { shown = 'r'; Sound.play('clock'); } return; } const f = plan.fakes.findLast(f => t >= f.t); if (f && t < f.t + 950) { if (cur !== f.k) { put(f.k, true); Sound.play(SND[f.k]); } } else put('', false); }, leave() { app.classList.remove('low'); },
  };
};

/* 別人的動作：說話、在大廳丟枕頭 */
function onFx(m) { if (!st || !P(m.by) || !kids.has(m.by)) return; if (Number.isInteger(m.say) && SAYS[m.say]) { say(m.by, SAYS[m.say]); Sound.play('pop'); } else if (m.to && kids.has(m.to) && m.to !== m.by && ['lobby', 'intro', 'result', 'end'].includes(st.phase)) toss(m.by, m.to); }

/* ---------- 排版與每一格 ---------- */
function layout() {
  if (view === 'home') return sit(DEMO.map(d => d.id), { y: W > 620 ? .5 : .36, h: W > 620 ? .5 : .62, below: 4, flat: W > 620, one: H < 345 }); if (view === 'wait') return sit([me.id], { y: .3, h: .6 }); if (!st) return; const p = st.phase, ids = p === 'end' ? order().map(x => x.id) : st.g && p !== 'intro' ? st.g.who : st.players.map(x => x.id);
  if (p === 'result') { const r = st.res.rank; return sit([...ids].sort((a, b) => r[a] - r[b]), { y: .14, h: .85, below: 46 }); }
  if (p === 'end') return sit(ids, { y: .1, h: .89, below: 46 }); if (mode?.lay) return mode.lay(); if (p === 'play') return sit(ids, { y: .02, h: .97, below: 44, head: 1.42 }); sit(ids, { y: p === 'lobby' ? .2 : .14, h: p === 'lobby' ? .79 : .85, below: 28 });
}
function measure() { const w = stage.clientWidth, h = stage.clientHeight; if (w === W && h === H) return false; W = w; H = h; dpr = Math.min(2, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); app.style.setProperty('--ground', (stage.offsetTop + H * gnd()) + 'px'); app.style.setProperty('--floor', ((stage.offsetTop + H * .4) / app.clientHeight * 100).toFixed(1) + '%'); $('#fridge').style.bottom = (app.clientHeight - stage.offsetTop - H) + 'px'; $('#hall').style.setProperty('--h', H + 'px'); return true; }
function resize() { measure(); layout(); } const ro = new ResizeObserver(resize); ro.observe(stage);
let prev = performance.now(), nextToss = 1200;
function frame(t) {
  const dt = Math.min(.06, (t - prev) / 1000); prev = t; drawBits(dt);
  if (view === 'home' && !calm && !document.hidden && (demo += dt * 1000) > nextToss) { demo = 0; nextToss = 900 + Math.random() * 1500; const a = Math.floor(Math.random() * 6), b = (a + 1 + Math.floor(Math.random() * 5)) % 6; toss('demo-' + a, 'demo-' + b, { big: Math.random() < .2 }); }
  if (view === 'game' && st) { if (st.phase === 'play') mode?.frame?.(dt); const b = $('#time i'); if (b) { const l = Math.max(0, st.until - now()); b.style.transform = `scaleX(${Math.min(1, l / total).toFixed(3)})`; b.parentNode.classList.toggle('hot', l < 4000); } } requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------- 按鈕 ---------- */
const DO = {
  create, solo, code: codeBox, join: () => join(invite), decline: () => { invite = ''; history.replaceState(null, '', location.pathname); home(); }, cancel: leave, share, qr, start: () => { room.cmd('start', { len: lenPick || st.len }); }, bot: () => room.cmd('bot'), botless: () => { const b = st.players.findLast(p => p.bot); if (b) room.cmd('kick', { id: b.id }); }, ready: () => { room.act({ ready: 1 }); Sound.play('ready'); }, skip: () => room.cmd('skip'),
  hide: () => mode?.act({ a: 'hide' }), load: () => mode?.act({ a: 'load' }), n: b => mode?.pick(+b.dataset.n), o: b => mode?.pick(+b.dataset.o),
};
pane.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.face) return face(+b.dataset.face); if (b.dataset.say) return room.fx({ say: +b.dataset.say }); const f = DO[b.dataset.act]; if (f) { if (!['ready', 'n', 'o', 'hide', 'load'].includes(b.dataset.act)) Sound.play('tap'); f(b); } });
pane.addEventListener('change', e => { if (e.target.name === '玩多久') { lenPick = e.target.value; Sound.play('tap'); } });
pane.addEventListener('keydown', e => { if (e.target.dataset.face && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); face((me.face + (['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : 9)) % 10); pane.querySelectorAll('.faces button')[me.face].focus(); } if (e.target.id === 'nm' && e.key === 'Enter' && !e.isComposing) e.target.blur(); });
pane.addEventListener('pointerdown', e => { const id = e.target.closest('button')?.id; if (id === 'hold') { e.preventDefault(); mode?.hold?.(true); } if (id === 'beat') { e.preventDefault(); mode?.beat?.(); } if (id === 'off') { e.preventDefault(); mode?.stop?.(); } });
for (const x of ['pointerup', 'pointercancel', 'blur']) addEventListener(x, () => mode?.hold?.(false));
addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });
const isKey = e => (e.key === ' ' || e.key === 'Enter') && !e.target.closest('dialog,input'); addEventListener('keydown', e => { if (!isKey(e) || !mode) return; const h = mode.hold || mode.beat || mode.stop; if (!h) return; e.preventDefault(); if (e.repeat) return; mode.hold ? mode.hold(true) : h.call(mode); }); addEventListener('keyup', e => { if (isKey(e)) mode?.hold?.(false); });
kidsBox.addEventListener('click', e => { const id = e.target.closest('.kid')?.dataset.id; if (!id || !room || !st || view !== 'game') return; if (st.phase === 'play') return mode?.tap?.(id); if (id === me.id) return flash(id, 'toss', 380); if (['lobby', 'intro', 'result', 'end'].includes(st.phase)) room.fx({ to: id }); });
$('#back').innerHTML = I.back; $('#back').onclick = async () => { if (view === 'wait' || st?.phase === 'lobby' && room?.solo) return leave(); if (await kit.confirm({ title: '要離開嗎', note: room?.solo ? '這一場不會留下來' : '其他人可以繼續玩，你也能用同一個連結回來', ok: '離開', no: '繼續玩', from: $('#back') })) leave(); };
const sndIcon = () => { $('#snd').innerHTML = Sound.on ? I.sound : I.mute; $('#snd').setAttribute('aria-label', Sound.on ? '關掉聲音' : '打開聲音'); }; $('#snd').onclick = () => { Sound.toggle(); sndIcon(); }; sndIcon();
$('#win').innerHTML = `<svg viewBox="15 15 70 70">${Art.moon}</svg>`; $('#mom').innerHTML = Art.thing.mom; $('#fridge').innerHTML = Art.thing.fridge.replace('<svg ', '<svg preserveAspectRatio="none" ');
addEventListener('hashchange', () => { const c = Net.cleanCode(location.hash.slice(1)); if (c.length === 4 && c !== room?.code) { if (room) leave(); invite = c; home(); } });
home(); if (ONLINE && invite && store(T, 'bs.in') === invite && me.name) join(invite);
}
