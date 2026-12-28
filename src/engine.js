/* 遊戲規則。只有「房主」的裝置會執行，其他人收到算好的結果。
   不碰畫面，所以可以用 node 直接測（tools/test-engine.mjs）。
   st 是大家都看得到的狀態；priv 是還沒公開的選擇，不會傳出去。 */
const Engine = (() => {
  const MAX = 10;
  const GAMES = {
    pillow: { name: '枕頭大戰', how: ['大家同時偷偷決定，再一起出手', '點一個人，枕頭就丟過去', '躲被子擋得住枕頭，但不能連躲兩次', '大枕頭要先花一回合去拿，丟出去痛兩倍，還能打穿被子'] },
    pudding: { name: '半夜偷布丁', how: ['按住往冰箱走，放開就停', '按越久走越快', '聽到腳步聲就快停，媽媽開門時還在動，會被抓回去'] },
    sheep: { name: '數羊', how: ['羊會一隻一隻跳過去，數有幾隻', '混進來的豬和鴨不算', '跳完再選答案，最接近的贏'] },
    tug: { name: '搶棉被', how: ['分兩邊搶同一條棉被', '圈圈縮到剛好重疊時，點一下', '點得越準拉得越多，亂點會手滑'] },
    dream: { name: '同一個夢', how: ['選你覺得最多人會選的', '跟你選一樣的人越多，分數越高'] },
    alarm: { name: '關鬧鐘', how: ['鬧鐘響了才按，最快的人贏', '別的東西也會響，按錯這一輪就沒分'] },
  };
  const QUESTIONS = [
    ['睡前最後一件事', '滑手機', '上廁所', '喝水', '設鬧鐘'], ['半夜肚子餓', '泡麵', '忍住', '鹹酥雞', '翻冰箱'],
    ['看小說看到哪裡會熬夜', '快要在一起了', '兇手要揭曉了', '主角快死了', '下一本還沒出'], ['最怕半夜聽到', '蚊子聲', '有人敲門', '樓上彈珠聲', '自己的名字'],
    ['穿越到小說裡，想當誰', '主角', '反派', '有錢的路人', '主角的貓'], ['一定要有什麼才睡得著', '棉被', '電風扇', '抱枕', '完全安靜'],
    ['睡過頭的第一句話', '完了', '再五分鐘', '鬧鐘沒響啦', '今天請假'], ['夢到最多次的是', '在考試', '一直掉下去', '被追', '牙齒掉光'],
    ['手搖飲甜度', '無糖', '微糖', '半糖', '全糖'], ['颱風假宣布那一刻', '尖叫', '繼續睡', '買泡麵', '問朋友要不要出門'],
    ['室友打呼怎麼辦', '踢一下', '錄起來', '戴耳塞', '一起打呼'], ['撿到神燈只能許一個', '很多錢', '不用睡覺', '會飛', '再三個願望'],
    ['便利商店半夜買什麼', '茶葉蛋', '關東煮', '御飯糰', '冰淇淋'], ['最適合看的小說結局', '大圓滿', '哭到不行', '意想不到', '留一點想像'],
    ['火鍋第一個下', '高麗菜', '肉片', '貢丸', '王子麵'], ['睡姿', '側睡', '趴睡', '大字型', '縮成一團'],
    ['手機剩 1%，先做什麼', '找充電線', '傳最後一則訊息', '拍照', '放棄'], ['房間裡最亂的是', '椅子', '書桌', '床', '地板'],
    ['神祕的門打開，後面是', '另一個世界', '十年前的自己', '一整間圖書館', '廁所'], ['早餐店必點', '蛋餅', '大冰奶', '蘿蔔糕', '鐵板麵'],
    ['下雨的假日', '看小說', '睡一整天', '追劇', '硬要出門'], ['朋友說「我到了」，其實', '剛出門', '還在洗澡', '真的到了', '還在床上'],
  ];
  const LENGTHS = { short: 3, full: 6, pillow: 1 };
  const PTS = [5, 3, 2, 1];
  /* 名字最寬六個中文字（英文算半個） */
  const cleanName = s => { let w = 0, o = ''; for (const c of plain(s)) { w += c.codePointAt(0) > 0x2e7f ? 2 : 1; if (w > 12) break; o += c; } return o.trim(); };
  const plain = s => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim();
  /* 同一個種子在每個人的手機上會得到同樣的結果 */
  const seeded = s => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  /* 偷布丁：整局的走／停時間表 */
  function puddingPlan(seed) {
    const r = seeded(seed), l = []; let t = 0;
    while (t < 60000) { const go = 1900 + r() * 2900, warn = 620 + r() * 420, stop = 1300 + r() * 1100; l.push({ go: t, warn: t + go, stop: t + go + warn, end: t + go + warn + stop }); t += go + warn + stop; }
    return l;
  }
  /* 數羊：每隻什麼時候跳 */
  function sheepPlan(seed) {
    const r = seeded(seed), n = 9 + Math.floor(r() * 9), d = 3 + Math.floor(r() * 4), kinds = [...Array(n).fill('sheep'), ...Array.from({ length: d }, () => r() < .5 ? 'pig' : 'duck')];
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    let t = 900; const l = kinds.map((k, i) => { const x = { k, t, back: i > kinds.length * .55 && r() < .4, h: r(), s: r() }; t += 230 + r() * 620; return x; });
    return { l, n, end: t + 2300 };
  }
  /* 關鬧鐘：假的先響幾次，再來才是真的 */
  function alarmPlan(seed, i) {
    const r = seeded(seed * 31 + i * 977), fakes = []; let t = 1100 + r() * 900; const k = i === 0 ? 1 : Math.floor(r() * 4);
    const bag = ['phone', 'door', 'cat', 'micro']; for (let j = 0; j < k; j++) { fakes.push({ t, k: bag.splice(Math.floor(r() * bag.length), 1)[0] }); t += 1150 + r() * 900; }
    return { fakes, ring: t + r() * 900 };
  }
  const BEAT0 = 1800, BEATS = 24, beatAt = i => { const k = Math.min(i, 16); return BEAT0 + k * 900 - k * (k - 1) * 9 + (i - k) * 630; };

  function create(opt = {}) {
    const rnd = opt.rnd || Math.random, pick = a => a[Math.floor(rnd() * a.length)], shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const st = opt.state ? JSON.parse(JSON.stringify(opt.state)) : { v: 1, epoch: 0, code: '', host: '', phase: 'lobby', len: 'full', players: [], plan: [], round: 0, until: 0, g: null, res: null, stats: {}, seq: 0, used: [] };
    let priv = {}, dirty = true, rt = null, now = 0;
    const P = id => st.players.find(p => p.id === id), on = p => p && (p.bot || p.on), humans = () => st.players.filter(p => !p.bot);
    const mark = () => { dirty = true; st.seq++; };
    const stat = (id, k, n = 1) => { const s = st.stats[id] ||= {}; s[k] = (s[k] || 0) + n; };
    const FACES = 10, freeFace = want => { const u = new Set(st.players.map(p => p.face)); if (Number.isInteger(want) && want >= 0 && want < FACES && !u.has(want)) return want; const f = [...Array(FACES).keys()].filter(i => !u.has(i)); return f.length ? pick(f) : 0; };

    /* ---- 人員 ---- */
    function join({ id, name, face }) {
      if (typeof id !== 'string' || !/^[\w-]{4,40}$/.test(id)) return 'bad';
      let p = P(id);
      if (p && !p.bot) { p.on = true; p.off = 0; if (st.phase === 'lobby') { p.name = cleanName(name) || p.name; if (face !== p.face) { const old = p.face; p.face = -1; p.face = freeFace(face); if (p.face !== face) p.face = old; } } mark(); return ''; }
      if (st.players.length >= MAX) { const b = st.phase === 'lobby' ? st.players.findLast(x => x.bot) : null; if (!b) return 'full'; st.players = st.players.filter(x => x !== b); }
      st.players.push({ id, name: cleanName(name) || '無名氏', face: freeFace(face), score: 0, bot: false, on: true, off: 0 }); mark(); return '';
    }
    const BOTS = ['抱枕', '拖鞋', '檯燈', '眼罩', '耳塞', '床單', '熱水袋', '暖暖包', '小夜燈'];
    function addBot() { if (st.phase !== 'lobby' || st.players.length >= MAX) return; const used = new Set(st.players.map(p => p.name)); st.players.push({ id: 'bot-' + Math.floor(rnd() * 1e9).toString(36), name: pick(BOTS.filter(n => !used.has(n))) || '抱枕', face: freeFace(), score: 0, bot: true, on: true, off: 0 }); mark(); }
    function remove(id) { const p = P(id); if (!p || st.phase !== 'lobby') return; st.players = st.players.filter(x => x !== p); mark(); }
    function online(id, yes, t) { const p = P(id); if (!p || p.bot || p.on === yes) return; p.on = yes; p.off = yes ? 0 : t; mark(); }

    /* ---- 流程 ---- */
    const others = ['pudding', 'sheep', 'tug', 'dream', 'alarm'];
    function start(len, t) {
      now = t; if (st.phase !== 'lobby' && st.phase !== 'end') return; if (st.players.filter(on).length < 2) return;
      if (LENGTHS[len]) st.len = len; st.players = st.players.filter(on); for (const p of st.players) p.score = 0;
      st.plan = [...shuffle(others).slice(0, LENGTHS[st.len] - 1), 'pillow']; st.round = 0; st.stats = {}; intro();
    }
    function intro() { st.phase = 'intro'; st.res = null; st.g = { id: st.plan[st.round], who: (st.players.filter(on).length > 1 ? st.players.filter(on) : st.players).map(p => p.id), ready: [] }; st.until = now + 14000; rt = null; priv = {}; mark(); }
    function lobby() { st.phase = 'lobby'; st.g = null; st.res = null; st.round = 0; st.plan = []; st.until = 0; for (const p of st.players) p.score = 0; mark(); }
    function play() {
      const g = st.g; st.phase = 'play'; g.ready = []; g.seed = Math.floor(rnd() * 2 ** 31); g.t0 = now + 600; priv = { bot: {} }; rt = null; RULES[g.id].init(g); mark();
    }
    /* groups：名次由前到後，同一組是並列 */
    function finish(groups, extra = {}) {
      const g = st.g, last = st.round === st.plan.length - 1, k = last && st.plan.length > 1 ? 2 : 1, gain = {}; let place = 0; const rank = {};
      for (const grp of groups) { if (!grp.length) continue; for (const id of grp) { rank[id] = place + 1; gain[id] = PTS[Math.min(place, 3)] * k; } place += grp.length; }
      for (const id in gain) { const p = P(id); if (p) p.score += gain[id]; if (rank[id] === 1) stat(id, 'win'); }
      st.phase = 'result'; st.res = { game: g.id, rank, gain, k, last, ...extra }; st.until = now + 9000; mark();
    }
    function next() { if (st.round < st.plan.length - 1) { st.round++; intro(); } else { st.phase = 'end'; st.g = null; st.until = 0; st.res = { awards: awards() }; mark(); } }
    function awards() {
      const A = [['hit', '枕頭機關槍', n => `丟中 ${n} 次`], ['hurt', '人體抱枕', n => `被砸了 ${n} 下`], ['block', '棉被堡壘', n => `擋掉 ${n} 顆枕頭`], ['caught', '媽媽的最愛', n => `被抓到 ${n} 次`], ['beat', '節奏之神', n => `${n} 次剛剛好`], ['fool', '手比腦快', n => `按錯 ${n} 次`], ['clash', '冤家路窄', n => `枕頭相撞 ${n} 次`], ['same', '心電感應', n => `和大家想的一樣 ${n} 次`]];
      const got = new Set(), out = [];
      for (const [k, name, say] of shuffle(A)) { let best = null, n = k === 'hit' || k === 'hurt' || k === 'beat' ? 2 : 1; for (const p of shuffle(st.players)) { const v = st.stats[p.id]?.[k] || 0; if (v > n && !got.has(p.id) || v === n && !best && !got.has(p.id)) { best = p; n = v; } } if (best) { got.add(best.id); out.push({ id: best.id, name, say: say(n) }); } if (out.length > 4) break; }
      return out;
    }
    const alive = g => g.who.filter(id => g.hp[id] > 0), live = g => g.who.filter(id => on(P(id)));
    /* 電腦玩家：每個決定先抽一個思考時間，時間到才做 */
    const botDo = (key, a, b, fn) => { const x = priv.bot[key] ||= { at: now + a + rnd() * (b - a) }; if (!x.done && now >= x.at) { x.done = true; fn(); } };

    const RULES = {
      pillow: {
        init(g) { const h = g.who.length <= 4 ? 4 : 3; g.max = h; g.hp = {}; g.big = {}; g.hid = {}; g.itch = null; g.out = []; for (const id of g.who) g.hp[id] = h; g.turn = 0; this.ask(g); },
        ask(g) { g.turn++; g.step = 'pick'; g.ready = []; g.log = null; g.dawn = g.turn >= 8; st.until = now + (g.turn === 1 ? 17000 : 13000); priv = { bot: {}, act: {}, bite: {}, at: now }; mark(); },
        ok(g, id, v) { if (v.a === 'throw') return v.to !== id && g.hp[v.to] > 0 && g.who.includes(v.to); if (v.a === 'hide') return g.hid[id] !== g.turn - 1 && g.itch !== id; return v.a === 'load' && !g.big[id]; },
        act(g, id, v) {
          if (g.step !== 'pick') return;
          if (g.hp[id] > 0) { if (!this.ok(g, id, v)) return; priv.act[id] = v.a === 'throw' ? { a: 'throw', to: v.to } : { a: v.a }; if (!g.ready.includes(id)) { g.ready.push(id); mark(); } priv.last = now; }
          else if (v.a === 'bite' && g.hp[v.to] > 0) { priv.bite[id] = v.to; if (!g.ready.includes(id)) { g.ready.push(id); mark(); } }
        },
        bot(g, id) {
          const foes = alive(g).filter(x => x !== id), can = a => this.ok(g, id, { a });
          if (!foes.length) return; const threat = foes.filter(x => g.big[x]).length, r = rnd();
          const lead = foes.filter(x => g.hp[x] === Math.max(...foes.map(y => g.hp[y]))), weak = foes.filter(x => g.hp[x] === 1), to = rnd() < .3 && weak.length ? pick(weak) : rnd() < .4 ? pick(lead) : pick(foes);
          if (g.big[id]) return this.act(g, id, r < .14 && can('hide') ? { a: 'hide' } : { a: 'throw', to });
          if (r < .24 - threat * .05 && can('hide')) return this.act(g, id, { a: 'hide' }); if (r < .44 && can('load')) return this.act(g, id, { a: 'load' }); this.act(g, id, { a: 'throw', to });
        },
        tick(g) {
          if (g.step === 'pick') {
            const A = alive(g), people = A.filter(id => !P(id)?.bot && on(P(id))), fast = !people.length;
            for (const id of g.who) if (P(id)?.bot) botDo('p' + id, fast ? 200 : 900, fast ? 700 : 4200, () => g.hp[id] > 0 ? this.bot(g, id) : this.act(g, id, { a: 'bite', to: pick(A) }));
            const all = A.every(id => priv.act[id] || !on(P(id)));
            if (now >= st.until || (all && now - priv.at > (fast ? 700 : 1500) && now - (priv.last || 0) > 900)) this.solve(g);
          } else if (now >= st.until) {
            const A = alive(g); if (A.length <= 1 || g.turn >= 14 || !A.some(id => on(P(id)))) return this.end(g); this.ask(g);
          }
        },
        solve(g) {
          const A = alive(g), act = {}, hits = [], extra = g.dawn ? 1 : 0; for (const id of A) act[id] = priv.act[id] && this.ok(g, id, priv.act[id]) ? priv.act[id] : { a: 'doze' };
          const dmg = {}, clashed = new Set();
          for (const id of shuffle(A)) {
            const v = act[id]; if (v.a !== 'throw') continue; const to = v.to, big = !!g.big[id], back = act[to], h = { from: id, to, big, r: 'hit', n: 0 };
            if (back.a === 'throw' && back.to === id && !!g.big[to] === big) { h.r = 'clash'; if (!clashed.has(to)) { clashed.add(id); stat(id, 'clash'); stat(to, 'clash'); } }
            else if (back.a === 'throw' && back.to === id && !big) h.r = 'swept'; // 小枕頭被大枕頭撞飛
            else if (back.a === 'hide' && !big) { h.r = 'block'; stat(to, 'block'); }
            else { h.n = (big ? back.a === 'hide' ? 1 : 2 : 1) + extra; if (back.a === 'hide') h.r = 'pierce'; dmg[to] = (dmg[to] || 0) + h.n; stat(id, 'hit'); stat(to, 'hurt'); }
            hits.push(h);
          }
          for (const id of A) { if (act[id].a === 'throw') g.big[id] = false; if (act[id].a === 'load') g.big[id] = true; if (act[id].a === 'hide') g.hid[id] = g.turn; }
          const was = { ...g.hp }, gone = []; for (const id in dmg) { g.hp[id] = Math.max(0, g.hp[id] - dmg[id]); if (!g.hp[id]) { gone.push(id); g.big[id] = false; } } if (gone.length) g.out.push(gone);
          const votes = Object.values(priv.bite).filter(id => g.hp[id] > 0); let itch = null; if (votes.length) { const c = {}; for (const v of votes) c[v] = (c[v] || 0) + 1; const m = Math.max(...Object.values(c)); itch = pick(Object.keys(c).filter(k => c[k] === m)); }
          g.itch = itch; g.step = 'show'; g.log = { act: Object.fromEntries(A.map(id => [id, act[id].a])), hits, gone, itch, was }; g.showAt = now; st.until = now + 1700 + hits.length * 170 + (gone.length ? 1300 : 700) + (itch ? 500 : 0); mark();
        },
        end(g) { const A = alive(g), by = {}; for (const id of A) (by[g.hp[id]] ||= []).push(id); finish([...Object.keys(by).sort((a, b) => b - a).map(k => by[k]), ...[...g.out].reverse()]); },
      },
      pudding: {
        init(g) { g.fin = []; g.t0 = now + 3000; st.until = g.t0 + 50000; priv = { bot: {}, pos: {}, plan: puddingPlan(g.seed), b: {} }; for (const id of g.who) priv.pos[id] = { x: 0, c: 0 }; },
        act(g, id, v) { const p = priv.pos[id]; if (!p || g.fin.includes(id) || now < g.t0) return; if (Number.isFinite(v.x)) p.x = Math.max(0, Math.min(1, v.x)); p.m = v.m ? 1 : 0; if (Number.isInteger(v.c) && v.c > p.c) { stat(id, 'caught', Math.min(9, v.c - p.c)); p.c = v.c; } if (p.x >= 1) this.done(g, id); },
        done(g, id) { g.fin.push(id); if (g.fin.length === 1) st.until = Math.min(st.until, now + 12000); mark(); },
        tick(g) {
          const t = now - g.t0, dt = Math.min(300, now - (priv.was || now)); priv.was = now;
          if (t > 0) for (const id of g.who) {
            if (!P(id)?.bot || g.fin.includes(id)) continue; const p = priv.pos[id], b = priv.b[id] ||= { run: 0, seg: -1 }, i = priv.plan.findIndex(s => t < s.end), s = priv.plan[i];
            if (b.seg !== i) { b.seg = i; b.stopAt = s.warn + 180 + rnd() * 560 + (rnd() < .13 ? 700 : 0); b.go = s.go + 150 + rnd() * 450; } if (t < (b.stun || 0)) { p.m = 0; continue; }
            const move = t >= b.go && t < Math.min(b.stopAt, s.stop + 400); if (move && t > s.stop + 120) { p.x = Math.max(0, p.x - .2); p.c++; stat(id, 'caught'); b.stun = t + 1300; b.stopAt = 0; p.m = 0; continue; }
            b.run = move ? b.run + dt : 0; p.m = move ? 1 : 0; if (move) p.x += speed(b.run) * dt * .93; if (p.x >= 1) { p.x = 1; this.done(g, id); }
          }
          if (now - (priv.rt || 0) > 140) { priv.rt = now; rt = { p: Object.fromEntries(g.who.map(id => [id, [+priv.pos[id].x.toFixed(3), priv.pos[id].m || 0, priv.pos[id].c]])) }; }
          if (now >= st.until || g.who.every(id => g.fin.includes(id) || !on(P(id)))) { const rest = g.who.filter(id => !g.fin.includes(id)).sort((a, b) => priv.pos[b].x - priv.pos[a].x), by = []; for (const id of rest) { const l = by.at(-1); if (l && Math.abs(priv.pos[l[0]].x - priv.pos[id].x) < .005) l.push(id); else by.push([id]); } finish([...g.fin.map(id => [id]), ...by]); }
        },
      },
      sheep: {
        init(g) { g.t0 = now + 1200; g.step = 'watch'; const p = sheepPlan(g.seed); st.until = g.t0 + p.end; priv = { bot: {}, ans: {}, n: p.n }; },
        act(g, id, v) { if (g.step === 'ask' && Number.isInteger(v.n) && v.n > 0 && v.n < 40) { priv.ans[id] = v.n; priv.last = now; if (!g.ready.includes(id)) { g.ready.push(id); mark(); } } },
        tick(g) {
          if (g.step === 'watch') { if (now >= st.until) { g.step = 'ask'; st.until = now + 12000; mark(); } return; }
          if (g.step === 'ask') { for (const id of g.who) if (P(id)?.bot) botDo(id, 1200, 5000, () => this.act(g, id, { n: Math.max(1, priv.n + pick([0, 0, 0, -1, 1, 1, -2, 2, 3])) })); if (now >= st.until || (live(g).every(id => priv.ans[id]) && now - priv.last > 1100)) { g.step = 'tell'; g.n = priv.n; g.ans = priv.ans; for (const id of g.who) if (priv.ans[id] === priv.n) stat(id, 'count'); st.until = now + 4200; mark(); } return; }
          if (now >= st.until) { const by = {}; for (const id of g.who) (by[g.ans[id] ? Math.abs(g.ans[id] - g.n) : 99] ||= []).push(id); finish(Object.keys(by).sort((a, b) => a - b).map(k => by[k])); }
        },
      },
      tug: {
        init(g) { const s = shuffle(g.who), h = Math.ceil(s.length / 2); g.team = [s.slice(0, h), s.slice(h)]; if (rnd() < .5) g.team.reverse(); g.pos = 0; g.t0 = now + 1500; g.beat = -1; st.until = g.t0 + beatAt(BEATS) + 1500; priv = { bot: {}, b: {}, nice: {} }; for (const id of g.who) if (P(id).bot) priv.nice[id] = .45 + rnd() * .35; },
        act(g, id, v) { if (!Number.isInteger(v.b) || v.b < 0 || v.b >= BEATS || v.b <= g.beat || !Number.isFinite(v.q)) return; const m = priv.b[v.b] ||= {}; if (m[id] === undefined) { m[id] = Math.max(-.3, Math.min(1, v.q)); if (v.q >= 1) stat(id, 'beat'); } },
        tick(g) {
          const t = now - g.t0, b = g.beat + 1; if (b < BEATS && t > beatAt(b) + 480) {
            const m = priv.b[b] || {}; for (const id in priv.nice) { m[id] = rnd() < priv.nice[id] * .55 ? 1 : rnd() < priv.nice[id] ? .6 : rnd() < .5 ? 0 : -.3; if (m[id] === 1) stat(id, 'beat'); }
            const avg = l => l.reduce((s, id) => s + (m[id] || 0), 0) / l.length; const pull = avg(g.team[1]) - avg(g.team[0]); g.beat = b; g.pos = Math.max(-1, Math.min(1, g.pos + pull * (.14 + b * .006))); rt = { pos: g.pos, b, m };
          }
          if (Math.abs(g.pos) >= 1 || g.beat >= BEATS - 1) { if (!priv.end) { priv.end = now + 900; return; } if (now >= priv.end) { const w = Math.abs(g.pos) < .02 ? -1 : g.pos > 0 ? 1 : 0; finish(w < 0 ? [g.who] : [g.team[w], g.team[1 - w]], { side: w }); } }
        },
      },
      dream: {
        init(g) { let q = QUESTIONS.map((_, i) => i).filter(i => !st.used.includes(i)); if (q.length < 3) { st.used = []; q = QUESTIONS.map((_, i) => i); } g.qs = shuffle(q).slice(0, 3); st.used.push(...g.qs); g.i = -1; g.sum = Object.fromEntries(g.who.map(id => [id, 0])); this.ask(g); },
        ask(g) { g.i++; g.q = QUESTIONS[g.qs[g.i]]; g.step = 'pick'; g.ready = []; g.ans = null; st.until = now + 13000; priv = { bot: {}, ans: {} }; mark(); },
        act(g, id, v) { if (g.step === 'pick' && [0, 1, 2, 3].includes(v.o)) { priv.ans[id] = v.o; priv.last = now; if (!g.ready.includes(id)) { g.ready.push(id); mark(); } } },
        tick(g) {
          if (g.step === 'pick') { for (const id of g.who) if (P(id)?.bot) botDo(id, 1500, 6000, () => this.act(g, id, { o: pick([0, 0, 0, 1, 1, 2, 2, 3]) })); if (now >= st.until || (live(g).every(id => id in priv.ans) && now - priv.last > 900)) { g.step = 'show'; g.ans = priv.ans; for (const id in g.ans) { const n = Object.values(g.ans).filter(o => o === g.ans[id]).length - 1; g.sum[id] += n; if (n) stat(id, 'same'); } st.until = now + 5200; mark(); } return; }
          if (now >= st.until) { if (g.i < 2) return this.ask(g); const by = {}; for (const id of g.who) (by[g.sum[id]] ||= []).push(id); finish(Object.keys(by).sort((a, b) => b - a).map(k => by[k]), { sum: g.sum }); }
        },
      },
      alarm: {
        init(g) { g.i = -1; g.sum = Object.fromEntries(g.who.map(id => [id, 0])); this.ask(g); },
        ask(g) { g.i++; g.step = 'wait'; g.t0 = now + 900; g.ms = null; const p = alarmPlan(g.seed, g.i); st.until = g.t0 + p.ring + 2600; priv = { bot: {}, ms: {}, p }; mark(); },
        act(g, id, v) { if (g.step !== 'wait' || priv.ms[id] !== undefined || !Number.isFinite(v.ms)) return; if (v.ms < 0) { priv.ms[id] = -1; stat(id, 'fool'); return; } if (now - g.t0 >= priv.p.ring - 400) priv.ms[id] = Math.max(80, Math.min(9999, Math.round(v.ms))); },
        tick(g) {
          if (g.step === 'wait') {
            const t = now - g.t0; if (t > priv.p.ring) for (const id of g.who) if (P(id)?.bot) { const b = priv.bot[id] ||= { ms: Math.round(300 + rnd() * 420), bad: rnd() < .07 * priv.p.fakes.length }; if (b.bad) this.act(g, id, { ms: -1 }); else if (t > priv.p.ring + b.ms) this.act(g, id, { ms: b.ms }); }
            if (now >= st.until || (t > priv.p.ring + 300 && live(g).every(id => priv.ms[id] !== undefined))) { g.step = 'show'; g.ms = priv.ms; const l = g.who.filter(id => g.ms[id] > 0).sort((a, b) => g.ms[a] - g.ms[b]); l.forEach((id, i) => { g.sum[id] += Math.max(1, 4 - i); }); g.first = l[0] || null; st.until = now + 3800; mark(); }
            return;
          }
          if (now >= st.until) { if (g.i < 3) return this.ask(g); const by = {}; for (const id of g.who) (by[g.sum[id]] ||= []).push(id); finish(Object.keys(by).sort((a, b) => b - a).map(k => by[k]), { sum: g.sum }); }
        },
      },
    };

    function act(id, v, t) {
      now = t; const g = st.g; if (!P(id) || !g || !g.who.includes(id) || !v || typeof v !== 'object') return;
      if (st.phase === 'intro') { if (v.ready && !g.ready.includes(id)) { g.ready.push(id); mark(); } return; }
      if (st.phase === 'play' && v.g === g.id) RULES[g.id].act(g, id, v);
    }
    function skip(t) { now = t; if (st.phase === 'result') next(); else if (st.phase === 'intro') play(); else if (st.phase === 'end') lobby(); }
    function tick(t) {
      now = t; if (st.phase === 'lobby') { for (const p of [...st.players]) if (!p.bot && !p.on && p.off && t - p.off > 25000) remove(p.id); return; }
      if (st.phase === 'intro') { const h = live(st.g).filter(id => !P(id).bot); if (t >= st.until || (h.length && h.every(id => st.g.ready.includes(id)))) play(); }
      else if (st.phase === 'play') RULES[st.g.id].tick(st.g);
      else if (st.phase === 'result' && t >= st.until) next();
    }
    /* 接手別人的房間：分數留著，正在玩的這一局重來 */
    function adopt(host, epoch, t) { now = t; st.host = host; st.epoch = epoch; for (const p of st.players) if (!p.bot) { p.on = p.id === host; p.off = p.on ? 0 : t; } if (st.phase === 'play' || st.phase === 'intro') { const who = st.g.who; intro(); st.g.who = who; } else if (st.phase === 'result') st.until = t + 9000; mark(); }
    return { st, join, addBot, remove, online, start, act, tick, skip, lobby, adopt, take() { const d = dirty; dirty = false; return d; }, takeRt() { const r = rt; rt = null; return r; }, peek: () => priv };
  }
  /* 偷布丁的速度：每毫秒走多少，按越久越快 */
  const speed = ms => (.000062 + Math.min(1, ms / 1500) * .000058);
  return { create, GAMES, MAX, LENGTHS, QUESTIONS, puddingPlan, sheepPlan, alarmPlan, beatAt, BEATS, speed, cleanName, seeded };
})();
if (typeof module !== 'undefined') module.exports = Engine;
