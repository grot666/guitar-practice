// 布鲁斯 / 爵士音阶入门的乐理测试：node tests/blues.test.mjs
//   音阶音（多个调）· 指板位置与把位 · 12 小节布鲁斯 / ii–V–I 的和弦 · 伴奏数据 · 乐句落在音阶里
import * as B from '../js/blues.js';
import { OPEN_MIDI } from '../js/songs.js';
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('  ✗ ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}：得到 ${JSON.stringify(a)}，应为 ${JSON.stringify(b)}`);
const names = (scale, key) => B.scaleNotes(scale, key).map((n) => n.name).join(' ');
const mod = (n) => ((n % 12) + 12) % 12;
const fretKey = (n) => `${n.string}/${n.fret}`;

console.log('== 音阶公式');
const FORMULA = { minorPent: [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10], majorBlues: [0, 2, 3, 4, 7, 9], mixolydian: [0, 2, 4, 5, 7, 9, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
for (const id of B.SCALE_IDS) {
  eq(B.SCALES[id].steps, FORMULA[id], `${id} 公式`);
  ok(B.SCALES[id].labels.length === B.SCALES[id].steps.length, `${id} 级数标签数量`);
  ok(B.SCALES[id].desc.length > 10 && B.SCALES[id].name, `${id} 有中文名和说明`);
}
eq(B.SCALES.blues.labels, ['1', 'b3', '4', 'b5', '5', 'b7'], '布鲁斯音阶级数');
eq(B.SCALES.blues.blue, [3], '布鲁斯音阶的蓝调音是 b5');
eq(B.SCALES.majorBlues.blue.map((i) => B.SCALES.majorBlues.labels[i]), ['b3'], '大调布鲁斯的蓝调音是 b3');
ok(B.SCALES.mixolydian.chord === 'dom7' && B.SCALES.dorian.chord === 'min7', '混合利底亚配属七，多利亚配小七');

console.log('== 多个调里的音阶音（音名按级数拼写）');
const EXPECT = {
  'blues A': 'A C D Eb E G', 'blues E': 'E G A Bb B D', 'blues G': 'G Bb C Db D F', 'blues D': 'D F G Ab A C',
  'blues C': 'C Eb F Gb G Bb', 'blues B': 'B D E F F# A', 'blues F#': 'F# A B C C# E', 'blues Bb': 'Bb Db Eb E F Ab',
  'minorPent A': 'A C D E G', 'minorPent E': 'E G A B D', 'minorPent D': 'D F G A C',
  'majorBlues A': 'A B C C# E F#', 'majorBlues G': 'G A Bb B D E', 'majorBlues C': 'C D Eb E G A',
  'mixolydian A': 'A B C# D E F# G', 'mixolydian G': 'G A B C D E F', 'mixolydian C': 'C D E F G A Bb', 'mixolydian D': 'D E F# G A B C',
  'dorian A': 'A B C D E F# G', 'dorian D': 'D E F G A B C', 'dorian E': 'E F# G A B C# D', 'dorian G': 'G A Bb C D E F',
};
for (const [k, v] of Object.entries(EXPECT)) { const [s, key] = k.split(' '); eq(names(s, key), v, `${key} ${s}`); }
for (const id of B.SCALE_IDS) for (const key of B.KEYS) {
  const ns = B.scaleNotes(id, key);
  ok(ns[0].pc === B.KEY_PC[key] && ns[0].isRoot, `${key} ${id} 第 1 个音是主音`);
  ok(new Set(ns.map((n) => n.pc)).size === ns.length, `${key} ${id} 音不重复`);
  ok(ns.every((n, i) => n.pc === mod(B.KEY_PC[key] + B.SCALES[id].steps[i])), `${key} ${id} 音级 = 主音 + 公式`);
  ok(ns.every((n) => B.pcOfName(n.name) === n.pc), `${key} ${id} 音名与音级一致：${names(id, key)}`);
  ok(ns.every((n) => !/bb|##|^(Cb|Fb|E#|B#)/.test(n.name)), `${key} ${id} 没有难读的拼写：${names(id, key)}`);
}
ok(B.scaleNotes('blues', 'A').filter((n) => n.isBlue).map((n) => n.name).join() === 'Eb', 'A 布鲁斯的蓝调音 = Eb');
ok(B.scaleNotes('majorBlues', 'A').filter((n) => n.isBlue).map((n) => n.name).join() === 'C', 'A 大调布鲁斯的蓝调音 = C（b3）');
{ const r = B.octaveRun('blues', 'A'); eq(r, [57, 60, 62, 63, 64, 67, 69], 'A 布鲁斯上行一个八度（A3 起）'); }
for (const key of B.KEYS) for (const id of B.SCALE_IDS) {
  const r = B.octaveRun(id, key);
  ok(r[0] >= 52 && r[0] <= 63 && r[r.length - 1] === r[0] + 12, `${key} ${id} 试听音区 E3–D#4，到高八度主音收`);
  ok(r.every((m, i) => i === 0 || m > r[i - 1]), `${key} ${id} 试听音阶严格上行`);
}

console.log('== 指板映射（标准调弦）');
eq([6, 5, 4, 3, 2, 1].map((s) => OPEN_MIDI[s]), [40, 45, 50, 55, 59, 64], '标准调弦 E A D G B E');
eq(B.midiAt(6, 5), 45, '6 弦 5 品 = A2'); eq(B.midiAt(1, 5), 69, '1 弦 5 品 = A4'); eq(B.midiAt(3, 4), 59, '3 弦 4 品 = B3');
for (const id of B.SCALE_IDS) for (const key of ['A', 'E', 'Bb', 'F#']) {
  const fn = B.fretNotes(id, key), pcs = B.scalePcs(id, key);
  ok(fn.every((n) => pcs.has(mod(B.midiAt(n.string, n.fret))) && n.midi === B.midiAt(n.string, n.fret)), `${key} ${id} 指板上的音都在音阶里`);
  // 反过来：音阶里的每个音，每根弦 0–15 品上一个都不能漏
  let want = 0; for (const s of B.STRINGS) for (let f = 0; f <= B.FRET_MAX; f++) if (pcs.has(mod(B.midiAt(s, f)))) want++;
  ok(fn.length === want, `${key} ${id} 指板音数 ${fn.length} = ${want}`);
}
{
  const rootsA = B.fretNotes('blues', 'A').filter((n) => n.isRoot).map(fretKey);
  for (const k of ['6/5', '5/0', '5/12', '4/7', '3/2', '3/14', '2/10', '1/5']) ok(rootsA.includes(k), `A 的主音在 ${k}`);
  ok(rootsA.length === 8, `A 主音共 8 个（0–15 品），得到 ${rootsA.length}`);
  eq(B.rootFret6('A'), 5, 'A 在 6 弦 5 品'); eq(B.rootFret6('E'), 0, 'E 在 6 弦空弦'); eq(B.rootFret6('G'), 3, 'G 在 6 弦 3 品'); eq(B.rootFret6('Eb'), 11, 'Eb 在 6 弦 11 品');
  const blueA = B.fretNotes('blues', 'A').filter((n) => n.isBlue).map(fretKey);
  for (const k of ['5/6', '3/8', '4/1', '2/4']) ok(blueA.includes(k), `A 蓝调音 Eb 在 ${k}`);
}

console.log('== 把位（方框）');
const MIN_PENT_A_BOX1 = '6/5 6/8 5/5 5/7 4/5 4/7 3/5 3/7 2/5 2/8 1/5 1/8';
for (const id of B.SCALE_IDS) for (const key of B.KEYS) {
  const ps = B.positions(id, key);
  ok(ps.length === 5, `${key} ${id} 有 5 个位置，得到 ${ps.length}`);
  ok(ps[0].classic && ps.slice(1).every((p) => !p.classic), `${key} ${id} 只有位置 1 是经典方框`);
  ok(ps.every((p, i) => p.id === i + 1 && p.lo >= 0 && p.hi <= B.FRET_MAX && p.hi > p.lo), `${key} ${id} 位置范围在 0–15 品内`);
  const fam = B.SCALES[id].family;
  const want1 = fam === 'minor' ? B.rootFret6(key) : mod(B.rootFret6(key) - 3);
  ok(ps[0].lo === want1, `${key} ${id} 位置 1 从 ${want1} 品开始，得到 ${ps[0].lo}`);
  // 每个位置：所有音都属于音阶；七声音阶之外的音阶，每根弦至少 2 个音
  for (const p of ps) {
    const n = B.positionNotes(id, key, p.id), pcs = B.scalePcs(id, key);
    ok(n.length > 0 && n.every((x) => pcs.has(x.pc)), `${key} ${id} 位置 ${p.id} 都是音阶里的音`);
    ok(B.STRINGS.every((s) => n.filter((x) => x.string === s).length >= 2), `${key} ${id} 位置 ${p.id} 每根弦至少 2 个音`);
    const run = B.positionRun(id, key, p.id);
    ok(run.every((x, i) => i === 0 || x.midi > run[i - 1].midi), `${key} ${id} 位置 ${p.id} 的一遍严格上行（同音高只留一个）`);
  }
  // 五个位置合起来要盖住音阶的每个音级
  const covered = new Set(ps.flatMap((p) => B.positionNotes(id, key, p.id).map((x) => x.pc)));
  ok([...B.scalePcs(id, key)].every((pc) => covered.has(pc)), `${key} ${id} 五个位置覆盖全部音级`);
}
eq(B.positionNotes('minorPent', 'A', 1).map(fretKey).sort().join(' '), MIN_PENT_A_BOX1.split(' ').sort().join(' '), 'A 小调五声 Box 1 = 5–8 品那一套（12 个音）');
eq(B.positions('minorPent', 'A').map((p) => [p.lo, p.hi]), [[5, 8], [7, 10], [9, 13], [12, 15], [2, 5]], 'A 小调五声的 5 个位置');
eq(B.positionNotes('blues', 'A', 1).map(fretKey).sort().join(' '), (MIN_PENT_A_BOX1 + ' 5/6 3/8').split(' ').sort().join(' '), 'A 布鲁斯 Box 1 = 小调五声 Box 1 + 蓝调音 Eb（5 弦 6 品、3 弦 8 品）');
{
  const run = B.positionRun('minorPent', 'A', 1);
  eq(run.map((n) => n.name).join(' '), 'A C D E G A C D E G A C', 'A 小调五声 Box 1 上行音名');
  eq(run.map((n) => n.midi), [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72], 'A 小调五声 Box 1 上行 MIDI（A2 → C5）');
  eq(B.runSequence(run.slice(0, 3), 'up').map((n) => n.midi), [45, 48, 50], '上行');
  eq(B.runSequence(run.slice(0, 3), 'down').map((n) => n.midi), [50, 48, 45], '下行');
  eq(B.runSequence(run.slice(0, 3), 'both').map((n) => n.midi), [45, 48, 50, 48, 45], '上下行：最高音只弹一次');
  eq(B.positionRun('blues', 'A', 1).map((n) => n.name).join(' '), 'A C D Eb E G A C D Eb E G A C', 'A 布鲁斯 Box 1 上行音名（含蓝调音 Eb）');
  ok(B.positionRun('blues', 'A', 1).some((n) => n.isBlue && n.name === 'Eb'), '布鲁斯 Box 1 的一遍里包含蓝调音 Eb');
  ok(B.positionRun('mixolydian', 'A', 1).length >= 14, '混合利底亚的一遍至少 14 个音');
}
// 开放位置（E 小调五声 Box 1 含空弦）
eq(B.positionNotes('minorPent', 'E', 1).filter((n) => n.fret === 0).map((n) => n.string).sort().join(''), '123456', 'E 小调五声 Box 1 每根弦空弦都在里面');

console.log('== 12 小节布鲁斯与 ii–V–I');
const nm = (arr) => arr.map((c) => c.name).join(' ');
eq(nm(B.blues12('A')), 'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7', 'A 12 小节布鲁斯');
eq(nm(B.blues12('A', { quickChange: true })), 'A7 D7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7', 'A 快变');
eq(nm(B.blues12('C')), 'C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7', 'C 12 小节布鲁斯');
eq(nm(B.blues12('E')), 'E7 E7 E7 E7 A7 A7 E7 E7 B7 A7 E7 B7', 'E 12 小节布鲁斯');
eq(nm(B.blues12('Bb')), 'Bb7 Bb7 Bb7 Bb7 Eb7 Eb7 Bb7 Bb7 F7 Eb7 Bb7 F7', 'Bb 12 小节布鲁斯');
eq(B.blues12('A').map((c) => c.roman), ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'], '级数标注');
ok(B.blues12('G').length === 12 && B.blues12('G').every((c, i) => c.bar === i && c.quality === 'dom7'), '12 个小节、全是属七和弦');
eq(nm(B.iiVI('C')), 'Dm7 G7 Cmaj7 Cmaj7', 'C 的 ii–V–I');
eq(nm(B.iiVI('A')), 'Bm7 E7 Amaj7 Amaj7', 'A 的 ii–V–I');
eq(nm(B.iiVI('Bb')), 'Cm7 F7 Bbmaj7 Bbmaj7', 'Bb 的 ii–V–I');
eq(nm(B.iiVI('F')), 'Gm7 C7 Fmaj7 Fmaj7', 'F 的 ii–V–I');
eq(B.iiVI('C').map((c) => c.roman), ['iim7', 'V7', 'Imaj7', 'Imaj7'], 'ii–V–I 级数标注');
for (const key of B.KEYS) for (const c of [...B.blues12(key), ...B.iiVI(key)]) {
  const want = { dom7: [0, 4, 7, 10], min7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] }[c.quality].map((s) => mod(c.rootPc + s));
  ok(JSON.stringify(c.tones) === JSON.stringify(want), `${key} ${c.name} 和弦组成音`);
}
eq(nm(B.progression('vamp', 'A', { scaleId: 'mixolydian' })), 'A7 A7', 'A 混合利底亚：A7 循环');
eq(nm(B.progression('vamp', 'A', { scaleId: 'dorian' })), 'Am7 Am7', 'A 多利亚：Am7 循环');
eq(B.chordScaleHint(B.iiVI('C')[0]).scaleId, 'dorian', 'IIm7 → 多利亚'); eq(B.chordScaleHint(B.iiVI('C')[1]).scaleId, 'mixolydian', 'V7 → 混合利底亚');
// 两个音阶的音正好是配套和弦的组成音再加经过音
for (const key of B.KEYS) {
  ok(B.scaleNotes('mixolydian', key).filter((n) => n.isChordTone).every((n) => B.progression('vamp', key, { scaleId: 'mixolydian' })[0].tones.includes(n.pc)), `${key} 混合利底亚的和弦内音 = A7 类和弦的音`);
  ok(B.scaleNotes('dorian', key).filter((n) => n.isChordTone).every((n) => B.progression('vamp', key, { scaleId: 'dorian' })[0].tones.includes(n.pc)), `${key} 多利亚的和弦内音 = m7 和弦的音`);
}

console.log('== 伴奏：低音 / 和弦 / 鼓');
for (const key of ['A', 'C', 'E', 'Bb']) for (const [prog, style] of [[B.blues12(key), 'blues'], [B.iiVI(key), 'jazz']]) {
  prog.forEach((c, i) => {
    const next = prog[(i + 1) % prog.length], line = B.bassLine(c, next, style);
    ok(line.length === 4 && mod(line[0]) === c.rootPc, `${key} ${c.name} 低音第 1 拍是根音`);
    ok(line.every((m) => m >= 40 && m <= 62), `${key} ${c.name} 低音在 E2–D4 内`);
    if (style === 'jazz' && next.rootPc !== c.rootPc) ok(Math.abs(line[3] - ((next.rootPc - 4 + 120) % 12 + 40)) === 1, `${key} ${c.name} 低音最后一拍半音接近下一个和弦根音`);
    const v = B.compVoicing(c);
    ok(v.length === 4 && v.every((m, j) => j === 0 || m > v[j - 1]) && v.every((m) => m >= 43 && m <= 74), `${key} ${c.name} 伴奏和弦从低到高、音区合适：${v}`);
    ok(v.every((m) => c.tones.includes(mod(m))) && new Set(v.map(mod)).size === 4, `${key} ${c.name} 伴奏和弦的音 = 和弦组成音`);
  });
}
eq(B.bassLine(B.blues12('A')[0], B.blues12('A')[1], 'blues'), [45, 49, 52, 54], 'A7 布鲁斯低音：A C# E F#');
for (const style of ['blues', 'jazz']) {
  let sub1 = 0, any = 0;
  for (let b = 0; b < 4; b++) for (let s = 0; s < 3; s++) { const h = B.drumHits(style, b, s); if (s === 1 && h.length) sub1++; if (h.length) any++; ok(h.every((x) => ['kick', 'snare', 'hat', 'ride'].includes(x.kind) && x.vol > 0 && x.vol < 1), `${style} 鼓点合法`); }
  ok(sub1 === 0, `${style}：摇摆时第 2 个三连音不弹（只弹第 1、3 个，比例 2:1）`);
  ok(any >= 6, `${style}：整小节有足够的鼓点`);
}
ok(B.drumHits('blues', 1, 0).some((h) => h.kind === 'snare') && !B.drumHits('blues', 0, 0).some((h) => h.kind === 'snare'), '布鲁斯：军鼓在 2、4 拍');
ok(B.drumHits('jazz', 0, 2).length === 0 && B.drumHits('jazz', 1, 2).some((h) => h.kind === 'ride'), '爵士：ride 的「叮—叮-嗒—叮」在 2、4 拍后半拍');
ok(B.compHit('blues', 1, 0) && B.compHit('blues', 0, 1) === null && B.compHit('jazz', 2, 0) && B.compHit('jazz', 2, 1) === null, '和弦时机：布鲁斯 1、2、4 拍；爵士每拍');

console.log('== 乐句');
ok(B.LICKS.length >= 3 && B.LICKS.length <= 4, `乐句数量 3–4 条，实际 ${B.LICKS.length}`);
ok(new Set(B.LICKS.map((l) => l.id)).size === B.LICKS.length, '乐句 id 不重复');
for (const L of B.LICKS) {
  ok(L.name && L.desc && L.tip && B.SCALES[L.scale], `${L.id} 有中文名、说明、提示和音阶`);
  eq(B.lickBeats(L), L.bars * 4, `${L.id} 总拍数 = 小节数 × 4`);
  const inA = B.lickNotes(L, 'A');
  ok(mod(inA[inA.length - 1].midi) === 9, `${L.id} 以主音 A 结束`);
  ok(inA.every((n, i) => i === 0 || n.midi !== inA[i - 1].midi), `${L.id} 没有连续重复的音（麦克风判定需要换音）`);
  ok(L.notes.every(([s, f]) => s >= 1 && s <= 6 && f >= 5), `${L.id} 原写法都在 5 品以上（不含空弦，才能整体平移）`);
  for (const key of B.KEYS) {
    const ns = B.lickNotes(L, key), pcs = B.scalePcs(L.scale, key), k = B.lickShift(key);
    ok(ns.every((n) => pcs.has(n.pc)), `${key} 乐句「${L.id}」的每个音都在 ${L.scale} 里：${ns.map((n) => B.pcName(n.pc, key)).join(' ')}`);
    ok(ns.every((n) => n.fret >= 0 && n.fret <= B.FRET_MAX && n.midi === B.midiAt(n.string, n.fret) && n.midi >= 40 && n.midi <= 79), `${key} 乐句「${L.id}」的品位 0–15、音高在吉他范围内`);
    ok(k >= -5 && k <= 6, `${key} 平移量 ${k}`);
    ok(mod(ns[ns.length - 1].midi) === B.KEY_PC[key], `${key} 乐句「${L.id}」以主音结束`);
  }
  // 乐句里的音都落在 Box 1 或相邻方框里（至少是指板上真实存在的音阶音）
  const fn = new Set(B.fretNotes(L.scale, 'A').map(fretKey));
  ok(L.notes.every(([s, f]) => fn.has(`${s}/${f}`)), `${L.id} 的每个弦/品都是 A ${L.scale} 在指板上的音`);
}
ok(B.LICKS.find((l) => l.id === 'climb').scale === 'blues' && B.lickNotes(B.LICKS.find((l) => l.id === 'climb'), 'A').some((n) => n.midi % 12 === 3), '爬楼梯用到蓝调音 Eb');
eq(B.LICKS.filter((l) => l.notes.some((n) => n[3]?.bend)).length, 1, '正好一条乐句带「轻推」提示');
eq(B.lickNotes(B.LICKS[0], 'A').map((n) => n.midi), [45, 48, 50, 51, 52, 57], '爬楼梯（A）：A C D Eb E A');
eq(B.lickNotes(B.LICKS[0], 'E').map((n) => n.midi), [40, 43, 45, 46, 47, 52], '爬楼梯（E）：平移 −5 品后落到空弦 E');
eq([B.lickShift('A'), B.lickShift('C'), B.lickShift('E'), B.lickShift('G')], [0, 3, -5, -2], '平移量');
ok(B.TIPS.length >= 4 && B.TIPS.every((t) => t.t && t.p), '中文小提示');
console.log(fails ? `\n${fails} 项失败` : '\n全部通过');
process.exit(fails ? 1 : 0);
