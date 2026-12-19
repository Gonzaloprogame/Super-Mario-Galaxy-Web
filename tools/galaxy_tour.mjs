// Galaxy tour runner (docs/MOTOR_WEB.md, "Gira de galaxias"): runs the web engine with the user's own disc in
// Chromium, visits each stage of a list through the host's tour (?tour=, the game's own stage change) and records, per
// stage, what the log and the page say: the load time, the stalls and whether they resumed, the renderer's errors and
// warnings, whether the game kept drawing, and one screenshot. It stops at the first hang (a stall that does not
// resume within --hang seconds) and says which stage it was, so the next run can start after it.
//
// It does not say that a stage is playable: only that it loaded and drew without stopping. Playing it is a person's
// job. The screenshots are the game's images: they stay in the output folder, which must not be committed or shared.
//
//   node tools/galaxy_tour.mjs --disc <your .rvz> --stages <file> --out <folder> [--nand <file>] [--frames 900] [--aspect 16:9] [--graphics high]
//   [--pipelines-in <file>] [--pipelines-out <file>]
//        [--hang 180] [--port 18790] [--site build/site] [--mode graphics|diagnostic] [--debug-port N]
// --debug-port: Chromium's remote debugging port, for a profiler during a hang (scratchpad tools, not here).
// --play-from-scene <Stage>: with --play, the presses start only when the game enters that scene.
// --gx-capture <file>: the GX stream that the run setting "gxcapture=AFTER:COUNT" captured (COUNT frames from scene
// frame AFTER of the first stop) is written to that file, for tools/perf/gx_bench.mjs (game data: keep it local).
// --shots-every <seconds>: besides the stop's screenshot, one every that many seconds (to see where a long stop is).
// --play <seed>: plays badly during each stop (the keyboard: the stick in changing directions, A, B, shake, Z, C), to
// run the stages' gameplay code (moving, colliding, enemies) and not only their loading. The same seed, the same
// presses. It proves nothing about a stage being playable: it looks for what stops the engine while it is played.
// Diagnostic mode: the game at full speed without a renderer, to measure its own loads (nothing is drawn).
// The stages file: one "Stage" or "Stage:scenario" per line (the names of the folders under /StageData of the disc),
// with test events after it if wanted ("Stage:1/actors@300/star@900": star, grandstar, defeat:<model>, actors, kill,
// movieN, shake, mario, luigi, tp:x;y;z, wait, each at a scene frame of the stop), and run settings on lines of their
// own ("grandstars=N", "flag=Name", "player=luigi", "gxcapture=AFTER:COUNT"): web/host/headless_host.c, tour_parse.
// The report says, per stop, the events the game performed, the scenes it went through and the movie frames it
// decoded.
// Needs tools/build_web.sh first, and Playwright's Chromium (preinstalled here).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!args.disc || !args.stages || !args.out) {
  console.error('usage: node tools/galaxy_tour.mjs --disc <rvz> --stages <file> --out <folder> [--nand <file>] ' +
                '[--frames 900] [--hang 180] [--port 18790]');
  process.exit(64);
}
const frames = Number(args.frames || 900);
const hangSeconds = Number(args.hang || 180);
const port = Number(args.port || 18790);
// A line is a stop ("Stage", "Stage:scenario", with test events after it: "Stage:1/actors@300/star@600") or a run
// setting ("grandstars=3", "flag=Name", "player=luigi"): web/host/headless_host.c, tour_parse
const isSetting = (l) => /^[a-z]+=/.test(l);
const stops = readFileSync(args.stages, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((l) => {
    if (isSetting(l)) return l;
    const [head, ...events] = l.split('/');
    return [head.includes(':') ? head : `${head}:1`, ...events].join('/');
  });
mkdirSync(join(args.out, 'shots'), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python3', [join(root, 'tools/serve.py'), String(port), args.site || join(root, 'build/site')],
                     { stdio: ['ignore', 'pipe', 'ignore'] });
await new Promise((r) => server.stdout.once('data', r));
// Chromium's own log (its reasons for killing a page: out of memory, a crashed process) to browser.log in the output
const browserLog = [];
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan',
  '--enable-logging=stderr', '--v=0',
  ...(args['debug-port'] ? [`--remote-debugging-port=${args['debug-port']}`] : [])],
  logger: { isEnabled: (name) => name === 'browser', log: (name, severity, message) => browserLog.push(String(message)) } });
