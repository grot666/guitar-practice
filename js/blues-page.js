// blues-page.js — 布鲁斯 / 爵士音阶入门：听 → 看 → 弹
//   乐理在 blues.js（纯函数）；这里只管界面和发声，复用现有引擎：engine.pluck / engine.bass（音色）、
//   Metronome（调度时钟）、needMic / onPitch / onOnset（麦克风与音高）、NoteSequenceTracker（判定）。
//   离开页面（closeBlues）：停所有声音和定时器、退订麦克风数据；所有 await 之后都用 session 令牌检查页面还在不在。
import { $, $$, esc, settings, engine, needMic, releaseMicForPlayback, onPitch, onOnset, onMic, addHistory, posText, fmtC } from './core.js';
import { Metronome } from './audio.js';
import { NoteSequenceTracker, noteFromFreq, midiName, centsBetween, midiToFreq } from './dsp.js';
import * as B from './blues.js';

const LS = 'guitar-practice:blues';
const saved = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } })();
const st = {
  key: B.KEYS.includes(saved.key) ? saved.key : B.DEFAULT_KEY,
  scale: B.SCALES[saved.scale] ? saved.scale : 'blues',
  pos: Number.isInteger(saved.pos) && saved.pos >= 0 && saved.pos <= 5 ? saved.pos : 1, // 0 = 整个指板
  label: ['deg', 'name', 'none'].includes(saved.label) ? saved.label : 'deg',
  prog: B.PROGRESSIONS[saved.prog] ? saved.prog : 'blues12',
  quick: !!saved.quick,
  bpm: saved.bpm >= 50 && saved.bpm <= 180 ? saved.bpm : B.PROGRESSIONS.blues12.bpm,
  dir: ['up', 'down', 'both'].includes(saved.dir) ? saved.dir : 'up',
  lick: null, // 选中的乐句 id（只在这次打开页面期间有效）
};
const save = () => { try { localStorage.setItem(LS, JSON.stringify({ key: st.key, scale: st.scale, pos: st.pos, label: st.label, prog: st.prog, quick: st.quick, bpm: st.bpm, dir: st.dir })); } catch {} };

// ---------- 会话 ----------
let session = 0;            // 每次打开 / 离开页面加 1；所有 await 之后检查它
let unsubs = [];
let onsetPending = false;
const scaleDef = () => B.SCALES[st.scale];
const positionsNow = () => B.positions(st.scale, st.key);
const posNow = () => (st.pos ? positionsNow().find((p) => p.id === st.pos) : null);
const keyLabel = () => st.key.replace('b', '♭').replace('#', '♯');
const prettyNote = (n) => n.replace('b', '♭').replace('#', '♯');

// ---------- ① 听：试听音阶 / 乐句 ----------
const H = { id: 0, nodes: [], timers: [] };
function stopHear() {
  H.id++;
  H.timers.forEach(clearTimeout); H.timers = [];
  H.nodes.forEach((s) => { try { s.stop(); } catch {} }); H.nodes = [];
  $('#bl-hear').textContent = '▶ 听这个音阶';
  $$('.bl-lick-play').forEach((b) => (b.textContent = '▶ 听'));
  pulse(null);
}
/** 播一串音：[{midi, t: 相对开始的秒数, dur: 秒, string?, fret?}]；返回是否真的开始了 */
async function playPhrase(notes, onEnd) {
  const my = session;
  stopHear(); stopBacking();
  releaseMicForPlayback('（试听只播放）');
  const id = H.id;
  await engine.unlock();
  if (my !== session || id !== H.id) return false;
  const t0 = engine.ctx.currentTime + 0.1;
  for (const n of notes) {
    H.nodes.push(engine.pluck(n.midi, t0 + n.t, n.dur, 0.85));
    const ms = Math.max(0, (t0 + n.t - engine.ctx.currentTime) * 1000);
    H.timers.push(setTimeout(() => { if (my === session && id === H.id) pulse(n); }, ms));
  }
  const last = notes[notes.length - 1], endMs = (t0 + last.t + last.dur - engine.ctx.currentTime) * 1000 + 250;
  H.timers.push(setTimeout(() => { if (my === session && id === H.id) { stopHear(); onEnd && onEnd(); } }, endMs));
  return true;
}
$('#bl-hear').onclick = async () => {
  if (H.nodes.length) { stopHear(); return; }
  const up = B.octaveRun(st.scale, st.key), seq = [...up, ...up.slice(0, -1).reverse()], step = 0.42;
  const ok = await playPhrase(seq.map((m, i) => ({ midi: m, t: i * step, dur: step * 1.6 })));
  if (ok) $('#bl-hear').textContent = '■ 停止';
};

