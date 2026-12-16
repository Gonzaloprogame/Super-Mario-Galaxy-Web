// «Preparar todos los shaders» with the user's own disc (web/shell/app.js, WARMUP_STOPS; docs/MOTOR_WEB.md). Needs the
// disc, so it is not part of browser_smoke (which checks the button with a fixture). It:
//   1. keeps a marker save in the page's storage, then presses «Preparar todos los shaders» and waits for its end;
//   2. checks that the 44 stops were visited, that a list of shaders was kept, and that the save is the marker still;
//   3. starts the game as usual and checks that the loading screen builds that list before the game.
// The engine's log goes to <out>/log_*.txt: it comes from the game, so <out> must stay outside the repository.
//   node web/tests/warmup_disc_check.mjs --disc <your .rvz> --out <folder> [--site build/site] [--port 18870]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!args.disc || !args.out) {
  console.error('usage: node web/tests/warmup_disc_check.mjs --disc <rvz> --out <folder> [--site <site>] [--port N]');
  process.exit(2);
}
mkdirSync(args.out, { recursive: true });
const port = Number(args.port) || 18870;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

const server = spawn('python3', [join(root, 'tools/serve.py'), String(port), args.site || join(root, 'build/site')],
                     { stdio: ['ignore', 'pipe', 'ignore'] });
await new Promise((r) => server.stdout.once('data', r));
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] });
// In Spanish: the status is checked by its text
const page = await browser.newPage({ viewport: { width: 900, height: 1400 }, locale: 'es-ES' });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

// The log's new lines until `done(lines)` says so or `seconds` pass; all of them kept in <out>/log_<name>.txt
async function follow(name, seconds, done) {
  const lines = [];
  let seen = 0;
  const end = Date.now() + seconds * 1000;
  let finished = false;
  while (Date.now() < end && !finished) {
    await sleep(5000);
    const fresh = await page.evaluate((n) => globalThis.smgLogSince(n), seen);
    if (fresh && fresh.lines.length) {
      seen = fresh.next;
      lines.push(...fresh.lines);
      for (const line of fresh.lines) if (/preparando shaders: parada|shaders preparados/.test(line)) console.log(line);
    }
    finished = done(lines, await page.evaluate(() => document.body.dataset.state));
  }
  writeFileSync(join(args.out, `log_${name}.txt`), lines.join('\n'));
  return { lines, text: lines.join('\n'), finished };
}

const marker = [83, 77, 71, 78, 1, 2, 3, 4, 5, 6, 7, 8];
try {
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 30000 });
  await page.evaluate(async (b) => {
    await nandStore.put('RMGE01', new Uint8Array(b));
    await nandStore.put('RMGE01.pipelines', null);
  }, marker);
  await page.setInputFiles('#pak', args.disc);
  await page.selectOption('#language', '4');
  const started = Date.now();
  await page.click('#warmup');
  const warm = await follow('preparar', 7000, (lines, state) => state === 'done' || state === 'error');
  const minutes = (Date.now() - started) / 60000;
  const status = await page.textContent('#status');
  const stops = warm.lines.filter((l) => /^\[host\] tour: stop \d+ of 44,/.test(l)).length;
  const kept = await page.evaluate(async () => ({ list: (await nandStore.get('RMGE01.pipelines'))?.length || 0,
    save: [...(await nandStore.get('RMGE01') || [])] }));
  const done = /\[página\] shaders preparados: (\d+)/.exec(warm.text);
  console.log(`preparación: ${minutes.toFixed(1)} min; ${status}`);
  check(warm.finished && /Shaders preparados/.test(status), `la preparación termina y lo dice («${status}»)`);
  check(stops === 44 && /\[host\] tour: done, 44 stops/.test(warm.text), `recorre las 44 galaxias (${stops} paradas)`);
  check(done && Number(done[1]) > 0 && kept.list > 0, `guarda la lista de shaders (${done ? done[1] : 0} shaders, ${kept.list} bytes)`);
  check(kept.save.join(',') === marker.join(','), 'la partida guardada sigue igual');
  check(!/\[aurora (ERROR|FATAL)/.test(warm.text) && pageErrors.length === 0,
        `sin errores del renderizador ni de la página (${pageErrors.slice(0, 2).join('; ') || 'ninguno'})`);

  // The next start: the loading screen builds the whole list before the game
  await sleep(2500);
  await page.selectOption('#mode', 'graphics');
  await page.fill('#seconds', '0');
  await page.click('#run');
  const next = await follow('arranque', 900, (lines) => lines.some((l) => /running the game/.test(l)) &&
                                                       lines.some((l) => /pipelines kept from earlier sessions/.test(l)));
  const accepted = /pipelines kept from earlier sessions: (\d+) accepted \((\d+) rejected\)/.exec(next.text);
  check(accepted && Number(accepted[1]) === Number(done && done[1]) && accepted[2] === '0',
        `el arranque siguiente acepta la lista entera (${accepted ? accepted[0] : 'sin línea'})`);
  const built = next.lines.find((l) => /pipelines kept by the page/.test(l)) || '';
  const preload = (accepted && next.lines.find((l) => l.includes(accepted[0]))) || '';
  check(/pipelines kept by the page/.test(built) && next.finished && / built in \d+ ms/.test(preload),
        `y la compila en la pantalla de carga («${built}»; «${preload}»)`);
} finally {
  await browser.close();
  server.kill();
}
console.log(failures ? `${failures} fallos` : 'todas las comprobaciones pasaron');
process.exit(failures ? 1 : 0);
