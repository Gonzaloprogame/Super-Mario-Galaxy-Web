// Prueba de humo en Chromium (Playwright): la página carga el motor en un worker, lee una partición sintética y muestra
// el resultado real del motor, en sus dos modos: diagnóstico (sin renderizador) y con gráficos (Aurora sobre WebGPU,
// que debe arrancar en el worker del motor antes de que el motor llegue al mismo error). Sin aislamiento de origen
// cruzado, coi-serviceworker lo da (como en GitHub Pages); sin él (sin service workers), la página se niega a
// arrancar y lo explica.
//   node web/tests/browser_smoke.mjs   (tras tools/build_web.sh; usa el Chromium preinstalado de Playwright)
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// SMG_SITE: another copy of the site (to test a build while build/site is in use)
const site = process.env.SMG_SITE || join(root, "build", "site");
const fixtures = mkdtempSync(join(tmpdir(), 'smg-fixtures-'));
execFileSync('python3', ['-I', join(root, 'web/tests/make_fixture.py'), fixtures]);

// The page follows the browser's language (web/shell/i18n.js) and headless Chromium says English: these checks read
// the Spanish texts, so every context asks for Spanish unless it says otherwise.
const ctx = (options = {}) => ({ locale: 'es-ES', ...options });

let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

async function withServer(script, fn) {
  const port = 18000 + Math.floor(Math.random() * 1000);
  const server = spawn('python3', [join(root, 'tools/serve.py'), String(port), site], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => server.stdout.once('data', resolve));
  try {
    await fn(`http://127.0.0.1:${port}/`);
  } finally {
    server.kill();
  }
}

