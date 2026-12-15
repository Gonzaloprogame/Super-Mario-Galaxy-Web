// CPU time of every thread of the browser's processes over a window, from /proc (Linux): what each worker of the
// engine really works, without a profiler (a thread blocked in a wait, Atomics.wait or a futex, uses no CPU).
//   node tools/perf/thread_cpu.mjs <seconds> [top] [debug port]
// Prints, for the busiest threads, the percentage of one core over the window. Name and tid as the kernel has them;
// Chromium's workers are "DedicatedWorker" threads in the page's renderer process. With Chromium's remote debugging
// port (galaxy_tour.mjs --debug-port), also the frames the page painted in the window (smgPresenter.frames,
// web/shell/present.js) and each thread's CPU per painted frame: a measure that a busy machine does not inflate, as
// it does the wall times of the engine's report (in this container the software GPU takes most of the cores).
import { readdirSync, readFileSync } from 'node:fs';

const [seconds = '10', topN = '12', debugPort] = process.argv.slice(2);
const hz = 100; // USER_HZ, the unit of utime and stime (100 on Linux for every architecture in use)

function browserPids() {
  const pids = [];
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const cmd = readFileSync(`/proc/${d}/cmdline`, 'latin1');
      if (/chrom/i.test(cmd.split('\0')[0])) pids.push(d);
    } catch { /* the process ended */ }
  }
  return pids;
}

function sample(pids) {
  const out = new Map();
  for (const pid of pids) {
    let tids;
    try { tids = readdirSync(`/proc/${pid}/task`); } catch { continue; }
    for (const tid of tids) {
      try {
        const stat = readFileSync(`/proc/${pid}/task/${tid}/stat`, 'latin1');
        const close = stat.lastIndexOf(')');
        const name = stat.slice(stat.indexOf('(') + 1, close);
        const f = stat.slice(close + 2).split(' ');
        out.set(`${pid}/${tid}`, { pid, tid, name, ticks: Number(f[11]) + Number(f[12]) });
      } catch { /* the thread ended */ }
    }
  }
  return out;
}

// The page's painted frames, through the debugging protocol
async function paintedFrames() {
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page' && t.url.startsWith('http://127.0.0.1:'));
  if (!page) throw new Error('no page of the engine');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const answer = new Promise((resolve) => ws.addEventListener('message', (e) => resolve(JSON.parse(e.data)), { once: true }));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate',
                           params: { expression: 'globalThis.smgPresenter?.frames ?? -1', returnByValue: true } }));
  const msg = await answer;
  ws.close();
  return Number(msg.result?.result?.value ?? -1);
}

const pids = browserPids();
if (pids.length === 0) {
  console.error('no browser process found');
  process.exit(1);
}
const framesBefore = debugPort ? await paintedFrames() : 0;
const before = sample(pids);
const t0 = process.hrtime.bigint();
await new Promise((r) => setTimeout(r, Number(seconds) * 1000));
const after = sample(pids);
const frames = debugPort ? (await paintedFrames()) - framesBefore : 0;
const wall = Number(process.hrtime.bigint() - t0) / 1e9;
const rows = [];
for (const [key, a] of after) {
  const b = before.get(key);
  if (!b) continue;
  rows.push({ ...a, pct: (100 * (a.ticks - b.ticks)) / hz / wall });
}
rows.sort((x, y) => y.pct - x.pct);
console.log(`${wall.toFixed(1)} s, ${pids.length} browser processes` +
            (debugPort ? `, ${frames} frames painted (${(frames / wall).toFixed(1)} per s)` : ''));
for (const r of rows.slice(0, Number(topN))) {
  const perFrame = frames > 0 ? `  ${((r.pct / 100) * wall * 1000 / frames).toFixed(2).padStart(7)} ms per frame` : '';
  console.log(`${r.pct.toFixed(1).padStart(6)}%  ${r.name.padEnd(18)} pid ${r.pid} tid ${r.tid}${perFrame}`);
}
