// blues.js — 布鲁斯 / 爵士音阶入门：乐理数据与算法（纯函数，没有 DOM 和 Web Audio，Node 里可直接测试）
//   音阶公式 · 指板映射（标准调弦）· 把位 · 12 小节布鲁斯与 ii–V–I 的和弦 · 低音走法 / 伴奏和弦 / 鼓点 · 入门乐句
//   页面（blues-page.js）只负责显示和发声；这里的数据改了，页面和测试都会跟着变。
import { OPEN_MIDI } from './songs.js';
import { bassRegister } from './bass.js';

// ---------- 调 ----------
export const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const KEY_PC = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
export const DEFAULT_KEY = 'A';
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db']);
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL_PC = [0, 2, 4, 5, 7, 9, 11];
const mod12 = (n) => ((n % 12) + 12) % 12;
export const pcOfName = (name) => mod12(NATURAL_PC[LETTERS.indexOf(name[0])] + (name.includes('#') ? 1 : name.includes('b') ? -1 : 0));
/** 音级（0–11）→ 音名；降号调用降号，其余用升号 */
export const pcName = (pc, key = 'C') => (FLAT_KEYS.has(key) ? FLAT_NAMES : SHARP_NAMES)[mod12(pc)];

/**
 * 按级数拼写音名：A 布鲁斯 = A C D Eb E G（b5 写成 Eb，不是 D#）。
 * 先按「字母 = 主音字母 + 级数」拼，遇到 Cb、Fb、E#、双降这类难读的写法，就退回普通音名。
 */
export function spell(key, interval, label) {
  const pc = mod12(KEY_PC[key] + interval), deg = parseInt(label.replace(/[^0-9]/g, ''), 10);
  const li = (LETTERS.indexOf(key[0]) + deg - 1) % 7;
  const diff = ((pc - NATURAL_PC[li] + 18) % 12) - 6;
  const name = LETTERS[li] + (diff === 1 ? '#' : diff === -1 ? 'b' : '');
  if (Math.abs(diff) > 1 || ['Cb', 'Fb', 'E#', 'B#'].includes(name)) return pcName(pc, key);
  return name;
}

// ---------- 音阶 ----------
// steps 距主音的半音数；labels 级数；blue 蓝调音（b5 / 大调布鲁斯里的 b3）；chord 配合的和弦
export const SCALES = {
  minorPent: { id: 'minorPent', name: '小调五声音阶', en: 'Minor Pentatonic', steps: [0, 3, 5, 7, 10], labels: ['1', 'b3', '4', '5', 'b7'], blue: [], family: 'minor',
    desc: '5 个音，布鲁斯和摇滚的基础。几乎能在整首 12 小节布鲁斯上一直用。' },
  blues: { id: 'blues', name: '布鲁斯音阶', en: 'Blues Scale', steps: [0, 3, 5, 6, 7, 10], labels: ['1', 'b3', '4', 'b5', '5', 'b7'], blue: [3], family: 'minor',
    desc: '小调五声音阶多一个 b5「蓝调音」。它不稳定、带点忧伤，经过它（别停在上面）就有布鲁斯味。' },
  majorBlues: { id: 'majorBlues', name: '大调布鲁斯音阶', en: 'Major Blues', steps: [0, 2, 3, 4, 7, 9], labels: ['1', '2', 'b3', '3', '5', '6'], blue: [2], family: 'major',
    desc: '大调五声音阶多一个 b3，明亮、轻松，像乡村和早期摇滚。b3 → 3 的滑过就是它的味道。' },
  mixolydian: { id: 'mixolydian', name: '混合利底亚', en: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10], labels: ['1', '2', '3', '4', '5', '6', 'b7'], blue: [], family: 'major', chord: 'dom7', chordTones: [0, 2, 4, 6], key: [2, 6],
    desc: '大调音阶把 7 降半音。配属七和弦（如 A7）最顺。关键是 3 和 b7——它们定义了这个和弦的声音。' },
  dorian: { id: 'dorian', name: '多利亚', en: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10], labels: ['1', '2', 'b3', '4', '5', '6', 'b7'], blue: [], family: 'minor', chord: 'min7', chordTones: [0, 2, 4, 6], key: [5],
    desc: '小调音阶但 6 是大六度（比自然小调高半音）。配小七和弦（如 Am7），爵士和放克里最常用，听起来比自然小调更亮。' },
};
export const SCALE_IDS = ['minorPent', 'blues', 'majorBlues', 'mixolydian', 'dorian'];

