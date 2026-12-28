/* 規則測試：node tools/test-engine.cjs。用假時鐘跑很多場派對 */
const E = require('../src/engine.js'), assert = require('assert');
const out = {}; let parties = 0;
function run(n, humans, len, seed, chaos) {
  const rnd = E.seeded(seed), e = E.create({ rnd }), s = e.st; let t = 1e6, h = [];
  for (let i = 0; i < humans; i++) { assert.equal(e.join({ id: 'human-' + i, name: '人' + i, face: i }), ''); h.push('human-' + i); }
  while (s.players.length < n) e.addBot(); assert.equal(new Set(s.players.map(p => p.face)).size, n);
  e.start(len, t); let phase = '', t1 = t, x = {}, caught = {};
  for (let k = 0; k < 60000 && s.phase !== 'end'; k++) {
    t += 100; e.tick(t); const key = s.phase + s.round; if (key !== phase) { if (phase.startsWith('play')) { const id = s.res?.game; if (id) (out[id] ||= {})[n] ||= [], out[id][n].push((t - t1) / 1000); } if (s.phase === 'result') { const g = s.g; assert.deepEqual(Object.keys(s.res.rank).sort(), [...g.who].sort(), g.id + ' 每個人都要有名次'); assert.equal(Math.min(...Object.values(s.res.rank)), 1); } phase = key; t1 = t; x = {}; }
    const g = s.g; if (chaos && rnd() < .002) { const id = h[1]; if (id) e.online(id, rnd() < .5, t); }
    if (chaos && rnd() < .05) e.act(h[0], [{ g: g?.id, a: 'throw', to: h[0] }, { g: g?.id, x: 'a' }, null, { g: g?.id, o: 9 }, { g: g?.id, b: 1e9, q: 1 }, { g: g?.id, a: 'hide' }, { g: g?.id, n: 1.5 }, { g: g?.id, s: [9, 'x'] }, { g: g?.id, s: 'abc' }, { g: g?.id, o: -1, ms: 'x' }][Math.floor(rnd() * 10)], t);
    if (g) for (const id of h) {
      if (s.phase === 'intro' && rnd() < .05) e.act(id, { ready: 1 }, t);
      if (s.phase !== 'play') continue;
      if (g.id === 'pillow' && g.step === 'pick' && !g.ready.includes(id) && rnd() < .06) { const f = g.who.filter(y => y !== id && g.hp[y] > 0); e.act(id, g.hp[id] > 0 ? { g: 'pillow', a: ['throw', 'throw', 'hide', 'load'][Math.floor(rnd() * 4)], to: f[Math.floor(rnd() * f.length)] } : { g: 'pillow', a: 'bite', to: f[0] }, t); }
      if (g.id === 'pudding') { x[id] = Math.min(1, (x[id] || 0) + rnd() * .012); e.act(id, { g: 'pudding', x: x[id], m: 1, c: 0 }, t); }
      if (g.id === 'sheep') e.act(id, { g: 'sheep', n: 10 + Math.floor(rnd() * 6) }, t);
      if (g.id === 'dream' && rnd() < .05) e.act(id, { g: 'dream', o: Math.floor(rnd() * 4) }, t);
      if (g.id === 'alarm' && g.step === 'wait' && t - g.t0 > E.alarmPlan(g.seed, g.i).ring + 300 + rnd() * 400) e.act(id, { g: 'alarm', ms: 300 + rnd() * 300 }, t);
      if (E.PLANS[g.id] && g.step === 'ask' && rnd() < .04) { const p = E.PLANS[g.id](g.seed, g.i); e.act(id, g.id === 'snore' ? { g: g.id, s: p.seq.slice(0, 1 + Math.floor(rnd() * p.seq.length)) } : { g: g.id, o: Math.floor(rnd() * p.n), ms: rnd() * 3000 }, t); }
      if (g.id === 'tug') { const b = g.beat + 1; if (t - g.t0 > E.beatAt(b)) e.act(id, { g: 'tug', b, q: rnd() }, t); }
    }
    if (g?.hp) for (const v of Object.values(g.hp)) assert(v >= 0);
    e.take(); const r = e.takeRt(); if (r) assert(JSON.stringify(r).length < 3000);
    assert(JSON.stringify(s).length < 9000, '狀態太大');
  }
  assert.equal(s.phase, 'end', `n=${n} 沒結束，停在 ${s.phase} ${s.g?.id}`); parties++; return s;
}
for (let n = 2; n <= 10; n++) for (let i = 0; i < 32; i++) run(n, [1, 2, n][i % 3] > n ? 2 : [1, 2, n][i % 3], ['full', 'short', 'pillow', 'all'][Math.floor(i / 3) % 4], n * 1000 + i, i % 2);
/* 枕頭大戰的每一種相遇 */
function duel(a, b, setup = () => {}) { const e = E.create({ rnd: E.seeded(5) }), s = e.st; e.join({ id: 'aaaa', name: 'A' }); e.join({ id: 'bbbb', name: 'B' }); let t = 1000; e.start('pillow', t); e.act('aaaa', { ready: 1 }, t); e.act('bbbb', { ready: 1 }, t); e.tick(t); const g = s.g; setup(g); e.act('aaaa', { g: 'pillow', ...a }, t); e.act('bbbb', { g: 'pillow', ...b }, t); e.tick(t + 20000); assert.equal(g.step, 'show'); return g; }
const T = to => ({ a: 'throw', to }), hp = g => [g.hp.aaaa, g.hp.bbbb];
assert.deepEqual(hp(duel(T('bbbb'), T('aaaa'))), [4, 4]); assert.deepEqual(hp(duel(T('bbbb'), { a: 'hide' })), [4, 4]); assert.deepEqual(hp(duel(T('bbbb'), { a: 'load' })), [4, 3]);
const big = g => { g.big.aaaa = true; }; assert.deepEqual(hp(duel(T('bbbb'), T('aaaa'), big)), [4, 2]); assert.deepEqual(hp(duel(T('bbbb'), { a: 'hide' }, big)), [4, 3]); assert.equal(duel(T('bbbb'), { a: 'hide' }, big).big.aaaa, false);
let g = duel(T('bbbb'), { a: 'hide' }, g => { g.hid.bbbb = 0; }); assert.equal(g.log.act.bbbb, 'doze', '不能連躲'); assert.deepEqual(hp(g), [4, 3]);
g = duel(T('bbbb'), { a: 'hide' }, g => { g.itch = 'bbbb'; }); assert.deepEqual(hp(g), [4, 3], '被蚊子叮不能躲');
/* 滿員、機器人讓位、接手 */
{ const e = E.create(); for (let i = 0; i < 9; i++) e.join({ id: 'p-00' + i, name: 'x' }); e.addBot(); assert.equal(e.st.players.length, 10); assert.equal(e.join({ id: 'late-1', name: '晚到' }), ''); assert.equal(e.st.players.length, 10); assert(!e.st.players.some(p => p.bot)); assert.equal(e.join({ id: 'late-2', name: '太晚' }), 'full');
  e.start('full', 1000); e.act('p-000', { ready: 1 }, 1000); e.skip(2000); assert.equal(e.st.phase, 'play'); const f = E.create({ state: e.st }); f.adopt('p-001', 1, 5000); assert.equal(f.st.phase, 'intro'); assert.equal(f.st.g.who.length, 10); assert.equal(f.st.players.filter(p => p.on).length, 1); }