// A server without COOP/COEP: the same files, no isolation.
async function withPlainServer(fn) {
  const server = http.createServer((req, res) => {
    const path = join(site, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
    if (!existsSync(path)) { res.writeHead(404); res.end(); return; }
    const type = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.wasm') ? 'application/wasm' : 'text/html';
    res.writeHead(200, { 'Content-Type': type });
    res.end(readFileSync(path));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await fn(`http://127.0.0.1:${server.address().port}/`);
  } finally {
    server.close();
  }
}

// options: language (the page's select), dropWorkerExit (the worker's 'exit' message, Emscripten's onExit, never
// reaches the page: as in the real game's first stop, where Emscripten's exit did not end the runtime)
async function run(url, pak, timeoutMs, mode = 'diagnostic', contextOptions = {}, options = {}) {
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
  const page = await (await browser.newContext(ctx(contextOptions))).newPage();
  if (options.dropWorkerExit) {
    await page.addInitScript(() => {
      const NativeWorker = globalThis.Worker;
      globalThis.Worker = class extends NativeWorker {
        set onmessage(handler) {
          super.onmessage = (event) => { if (event.data?.type !== 'exit') handler(event); };
        }
      };
    });
  }
  if (!pak && contextOptions.serviceWorkers !== 'block') {
    // Without COOP/COEP from the server, coi-serviceworker registers and reloads the page once
    await page.goto(url);
    await page.waitForFunction(() => self.crossOriginIsolated === true, null, { timeout: 30000 }).catch(() => {});
  }
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.goto(url);
  const isolated = await page.evaluate(() => self.crossOriginIsolated);
  let state = await page.evaluate(() => document.body.dataset.state);
  const result = { isolated, state, status: await page.textContent('#status'), log: '', consoleErrors };
  if (pak && state === 'ready') {
    if (options.before) await options.before(page);
    await page.setInputFiles('#pak', pak);
    await page.selectOption('#mode', mode);
    if (options.language !== undefined) await page.selectOption('#language', String(options.language));
    if (options.aspect !== undefined) await page.selectOption('#aspect', options.aspect);
    if (options.graphics !== undefined) await page.selectOption('#graphics', options.graphics);
    await page.fill('#seconds', '2');
    await page.click(options.click || '#run');
    // A run that never ends is a result too: its state stays 'running'
    await page.waitForFunction(() => ['done', 'error'].includes(document.body.dataset.state), null, { timeout: timeoutMs })
      .catch(() => {});
    result.state = await page.evaluate(() => document.body.dataset.state);
    result.status = await page.textContent('#status');
    result.log = await page.textContent('#log');
    if (options.after) result.after = await options.after(page);
  }
  await browser.close();
  return result;
}

await withServer('isolated', async (url) => {
  const r = await run(url, join(fixtures, 'fixture_emptydol.pak'), 120000);
  check(r.isolated === true, 'la página servida con COOP/COEP está aislada (crossOriginIsolated)');
  check(r.state === 'error', `el motor se detiene con error ante un main.dol vacío (estado: ${r.state})`);
  check(/RMGE01, 16384 bytes/.test(r.log), 'el host leyó la partición a través de WORKERFS');
  check(/running the game/.test(r.log), 'el módulo de juego se acopló al host y arrancó');
  check(/cStoryProgressTable .* is not in the disc's main\.dol/.test(r.log),
        'el módulo de juego (wasm) ejecutó su cargador de datos del DOL y explicó el fallo');
  check(/código 3/.test(r.status), `la interfaz muestra el código de salida real del motor: "${r.status.trim()}"`);
  const pool = /thread pool: (\d+) workers for the host's (\d+) threads/.exec(r.log);
  check(pool && Number(pool[1]) >= Number(pool[2]),
        `sin renderizador: hay un worker para cada hilo del host (${pool ? pool[0] : 'sin línea'}); uno de más no arrancaría`);
  check(/\[host\] report:/.test(r.log) && !/memory error/.test(r.log),
        'un arranque normal no escribe por debajo de la dirección 1024 (ninguna escritura por puntero nulo)');
  check(r.consoleErrors.length === 0, `sin excepciones de página (${r.consoleErrors.join('; ')})`);
  console.log('--- registro del motor (aislado) ---\n' + r.log.trim());

  const w = await run(url, join(fixtures, 'fixture_wrongid.pak'), 120000);
  check(w.state === 'error' && /not Super Mario Galaxy/.test(w.log), 'una partición de otro juego se rechaza');

  // With graphics: the same engine and host with Aurora (smg_web.js)
  const g = await run(url, join(fixtures, 'fixture_emptydol.pak'), 180000, 'graphics');
  check(/RMGE01, 16384 bytes/.test(g.log), 'con gráficos: el host leyó la partición a través de WORKERFS');
  check(/\[host\] Aurora is drawing on WebGPU/.test(g.log),
        'con gráficos: Aurora arrancó sobre WebGPU en el worker del motor');
  check(/cStoryProgressTable .* is not in the disc's main\.dol/.test(g.log),
        'con gráficos: el módulo de juego llegó al mismo punto (cargador de datos del DOL)');
  check(g.state === 'error' && /código 3/.test(g.status), `con gráficos: código de salida real: "${g.status.trim()}"`);
  check(g.consoleErrors.length === 0, `con gráficos: sin excepciones de página (${g.consoleErrors.join('; ')})`);
  console.log('--- registro del motor (con gráficos) ---\n' + g.log.trim());

  // The console's language: kept if the disc's file table has its folder (UsSpanish), else English (no UsFrench)
  const es = await run(url, join(fixtures, 'fixture_languages.pak'), 120000, 'diagnostic', {}, { language: 4 });
  check(/system language: Spanish \(the disc's UsSpanish folder\)/.test(es.log),
        'idioma: el español elegido en la página llega al juego (la carpeta UsSpanish está en el disco)');
  const fr = await run(url, join(fixtures, 'fixture_languages.pak'), 120000, 'diagnostic', {}, { language: 3 });
  check(/language 3 is not on this disc \(no UsFrench folder\)/.test(fr.log) &&
        /system language: English \(the disc's UsEnglish folder\)/.test(fr.log),
        'idioma: uno que el disco no tiene se cambia por el inglés, y el registro lo dice');

  // A hung game's thread (?hangtest=1, web/host/headless_host.c): the log reaches the page through that thread, so it
  // goes silent; the host's reports still reach the page through the watch log in shared memory ("[vigía]" lines)
  {
    const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
    const page = await (await browser.newContext(ctx())).newPage();
    await page.goto(`${url}?hangtest=1`);
    await page.setInputFiles('#pak', join(fixtures, 'fixture_emptydol.pak'));
    await page.selectOption('#mode', 'diagnostic');
    await page.fill('#seconds', '3600'); // the diagnostic mode needs a length; the run never gets there
    await page.click('#run');
    const seen = await page.waitForFunction(() => /\[vigía\] \[host\] stall:/.test(document.getElementById('log').textContent),
      null, { timeout: 90000 }).then(() => true, () => false);
    const hungLog = await page.textContent('#log');
    const hungStatus = await page.textContent('#status');
    check(/hang test: the game's thread stops answering/.test(hungLog), 'bloqueo de prueba: el hilo del juego deja de responder');
    check(seen, 'bloqueo: el informe de bloqueo llega a la página por memoria compartida (líneas «[vigía]»)');
    check(/\[vigía\] \[host\] stall: .*inside the host's hang test for \d+ ms/.test(hungLog),
          'bloqueo: el informe dice en qué servicio del host está el hilo del juego, y desde cuándo');
    check(/no responde/.test(hungStatus), `bloqueo: la página lo dice en su estado ("${hungStatus.trim().slice(0, 60)}…")`);
    check(/\[vigía\] \[host\] stall: .*a probe sent [\d.]+ s ago was not run/.test(hungLog),
          'bloqueo en un bucle sin ceder: la sonda no se ejecuta, y el aviso lo dice');
    check(/\[vigía\] \[host\] stall: .*the game's last calls to the host: hang test \(1 times, the last \d+ ms ago\)/.test(hungLog),
          'bloqueo: el aviso dice las últimas llamadas del juego al host, y hace cuánto (dónde estaba antes de parar)');
    // The live error report (web/shell/report.js): the stall shows the notice, and the report has the stall line; its
    // issue link is GitHub's new-issue form, under the length GitHub takes, and nothing was sent anywhere
    const notice = await page.evaluate(() => ({ shown: document.getElementById('report').checkVisibility(),
      kind: document.getElementById('report-kind').dataset.kind, count: globalThis.smgReport.count }));
    check(notice.shown && ['stall', 'watch'].includes(notice.kind) && notice.count >= 1,
          `informe en tiempo real: el bloqueo muestra el aviso (${JSON.stringify(notice)})`);
    await page.click('#report-view');
    const shown = await page.evaluate(() => ({ open: document.getElementById('report-dialog').open,
      text: document.getElementById('report-text').textContent, href: document.getElementById('report-issue').href }));
    check(shown.open && /stall: no GX from the game/.test(shown.text) && /Últimas líneas del registro/.test(shown.text) &&
          /tirones \(huecos largos entre fotogramas\): \d+/.test(shown.text),
          'informe en tiempo real: «Ver informe» abre el informe con la línea del bloqueo y el final del registro');
    check(shown.href.startsWith('https://github.com/gonzaloprogame/Super-Mario-Galaxy-Web/issues/new?title=') &&
          shown.href.length <= 7500 && decodeURIComponent(shown.href).includes('stall: no GX'),
          `informe en tiempo real: el enlace abre el formulario de un issue nuevo con el informe (${shown.href.length} caracteres)`);
    await browser.close();
  }
  // The same hang with the report turned off (remembered in this browser): no notice at all, and no event kept
  {
    const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
    const page = await (await browser.newContext(ctx())).newPage();
    await page.addInitScript(() => { try { localStorage.setItem('smg-informe', 'off'); } catch { /* none */ } });
    await page.goto(`${url}?hangtest=1`);
    const box = await page.evaluate(() => document.getElementById('report-on').checked);
    await page.setInputFiles('#pak', join(fixtures, 'fixture_emptydol.pak'));
    await page.selectOption('#mode', 'diagnostic');
    await page.fill('#seconds', '3600');
    await page.click('#run');
    await page.waitForFunction(() => /\[vigía\] \[host\] stall:/.test(document.getElementById('log').textContent),
      null, { timeout: 90000 }).catch(() => {});
    const off = await page.evaluate(() => ({ hidden: !document.getElementById('report').checkVisibility(),
      events: globalThis.smgReport.events.length, stall: /stall:/.test(document.getElementById('log').textContent) }));
    check(!box && off.stall && off.hidden && off.events === 0,
          `informe en tiempo real desactivado: el bloqueo llega al registro pero no hay aviso (${JSON.stringify({ box, ...off })})`);
    await browser.close();
  }
  // The same hang in a wait that yields (?hangtest=yield), as Nebula's scheduler sleeping for want of work: the probe runs
  {
    const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
    const page = await (await browser.newContext(ctx())).newPage();
    await page.goto(`${url}?hangtest=yield`);
    await page.setInputFiles('#pak', join(fixtures, 'fixture_emptydol.pak'));
    await page.selectOption('#mode', 'diagnostic');
    await page.fill('#seconds', '3600');
    await page.click('#run');
    await page.waitForFunction(() => /\[vigía\] \[host\] stall:/.test(document.getElementById('log').textContent),
      null, { timeout: 90000 }).catch(() => {});
    const waitLog = await page.textContent('#log');
    check(/\[vigía\] \[host\] stall: .*a probe sent [\d.]+ s ago was run: the game's thread waits/.test(waitLog),
          'bloqueo en una espera que cede: la sonda se ejecuta, y el aviso lo dice');
    await browser.close();
  }

  // The engine dying of a WebAssembly trap (?hangtest=trap: a call through a function pointer that is not in the table,
  // as a corrupt object fails): the page stops with the error, and the log has its stack, to say where it was
  {
    const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
    const page = await (await browser.newContext(ctx())).newPage();
    await page.goto(`${url}?hangtest=trap`);
    await page.setInputFiles('#pak', join(fixtures, 'fixture_emptydol.pak'));
    await page.selectOption('#mode', 'diagnostic');
    await page.fill('#seconds', '60');
    await page.click('#run');
    await page.waitForFunction(() => document.body.dataset.state === 'error', null, { timeout: 90000 }).catch(() => {});
    const trapLog = await page.textContent('#log');
    const trapStatus = await page.textContent('#status');
    check(/trap test: calling a function that does not exist/.test(trapLog) && /table index is out of bounds/.test(trapStatus),
          `error del motor: la página se detiene y dice cuál ("${trapStatus.trim().slice(0, 70)}…")`);
    check(/\[página\] Error en el motor: RuntimeError: table index is out of bounds; pila:\n[^\n]*\n\s*at /.test(trapLog) &&
          /\.wasm/.test(trapLog.split('pila:')[1] || ''),
          'error del motor: el registro tiene su pila, con las funciones de WebAssembly');
    await browser.close();
  }

  // A write through a null pointer (?hangtest=nullwrite, web/host/headless_host.c), which wasm does not stop: the host's
  // report must say it, as it would have said the pipeline export's writes at address 0 (CocoonExGalaxy's crash)
  {
    const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
    const page = await (await browser.newContext(ctx())).newPage();
    await page.goto(`${url}?hangtest=nullwrite`);
    await page.setInputFiles('#pak', join(fixtures, 'fixture_emptydol.pak'));
    await page.selectOption('#mode', 'diagnostic');
    await page.fill('#seconds', '60');
    await page.click('#run');
    await page.waitForFunction(() => ['done', 'error'].includes(document.body.dataset.state), null, { timeout: 90000 })
      .catch(() => {});
    const nullLog = await page.textContent('#log');
    check(/null write test: writing 32 bytes at address 64/.test(nullLog) &&
          /\[host\] memory error: 32 bytes below address 1024 have been written, the first at 64 \(a0 a1 a2 /.test(nullLog),
          'una escritura por puntero nulo: el informe del host la detecta y dice dónde');
    await browser.close();
  }

  // The loading screen (web/shell/app.js, loading): shown at the start with the real steps, gone once the game runs.
  // With no list of shaders kept, it says so; a list it cannot read is rejected and the game still starts; a list whose
  // preload did not finish last time is dropped before the start (Aurora patch 0026).
  {
    const first = await run(url, join(fixtures, 'fixture_emptydol.pak'), 180000, 'graphics', {}, {
      before: async (page) => {
        await page.evaluate(() => {
          new MutationObserver(() => {
            if (!document.getElementById('loading').hidden) globalThis.loadingSeen = true;
          }).observe(document.getElementById('loading'), { attributes: true });
        });
      },
      after: async (page) => page.evaluate(() => ({ seen: globalThis.loadingSeen === true, state: globalThis.smgLoading,
        hidden: document.getElementById('loading').hidden, note: document.getElementById('loading-note').textContent })),
    });
    const f = first.after;
    check(f.seen && f.hidden && f.state && f.state.shown === false,
          `pantalla de carga: aparece al arrancar y se va cuando empieza el juego (${JSON.stringify({ seen: f.seen, hidden: f.hidden })})`);
    check(/Primera vez en este navegador/.test(f.note) && f.state.steps['step-shaders'] === 'Sin shaders guardados todavía',
          `pantalla de carga sin lista guardada: lo dice ("${f.state.steps['step-shaders']}")`);
    const corrupt = await run(url, join(fixtures, 'fixture_emptydol.pak'), 180000, 'graphics', {}, {
      before: async (page) => page.evaluate(() => nandStore.put('RMGE01.pipelines', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]))),
    });
    check(/pipelines kept from earlier sessions: 0 accepted \(1 rejected\)/.test(corrupt.log) && /running the game/.test(corrupt.log),
          'una lista de shaders ilegible se rechaza y el juego arranca igual');
    const interrupted = await run(url, join(fixtures, 'fixture_emptydol.pak'), 180000, 'graphics', {}, {
      before: async (page) => page.evaluate(async () => {
        await nandStore.put('RMGE01.pipelines', new Uint8Array([1, 2, 3]));
        localStorage.setItem('smg-preload-pending-RMGE01', '1');
      }),
      after: async (page) => page.evaluate(async () => ({ kept: await nandStore.get('RMGE01.pipelines'),
        mark: localStorage.getItem('smg-preload-pending-RMGE01') })),
    });
    check(/la precarga de shaders anterior no terminó: se descarta/.test(interrupted.log) &&
          !/pipelines kept by the page/.test(interrupted.log) && !interrupted.after.kept && !interrupted.after.mark,
          'una precarga que no terminó: la lista se descarta antes de arrancar y la marca se borra');
  }

  // The controls: the engine gives the page its control words (in its shared memory, marked "SMGI" by the host);
  // the keyboard and the touch controls write them as web/host/console_services.h says
  const c = await run(url, join(fixtures, 'fixture_emptydol.pak'), 120000, 'graphics', {}, {
    after: async (page) => {
      const marked = await page.evaluate(() => smgControls.words !== null && smgControls.words[7] === 0x534D4749);
      await page.evaluate(() => smgControls.attach(smgControls.words));
      const words = () => page.evaluate(() => Array.from(smgControls.words.slice(0, 7)));
      const results = { marked };
      await page.keyboard.down('Space');
      await page.keyboard.down('KeyD');
      await page.keyboard.down('KeyC');
      results.keys = await words();
      await page.keyboard.up('Space');
      await page.keyboard.up('KeyD');
      await page.keyboard.up('KeyC');
      results.released = await words();
      await page.locator('.pad-b').scrollIntoViewIfNeeded();
      const box = await page.locator('.pad-b').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      results.touchB = await words();
      await page.mouse.up();
      await page.locator('#screen').scrollIntoViewIfNeeded();
      const screen = await page.locator('#screen').boundingBox();
      await page.mouse.move(screen.x + screen.width * 0.75, screen.y + screen.height * 0.25);
      results.pointer = await words();
      // A click right after the pointer moved: the pointer goes at once, A only once it has been still a while (the
      // game's menu buttons take A once they are pointed at, a frame or more later). A sampler in the page records
      // the words every few ms.
      const sample = () => page.evaluate(() => {
        globalThis.samples = [];
        const t0 = performance.now();
        globalThis.sampler = setInterval(() => globalThis.samples.push(
          [performance.now() - t0, smgControls.words[0], smgControls.words[4]]), 4);
      });
      const samples = () => page.evaluate(() => { clearInterval(globalThis.sampler); return globalThis.samples; });
      await sample();
      await page.mouse.move(screen.x + screen.width * 0.25, screen.y + screen.height * 0.75);
      await page.mouse.down();
      await page.waitForTimeout(400);
      await page.mouse.up();
      await page.waitForTimeout(100);
      results.jumpClick = await samples();
      await page.waitForTimeout(300);
      await page.mouse.down();
      results.stillClick = await words();
      await page.mouse.up();
      results.stillReleased = await words();
      await sample();
      await page.mouse.move(screen.x + screen.width * 0.75, screen.y + screen.height * 0.75);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(500);
      results.jumpTap = await samples();
      // A gamepad in the standard mapping (the Gamepad API, stubbed): A and LT held, the left stick up and to the right,
      // the right stick to the left for a while; then all released
      await page.evaluate(() => {
        const button = (pressed) => ({ pressed, value: pressed ? 1 : 0 });
        globalThis.fakePad = { id: 'prueba', index: 0, connected: true, mapping: 'standard',
          buttons: Array.from({ length: 17 }, (_, i) => button(i === 0 || i === 6)), axes: [0.7, -0.7, -1, 0] };
        navigator.getGamepads = () => [globalThis.fakePad];
        dispatchEvent(new Event('gamepadconnected'));
      });
      await page.waitForTimeout(400);
      results.pad = await words();
      await page.evaluate(() => {
        globalThis.fakePad.buttons.forEach((b) => { b.pressed = false; b.value = 0; });
        globalThis.fakePad.axes = [0, 0, 0, 0];
      });
      await page.waitForTimeout(200);
      results.padReleased = await words();
      results.padCount = await page.evaluate(() => smgControls.pads.connected);
      await page.evaluate(() => smgControls.detach());
      return results;
    },
  });
  const k = c.after;
  const graphicsPool = /thread pool: (\d+) workers for the host's (\d+) threads/.exec(c.log);
  check(graphicsPool && Number(graphicsPool[1]) >= Number(graphicsPool[2]),
        `con gráficos: hay un worker para cada hilo del host (${graphicsPool ? graphicsPool[0] : 'sin línea'})`);
  check(k.marked, 'controles: la página recibe las palabras de control del motor (marca "SMGI" del host)');
  check(k.keys[0] === (0x0800 | 0x4000) && k.keys[1] === 100 && k.keys[2] === 0,
        `controles: espacio = A, C = C, D = palanca a la derecha (${k.keys.slice(0, 3)})`);
  check(k.released.slice(0, 3).every((v) => v === 0), 'controles: al soltar, nada pulsado y la palanca al centro');
  check(k.touchB[0] === 0x0400, `controles: el botón B de la pantalla pulsa B (${k.touchB[0]})`);
  check(k.pointer[3] === 1 && Math.abs(k.pointer[4] - 5000) < 100 && Math.abs(k.pointer[5] + 5000) < 100,
        `controles: el puntero sigue al ratón sobre la pantalla (${k.pointer.slice(3, 6)})`);
  {
    const at = (list, test) => (list.find(test) || [Infinity])[0];
    const moved = at(k.jumpClick, ([, , x]) => x < -4000);
    const pressed = at(k.jumpClick, ([, b]) => b & 0x0800);
    const end = k.jumpClick[k.jumpClick.length - 1];
    check(Number.isFinite(moved) && Number.isFinite(pressed) && pressed - moved >= 100 && !(end[1] & 0x0800),
          `controles: un clic justo tras mover el puntero manda A después, con el puntero ya quieto ` +
          `(puntero a los ${Math.round(moved)} ms, A a los ${Math.round(pressed)} ms, suelto al final: ${!(end[1] & 0x0800)})`);
    check((k.stillClick[0] & 0x0800) && !(k.stillReleased[0] & 0x0800),
          `controles: con el puntero quieto, el clic pulsa A al momento y lo suelta (${k.stillClick[0]}, ${k.stillReleased[0]})`);
    const tapMoved = at(k.jumpTap, ([, , x]) => x > 4000);
    const tapPressed = at(k.jumpTap, ([, b]) => b & 0x0800);
    const tapEnd = k.jumpTap[k.jumpTap.length - 1];
    check(Number.isFinite(tapPressed) && tapPressed - tapMoved >= 100 && !(tapEnd[1] & 0x0800),
          `controles: un clic rápido tras mover el puntero no se pierde: A llega luego y se suelta ` +
          `(puntero a los ${Math.round(tapMoved)} ms, A a los ${Math.round(tapPressed)} ms)`);
  }
  check(k.padCount === 1 && k.pad[0] === (0x0800 | 0x2000) && k.pad[1] > 40 && k.pad[2] > 40,
        `mando: A y LT pulsan A y Z, la palanca izquierda mueve la del Nunchuk (${k.pad.slice(0, 3)})`);
  check(k.pad[3] === 1 && k.pad[4] < k.pointer[4] - 1000,
        `mando: la palanca derecha mueve el puntero (de ${k.pointer[4]} a ${k.pad[4]})`);
  check(k.padReleased[0] === 0 && k.padReleased[1] === 0 && k.padReleased[2] === 0,
        `mando: al soltarlo, nada pulsado y la palanca al centro (${k.padReleased.slice(0, 3)})`);

  // The NAND kept between sessions (IndexedDB): a copy kept for the disc reaches the engine when it starts, and a copy
  // the engine hands over (on the presenter's channel) is kept
  const n = await run(url, join(fixtures, 'fixture_emptydol.pak'), 120000, 'diagnostic', {}, {
    before: (page) => page.evaluate(async () => {
      // "SMGN", 1 node: a 4-byte file in the game's save folder (web/host/console_services.c)
      const path = new TextEncoder().encode('/title/00010000/524d4745/data/GameData.bin');
      const blob = new Uint8Array(8 + 7 + path.length + 4);
      const view = new DataView(blob.buffer);
      blob.set(new TextEncoder().encode('SMGN'), 0);
      view.setUint32(4, 1, true);
      view.setUint16(9, path.length, true);
      blob.set(path, 11);
      view.setUint32(11 + path.length, 4, true);
      blob.set([1, 2, 3, 4], 15 + path.length);
      await nandStore.put('RMGE01', blob);
    }),
    after: async (page) => {
      await page.evaluate(() => new BroadcastChannel('smg-present').postMessage({ type: 'nand', id: 'TEST01', data: new Uint8Array([9, 8, 7]) }));
      await new Promise((r) => setTimeout(r, 500));
      return page.evaluate(async () => Array.from((await nandStore.get('TEST01')) || []));
    },
  });
  check(/partida guardada de RMGE01 en este navegador: \d+ bytes/.test(n.log) &&
        /NAND restored from the page: 1 folders and files/.test(n.log),
        'NAND: la copia guardada en el navegador llega al motor al arrancar');
  check(n.after.join(',') === '9,8,7', `NAND: la copia que da el motor se guarda en el navegador (${n.after})`);

  // The engine's end heard from the host itself (its announcement on the presenter's channel), without Emscripten's
  check(/\[host\] exit 3/.test(g.log), 'el host anuncia su salida (código 3)');
  const d = await run(url, join(fixtures, 'fixture_emptydol.pak'), 60000, 'graphics', {}, { dropWorkerExit: true });
  check(d.state === 'error' && /código 3/.test(d.status),
        `sin el onExit de Emscripten, la página termina por el anuncio del host: "${d.status.trim()}"`);

  // Frames in shared memory (web/shell/present.js, attachMemory): the engine hands its slots over and the page marks
  // them read; a frame posted by slot is painted from there, and one whose slot was rewritten since is dropped
  const f = await run(url, join(fixtures, 'fixture_emptydol.pak'), 60000, 'graphics', {}, {
    after: (page) => page.evaluate(async () => {
      const p = globalThis.smgPresenter;
      const engine = p.memory && { shared: p.memory.buffer instanceof SharedArrayBuffer,
                                   marked: Atomics.load(new Int32Array(p.memory.buffer, p.memory.address, 1), 0) };
      const HEADER = 16, SLOT = HEADER + 640 * 576 * 4, address = 64;
      const buffer = new SharedArrayBuffer(address + HEADER + 3 * SLOT);
      p.attachMemory(buffer, address);
      const marked = Atomics.load(new Int32Array(buffer, address, 1), 0);
      const base = address + HEADER + SLOT; // slot 1
      new Int32Array(buffer, base, 1)[0] = 6;
      const rows = new Uint8Array(buffer, base + HEADER, 8 * 4 * 4);
      for (let i = 0; i < 32; i++) rows.set([200, 40, 10, 255], i * 4);
      const channel = new BroadcastChannel('smg-present');
      const before = { frames: p.frames, shared: p.sharedFrames, dropped: p.dropped };
      channel.postMessage({ type: 'frame', width: 8, height: 4, black: 0, slot: 1, sequence: 6 });
      await new Promise((r) => setTimeout(r, 300));
      const canvas = document.getElementById('screen');
      const pixel = Array.from(canvas.getContext('2d').getImageData(3, 2, 1, 1).data);
      const painted = { frames: p.frames, shared: p.sharedFrames, size: `${canvas.width}x${canvas.height}` };
      channel.postMessage({ type: 'frame', width: 8, height: 4, black: 0, slot: 1, sequence: 8 });
      await new Promise((r) => setTimeout(r, 300));
      const after = { frames: p.frames, dropped: p.dropped };
      // Two frames in the same moment: only the latest is painted, at the screen's refresh (requestAnimationFrame)
      const twice = { frames: p.frames, superseded: p.superseded };
      const solid = new Uint8Array(8 * 4 * 4).fill(30);
      channel.postMessage({ width: 8, height: 4, black: 0, pixels: solid.slice().buffer });
      channel.postMessage({ width: 8, height: 4, black: 0, pixels: solid.slice().buffer });
      await new Promise((r) => setTimeout(r, 300));
      twice.painted = p.frames - twice.frames;
      twice.replaced = p.superseded - twice.superseded;
      // The frame-rate badge (web/shell/fps.js): about 30 frames a second posted for 1.6 s, read while they arrive
      const badge = document.getElementById('fps');
      const pixels = new Uint8Array(8 * 4 * 4).fill(90);
      const start = performance.now();
      let posted = 0;
      while (performance.now() - start < 1600) {
        channel.postMessage({ width: 8, height: 4, black: 0, pixels: pixels.slice().buffer });
        posted++;
        await new Promise((r) => setTimeout(r, 33));
      }
      const elapsed = performance.now() - start;
      const fps = { shown: badge.hidden === false, value: Number(badge.querySelector('.fps-value').textContent),
                    tier: badge.dataset.tier, rate: Math.round((posted * 1000) / elapsed),
                    points: globalThis.smgFps.history.length };
      document.getElementById('fps-toggle').click();
      fps.toggled = { hidden: badge.hidden, pressed: document.getElementById('fps-toggle').getAttribute('aria-pressed') };
      document.getElementById('fps-toggle').click();
      fps.back = badge.hidden === false;
      return { engine, marked, before, pixel, painted, after, fps, twice };
    }),
  });
  check(f.after && f.after.engine && f.after.engine.shared && f.after.engine.marked === 1,
        `fotogramas en memoria compartida: el motor da sus huecos y la página los marca leídos (${JSON.stringify(f.after && f.after.engine)})`);
  check(f.after && f.after.marked === 1 && f.after.painted.shared === f.after.before.shared + 1 &&
        f.after.painted.frames === f.after.before.frames + 1 && f.after.painted.size === '8x4' &&
        f.after.pixel.join(',') === '200,40,10,255',
        `fotogramas en memoria compartida: uno anunciado por su hueco se pinta desde allí (${JSON.stringify(f.after && { pixel: f.after.pixel, painted: f.after.painted })})`);
  check(f.after && f.after.after.frames === f.after.painted.frames && f.after.after.dropped === f.after.before.dropped + 1,
        `fotogramas en memoria compartida: uno cuyo hueco se reescribió se descarta (${JSON.stringify(f.after && f.after.after)})`);
  check(f.after && f.after.twice.painted === 1 && f.after.twice.replaced === 1,
        `fotogramas: dos que llegan a la vez se pintan una sola vez, en el refresco de la pantalla (${JSON.stringify(f.after && f.after.twice)})`);
  const rate = f.after && f.after.fps;
  check(rate && rate.shown && rate.value > 0 && Math.abs(rate.value - rate.rate) <= 8 && rate.points > 0,
        `contador de fps: se ve y da los fotogramas pintados por segundo (${JSON.stringify(rate)})`);
  check(rate && rate.tier === (rate.value >= 50 ? 'good' : rate.value >= 28 ? 'fair' : 'low'),
        `contador de fps: color según la velocidad (${rate && rate.value} fps → ${rate && rate.tier})`);
  check(rate && rate.toggled.hidden === true && rate.toggled.pressed === 'false' && rate.back,
        `contador de fps: su botón lo oculta y lo vuelve a mostrar (${JSON.stringify(rate && rate.toggled)})`);

  // On a phone's width the screen's buttons keep one line each (a two-line button was seen on a phone)
  {
    const browser = await chromium.launch();
    const page = await (await browser.newContext(ctx({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true }))).newPage();
    await page.goto(url);
    const bar = await page.evaluate(() => {
      document.getElementById('screen-card').hidden = false;
      const lineHeight = parseFloat(getComputedStyle(document.getElementById('fps-toggle')).lineHeight) || 20;
      return { heights: [...document.querySelectorAll('.screen-tools button')].map((b) => Math.round(b.getBoundingClientRect().height)),
               lineHeight, overflow: document.documentElement.scrollWidth > innerWidth,
               name: document.getElementById('fullscreen').textContent.trim() };
    });
    await browser.close();
    check(bar.heights.length === 2 && bar.heights.every((h) => h < bar.lineHeight * 2) && !bar.overflow &&
          /Pantalla completa/.test(bar.name),
          `en un móvil (360 px) los botones de la pantalla ocupan una línea y la página no desborda (${JSON.stringify(bar)})`);
  }

  // The tour's test events and run settings (web/host/headless_host.c, tour_parse), read before the game starts: what
  // the host understood, and what it did not, said in the log instead of dropped
  {
    const spec = 'PeachCastleGardenGalaxy:1/actors@300/star@600/defeat:KuriboChief@900/tp:1;2;3@100/movie2@50/wait@2000,' +
      'AstroGalaxy,grandstars=3,flag=SpinAndStarPointer,player=luigi,bogus=1,AstroGalaxy:2/dance@10';
    const t = await run(`${url}?tour=${encodeURIComponent(spec)}&tourframes=600`, join(fixtures, 'fixture_emptydol.pak'), 120000);
    const summary = (/\[host\] tour: \d+ stops[^\n]*/.exec(t.log) || [''])[0];
    check(/tour: 3 stops, 600 scene frames apart, 6 test events; settings: grand stars 3, 1 event flags, player luigi/.test(summary),
          `gira de prueba: el host lee paradas, eventos y ajustes ("${summary}")`);
    check(/unknown setting 'bogus=1'/.test(t.log) && /unknown test event 'dance@10' at AstroGalaxy/.test(t.log),
          'gira de prueba: un ajuste o un evento desconocido se dice en el registro');
  }

  // «Pantalla» (web/shell/app.js): 16:9 reaches the host as the console's television (SCGetAspectRatio), the page
  // shows the picture at 16:9, and the choice is remembered; 4:3 by default
  {
    const plain = await run(url, join(fixtures, 'fixture_emptydol.pak'), 120000);
    check(/\[host\] television: 4:3/.test(plain.log), 'pantalla: 4:3 por defecto');
    const wide = await run(url, join(fixtures, 'fixture_emptydol.pak'), 120000, 'diagnostic', {}, {
      aspect: '16:9',
      after: async (page) => {
        const css = await page.evaluate(() => getComputedStyle(document.getElementById('screen')).aspectRatio);
        // Full screen: the picture as wide as the screen allows at 16:9, not its 640 pixels (the user's report)
        await page.evaluate(() => { document.getElementById('screen-card').hidden = false; });
        await page.click('#fullscreen');
        await page.waitForFunction(() => !!document.fullscreenElement, null, { timeout: 5000 }).catch(() => {});
        const full = await page.evaluate(() => {
          const r = document.getElementById('screen').getBoundingClientRect();
          return { on: !!document.fullscreenElement, w: Math.round(r.width), h: Math.round(r.height),
                   x: Math.round(r.left), y: Math.round(r.top), vw: innerWidth, vh: innerHeight };
        });
        await page.evaluate(() => document.exitFullscreen().catch(() => {}));
        await page.reload();
        return { css, full, kept: await page.evaluate(() => document.getElementById('aspect').value) };
      },
    });
    check(/\[host\] television: 16:9 \(widescreen\)/.test(wide.log) && /16 \/ 9/.test(wide.after.css) && wide.after.kept === '16:9',
          `pantalla 16:9: llega al host, la imagen va a 16:9 y se recuerda (${JSON.stringify(wide.after)})`);
    const f = wide.after.full;
    check(f.on && Math.abs(f.w - Math.min(f.vw, f.vh * 16 / 9)) <= 2 && Math.abs(f.w / f.h - 16 / 9) < 0.02,
          `pantalla completa a 16:9: la imagen llena la pantalla (${JSON.stringify(f)})`);
    // Where: centred and whole on the screen. The picture once filled the width but started at the 720-pixel frame's
    // left edge, with a black band on the left and its right part cut off (the user's report)
    check(f.on && Math.abs(f.x - (f.vw - f.w) / 2) <= 2 && Math.abs(f.y - (f.vh - f.h) / 2) <= 2 &&
          f.x >= 0 && f.y >= 0 && f.x + f.w <= f.vw + 1 && f.y + f.h <= f.vh + 1,
          `pantalla completa a 16:9: la imagen está centrada y entera, sin salirse (${JSON.stringify(f)})`);
  }

  // «Gráficos» (web/shell/app.js, GRAPHICS_MODES): the mode reaches Aurora (web/host/aurora_bridge.cpp: the internal
  // resolution, Aurora patch 0031), Original by default, and the choice is remembered. No mode above x1: the page shows
  // the game's 640x456 display copy whatever the internal resolution.
  {
    const plain = await run(url, join(fixtures, 'fixture_emptydol.pak'), 180000, 'graphics');
    check(/\[bridge\] graphics: internal resolution x1\.00, multisampling x1/.test(plain.log), 'gráficos: Original por defecto (resolución ×1)');
    const perf = await run(url, join(fixtures, 'fixture_emptydol.pak'), 180000, 'graphics', {}, {
      graphics: 'performance',
      after: async (page) => {
        await page.reload();
        return page.evaluate(() => ({ kept: document.getElementById('graphics').value,
          modes: [...document.getElementById('graphics').options].map((o) => o.value).join(',') }));
      },
    });
    check(/\[bridge\] graphics: internal resolution x0\.75, multisampling x1/.test(perf.log) && perf.after.kept === 'performance' &&
          perf.after.modes === 'performance,original',
          `gráficos: Rendimiento llega a Aurora (×0,75) y se recuerda; sin modos por encima de ×1 (${JSON.stringify(perf.after)})`);
  }

  // «Preparar todos los shaders» (web/shell/app.js, WARMUP_STOPS): the engine with graphics, whatever the mode chosen,
  // the host's tour of the 44 galaxies with the setting warmup=1, muted, and the saved game neither given nor kept (a
  // save stored before stays as it was). The fixture has no game, so the tour itself is checked with the disc
  // (web/tests/warmup_disc_check.mjs).
  {
    const save = new Uint8Array([83, 77, 71, 78, 0, 0, 0, 0]);
    const w = await run(url, join(fixtures, 'fixture_emptydol.pak'), 180000, 'diagnostic', {}, {
      click: '#warmup',
      before: async (page) => page.evaluate((bytes) => nandStore.put('RMGE01', new Uint8Array(bytes)), [...save]),
      after: async (page) => page.evaluate(async () => ({ kept: [...(await nandStore.get('RMGE01') || [])],
        muted: globalThis.smgAudio.muted, stops: globalThis.smgWarmupStops,
        runDisabled: document.getElementById('run').disabled, warmupDisabled: document.getElementById('warmup').disabled })),
    });
    const summary = (/\[host\] tour: \d+ stops[^\n]*/.exec(w.log) || [''])[0];
    check(w.after.stops === 44 && /tour: 44 stops, 300 scene frames apart, 0 test events;.*, preparing shaders$/.test(summary),
          `preparar shaders: el host recibe las 44 galaxias y el ajuste ("${summary}")`);
    check(/\[aurora INFO: aurora\] Aurora initializing/.test(w.log) && /la partida guardada no se usa ni se toca/.test(w.log) &&
          !/partida guardada de RMGE01/.test(w.log) && w.after.kept.join(',') === [...save].join(','),
          'preparar shaders: con gráficos aunque el modo diga diagnóstico, sin dar la partida al motor y sin cambiarla');
    check(w.after.muted === true && w.after.runDisabled === w.after.warmupDisabled,
          `preparar shaders: sin sonido, y los dos botones a la vez (${JSON.stringify(w.after)})`);
  }

  // The saved game as a file (web/shell/app.js): loaded whole or not at all, the one before kept apart, downloaded as
  // stored, and refused while the engine runs. A synthetic save in the host's format (console_services.c): one
  // folder and one file of 3 bytes.
  {
    const u16 = (v) => Buffer.from([v & 255, v >> 8]);
    const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
    const entry = (dir, path, data) => Buffer.concat([Buffer.from([dir ? 1 : 0]), u16(path.length), Buffer.from(path), u32(data.length), data]);
    const save = (bytes) => Buffer.concat([Buffer.from('SMGN'), u32(2), entry(true, '/title/test', Buffer.alloc(0)),
                                          entry(false, '/title/test/a.bin', Buffer.from(bytes))]);
    const first = save([1, 2, 3]), second = save([4, 5, 6]);
    const browser = await chromium.launch();
    const page = await (await browser.newContext(ctx({ acceptDownloads: true }))).newPage();
    await page.goto(url);
    await page.waitForFunction(() => ['ready', 'unsupported'].includes(document.body.dataset.state), null, { timeout: 30000 });
    await page.click('.saves summary'); // the section starts folded, as a person finds it
    const info = () => page.textContent('#save-info');
    const stored = (id) => page.evaluate(async (k) => { const d = await nandStore.get(k); return d ? Array.from(d) : null; }, id);
    await page.click('#save-export');
    // The page reads the stored save first (IndexedDB, asynchronous): its answer, once it comes
    await page.waitForFunction(() => document.getElementById('save-info').textContent !== '', null, { timeout: 10000 }).catch(() => {});
    const none = await info();
    await page.setInputFiles('#save-import', { name: 'partida.bin', mimeType: 'application/octet-stream', buffer: first });
    await page.waitForFunction(() => /Partida cargada/.test(document.getElementById('save-info').textContent), null, { timeout: 10000 }).catch(() => {});
    const loaded = await info();
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-export')]);
    const downloaded = readFileSync(await download.path());
    await page.setInputFiles('#save-import', { name: 'roto.bin', mimeType: 'application/octet-stream', buffer: Buffer.concat([first.subarray(0, 20)]) });
    await page.waitForFunction(() => /no es una partida/.test(document.getElementById('save-info').textContent), null, { timeout: 10000 }).catch(() => {});
    const refused = await info();
    const afterBad = await stored('RMGE01');
    await page.setInputFiles('#save-import', { name: 'otra.bin', mimeType: 'application/octet-stream', buffer: second });
    await page.waitForFunction(() => /aparte/.test(document.getElementById('save-info').textContent), null, { timeout: 10000 }).catch(() => {});
    const now = await stored('RMGE01'), kept = await stored('RMGE01.anterior');
    await page.evaluate(() => { document.body.dataset.state = 'running'; });
    await page.setInputFiles('#save-import', { name: 'partida.bin', mimeType: 'application/octet-stream', buffer: first });
    await page.waitForFunction(() => /motor en marcha/.test(document.getElementById('save-info').textContent), null, { timeout: 10000 }).catch(() => {});
    const running = await info(), whileRunning = await stored('RMGE01');
    await browser.close();
    check(/No hay ninguna partida/.test(none), `partida: descargar sin partida lo dice ("${none}")`);
    check(/Partida cargada \(1 carpetas y 1 archivos\)/.test(loaded) && Buffer.compare(downloaded, first) === 0,
          `partida: una partida válida se carga y se descarga igual, byte a byte ("${loaded}", ${downloaded.length} bytes)`);
    check(/no es una partida/.test(refused) && Buffer.compare(Buffer.from(afterBad || []), first) === 0,
          `partida: un archivo que no lo es se rechaza sin tocar la guardada ("${refused}")`);
    check(Buffer.compare(Buffer.from(now || []), second) === 0 && Buffer.compare(Buffer.from(kept || []), first) === 0,
          'partida: al cargar otra, la de antes queda guardada aparte');
    check(/motor en marcha/.test(running) && Buffer.compare(Buffer.from(whileRunning || []), second) === 0,
          `partida: con el motor en marcha no se carga ninguna ("${running}")`);
  }

  // The log (web/shell/app.js, log): each line added at the end, not the whole text rewritten (which slowed the page
  // as it grew); the shown text capped; the last lines kept by their number for readers (smgLogSince)
  {
    const browser = await chromium.launch();
    const page = await (await browser.newContext(ctx())).newPage();
    await page.goto(url);
    await page.waitForFunction(() => ['ready', 'unsupported'].includes(document.body.dataset.state), null, { timeout: 30000 });
    const r = await page.evaluate(() => {
      const line = '[host] ' + 'x'.repeat(150);
      const start = performance.now();
      for (let i = 0; i < 30000; i++) log(`${line} ${i}`);
      const ms = performance.now() - start;
      const shown = document.getElementById('log').textContent;
      const since = smgLogSince(29990);
      const old = smgLogSince(0);
      return { ms: Math.round(ms), shown: shown.length, lastShown: shown.trimEnd().split('\n').pop().slice(-6),
               since: since.lines.length, sinceLast: since.lines[since.lines.length - 1].slice(-6), next: since.next,
               lost: old.lost, kept: old.lines.length };
    });
    await browser.close();
    check(r.ms < 3000 && r.shown <= 10000 * 170 && /29999$/.test(r.lastShown),
          `registro: 30 000 líneas en ${r.ms} ms, lo mostrado limitado (${r.shown} caracteres) y con la última`);
    check(r.since === 10 && /29999$/.test(r.sinceLast) && r.next === 30000 && r.kept === 20000 && r.lost === 10000,
          `registro: las líneas nuevas por su número (smgLogSince) y las 20 000 últimas guardadas (${JSON.stringify(r)})`);
  }

  // The last session's trace (web/shell/app.js, sessionTrace): a session the browser closed while the game ran is
  // said on the next visit, until dismissed; while the engine runs the trace is kept unclean, and a normal close
  // (pagehide) marks it clean
  {
    const browser = await chromium.launch();
    const page = await (await browser.newContext(ctx())).newPage();
    await page.goto(url);
    await page.evaluate(() => localStorage.setItem('smg-ultima-sesion', JSON.stringify({
      at: Date.now() - 120000, clean: false, scene: 'EscenaDePrueba', memory: '512 MB', fps: 24, log: '[host] línea de prueba' })));
    await page.reload();
    const shown = await page.evaluate(() => ({ visible: !document.getElementById('crash-note').hidden,
                                               text: document.getElementById('crash-text').textContent }));
    await page.click('#crash-dismiss');
    await page.reload();
    const afterDismiss = await page.evaluate(() => !document.getElementById('crash-note').hidden);
    await page.evaluate(() => { document.body.dataset.state = 'running'; });
    await page.waitForTimeout(5600);
    const whileRunning = await page.evaluate(() => JSON.parse(localStorage.getItem('smg-ultima-sesion')).clean);
    await page.evaluate(() => dispatchEvent(new Event('pagehide')));
    const afterClose = await page.evaluate(() => JSON.parse(localStorage.getItem('smg-ultima-sesion')).clean);
    await browser.close();
    check(shown.visible && /se cerró de golpe/.test(shown.text) && /EscenaDePrueba/.test(shown.text) && /512 MB/.test(shown.text),
          `cierre de golpe: la visita siguiente lo dice, con la escena y la memoria ("${shown.text.slice(0, 120)}…")`);
    check(!afterDismiss, 'cierre de golpe: «Descartar» lo quita y no vuelve a salir');
    check(whileRunning === false && afterClose === true,
          `cierre de golpe: en marcha se guarda como no limpio y un cierre normal lo marca limpio (${whileRunning}, ${afterClose})`);
  }

  // The page's languages (web/shell/i18n.js): the browser's language when the page has it, ?lang= first of all, and
  // the one picked in the header kept for the next visit; the status shown is rewritten in the new language
  {
    const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
    const french = await (await browser.newContext({ locale: 'fr-FR' })).newPage();
    await french.goto(url);
    await french.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 30000 }).catch(() => {});
    const fr = await french.evaluate(() => ({ lang: document.documentElement.lang, run: document.getElementById('run').textContent }));
    check(fr.lang === 'fr' && /Démarrer le moteur/.test(fr.run), `idiomas: un navegador en francés ve la página en francés (${JSON.stringify(fr)})`);
    const page = await (await browser.newContext({ locale: 'ja-JP' })).newPage();
    await page.goto(`${url}?lang=en`);
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 30000 }).catch(() => {});
    const en = await page.evaluate(() => ({ lang: document.documentElement.lang, run: document.getElementById('run').textContent,
      status: document.getElementById('status').textContent, pills: document.querySelectorAll('#langs button').length,
      pressed: document.querySelector('#langs [aria-pressed=true]')?.dataset.lang }));
    check(en.lang === 'en' && /Start the engine/.test(en.run) && /^Ready\./.test(en.status) && en.pills === 6 && en.pressed === 'en',
          `idiomas: ?lang=en pone la página en inglés, con seis idiomas para elegir (${JSON.stringify(en)})`);
    await page.click('#langs [data-lang=de]');
    const de = await page.evaluate(() => ({ status: document.getElementById('status').textContent,
      kept: localStorage.getItem('smg-idioma'), run: document.getElementById('run').textContent }));
    check(/^Bereit\./.test(de.status) && de.kept === 'de' && /Engine starten/.test(de.run),
          `idiomas: elegir otro cambia los textos y el estado al momento, y se recuerda (${JSON.stringify(de)})`);
    await page.goto(url);
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 30000 }).catch(() => {});
    check(await page.evaluate(() => document.documentElement.lang) === 'de', 'idiomas: la próxima visita sigue en el idioma elegido');
    // A file that is not a disc, described in the chosen language
    await page.setInputFiles('#pak', { name: 'nada.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(64, 1) });
    await page.waitForFunction(() => document.getElementById('file-info').dataset.ok === 'false', null, { timeout: 10000 }).catch(() => {});
    check(/ist weder ein RVZ-Abbild/.test(await page.textContent('#file-info')), 'idiomas: el análisis del archivo sale en el idioma elegido');
    await browser.close();
  }

  // An RVZ disc image (synthetic, from tools/rvz_fixture via web/tests/run_rvz_tests.sh): its game partition is read in
  // the page, without game.pak
  const rvz = join(root, 'build/rvz-tests/rvz_zstd_128k.rvz');
  if (existsSync(rvz)) {
    const v = await run(url, rvz, 180000, 'graphics');
    check(/an RVZ image of RMGE01; its game partition is read in place/.test(v.log),
          'RVZ: el motor reconoce la imagen y lee su partición en la página');
    check(/RMGE01, 5079040 bytes, main\.dol 256 bytes, file table 16 bytes/.test(v.log),
          'RVZ: boot.bin, main.dol y la tabla de archivos leídos de la imagen comprimida');
    check(/cStoryProgressTable .* is not in the disc's main\.dol/.test(v.log),
          'RVZ: el módulo de juego llegó al mismo punto que con game.pak');
    check(v.state === 'error' && /código 3/.test(v.status), `RVZ: código de salida real: "${v.status.trim()}"`);
  } else {
    console.log('SKIP RVZ: falta build/rvz-tests (ejecuta web/tests/run_rvz_tests.sh)');
  }
});

await withPlainServer(async (url) => {
  // Like GitHub Pages: the service worker gives the isolation
  const s = await run(url, null, 30000);
  check(s.isolated === true && s.state === 'ready', `sin COOP/COEP del servidor, coi-serviceworker aísla la página (${s.state})`);
  // Without service workers, nothing can: the page refuses and says why
  const r = await run(url, null, 10000, 'diagnostic', { serviceWorkers: 'block' });
  check(r.isolated === false && r.state === 'unsupported', 'sin COOP/COEP la página no arranca el motor');
  check(/SharedArrayBuffer/.test(r.status), `y explica el motivo: "${r.status.trim().slice(0, 90)}…"`);
});

console.log(failures ? `${failures} fallos` : 'todas las comprobaciones pasaron');
process.exit(failures ? 1 : 0);