/** 一个调里这个音阶的所有音（从主音往上） */
export function scaleNotes(scaleId, key) {
  const S = SCALES[scaleId];
  return S.steps.map((st, i) => ({
    idx: i, interval: st, label: S.labels[i], pc: mod12(KEY_PC[key] + st), name: spell(key, st, S.labels[i]),
    isRoot: i === 0, isBlue: S.blue.includes(i), isKey: !!S.key?.includes(i), isChordTone: !!S.chordTones?.includes(i),
  }));
}
export const scalePcs = (scaleId, key) => new Set(scaleNotes(scaleId, key).map((n) => n.pc));

/** 试听用的主音 MIDI：落在 E3–D#4（52–63），吉他上舒服的音区 */
export const tonicMidi = (key) => 52 + mod12(KEY_PC[key] - 4);
/** 从主音上行一个八度（含高八度主音）的 MIDI 音高 */
export function octaveRun(scaleId, key) {
  const S = SCALES[scaleId], t = tonicMidi(key);
  return [...S.steps.map((s) => t + s), t + 12];
}

// ---------- 指板（标准调弦：6 弦 E2 → 1 弦 E4）----------
export const FRET_MAX = 15;
export const STRINGS = [6, 5, 4, 3, 2, 1];
export const midiAt = (string, fret) => OPEN_MIDI[string] + fret;

/** 指板上这个调、这个音阶的每一个音（0–15 品） */
export function fretNotes(scaleId, key, maxFret = FRET_MAX) {
  const notes = scaleNotes(scaleId, key), byPc = new Map(notes.map((n) => [n.pc, n])), out = [];
  for (const string of STRINGS) for (let fret = 0; fret <= maxFret; fret++) {
    const midi = midiAt(string, fret), n = byPc.get(mod12(midi));
    if (n) out.push({ string, fret, midi, pc: n.pc, idx: n.idx, label: n.label, name: n.name, isRoot: n.isRoot, isBlue: n.isBlue, isKey: n.isKey, isChordTone: n.isChordTone });
  }
  return out;
}
/** 6 弦上主音的品位（0–11）：A → 5 品 */
export const rootFret6 = (key) => mod12(KEY_PC[key] - 4);