const page = await browser.newPage({ viewport: { width: 900, height: 1400 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
// The page's process died (the browser closed the tab): the tour says so, with what it last read, instead of failing
let crashed = false;
page.on('crash', () => { crashed = true; });

const results = [];
const settings = [];     // the run settings the host applied ([host] test: grand stars / event flag / player)
const tourProblems = []; // what the host could not read in the list
let movieFrames = 0;     // movie frames decoded, from the host's reports
let nandRequests = 0;    // the game's NAND requests (its saves among them), from the host's reports
let lastScene = '';      // the scene the game is in ([host] stage:): a stop starts there
const playGate = { open: true }; // --play-from-scene: the presses wait for that scene
let current = null; // the stop being visited
// With graphics, a stop also has to reach the screen: the frames the page painted meanwhile (web/shell/present.js)
const graphics = args.mode !== 'diagnostic';
let painted = 0; // the page's painted frames at the last reading
const finishStop = (outcome) => {
  if (current && !current.outcome) {
    current.painted = painted - current.paintedAtStart;
    if (graphics && current.drew && current.painted === 0) {
      current.problems.push('la página no pintó ningún fotograma');
    }
    current.outcome = outcome;
    current.seconds = Math.round((Date.now() - current.since) / 1000);
  }
};
const writeReport = (end) => {
  const summary = { disc: args.disc.split('/').pop(), frames, hangSeconds, end, pageErrors, settings, tourProblems,
                    stages: results };
  writeFileSync(join(args.out, 'tour.json'), JSON.stringify(summary, null, 1));
  const rows = results.map((r) => `| ${r.stop} | ${r.outcome || 'sin terminar'} | ${r.load ?? '—'} | ${r.stalls.length} | ` +
    `${r.drew ? 'sí' : 'no'}${graphics && r.painted !== undefined ? ` (${r.painted} en pantalla)` : ''} | ` +
    `${r.events.join(', ') || '—'} | ${r.startScene ? `(${r.startScene}) ` : ''}${r.scenes.join(' → ') || '—'} | ${r.movieFrames || 0} | ${r.nandRequests || 0} | ` +
    `${r.problems.join('; ').replace(/\|/g, '/').slice(0, 180) || '—'} |`);
  writeFileSync(join(args.out, 'tour.md'), [
    `Gira: ${results.length} paradas, ${frames} fotogramas de escena cada una, cuelgue si una parada dura más de ` +
    `${hangSeconds} s${args.mode === 'diagnostic' ? ', modo diagnóstico' : ''}${args.play ? `, jugando a ciegas (semilla ${Number(args.play) || 1})` : ''}. Fin: ${end}.`,
    ...(settings.length ? [`Ajustes de prueba: ${settings.join('; ')}.`] : []),
    ...(tourProblems.length ? [`Problemas de la gira: ${tourProblems.join('; ')}.`] : []), '',
    '| Parada | Resultado | Carga (s) | Paradas | Dibuja | Eventos de prueba | Escenas | Vídeo (fotogramas) | NAND | Problemas |',
    '|---|---|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n'));
};

try {
  const tour = encodeURIComponent(stops.join(','));
  await page.goto(`http://127.0.0.1:${port}/?tour=${tour}&tourframes=${frames}`);
  await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 30000 });
  // --pipelines-in <file>: the shaders list the page keeps (RMGE01.pipelines), given before the start;
  // --pipelines-out <file>: the list as the page kept it at the end (both: Aurora patches 0026 and 0032)
  if (args['pipelines-in']) {
    const list = Array.from(readFileSync(args['pipelines-in']));
    await page.evaluate(async (b) => nandStore.put('RMGE01.pipelines', new Uint8Array(b)), list);
  }
  if (args.nand) {
    const bytes = Array.from(readFileSync(args.nand));
    await page.evaluate(async (b) => nandStore.put('RMGE01', new Uint8Array(b)), bytes);
  }
  await page.setInputFiles('#pak', args.disc);
  await page.selectOption('#mode', args.mode || 'graphics');
  await page.selectOption('#language', '4');
  if (args.aspect) await page.selectOption('#aspect', args.aspect); // «Pantalla»: 4:3 or 16:9
  if (args.graphics) await page.selectOption('#graphics', args.graphics); // «Gráficos»: performance … ultra
  // The diagnostic mode needs a length: the tour's frames at 60 a second, twice over (for the loads), and at least an
  // hour (a fixed hour ended a long tour of the 44 stages at its 38th)
  const diagnosticSeconds = Math.max(3600, Math.ceil((stops.length * frames * 2) / 60));
  await page.fill('#seconds', args.mode === 'diagnostic' ? String(diagnosticSeconds) : '0');
  await page.click('#run');

  // --play: a press every 0.7 s from a seeded generator (xorshift), until the tour ends. --play-from-scene <Stage>:
  // only once the game is in that scene (an ending's epilogue: presses before it would skip the movies)
  let playing = !!args.play;
  playGate.open = !args['play-from-scene'];
  if (playing) {
    let seed = (Number(args.play) || 1) >>> 0 || 1;
    const random = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
    const sticks = [['KeyW'], ['KeyS'], ['KeyA'], ['KeyD'], ['KeyW', 'KeyA'], ['KeyW', 'KeyD'], ['KeyS', 'KeyA'], ['KeyS', 'KeyD'], []];
    const buttons = ['Space', 'Space', 'ShiftLeft', 'KeyQ', 'KeyZ', 'KeyC'];
    (async () => {
      let held = [];
      while (playing) {
        if (!playGate.open) {
          await sleep(700);
          continue;
        }
        for (const key of held) await page.keyboard.up(key).catch(() => {});
        held = [...sticks[Math.floor(random() * sticks.length)]];
        if (random() < 0.6) held.push(buttons[Math.floor(random() * buttons.length)]);
        for (const key of held) await page.keyboard.down(key).catch(() => {});
        await sleep(700);
      }
      for (const key of held) await page.keyboard.up(key).catch(() => {});
    })();
  }

  let seen = 0;            // log lines handled (their number since the run started)
  const allLines = [];     // every line read, in order
  let lastFullLog = 0;     // when the whole log was last written
  let lastGx = 0;          // GX bytes in the last report
  let end = '';
  let lastLines = [];      // the log as last read: what is left if the page dies
  for (;;) {
    await sleep(5000);
    if (crashed) {
      if (current) current.problems.push('la pestaña se cerró: el proceso de la página murió (page crash)');
      finishStop('pestaña cerrada');
      end = `la pestaña se cerró${current ? ` en ${current.stop}` : ''}`;
      writeReport(end);
      writeFileSync(join(args.out, 'log_end.txt'), lastLines.join('\n'));
      break;
    }
    const state = await page.evaluate(() => document.body.dataset.state);
    painted = await page.evaluate(() => (globalThis.smgPresenter ? globalThis.smgPresenter.frames : 0));
    // The new lines (web/shell/app.js, smgLogSince): not the whole log each time, which grew large on a long run
    const fresh = await page.evaluate((n) => (globalThis.smgLogSince ? globalThis.smgLogSince(n) : null), seen);
    let newLines;
    if (fresh) {
      if (fresh.lost > 0) allLines.push(`[gira] ${fresh.lost} líneas del registro ya no estaban en la página`);
      newLines = fresh.lines.flatMap((entry) => entry.split('\n')).map((l) => l.replace(/^\[vigía\] /, ''));
      seen = fresh.next;
    } else {
      // A page from before smgLogSince: the whole text, as before
      const lines = (await page.textContent('#log')).split('\n').map((l) => l.replace(/^\[vigía\] /, ''));
      newLines = lines.slice(allLines.length, Math.max(allLines.length, lines.length - 1));
    }
    allLines.push(...newLines);
    const lines = allLines;
    lastLines = lines;
    for (const line of newLines) {
      let m;
      // The host's report also counts the game's NAND requests: what a stop added (its saves among them)
      const nand = /^\[host\] report: .*NAND requests (\d+)/.exec(line);
      if (nand) {
        nandRequests = Number(nand[1]);
        if (current) current.nandRequests = nandRequests - current.nandAtStart;
      }
      if ((m = /^\[host\] tour: stop (\d+) of (\d+), (\S+) scenario (\d+)/.exec(line))) {
        finishStop('cargó y dibujó');
        current = { stop: `${m[3]}:${m[4]}`, since: Date.now(), load: null, stalls: [], problems: [], drew: false,
                    gxAtStart: lastGx, shot: false, paintedAtStart: painted, events: [], scenes: [],
                    // A stop to the stage the game is already in changes no scene: it stays where it started
                    startScene: lastScene,
                    moviesAtStart: movieFrames, movieFrames: 0, nandAtStart: nandRequests, nandRequests: 0 };
        results.push(current);
      } else if ((m = /^\[host\] test: (.+?) at frame (\d+) of stop \d+/.exec(line)) && current) {
        current.events.push(`${m[1]}@${m[2]}`);
      } else if ((m = /^\[host\] test: (grand stars .*|event flag .*|player .*)$/.exec(line))) {
        settings.push(m[1]);
      } else if ((m = /^\[host\] tour: (unknown .*|more than .*)$/.exec(line))) {
        tourProblems.push(m[1]);
      } else if ((m = /^\[host\] stage: (\S+)/.exec(line))) {
        lastScene = m[1];
        if (!playGate.open && m[1] === args['play-from-scene']) {
          playGate.open = true;
          allLines.push(`[gira] pulsaciones a ciegas desde la escena ${m[1]}`);
        }
        if (current && current.scenes[current.scenes.length - 1] !== m[1]) current.scenes.push(m[1]);
      } else if ((m = /^\[host\] movies: (\d+) frames decoded/.exec(line))) {
        movieFrames = Number(m[1]);
        if (current) current.movieFrames = movieFrames - current.moviesAtStart;
      } else if ((m = /^\[host\] load '[^']*' -> '([^']+)': ([\d.]+) s/.exec(line)) && current) {
        current.load = Number(m[2]);
      } else if ((m = /^\[host\] stall: no GX from the game for (\d+) s/.exec(line)) && current) {
        current.stalls.push({ seconds: Number(m[1]), resumed: false, line: line.slice(0, 600) });
        if (Number(m[1]) >= hangSeconds) {
          current.problems.push(`colgado: ${line.slice(0, 400)}`);
          finishStop('colgado');
          end = `cuelgue en ${current.stop}`;
        }
      } else if ((m = /^\[host\] the game's stream resumed after (\d+) s/.exec(line)) && current) {
        const last = current.stalls[current.stalls.length - 1];
        if (last) last.resumed = Number(m[1]);
      } else if (/\[aurora (ERROR|FATAL|WARNING)|^\[host\] the game stopped|^\[host\] memory error|^\[página\] (el motor se detuvo|Error en el motor|El motor abortó)/.test(line) && current) {
        current.problems.push(line.slice(0, 300));
      } else if ((m = /^\[host\] report: .* GX (\d+) bytes/.exec(line))) {
        lastGx = Number(m[1]);
        if (current && lastGx > current.gxAtStart) current.drew = true;
      } else if (/^\[host\] tour: done/.test(line)) {
        finishStop('cargó y dibujó');
        end = 'gira terminada';
      }
    }
    // The log's last lines, to follow a run while it goes (game data: they stay in the output folder)
    writeFileSync(join(args.out, 'log_tail.txt'), lines.slice(-60).join('\n'));
    // The whole log once a minute too: a run cut off from outside (a time limit) keeps what it saw
    if (Date.now() - lastFullLog > 60000) {
      lastFullLog = Date.now();
      writeFileSync(join(args.out, 'log_full.txt'), lines.join('\n'));
    }
    // One screenshot per stop, once its stage has drawn for a while; with --shots-every, one every N seconds too
    const every = Number(args['shots-every'] || 0) * 1000;
    const dueShot = current && current.drew && (!current.shot ? Date.now() - current.since > 60000 :
      every > 0 && Date.now() - current.shotAt >= every);
    if (dueShot) {
      const first = !current.shot;
      current.shot = true;
      current.shotAt = Date.now();
      const name = current.stop.replace(/[^A-Za-z0-9_-]/g, '_') +
        (first ? '' : `_${String(Math.round((Date.now() - current.since) / 1000)).padStart(5, '0')}s`);
      const url = await page.evaluate(() => document.getElementById('screen').toDataURL('image/png'));
      writeFileSync(join(args.out, 'shots', `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
    if (state === 'error' || state === 'done') {
      if (current) current.problems.push(`la página terminó en "${state}": ${(await page.textContent('#status')).trim()}`);
      finishStop(state === 'error' ? 'error' : 'el motor terminó');
      end = end || `la página terminó (${state})`;
    }
    writeReport(end || 'en curso');
    if (end) {
      // The whole log at the end, however it ended (game data: it stays in the output folder)
      writeFileSync(join(args.out, 'log_end.txt'), lines.join('\n'));
      break;
    }
  }
  playing = false;
  console.log(`${end}: ${join(args.out, 'tour.md')}`);
  // --gx-capture <file>: the GX stream the gxcapture= setting captured (web/host/aurora_bridge.cpp), for
  // tools/perf/gx_bench.mjs (game data: keep it local)
  if (args['gx-capture']) {
    const size = await page.evaluate(() => (globalThis.smgGxCapture ? globalThis.smgGxCapture.bytes.length : 0))
      .catch(() => 0);
    if (size > 0) {
      const parts = [];
      for (let at = 0; at < size; at += 4 << 20) {
        const chunk = await page.evaluate(([from, to]) => {
          const bytes = globalThis.smgGxCapture.bytes.subarray(from, to);
          let text = '';
          for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return btoa(text);
        }, [at, Math.min(size, at + (4 << 20))]);
        parts.push(Buffer.from(chunk, 'base64'));
      }
      writeFileSync(args['gx-capture'], Buffer.concat(parts));
      const frames = await page.evaluate(() => globalThis.smgGxCapture.frames);
      console.log(`captura GX: ${frames} fotogramas, ${size} bytes en ${args['gx-capture']}`);
    } else {
      console.log('sin captura GX (¿falta el ajuste gxcapture=AFTER:COUNT en la lista de paradas?)');
    }
  }
  // --save-nand <file>: the page's save as the run left it, to start another run from it (game data: keep it local)
  if (args['save-nand'] && !crashed) {
    const nand = await page.evaluate(async () => { const d = await nandStore.get('RMGE01'); return d ? Array.from(d) : null; })
      .catch(() => null);
    if (nand) {
      writeFileSync(args['save-nand'], Buffer.from(nand));
      console.log(`partida guardada en ${args['save-nand']} (${nand.length} bytes)`);
    } else {
      console.log('sin partida que guardar');
    }
  }
  if (args['pipelines-out']) {
    const list = await page.evaluate(async () => Array.from(await nandStore.get('RMGE01.pipelines') || [])).catch(() => []);
    writeFileSync(args['pipelines-out'], Buffer.from(list));
    console.log(`lista de shaders en ${args['pipelines-out']} (${list.length} bytes)`);
  }
} finally {
  writeFileSync(join(args.out, 'browser.log'), browserLog.join('\n'));
  await browser.close().catch(() => {});
  server.kill();
}
