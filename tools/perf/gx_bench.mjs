// The renderer alone, measured: a capture of the game's GX stream (galaxy_tour.mjs --gx-capture, with the setting
// gxcapture=AFTER:COUNT in its list of stops) replayed in a loop through web/bridge/gx_replay, without the game. The
// same frames each pass, and no game thread beside it: the CPU per frame of the renderer's thread varies far less than
// in the game (tools/perf/thread_cpu.mjs), enough to weigh changes of a few percent.
//   node tools/perf/gx_bench.mjs --site <site with bridge/gx_replay.*> --capture <file> [--loops 12] [--warm 2]
//        [--top 8] [--debug-port N] [--calls 1]
// Prints each pass's time and, over the passes after the warm ones, each busy thread's CPU per frame (from /proc).
// The game's memory is zeros in a replay (gx_replay_main.c): vertices and textures read as zero, so the GPU's work is
// not the game's; the renderer's CPU work (reading the stream, its draws, its buffers) is.
// The capture is game data: it stays local, and is given to the page from memory (never written into the site).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { browserPids, hz, sample } from './proc_threads.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!args.site || !args.capture) {
  console.error('usage: node tools/perf/gx_bench.mjs --site <site> --capture <file> [--loops 12] [--warm 2]');
  process.exit(2);
}
const loops = Number(args.loops || 12);
const warm = Number(args.warm || 2);
const capture = readFileSync(args.capture);
// The site as tools/serve.py serves it (cross-origin isolated: the engine's threads need it), and the capture from
// memory at bridge/capture.bin: never a file in the site (Playwright's route.fulfill broke with a capture this size)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
                    'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store' };
  if (path === '/bridge/capture.bin') {
    response.writeHead(200, { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': capture.length });
    response.end(capture);
    return;
  }
  const file = normalize(join(args.site, path));
  if (!file.startsWith(normalize(args.site)) || !existsSync(file) || statSync(file).isDirectory()) {
    response.writeHead(404, headers);
    response.end();
    return;
  }
  response.writeHead(200, { ...headers, 'Content-Type': types[extname(file)] || 'application/octet-stream' });
  response.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
// --debug-port N: Chromium's remote debugging port, to profile the replay (tools/perf/prof.mjs) while it runs
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu',
  ...(args['debug-port'] ? [`--remote-debugging-port=${args['debug-port']}`] : [])] });