// 把位：先按五声音阶找「每根弦正好 2 个音」的方框——一共 5 个，宽 4–5 品（A 小调：5–8、7–10、9–13、12–15、2–5 品）。
//   小调系（小调五声 / 布鲁斯 / 多利亚）用小调五声方框；大调系用大调五声方框（= 关系小调的方框）。
//   位置 1 = 主音在 6 弦最低品位的那个方框（A 小调：5–8 品，最经典的 Box 1）；大调系则是关系小调的 Box 1。
//   七声音阶（混合利底亚 / 多利亚）在方框两边各多放半个品，每根弦凑成约 3 个音。
const PENT = { minor: [0, 3, 5, 7, 10], major: [0, 2, 4, 7, 9] };
export function positions(scaleId, key) {
  const S = SCALES[scaleId], seven = S.steps.length > 6, tonic = KEY_PC[key];
  const pent = PENT[S.family].map((s) => mod12(tonic + s));
  const lo1 = S.family === 'minor' ? rootFret6(key) : mod12(rootFret6(key) - 3);
  const boxes = new Map();
  for (const W of [4, 5]) for (let lo = 0; lo < 12; lo++) {
    const per = STRINGS.map((s) => { const f = []; for (let x = lo; x < lo + W; x++) if (pent.includes(mod12(midiAt(s, x)))) f.push(x); return f; });
    if (!per.every((a) => a.length === 2)) continue;
    const all = per.flat(), sig = per.map((a, i) => a.map((f) => mod12(midiAt(STRINGS[i], f))).join(',')).join('|'); // 用音级当标识：同一个方框在 0–3 品和 12–15 品算同一个
    if (!boxes.has(sig)) boxes.set(sig, { lo: Math.min(...all), hi: Math.max(...all) });
  }
  const list = [...boxes.values()].sort((a, b) => mod12(a.lo - lo1) - mod12(b.lo - lo1));
  return list.map((b, i) => {
    let { lo, hi } = b;
    if (i > 0 && lo < lo1 && hi + 12 <= FRET_MAX) { lo += 12; hi += 12; } // 能放进 15 品内就放到高把位，从低往高排
    return { id: i + 1, lo, hi, classic: i === 0, seven };
  });
}
/** 一个把位里的音（只含这个音阶的音） */
export function positionNotes(scaleId, key, posId) {
  const ps = positions(scaleId, key), p = ps.find((x) => x.id === posId) || ps[0];
  const lo = p.seven ? Math.max(0, p.lo - 1) : p.lo, hi = p.seven ? Math.min(FRET_MAX, p.hi + 1) : p.hi;
  return fretNotes(scaleId, key).filter((n) => n.fret >= lo && n.fret <= hi);
}
/** 把位里从低到高的一遍（引导练习的目标音）：同一个音高只留一个位置 */
export function positionRun(scaleId, key, posId) {
  const seen = new Set(), out = [];
  for (const n of positionNotes(scaleId, key, posId).sort((a, b) => a.midi - b.midi || b.string - a.string)) {
    if (seen.has(n.midi)) continue;
    seen.add(n.midi); out.push(n);
  }
  return out;
}
/** 目标音序列：up 上行 / down 下行 / both 上行再下行（最高音只弹一次） */
export function runSequence(notes, dir) {
  const up = notes.slice();
  if (dir === 'up') return up;
  const down = up.slice().reverse();
  return dir === 'down' ? down : [...up, ...down.slice(1)];
}

// ---------- 和弦与进行 ----------
export const QUALITY = {
  dom7: { sym: '7', steps: [0, 4, 7, 10], zh: '属七' },
  min7: { sym: 'm7', steps: [0, 3, 7, 10], zh: '小七' },
  maj7: { sym: 'maj7', steps: [0, 4, 7, 11], zh: '大七' },
};
const ROMAN_ST = { I: 0, ii: 2, IV: 5, V: 7 };
function makeChord(key, roman, quality, bar) {
  const rootPc = mod12(KEY_PC[key] + ROMAN_ST[roman.replace(/7|maj7|m7/g, '')]);
  return { bar, roman, quality, rootPc, name: pcName(rootPc, key) + QUALITY[quality].sym, tones: QUALITY[quality].steps.map((s) => mod12(rootPc + s)) };
}
/** 12 小节布鲁斯（全用属七和弦）：I I I I | IV IV I I | V IV I V。quickChange：第 2 小节换 IV（「快变」） */
export function blues12(key, { quickChange = false } = {}) {
  const r = ['I', 'I', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'IV', 'I', 'V'];
  if (quickChange) r[1] = 'IV';
  return r.map((x, i) => makeChord(key, x + '7', 'dom7', i));
}
/** 爵士 ii–V–I：IIm7 | V7 | Imaj7 | Imaj7 */
export function iiVI(key) {
  return [makeChord(key, 'ii7', 'min7', 0), makeChord(key, 'V7', 'dom7', 1), makeChord(key, 'I7', 'maj7', 2), makeChord(key, 'I7', 'maj7', 3)].map((c, i) => ({ ...c, roman: ['iim7', 'V7', 'Imaj7', 'Imaj7'][i] }));
}
/** 单个和弦循环（听混合利底亚 / 多利亚）：2 小节一循环 */
export function vamp(key, quality) {
  const c = makeChord(key, 'I7', quality, 0);
  return [c, { ...c, bar: 1 }].map((x) => ({ ...x, roman: quality === 'min7' ? 'im7' : 'I7' }));
}
export const PROGRESSIONS = {
  blues12: { name: '12 小节布鲁斯', bpm: 90, style: 'blues' },
  iivi: { name: 'ii–V–I 爵士', bpm: 110, style: 'jazz' },
  vamp: { name: '单和弦循环', bpm: 100, style: 'jazz' },
};
/** 按类型取和弦；vamp 的和弦性质跟着音阶（混合利底亚 = 属七，多利亚 = 小七，其余按布鲁斯的属七） */
export function progression(kind, key, { quickChange = false, scaleId = 'blues' } = {}) {
  if (kind === 'iivi') return iiVI(key);
  if (kind === 'vamp') return vamp(key, SCALES[scaleId].chord === 'min7' ? 'min7' : 'dom7');
  return blues12(key, { quickChange });
}
/** 某个和弦上可以用哪个音阶（给 ii–V–I 的每个小节提示） */
export function chordScaleHint(chord) {
  const root = pcName(chord.rootPc, 'C');
  if (chord.quality === 'min7') return { scaleId: 'dorian', text: `${root} 多利亚` };
  if (chord.quality === 'dom7') return { scaleId: 'mixolydian', text: `${root} 混合利底亚（或布鲁斯音阶）` };
  return { scaleId: null, text: `${root} 大调音阶（把 3、5、7 当目标音）` };
}

