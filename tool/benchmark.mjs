import { allocateBytes } from '../dist/index.js';
import { performance } from 'node:perf_hooks';

const lo = Array.from({ length: 100 }, (_, i) => 12000 + i * 100);
const hi = lo.map((n, i) => n + ((i % 5) + 1) * 100000);
const weights = lo.map((_, i) => (i % 3) + 1);
const run = () => allocateBytes(lo, hi, 10_000_000, weights)[0];
const samples = [];
let count = 0;
for (let i = 0; i < 500; i++) count += run();
for (let b = 0; b < 9; b++) {
  const start = performance.now();
  for (let i = 0; i < 1000; i++) count += run();
  samples.push(performance.now() - start);
}
samples.sort((a, b) => a - b);
console.log('Median ' + samples[4].toFixed(2) + ' us/op, checksum ' + count);
