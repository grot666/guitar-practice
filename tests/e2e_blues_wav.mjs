// 布鲁斯页面端到端测试用的假麦克风录音：A 布鲁斯 位置 1 上行，每个音 0.9 秒（合成音，不是真吉他）
//   node tests/e2e_blues_wav.mjs <输出目录>
import { writeFileSync } from 'fs';
import { harmonic, mixAt, addNoise } from './synth.mjs';
import { positionRun } from '../js/blues.js';
import { midiToFreq } from '../js/dsp.js';
const SR = 48000, dir = process.argv[2] || '/tmp';
const run = positionRun('blues', 'A', 1);
const x = new Float32Array(Math.round((1.5 + run.length * 0.9 + 0.5) * SR));
run.forEach((n, i) => mixAt(x, harmonic(midiToFreq(n.midi), 0.62, SR, [0.5, 0.6, 0.3, 0.15, 0.08]), Math.round((1.5 + i * 0.9) * SR)));
addNoise(x, 0.0015, 5);
const b = Buffer.alloc(44 + x.length * 2);
b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
writeFileSync(dir + '/blues-run.wav', b);
console.log('wrote', dir + '/blues-run.wav', run.map((n) => n.name).join(' '));