// ---------- 伴奏（只算「弹什么」，发声交给页面）----------
/** 一小节 4 拍的低音（MIDI，E2 区）：布鲁斯 = 根-3-5-6 的「行走」；爵士 = 根-三度-五度-半音接近下一个和弦 */
export function bassLine(chord, next, style = 'blues') {
  const r = bassRegister(chord.rootPc), third = chord.quality === 'min7' ? 3 : 4;
  if (style === 'blues') return [r, r + 4, r + 7, r + 9];
  const nr = bassRegister(next.rootPc);
  if (nr === r) return [r, r + third, r + 7, r + third];
  const below = nr - 1, above = nr + 1, from = r + 7;
  return [r, r + third, r + 7, Math.abs(below - from) <= Math.abs(above - from) ? below : above];
}
/** 伴奏和弦的音高：根音 5 音 7 音 3 音，从根音往上叠（约 G2–C5），吉他或钢琴的「开放」排列 */
export function compVoicing(chord) {
  const steps = QUALITY[chord.quality].steps;
  let m = 43 + mod12(chord.rootPc - 7); // 根音落在 G2–F#3（43–54）
  const out = [m];
  for (const s of [steps[2], steps[3], steps[1] + 12]) { // 5、7、3（上一个八度）
    const pc = mod12(chord.rootPc + s);
    let n = out[out.length - 1] + 1;
    while (mod12(n) !== pc) n++;
    out.push(n);
  }
  return out;
}
/**
 * 三连音网格上的鼓：beat 0–3，sub 0–2（一拍分 3 份；摇摆 / 打浪 = 只弹第 0 和第 2 份，比例 2:1）
 *   blues：底鼓 1、3 拍；军鼓 2、4 拍；踩镲 shuffle（每拍 0 和 2）
 *   jazz：ride 每拍 + 2、4 拍后半拍的「叮—叮-嗒—叮」；脚踩镲 2、4 拍；底鼓很轻
 */
export function drumHits(style, beat, sub) {
  const out = [];
  if (style === 'blues') {
    if (sub === 0 && (beat === 0 || beat === 2)) out.push({ kind: 'kick', vol: 0.5 });
    if (sub === 0 && (beat === 1 || beat === 3)) out.push({ kind: 'snare', vol: 0.26 });
    if (sub === 0) out.push({ kind: 'hat', vol: 0.13 });
    if (sub === 2) out.push({ kind: 'hat', vol: 0.08 });
  } else {
    if (sub === 0) out.push({ kind: 'ride', vol: 0.13 });
    if (sub === 2 && (beat === 1 || beat === 3)) out.push({ kind: 'ride', vol: 0.09 });
    if (sub === 0 && (beat === 1 || beat === 3)) out.push({ kind: 'hat', vol: 0.12 });
    if (sub === 0) out.push({ kind: 'kick', vol: 0.1 });
  }
  return out;
}
/** 伴奏和弦什么时候弹：blues 在 1 拍（长）和 2、4 拍后半拍的「恰」；jazz 每拍轻轻一下（Freddie Green 式） */
export function compHit(style, beat, sub) {
  if (style === 'blues') {
    if (sub === 0 && beat === 0) return { vol: 0.4, beats: 0.8 };
    if (sub === 0 && (beat === 1 || beat === 3)) return { vol: 0.5, beats: 0.35 };
    return null;
  }
  return sub === 0 ? { vol: 0.28, beats: 0.7 } : null;
}