// 当前正在响的音：指板上的点和「现在」条
function pulse(n) {
  $$('#bl-board .bl-dot.pulse').forEach((e) => e.classList.remove('pulse'));
  const el = $('#bl-now');
  if (!n) { el.textContent = ''; return; }
  const hit = n.string ? `${n.string}-${n.fret}` : null;
  const dots = $$('#bl-board .bl-dot').filter((d) => (hit ? d.dataset.sf === hit : +d.dataset.midi === n.midi));
  dots.forEach((d) => d.classList.add('pulse'));
  const sn = B.scaleNotes(st.scale, st.key).find((x) => x.pc === ((n.midi % 12) + 12) % 12);
  el.textContent = sn ? `${prettyNote(sn.name)}  ·  ${prettyNote(sn.label)}${sn.isBlue ? '（蓝调音）' : ''}` : prettyNote(midiName(n.midi).replace(/\d+$/, ''));
}

// ---------- ① 听：伴奏循环 ----------
const K = { on: false, req: 0, clock: null, nodes: [], timers: [], prog: [], style: 'blues', noise: null };
const progNow = () => B.progression(st.prog, st.key, { quickChange: st.quick, scaleId: st.scale });
function drum(kind, t, vol) {
  const ctx = engine.ctx, g = ctx.createGain(); g.connect(engine.master);
  if (kind === 'kick') {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g); o.start(t); o.stop(t + 0.3); return;
  }
  if (!K.noise) { K.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.2), ctx.sampleRate); const d = K.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(); n.buffer = K.noise;
  const P = { hat: ['highpass', 7000, 0.05], ride: ['highpass', 5200, 0.16], snare: ['bandpass', 1900, 0.13] }[kind];
  f.type = P[0]; f.frequency.value = P[1];
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + P[2]);
  n.connect(f); f.connect(g); n.start(t); n.stop(t + P[2] + 0.03);
}
function later(time, fn, list, my) {
  const ms = Math.max(0, (time - engine.ctx.currentTime) * 1000);
  const id = setTimeout(() => { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); if (my === session) fn(); }, ms);
  list.push(id);
}
function tick(time, info, my) {
  const prog = K.prog, bar = info.bar % prog.length, c = prog[bar], nx = prog[(bar + 1) % prog.length];
  const spb = 60 / K.clock.bpm, style = K.style;
  if (info.beat === 0 && info.sub === 0) later(time, () => showBar(bar), K.timers, my);
  if (info.sub === 0) K.nodes.push(engine.bass(B.bassLine(c, nx, style)[info.beat], time, spb * 0.9, 0.5, style === 'blues' ? 'warm' : 'upright'));
  const ch = B.compHit(style, info.beat, info.sub);
  if (ch) B.compVoicing(c).forEach((m, i) => K.nodes.push(engine.pluck(m, time + i * 0.012, ch.beats * spb, ch.vol * 0.5)));
  for (const h of B.drumHits(style, info.beat, info.sub)) drum(h.kind, time, h.vol);
  while (K.nodes.length > 80) K.nodes.shift();
}
function renderBars() {
  const prog = progNow(), grid = $('#bl-bars');
  grid.style.setProperty('--n', prog.length === 12 ? 4 : prog.length);
  grid.innerHTML = prog.map((c, i) => `<div class="bl-bar" data-i="${i}"><b>${esc(prettyNote(c.name))}</b><small>${esc(c.roman)}</small></div>`).join('');
  $('#bl-quick-wrap').hidden = st.prog !== 'blues12';
  K.prog = prog; K.style = B.PROGRESSIONS[st.prog].style;
  showBar(K.on ? K.cur : -1);
}
function barHint(prog, i) {
  const c = prog[i], prev = prog[(i + prog.length - 1) % prog.length];
  if (st.prog === 'blues12') {
    const root = prettyNote(B.pcName(c.rootPc, st.key));
    if (i === 0) return `新的一轮开始：从根音 ${root} 起步`;
    return c.rootPc !== prev.rootPc ? `和弦换了：这一拍落到新的根音 ${root}` : `继续用 ${keyLabel()} 小调五声 / 布鲁斯音阶（也可以试试大调布鲁斯）`;
  }
  return '这一小节可以用：' + prettyNote(B.chordScaleHint(c).text);
}
function showBar(i) {
  K.cur = i;
  const prog = K.prog.length ? K.prog : progNow();
  $$('#bl-bars .bl-bar').forEach((e) => e.classList.toggle('on', +e.dataset.i === i));
  if (i < 0 || !prog[i]) { $('#bl-chord').textContent = '—'; $('#bl-chord-sub').textContent = '点「播放伴奏」，这里显示当前小节的和弦'; return; }
  $('#bl-chord').textContent = prettyNote(prog[i].name);
  $('#bl-chord-sub').textContent = `第 ${i + 1} / ${prog.length} 小节 · ${prog[i].roman} · ${barHint(prog, i)}`;
}
async function startBacking() {
  const my = session, req = ++K.req;
  stopHear(); stopGuided('已切换到伴奏：弹奏练习已停止（伴奏会被麦克风听到，所以不能同时评分）。');
  releaseMicForPlayback('（伴奏只播放）');
  await engine.unlock();
  if (my !== session || req !== K.req) return;
  K.prog = progNow(); K.style = B.PROGRESSIONS[st.prog].style;
  const tone = K.style === 'blues' ? 'warm' : 'upright', midis = new Set();
  K.prog.forEach((c, i) => B.bassLine(c, K.prog[(i + 1) % K.prog.length], K.style).forEach((m) => midis.add(m)));
  engine.warmBass(tone, [...midis]);
  if (my !== session || req !== K.req) return;
  const clock = new Metronome(engine);
  clock.sound = false; clock.set({ bpm: st.bpm, beatsPerBar: 4, subdiv: 3, accent: false });
  clock.onTick = (time, info) => { if (my === session && K.clock === clock) tick(time, info, my); };
  K.clock = clock; K.on = true;
  clock.start(0.15);
  $('#bl-back').textContent = '■ 停止伴奏';
}
function stopBacking() {
  K.req++;
  if (K.clock) { K.clock.stop(); K.clock.onTick = null; K.clock = null; }
  K.timers.forEach(clearTimeout); K.timers = [];
  K.nodes.forEach((s) => { try { s.stop(); } catch {} }); K.nodes = [];
  const was = K.on; K.on = false;
  $('#bl-back').textContent = '▶ 播放伴奏';
  if (was) showBar(-1);
}
$('#bl-back').onclick = () => (K.on || K.clock ? stopBacking() : startBacking());
$('#bl-tempo').oninput = (e) => { st.bpm = +e.target.value; $('#bl-bpm').textContent = st.bpm; if (K.clock) K.clock.set({ bpm: st.bpm }); save(); };
$$('#bl-prog button').forEach((b) => (b.onclick = () => {
  st.prog = b.dataset.v; st.bpm = B.PROGRESSIONS[st.prog].bpm; $('#bl-tempo').value = st.bpm; $('#bl-bpm').textContent = st.bpm;
  if (K.clock) K.clock.set({ bpm: st.bpm });
  save(); renderControls(); renderBars();
}));
$('#bl-quick').onchange = (e) => { st.quick = e.target.checked; save(); renderBars(); };