/* 看完再答的五個遊戲：照著演一遍，確認答案是對的、選項不重複、三輪都不會太久 */
for (let q = 0; q < 3000; q++) for (const id in E.PLANS) for (let i = 0; i < 3; i++) {
  const p = E.PLANS[id](q * 700001, i), x = p.opts?.[p.right]; assert.deepEqual(p, E.PLANS[id](q * 700001, i)); assert(p.end < 11500, id + p.end); if (id !== 'snore') assert(p.right >= 0 && p.right < p.n); if (p.opts) assert.equal(new Set(p.opts).size, p.n);
  if (id === 'cups') { const l = Array.from({ length: p.n }, (_, k) => k === p.from); for (const [a, b] of p.swaps) { assert.notEqual(a, b); [l[a], l[b]] = [l[b], l[a]]; } assert(l[p.right]); }
  if (id === 'gone') { assert(p.before.includes(x) && !p.after.includes(x)); assert.equal(p.after.length, p.before.length - 1); p.opts.forEach(o => o === x || assert(p.after.includes(o))); assert.equal(p.n, 4); }
  if (id === 'window') { assert.equal(p.n, 4); const c = o => p.seq.filter(y => y === o).length; if (p.ask === 'none') p.opts.forEach(o => assert.equal(c(o), o === x ? 0 : 1)); if (p.ask === 'twice') { p.opts.forEach(o => assert.equal(c(o), o === x ? 2 : 1)); assert(p.seq.every((y, k) => y !== p.seq[k + 1])); } if (p.ask === 'first') assert.equal(p.seq[0], x); if (p.ask === 'last') assert.equal(p.seq.at(-1), x); if (p.ask === 'after') { assert.equal(p.seq[p.seq.indexOf(p.who) + 1], x); assert(!p.opts.includes(p.who)); } }
  if (id === 'peek') assert(p.at + p.d < p.end); if (id === 'snore') assert.equal(p.seq.length, [4, 6, 8][i]);
}
/* 計分：答對 2 分、最快多 1 分，答了不能改；打呼照對幾個算幾分 */
function quizOne(id, a, b) { const e = E.create({ rnd: E.seeded(3) }), s = e.st; e.join({ id: 'aaaa', name: 'A' }); e.join({ id: 'bbbb', name: 'B' }); let t = 1000; e.start('short', t); s.plan[0] = s.g.id = id; e.skip(t); const p = E.PLANS[id](s.g.seed, 0); e.act('aaaa', { g: id, ...a(p) }, t); assert.equal(s.g.ready.length, 0, '還在看的時候不能答'); t = s.until; e.tick(t); assert.equal(s.g.step, 'ask'); assert(!s.g.ans, '答案不能先公開'); for (const v of [].concat(a(p))) e.act('aaaa', { g: id, ...v }, t); for (const v of [].concat(b(p))) e.act('bbbb', { g: id, ...v }, t); e.tick(t + 800); assert.equal(s.g.step, 'tell'); return [s.g.sum.aaaa, s.g.sum.bbbb]; }
for (const id of ['cups', 'gone', 'window', 'peek']) { const ok = ms => p => ({ o: p.right, ms }), bad = p => ({ o: (p.right + 1) % p.n, ms: 200 }); assert.deepEqual(quizOne(id, ok(900), ok(800)), [2, 3]); assert.deepEqual(quizOne(id, bad, ok(5000)), [0, 3]); assert.deepEqual(quizOne(id, p => [bad(p), ok(1)(p)], ok(900)), [0, 3]); }
assert.deepEqual(quizOne('snore', p => [1, 2, 3, 4].map(n => ({ s: p.seq.slice(0, n) })), p => ({ s: [p.seq[0], (p.seq[1] + 1) % 4] })), [4, 1]);
/* 排班：全部玩一輪不重複，三局一定有一個眼力的；連玩兩晚會先出沒玩過的 */
{ const e = E.create({ rnd: E.seeded(9) }); e.join({ id: 'aaaa', name: 'A' }); e.addBot(); e.start('all', 1); assert.equal(new Set(e.st.plan).size, 11); assert.equal(e.st.plan.at(-1), 'pillow'); for (let q = 0; q < 200; q++) { const f = E.create({ rnd: E.seeded(q) }); f.join({ id: 'aaaa', name: 'A' }); f.addBot(); f.start('short', 1); assert.equal(f.st.plan.filter(x => E.EYES.includes(x)).length, 1); f.st.phase = 'lobby'; f.start('full', 1); assert.equal(f.st.plan.filter(x => E.EYES.includes(x)).length, 3); f.st.plan.forEach(x => { f.st.seen[x] = 1; }); const old = [...f.st.plan]; f.st.phase = 'lobby'; f.start('full', 1); assert.equal(f.st.plan.filter(x => E.EYES.includes(x) && old.includes(x)).length, 0); } }
/* 羊的隻數 */
for (let i = 0; i < 500; i++) { const p = E.sheepPlan(i * 7919); assert.equal(p.l.filter(x => x.k === 'sheep').length, p.n); assert(p.end < 18500, p.end); } assert.equal(E.cleanName('  \u200b超級無敵長的名字啊啊  '), '超級無敵長的');
for (let i = 1; i < E.BEATS; i++) assert(E.beatAt(i) - E.beatAt(i - 1) > 480, '拍子太快 ' + i + ' ' + (E.beatAt(i) - E.beatAt(i - 1)));
console.log('通過', parties, '場派對；每局平均秒數（人數：秒）'); for (const k in out) console.log(E.GAMES[k].name, Object.entries(out[k]).map(([n, l]) => `${n}:${(l.reduce((a, b) => a + b) / l.length).toFixed(0)}`).join(' '));