// ---------- 入门乐句（原创的简单短句，A 调写法；换调就整体平移）----------
// notes: [弦, 品, 拍数, 选项]；bend = 提示「轻轻推一点点」（评分仍按原音高）
export const LICKS = [
  { id: 'climb', name: '爬楼梯', scale: 'blues', bars: 2,
    desc: '从主音往上爬到五度音，路过 b5「蓝调音」，再落回主音。最简单的布鲁斯味。',
    tip: '蓝调音（b5）只是路过，别停在上面。',
    notes: [[6, 5, 1], [6, 8, 1], [5, 5, 1], [5, 6, 0.5], [5, 7, 1.5], [4, 7, 3]] },
  { id: 'sigh', name: '高音叹息', scale: 'minorPent', bars: 2,
    desc: '在高音区从 b3 一路下行，最后回到低八度的主音。像叹了一口气。',
    tip: '每一个音都弹清楚、让它响一下，再下一个。',
    notes: [[1, 8, 1], [1, 5, 1], [2, 8, 1], [2, 5, 1], [3, 7, 1], [3, 5, 1], [4, 7, 2]] },
  { id: 'callresp', name: '一问一答', scale: 'minorPent', bars: 2,
    desc: '前半句是「问」，停在 b7 上不解决；后半句是「答」，回到主音。',
    tip: '呼应：问句留一点悬念，答句落在根音上。',
    notes: [[1, 5, 1], [1, 8, 1], [1, 5, 1], [2, 8, 1], [2, 5, 1], [3, 7, 1], [3, 5, 1], [4, 7, 1]] },
  { id: 'bend', name: 'b3 轻推', scale: 'minorPent', bars: 2,
    desc: 'b3 是小调五声里最有味道的音。把它轻轻往上推一点点，向大三度靠一点，布鲁斯味就出来了（目标音卡片会提示哪个音要推）。',
    tip: '推得很轻就好，不要推满；推完回到主音。评分按原音高，音会略偏高，属正常。',
    notes: [[2, 5, 1], [3, 5, 2, { bend: true }], [4, 7, 1], [4, 5, 1], [4, 7, 3]] },
];
export const LICK_SHIFT_ORIGIN = 'A';
/** 乐句换调：平移品位。选 −5…+6 品之间的移动量，这样最低品位 ≥ 0、最高 ≤ 15 */
export function lickShift(key) {
  let k = mod12(KEY_PC[key] - KEY_PC[LICK_SHIFT_ORIGIN]);
  if (k > 6) k -= 12;
  return k;
}
export function lickNotes(lick, key) {
  const k = lickShift(key);
  return lick.notes.map(([string, fret, beats, opt], i) => {
    const f = fret + k, midi = midiAt(string, f);
    return { i, string, fret: f, midi, beats, bend: !!opt?.bend, pc: mod12(midi) };
  });
}
export const lickBeats = (lick) => lick.notes.reduce((a, n) => a + n[2], 0);

// ---------- 提示（中文，简短）----------
export const TIPS = [
  { t: '落在和弦内音上', p: '每个和弦有自己的「骨架音」（1-3-5-b7）。把长音、乐句的结尾放在这些音上，听起来就稳。' },
  { t: '和弦换的时候，落到根音', p: '12 小节布鲁斯里，每次换和弦（A7 → D7 → E7），那一拍弹新和弦的根音，最能让人听出你「跟着和弦走」。' },
  { t: 'b3 轻轻推一点', p: '小调五声的 b3 往上轻推一点点，向大三度靠，是最经典的布鲁斯语气。不用推满，半个音都不到。' },
  { t: '一问一答', p: '弹两小节，停一拍，再弹两小节回答。问句停在不稳的音上，答句回到根音，像在和别人说话。' },
  { t: '少即是多', p: '布鲁斯里，停顿和长音比一连串快音更有味道。先用 3 个音玩出花样，再加音。' },
];