// ---------- ② 看：指板 ----------
const GEO = { SG: 24, X0: 30, Y0: 20 };
function renderBoard() {
  const p = posNow(), full = !p;
  const f0 = full ? 0 : (p.lo <= 2 ? 0 : p.lo - 1), f1 = full ? B.FRET_MAX : Math.min(B.FRET_MAX, p.hi + 1);
  const FW = full ? 40 : 58, R = full ? 9 : 11, { SG, X0, Y0 } = GEO, cols = f1 - f0 + 1;
  const W = X0 + cols * FW + 10, H = Y0 + SG * 5 + 34;
  const x = (f) => X0 + (f - f0 + 0.5) * FW, y = (s) => Y0 + (s - 1) * SG;
  let s = '';
  if (p) s += `<rect class="bl-box" x="${X0 + (p.lo - f0) * FW}" y="${Y0 - 14}" width="${(p.hi - p.lo + 1) * FW}" height="${SG * 5 + 28}" rx="8"/>`;
  for (let f = f0; f <= f1; f++) {
    const rx = X0 + (f - f0 + 1) * FW;
    s += f === 0 ? `<line class="fb-nut" x1="${rx}" y1="${Y0 - 8}" x2="${rx}" y2="${y(6) + 8}"/>` : `<line class="fb-fret" x1="${rx}" y1="${Y0 - 8}" x2="${rx}" y2="${y(6) + 8}"/>`;
    if ([3, 5, 7, 9, 15].includes(f)) s += `<circle cx="${x(f)}" cy="${Y0 + SG * 2.5}" r="3.5" fill="var(--line)" stroke="none"/>`;
    if (f === 12) s += `<circle cx="${x(f)}" cy="${Y0 + SG * 1.5}" r="3.5" fill="var(--line)" stroke="none"/><circle cx="${x(f)}" cy="${Y0 + SG * 3.5}" r="3.5" fill="var(--line)" stroke="none"/>`;
    s += `<text class="fb-num" x="${x(f)}" y="${H - 5}">${f === 0 ? '空' : f}</text>`;
  }
  const NAMES = { 1: 'e', 2: 'B', 3: 'G', 4: 'D', 5: 'A', 6: 'E' };
  for (let n = 1; n <= 6; n++) {
    s += `<line class="fb-str" style="stroke-width:${0.8 + n * 0.25}" x1="${X0 - 4}" y1="${y(n)}" x2="${W - 8}" y2="${y(n)}"/>`;
    s += `<text class="fb-lab" x="${X0 - 16}" y="${y(n) + 3}">${NAMES[n]}</text>`;
  }
  const inPos = new Set(B.positionNotes(st.scale, st.key, p ? p.id : 1).map((n) => n.string + '-' + n.fret));
  const mark = markers(), tgt = G.seq[G.idx] && G.running ? G.seq[G.idx] : null;
  for (const n of B.fretNotes(st.scale, st.key)) {
    if (n.fret < f0 || n.fret > f1) continue;
    const sf = n.string + '-' + n.fret, inside = full || inPos.has(sf);
    const cls = ['bl-dot', n.isRoot ? 'root' : n.isBlue ? 'blue' : n.isKey || n.isChordTone ? 'tone' : '', inside ? 'in' : 'out', tgt && tgt.string === n.string && tgt.fret === n.fret ? 'target' : ''].join(' ');
    const txt = mark.get(sf) ?? (st.label === 'deg' ? n.label : st.label === 'name' ? n.name : '');
    s += `<g class="${cls}" data-sf="${sf}" data-midi="${n.midi}"><circle cx="${x(n.fret)}" cy="${y(n.string)}" r="${R}"/>` +
      (txt !== '' ? `<text x="${x(n.fret)}" y="${y(n.string) + 3.4}">${esc(String(txt).replace('b', '♭').replace('#', '♯'))}</text>` : '') + '</g>';
  }
  const svg = $('#bl-board');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.classList.toggle('full', full);
  svg.innerHTML = s;
  const info = p ? `位置 ${p.id}${p.classic ? '（经典 Box 1）' : ''} · ${p.lo}–${p.hi} 品` : '整个指板（0–15 品）';
  $('#bl-board-info').textContent = `${keyLabel()} ${scaleDef().name} · ${info}`;
}
/** 选了乐句时，在指板上标出第几个音；弹奏中则标 ✓ 的进度由进度条显示 */
function markers() {
  const m = new Map();
  if (!st.lick) return m;
  const L = B.LICKS.find((x) => x.id === st.lick);
  if (L) B.lickNotes(L, st.key).forEach((n, i) => { if (!m.has(n.string + '-' + n.fret)) m.set(n.string + '-' + n.fret, i + 1); });
  return m;
}