let failed = '';
const said = []; // the page's console, said when the run fails
try {
  const page = await browser.newPage();
  const workers = [];
  page.on('worker', (worker) => workers.push(worker));
  page.on('console', (m) => said.push(m.text()));
  page.on('crash', () => said.push('[gx_bench] la página se cayó (crash)'));
  await page.goto(`http://127.0.0.1:${port}/bridge/gx_replay.html?bench=capture.bin&loops=${loops}`);
  const state = () => page.evaluate(() => ({ loops: (globalThis.replay.loops || []).length, fatal: globalThis.replay.fatal,
                                              error: globalThis.replay.error, frames: globalThis.replay.frames }));
  const waitPasses = async (count) => {
    for (;;) {
      const s = await state();
      if (s.fatal || s.error) throw new Error(s.fatal || s.error);
      if (s.loops >= count || s.frames !== null) return;
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  await waitPasses(warm);
  // --calls 1: every WebGPU call the renderer makes, by method, per frame (wrapped in each worker's prototypes after the
  // warm passes; the wrappers cost time, so the CPU figures of such a run are not comparable)
  const within = (promise) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), 3000))]);
  if (args.calls) {
    await Promise.all(workers.map((w) => within(w.evaluate(() => {
      if (typeof GPURenderPassEncoder === 'undefined' || globalThis.__smgCalls) return;
      const calls = globalThis.__smgCalls = {};
      for (const type of [GPURenderPassEncoder, GPUCommandEncoder, GPUQueue, GPUDevice, GPUComputePassEncoder]) {
        for (const name of Object.getOwnPropertyNames(type.prototype)) {
          const d = Object.getOwnPropertyDescriptor(type.prototype, name);
          if (name === 'constructor' || typeof d.value !== 'function') continue;
          const original = d.value;
          const key = `${type.name.replace(/^GPU/, '')}.${name}`;
          type.prototype[name] = function (...a) {
            calls[key] = (calls[key] || 0) + 1;
            if (name === 'createBindGroup') {
              // Which kind: the layout's label, or the kinds of its resources
              const what = a[0].layout.label || a[0].entries.map((e) => (e.resource instanceof GPUSampler ? 'sampler'
                : e.resource instanceof GPUTextureView ? 'texture' : e.resource && e.resource.buffer ? 'buffer' : '?')).join('+');
              calls[`  createBindGroup: ${what}`] = (calls[`  createBindGroup: ${what}`] || 0) + 1;
            }
            return original.apply(this, a);
          };
        }
      }
    }).catch(() => null))));
  }
  const pids = browserPids();

  const before = sample(pids);
  const t0 = process.hrtime.bigint();
  await waitPasses(loops);
  const after = sample(pids);
  const wall = Number(process.hrtime.bigint() - t0) / 1e9;
  const replay = await page.evaluate(() => globalThis.replay);
  console.log(replay.lines.filter((l) => /^\[replay\] .*(spans|drew|phases)/.test(l)).join('\n'));
  // What the replay printed, by kind (a log printed each frame costs the page's thread, and the renderer waits on it)
  const kinds = new Map();
  for (const l of replay.lines) {
    const k = l.replace(/[0-9]+/g, 'N').slice(0, 110);
    kinds.set(k, (kinds.get(k) || 0) + 1);
  }
  console.log(`${replay.lines.length} líneas en el registro; las más repetidas:`);
  for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`${String(n).padStart(8)}  ${k}`);
  if (replay.frames === null || replay.frames !== replay.expected) throw new Error('the replay did not draw every frame');
  const perPass = replay.expected / loops;
  const frames = perPass * (loops - warm);
  const times = replay.loops.map((ms) => ms / perPass);
  const measured = times.slice(warm).sort((a, b) => a - b);
  console.log(`pasadas (ms por fotograma): ${times.map((t) => t.toFixed(2)).join(' ')}`);
  console.log(`${perPass} fotogramas por pasada; tras ${warm} de calentamiento: mediana ${measured[measured.length >> 1].toFixed(2)} ms, ` +
              `mínimo ${measured[0].toFixed(2)} ms por fotograma`);
  if (args.calls) {
    const totals = {};
    for (const w of workers) {
      const c = await within(w.evaluate(() => globalThis.__smgCalls || null).catch(() => null));
      for (const [k, v] of Object.entries(c || {})) totals[k] = (totals[k] || 0) + v;
    }
    const sum = Object.values(totals).reduce((a, b) => a + b, 0);
    console.log(`llamadas de WebGPU por fotograma: ${(sum / frames).toFixed(0)} en total`);
    for (const [k, v] of Object.entries(totals).sort((a, b) => b[1] - a[1])) {
      console.log(`${(v / frames).toFixed(1).padStart(9)}  ${k}`);
    }
  }
  const rows = [];
  for (const [key, a] of after) {
    const b = before.get(key);
    if (b) rows.push({ ...a, ms: ((a.ticks - b.ticks) / hz) * 1000 / frames });
  }
  rows.sort((x, y) => y.ms - x.ms);
  console.log(`CPU por fotograma en ${wall.toFixed(1)} s (${frames} fotogramas):`);
  for (const r of rows.slice(0, Number(args.top || 8))) {
    console.log(`${r.ms.toFixed(2).padStart(8)} ms  ${r.name.padEnd(18)} pid ${r.pid} tid ${r.tid}`);
  }
} catch (error) {
  failed = String(error);
  console.log(said.slice(-15).join('\n'));
  console.log(`BENCH FALLA: ${failed}`);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
