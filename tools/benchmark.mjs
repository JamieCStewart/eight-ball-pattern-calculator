/**
 * PHY-20: how long shots take to simulate on one core. Run with `npm run bench`.
 * The engine is bundled first, as it is for the browser, and warmed up before timing.
 */
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const result = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    ssr: fileURLToPath(new URL('./benchmarkShots.ts', import.meta.url)),
    write: false,
  },
});
const { code } = result.output[0];
const { SETS, play } = await import(`data:text/javascript,${encodeURIComponent(code)}`);

const COUNT = 1000;
const WARM_UP = 300;
const TARGET = 2;

const row = (cells) => cells.map((c, i) => (i ? String(c).padStart(9) : c.padEnd(42))).join('');
console.log(`${cpus()[0]?.model}, Node ${process.version}, ${COUNT} shots each, times in ms\n`);
console.log(row(['', 'median', 'mean', '95%', 'max', 'events']));
let ordinary;
for (const [name, make] of Object.entries(SETS)) {
  const shots = Array.from({ length: COUNT + WARM_UP }, (_, seed) => make(seed));
  const events = [];
  const times = shots
    .map((shot) => {
      const start = performance.now();
      events.push(play(shot).events.length);
      return performance.now() - start;
    })
    .slice(WARM_UP)
    .sort((a, b) => a - b);
  const at = (f) => times[Math.min(COUNT - 1, Math.floor(f * COUNT))];
  const mean = times.reduce((a, b) => a + b, 0) / COUNT;
  events.sort((a, b) => a - b);
  const numbers = [at(0.5), mean, at(0.95), at(1)].map((t) => t.toFixed(3));
  console.log(row([name, ...numbers, events[events.length >> 1]]));
  ordinary ??= at(0.5);
}
console.log(
  `\nPHY-20: the median ordinary shot takes ${ordinary.toFixed(3)} ms; the target is ${TARGET} ms: ` +
    (ordinary <= TARGET ? 'met.' : 'MISSED.'),
);