// ---------- 选择：调 / 音阶 / 位置 / 标签 ----------
function renderControls() {
  $('#bl-key').value = st.key;
  $('#bl-scales').innerHTML = B.SCALE_IDS.map((id) => `<button class="chip ${id === st.scale ? 'on' : ''}" data-id="${id}">${B.SCALES[id].name}</button>`).join('');
  $$('#bl-scales .chip').forEach((b) => (b.onclick = () => { st.scale = b.dataset.id; st.lick = null; save(); onSelectionChange(); }));
  const S = scaleDef();
  $('#bl-scale-desc').textContent = `${S.en} · ${S.desc}`;
  $('#bl-notes').innerHTML = B.scaleNotes(st.scale, st.key).map((n) => `<span class="${n.isRoot ? 'root' : n.isBlue ? 'blue' : ''}"><b>${esc(prettyNote(n.name))}</b><small>${esc(prettyNote(n.label))}</small></span>`).join('');
  $('#bl-pos').innerHTML = `<button data-v="0" class="${st.pos === 0 ? 'on' : ''}">全指板</button>` + positionsNow().map((p) => `<button data-v="${p.id}" class="${st.pos === p.id ? 'on' : ''}">位置 ${p.id}</button>`).join('');
  $$('#bl-pos button').forEach((b) => (b.onclick = () => { st.pos = +b.dataset.v; save(); onSelectionChange(); }));
  $$('#bl-label button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.label));
  $$('#bl-prog button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.prog));
  $$('#bl-dir button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.dir));
  $('#bl-quick').checked = st.quick;
  $('#bl-tempo').value = st.bpm; $('#bl-bpm').textContent = st.bpm;
  $('#bl-blue-tip').hidden = !(S.blue.length);
  $('#bl-blue-tip').textContent = st.scale === 'blues' ? '橙色 = b5 蓝调音：经过它，别停在上面。' : '橙色 = b3 蓝调音：和 3 之间滑一下，就是大调布鲁斯的味道。';
}
$('#bl-key').innerHTML = B.KEYS.map((k) => `<option value="${k}">${k.replace('b', '♭').replace('#', '♯')}</option>`).join('');
$('#bl-key').onchange = (e) => { st.key = e.target.value; save(); onSelectionChange(); };
$$('#bl-label button').forEach((b) => (b.onclick = () => { st.label = b.dataset.v; save(); renderControls(); renderBoard(); }));
$$('#bl-dir button').forEach((b) => (b.onclick = () => { st.dir = b.dataset.v; st.lick = null; save(); renderControls(); renderTarget(); renderBoard(); }));
function onSelectionChange() {
  stopHear(); stopGuided();
  renderControls(); renderBars(); renderLicks(); setupTarget(); renderBoard();
}

// ---------- ③ 弹：引导练习 ----------
const G = { running: false, req: 0, starting: false, seq: [], idx: 0, tracker: null, res: [], title: '', lickId: null, finishTimer: 0, skipped: 0 };
function setupTarget() {
  // 目标音序列：选了乐句 → 乐句（按该调平移）；否则 → 这个把位里的音阶
  const L = st.lick && B.LICKS.find((x) => x.id === st.lick);
  if (L) {
    G.seq = B.lickNotes(L, st.key).map((n) => ({ ...n, ...noteInfo(n.midi) }));
    G.title = `乐句「${L.name}」· ${keyLabel()}`; G.lickId = L.id;
  } else {
    const p = posNow() || positionsNow()[0], run = B.positionRun(st.scale, st.key, p.id);
    G.seq = B.runSequence(run, st.dir).map((n, i) => ({ i, string: n.string, fret: n.fret, midi: n.midi, pc: n.midi % 12, label: n.label, name: n.name, blue: n.isBlue, root: n.isRoot }));
    G.title = `${keyLabel()} ${scaleDef().name} · 位置 ${p.id} · ${{ up: '上行', down: '下行', both: '上行再下行' }[st.dir]}`; G.lickId = null;
  }
  G.idx = 0; G.res = G.seq.map(() => ({ state: 'pending', attempts: 0 })); G.tracker = null;
  renderTarget();
}
function noteInfo(midi) {
  const pc = ((midi % 12) + 12) % 12, n = B.scaleNotes(st.scale, st.key).find((x) => x.pc === pc);
  return { label: n ? n.label : '?', name: n ? n.name : B.pcName(pc, st.key), blue: !!n?.isBlue, root: !!n?.isRoot };
}
function renderTarget() {
  $('#bl-practice-title').textContent = G.title;
  $('#bl-dir-wrap').hidden = !!st.lick;
  const n = G.seq[G.idx];
  $('#bl-steps').innerHTML = G.seq.map((x, i) => `<span class="${G.res[i].state} ${i === G.idx && G.running ? 'cur' : ''}" title="${esc(prettyNote(x.name))}">${esc(prettyNote(x.name))}</span>`).join('');
  if (!n) { $('#bl-target').textContent = '完成'; $('#bl-target-sub').textContent = ''; return; }
  $('#bl-target').textContent = prettyNote(n.name);
  $('#bl-target-sub').innerHTML = `<b>${esc(posText(n.string, n.fret))}</b> · ${esc(prettyNote(n.label))}${n.blue ? ' · 蓝调音' : n.root ? ' · 根音' : ''}${n.bend ? ' · 轻轻往上推一点' : ''}`;
}
$$('.bl-start-scale').forEach((b) => (b.onclick = () => { st.lick = null; setupTarget(); renderBoard(); startGuided(); }));
$('#bl-go').onclick = () => (G.running ? stopGuided('已停止。') : startGuided());
$('#bl-skip').onclick = () => {
  if (!G.running || !G.tracker || G.tracker.done) return;
  G.res[G.idx].state = 'skip'; G.skipped++; G.tracker.idx++; G.tracker.locked = false; G.idx = G.tracker.idx;
  setFeedback('跳过', ''); renderTarget(); renderBoard();
  if (G.tracker.done) G.finishTimer = setTimeout(finishGuided, 200);
};
$('#bl-hear-target').onclick = async () => {
  const n = G.seq[G.idx] || G.seq[0]; if (!n) return;
  await playPhrase([{ midi: n.midi, t: 0, dur: 1.2, string: n.string, fret: n.fret }]);
};
$('#bl-hear-seq').onclick = async () => {
  if (H.nodes.length) { stopHear(); return; }
  const bpm = G.lickId ? st.bpm : 130; // 乐句按伴奏速度；音阶按每拍 0.46 秒
  const spb = 60 / bpm; let t = 0;
  const notes = G.seq.map((n) => { const x = { midi: n.midi, t, dur: (n.beats || 1) * spb * 1.3, string: n.string, fret: n.fret }; t += (n.beats || 1) * spb; return x; });
  await playPhrase(notes);
};

function setFeedback(txt, cls) {
  const el = $('#bl-feedback'); el.textContent = txt; el.className = 'feedback' + (cls ? ' ' + cls : '');
  if (cls) { void el.offsetWidth; el.classList.add('pop'); }
}
async function startGuided() {
  if (G.starting) return;
  const my = session, req = ++G.req; G.starting = true;
  try {
    stopHear(); stopBacking();
    if (!(await needMic())) { if (my === session) setFeedback('需要麦克风才能判断你弹的音。', 'warn'); return; }
    await engine.unlock();
    if (my !== session || req !== G.req) return;
    setupTarget();
    G.tracker = new NoteSequenceTracker(G.seq.map((n) => n.midi), { tolCents: settings.tolCents, stableFrames: 3, a4: settings.a4, octaveFree: false });
    G.running = true; G.idx = 0; G.skipped = 0; onsetPending = false;
    $('#bl-go').textContent = '■ 停止'; $('#bl-result').hidden = true;
    setFeedback('开始弹吧 🎸 弹对了才会往下走，不用管快慢', '');
    renderTarget(); renderBoard();
  } finally { G.starting = false; }
}
function stopGuided(msg) {
  G.req++; G.starting = false;
  clearTimeout(G.finishTimer);
  if (G.running && msg) { setFeedback(msg, ''); }
  G.running = false;
  $('#bl-go').textContent = '🎸 开始弹（需要麦克风）';
  if (session) { renderTarget(); renderBoard(); }
}
function finishGuided() {
  if (!G.running) return;
  const sum = G.tracker.summary(), total = G.seq.length;
  G.running = false; $('#bl-go').textContent = '🎸 再弹一遍';
  const firstTry = G.res.filter((r) => r.state === 'hit').length, retried = G.res.filter((r) => r.state === 'retry').length;
  const score = Math.round((firstTry / total) * 100), stars = score >= 90 ? 3 : score >= 70 ? 2 : score >= 40 ? 1 : 0;
  $('#bl-result').hidden = false;
  $('#bl-result').innerHTML = `<div class="bl-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div><b>${score} 分</b>` +
    `<p>一次弹对 ${firstTry} / ${total} 个${retried ? `，重弹后弹对 ${retried} 个` : ''}${G.skipped ? `，跳过 ${G.skipped} 个` : ''}。` +
    `${sum.hits ? `平均偏差 ${Math.round(sum.meanAbsCents)} 音分。` : ''}</p>` +
    `<p class="muted small">${score >= 70 ? '不错！换个位置，或者去听听「一问一答」。' : '放慢一点，先听目标音再弹。每个音弹清楚、让它响一下。'}</p>`;
  renderTarget(); renderBoard();
  addHistory({ type: 'blues', name: G.title, score, stars, total, firstTry, skipped: G.skipped, key: st.key, scale: st.scale, lick: G.lickId });
  setFeedback('完成！', 'ok');
}
function onPitchFrame(fr) {
  if (!$('#v-blues') || $('#v-blues').hidden) return;
  const heard = $('#bl-heard'), n = G.seq[G.idx];
  if (fr.show) {
    const hn = noteFromFreq(fr.show, settings.a4);
    let t = prettyNote(hn.name) + hn.octave;
    if (n && G.running) { const c = centsBetween(fr.show, midiToFreq(n.midi, settings.a4)); if (Math.abs(c) < 100) t += `  ${fmtC(c)} 音分`; }
    heard.textContent = t; heard.classList.toggle('dim', !fr.freq);
  } else { heard.textContent = '—'; heard.classList.add('dim'); }
  if (!G.running || !G.tracker || G.tracker.done) { onsetPending = false; return; }
  G.tracker.tol = settings.tolCents; G.tracker.a4 = settings.a4;
  const ev = G.tracker.update({ freq: fr.raw, time: fr.time, onset: onsetPending });
  onsetPending = false;
  if (!ev) return;
  const r = G.res[ev.index], target = G.seq[ev.index];
  r.attempts++;
  if (ev.type === 'hit') {
    r.state = r.attempts > 1 ? 'retry' : 'hit';
    G.idx = ev.index + 1;
    setFeedback(`✓ ${prettyNote(target.name)}${Math.abs(ev.cents) > 12 ? `  ${fmtC(ev.cents)} 音分` : ''}`, 'ok');
    renderTarget(); renderBoard();
    if (G.tracker.done) G.finishTimer = setTimeout(finishGuided, 350);
  } else if (Math.abs(ev.cents) < 100) {
    setFeedback(`${ev.cents > 0 ? '偏高' : '偏低'} ${Math.abs(Math.round(ev.cents))} 音分，再来`, 'warn');
  } else {
    setFeedback(`弹成了 ${prettyNote(midiName(ev.playedMidi))} · 应该是 ${prettyNote(target.name)}（${posText(target.string, target.fret)}）`, 'bad');
  }
}

// ---------- 乐句 ----------
function renderLicks() {
  $('#bl-licks').innerHTML = B.LICKS.map((L) => {
    const notes = B.lickNotes(L, st.key), names = notes.map((n) => prettyNote(noteInfo(n.midi).name)).join(' ');
    return `<div class="bl-lick ${st.lick === L.id ? 'on' : ''}" data-id="${L.id}"><div class="bl-lick-h"><b>${esc(L.name)}</b><span class="pill">${esc(B.SCALES[L.scale].name)}</span></div>
      <p class="muted small">${esc(L.desc)}</p><p class="bl-lick-notes mono">${esc(names)}</p><p class="small">${esc(L.tip)}</p>
      <div class="row wrap"><button class="btn mini bl-lick-play">▶ 听</button><button class="btn mini primary bl-lick-try">🎸 弹这个</button></div></div>`;
  }).join('');
  $$('#bl-licks .bl-lick').forEach((el) => {
    const L = B.LICKS.find((x) => x.id === el.dataset.id);
    el.querySelector('.bl-lick-play').onclick = async (e) => {
      const btn = e.currentTarget;
      if (H.nodes.length) { stopHear(); return; }
      const spb = 60 / st.bpm; let t = 0;
      const notes = B.lickNotes(L, st.key).map((n) => { const x = { midi: n.midi, t, dur: n.beats * spb * 1.3, string: n.string, fret: n.fret }; t += n.beats * spb; return x; });
      st.lick = L.id; st.scale = L.scale; save(); renderControls(); renderBoard();
      const ok = await playPhrase(notes);
      if (ok) btn.textContent = '■ 停止';
    };
    el.querySelector('.bl-lick-try').onclick = () => {
      st.lick = L.id; st.scale = L.scale; save();
      stopHear(); stopGuided(); renderControls(); renderBars(); renderLicks(); setupTarget(); renderBoard();
      $('#bl-practice').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });
}
function renderTips() {
  $('#bl-tips').innerHTML = B.TIPS.map((t) => `<li><b>${esc(t.t)}</b>　${esc(t.p)}</li>`).join('');
}
renderTips();

// ---------- 打开 / 离开 ----------
export function openBlues() {
  closeBlues(); // 防御：重复进入时先把上一次的订阅和声音清掉
  session++;
  unsubs = [
    onPitch(onPitchFrame),
    onOnset(() => { onsetPending = true; }),
    onMic((s) => { if (s === 'off' && G.running) stopGuided('麦克风已关闭，已停止。点「开始弹」重新来。'); }),
  ];
  st.lick = null;
  renderControls(); renderBars(); renderLicks(); setupTarget(); renderBoard();
  $('#bl-result').hidden = true; setFeedback('先听一遍，再试着弹。', '');
  $('#bl-heard').textContent = '—';
}
export function closeBlues() {
  session++;                       // 让所有还在 await 的操作失效
  stopHear(); stopBacking(); stopGuided();
  unsubs.forEach((u) => { try { u(); } catch {} }); unsubs = [];
  onsetPending = false;
}
/** 测试用：当前内部状态（不用于页面逻辑） */
export const bluesDebug = () => ({ session, hearing: H.nodes.length, backing: K.on, clockRunning: !!(K.clock && K.clock.running), timers: H.timers.length + K.timers.length, guided: G.running, seq: G.seq.map((n) => n.midi), subs: unsubs.length, st });
