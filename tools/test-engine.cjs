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
    if (chaos && rnd() < .05) e.act(h[0], [{ g: g?.id, a: 'throw', to: h[0] }, { g: g?.id, x: 'a' }, null, { g: g?.id, o: 9 }, { g: g?.id, b: 1e9, q: 1 }, { g: g?.id, a: 'hide' }, { g: g?.id, n: 1.5 }][Math.floor(rnd() * 7)], t);
    if (g) for (const id of h) {
      if (s.phase === 'intro' && rnd() < .05) e.act(id, { ready: 1 }, t);
      if (s.phase !== 'play') continue;
      if (g.id === 'pillow' && g.step === 'pick' && !g.ready.includes(id) && rnd() < .06) { const f = g.who.filter(y => y !== id && g.hp[y] > 0); e.act(id, g.hp[id] > 0 ? { g: 'pillow', a: ['throw', 'throw', 'hide', 'load'][Math.floor(rnd() * 4)], to: f[Math.floor(rnd() * f.length)] } : { g: 'pillow', a: 'bite', to: f[0] }, t); }
      if (g.id === 'pudding') { x[id] = Math.min(1, (x[id] || 0) + rnd() * .012); e.act(id, { g: 'pudding', x: x[id], m: 1, c: 0 }, t); }
      if (g.id === 'sheep') e.act(id, { g: 'sheep', n: 10 + Math.floor(rnd() * 6) }, t);
      if (g.id === 'dream' && rnd() < .05) e.act(id, { g: 'dream', o: Math.floor(rnd() * 4) }, t);
      if (g.id === 'alarm' && g.step === 'wait' && t - g.t0 > E.alarmPlan(g.seed, g.i).ring + 300 + rnd() * 400) e.act(id, { g: 'alarm', ms: 300 + rnd() * 300 }, t);
      if (g.id === 'tug') { const b = g.beat + 1; if (t - g.t0 > E.beatAt(b)) e.act(id, { g: 'tug', b, q: rnd() }, t); }
    }
    if (g?.hp) for (const v of Object.values(g.hp)) assert(v >= 0);
    e.take(); const r = e.takeRt(); if (r) assert(JSON.stringify(r).length < 3000);
    assert(JSON.stringify(s).length < 9000, '狀態太大');
  }
  assert.equal(s.phase, 'end', `n=${n} 沒結束，停在 ${s.phase} ${s.g?.id}`); parties++; return s;
}
for (let n = 2; n <= 10; n++) for (let i = 0; i < 24; i++) run(n, [1, 2, n][i % 3] > n ? 2 : [1, 2, n][i % 3], ['full', 'short', 'pillow'][Math.floor(i / 3) % 3], n * 1000 + i, i % 2);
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
/* 羊的隻數 */
for (let i = 0; i < 500; i++) { const p = E.sheepPlan(i * 7919); assert.equal(p.l.filter(x => x.k === 'sheep').length, p.n); assert(p.end < 18500, p.end); } assert.equal(E.cleanName('  \u200b超級無敵長的名字啊啊  '), '超級無敵長的');
for (let i = 1; i < E.BEATS; i++) assert(E.beatAt(i) - E.beatAt(i - 1) > 480, '拍子太快 ' + i + ' ' + (E.beatAt(i) - E.beatAt(i - 1)));
console.log('通過', parties, '場派對；每局平均秒數（人數：秒）'); for (const k in out) console.log(E.GAMES[k].name, Object.entries(out[k]).map(([n, l]) => `${n}:${(l.reduce((a, b) => a + b) / l.length).toFixed(0)}`).join(' '));
