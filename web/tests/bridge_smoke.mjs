// Prueba del puente FIFO (docs/PUENTE_FIFO.md): en Chromium con WebGPU, la GX del propio juego (el SDK del módulo de
// juego) dibuja una escena de prueba; su flujo FIFO pasa por el host a Aurora, que la dibuja fuera de pantalla, y se
// leen tres puntos del EFB: el color de borrado en una esquina y en el fondo, el color del triángulo en su centro.
//   node web/tests/bridge_smoke.mjs <directorio con gx_bridge.html/.js/.wasm>
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = process.argv[2];

let failures = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failures++; };

const port = 19000 + Math.floor(Math.random() * 1000);
const server = spawn('python3', [join(root, 'tools/serve.py'), String(port), dir], { stdio: ['ignore', 'pipe', 'ignore'] });
await new Promise((resolve) => server.stdout.once('data', resolve));

const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage();
const consoleLines = [];
const verbose = process.env.SMG_VERBOSE === '1';
const record = (line) => { consoleLines.push(line); if (verbose) console.log(`${Date.now() % 100000} ${line}`); };
page.on('console', (m) => record(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => record(`[pageerror] ${e}`));
await page.goto(`http://127.0.0.1:${port}/gx_bridge.html`);

let state = null;
const deadline = Date.now() + 180000;
while (Date.now() < deadline) {
  state = await Promise.race([
    page.evaluate(() => globalThis.bridge),
    new Promise((resolve) => setTimeout(() => resolve('stuck'), 10000)),
  ]);
  if (state === 'stuck' || (state && (state.exit !== null || state.result))) break;
  await new Promise((r) => setTimeout(r, 500));
}
const lines = state && state !== 'stuck' ? state.lines : [];
console.log(lines.filter((l) => l.startsWith('[bridge]') || l.startsWith('[página]')).join('\n'));
check(state !== 'stuck', 'la página sigue respondiendo');
check(state && state.exit === null, `el motor no abortó (${state && state.exit})`);
const r = state && state !== 'stuck' ? state.result : null;
console.log('resultado:', JSON.stringify(r));
const rgb = (v) => [(v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const near = (got, want, tol = 6) => want.every((v, i) => Math.abs(got[i] - v) <= tol);
check(!!r && !r.error, `Aurora devolvió la lectura del XFB y del EFB (${r && r.error ? r.error : 'sí'})`);
if (r && !r.error) {
  const x = r.xfb;
  const e = r.efb;
  check(r.frames > 0, `fotogramas GX dibujados por Aurora: ${r.frames}`);
  // The frame pacing (web/host/aurora_bridge.cpp, smg_bridge_pacing): each frame's time and where it went, said in the
  // host's report every 10 s; here once, after the scene's first frames
  const pacing = lines.map((l) => /^\[bridge\] pacing: (\d+) frames, median ([\d.]+) ms, 95th ([\d.]+) ms.*?(; frame \d+ \d+ ms \(waiting for the game \d+, processing \d+, waiting for the GPU \d+, ending \d+; \d+ pipelines, \d+ KB of textures\))?$/.exec(l)).find(Boolean);
  check(!!pacing && Number(pacing[1]) >= 1 && Number(pacing[2]) > 0 && Number(pacing[3]) >= Number(pacing[2]) && !!pacing[4],
        `el ritmo de los fotogramas: ${pacing ? pacing[0].slice(18, 200) : 'sin línea'}`);
  // The frame's draw-done is answered once Aurora has read its stream, before the frame is submitted and presented
  // (web/host/aurora_bridge.cpp, block 26): the game's next frame overlaps this one's end. Every frame drawn so far
  // was answered that way (the count is read after the frames, so it can be one ahead).
  check(r.doneEarly >= r.frames && r.doneEarly <= r.frames + 1,
        `fin de dibujo contestado antes de enviar cada fotograma: ${r.doneEarly} de ${r.frames}`);
  // The frame, as the display copy (GXCopyDisp) left it in the XFB
  check(near(rgb(x.corner), [24, 32, 96]), `XFB esquina = color de borrado (24, 32, 96): ${rgb(x.corner)}`);
  check(near(rgb(x.outside), [24, 32, 96]), `XFB fuera del triángulo = color de borrado: ${rgb(x.outside)}`);
  check(near(rgb(x.centre), [240, 176, 16]), `XFB centro del triángulo = color de vértice (240, 176, 16): ${rgb(x.centre)}`);
  check(near(rgb(x.indexed), [32, 200, 64]),
        `XFB triángulo de arrays indexados (direcciones físicas, big-endian) = (32, 200, 64): ${rgb(x.indexed)}`);
  check(near(rgb(x.displayList), [200, 48, 160]),
        `XFB triángulo de la lista de dibujo (GXCallDisplayList) = (200, 48, 160): ${rgb(x.displayList)}`);
  check(near(rgb(x.texLeft), [255, 0, 255]), `XFB textura RGB565, mitad izquierda = (255, 0, 255): ${rgb(x.texLeft)}`);
  check(near(rgb(x.texRight), [0, 255, 255]), `XFB textura RGB565, mitad derecha = (0, 255, 255): ${rgb(x.texRight)}`);
  check(near(rgb(x.texC8), [255, 255, 0]),
        `XFB textura C8 con TLUT RGB565 en TMEM = entrada 5 (255, 255, 0): ${rgb(x.texC8)}`);
  check(near(rgb(x.copyTop), [24, 32, 96]),
        `XFB copia del EFB, mitad superior = fondo copiado (24, 32, 96): ${rgb(x.copyTop)}`);
  check(near(rgb(x.copyLeft), [255, 0, 255]),
        `XFB copia del EFB, abajo a la izquierda = magenta copiado (255, 0, 255): ${rgb(x.copyLeft)}`);
  check(near(rgb(x.copyRight), [0, 255, 255]),
        `XFB copia del EFB, abajo a la derecha = cian copiado (0, 255, 255): ${rgb(x.copyRight)}`);
  // The EFB after the display copy's clear, with the marker drawn after it
  check(near(rgb(e.corner), [24, 32, 96]), `EFB tras la copia: esquina = color de borrado: ${rgb(e.corner)}`);
  check(near(rgb(e.centre), [24, 32, 96]),
        `EFB tras la copia: donde estaba el triángulo = color de borrado (la copia borró el EFB): ${rgb(e.centre)}`);
  check(near(rgb(e.marker), [250, 120, 0]),
        `EFB tras la copia: marcador dibujado después = (250, 120, 0): ${rgb(e.marker)}`);
  // The scene's own EFB peeks (GXPeekARGB, GXPeekZ), answered from captures at their stream positions
  const g = r.game;
  check(near(rgb(g.tokenColour), [240, 176, 16]),
        `GXPeekARGB en la callback del token = triángulo (240, 176, 16): ${rgb(g.tokenColour)}`);
  check(Math.abs(g.tokenDepth - 0x800000) <= 0x100,
        `GXPeekZ en la callback del token = profundidad del triángulo (~0x800000): 0x${g.tokenDepth.toString(16)}`);
  check(near(rgb(g.afterCopyColour), [24, 32, 96]),
        `GXPeekARGB tras la copia a pantalla = color de borrado: ${rgb(g.afterCopyColour)}`);
  check(g.afterCopyDepth === 0xFFFFFF,
        `GXPeekZ tras la copia a pantalla = profundidad borrada (0xffffff): 0x${g.afterCopyDepth.toString(16)}`);
  check(near(rgb(g.afterCopyMarker), [250, 120, 0]),
        `GXPeekARGB del marcador = (250, 120, 0): ${rgb(g.afterCopyMarker)}`);
  check(near(rgb(x.marker), [24, 32, 96]),
        `XFB donde está el marcador = color de borrado (se dibujó después de la copia): ${rgb(x.marker)}`);
}
// What the page shows: the canvas web/shell/present.js paints with the XFB the scene's VI selects (vi_frame)
let shown = null;
const presentDeadline = Date.now() + 60000;
while (Date.now() < presentDeadline) {
  shown = await page.evaluate(() => globalThis.smgPresenter && { ...globalThis.smgPresenter });
  if (shown && shown.frames >= 3) break;
  await new Promise((resolve) => setTimeout(resolve, 250));
}
check(!!shown && shown.frames >= 3, `la página pinta el XFB que muestra el VI: ${shown ? shown.frames : 0} fotogramas`);
check(!!shown && shown.width === 640 && shown.height === 480, `tamaño del fotograma pintado: ${shown?.width}x${shown?.height}`);
if (shown && shown.frames >= 3) {
  const expected = [
    ['esquina', [16, 16], [24, 32, 96]], ['triángulo', [320, 272], [240, 176, 16]], ['fondo', [96, 408], [24, 32, 96]],
    ['arrays indexados', [568, 444], [32, 200, 64]], ['lista de dibujo', [568, 36], [200, 48, 160]],
    ['textura RGB565 izquierda', [44, 240], [255, 0, 255]], ['textura RGB565 derecha', [100, 240], [0, 255, 255]],
    ['textura C8', [568, 240], [255, 255, 0]], ['copia del EFB arriba', [272, 405], [24, 32, 96]],
    ['copia del EFB abajo izquierda', [272, 447], [255, 0, 255]], ['copia del EFB abajo derecha', [368, 447], [0, 255, 255]],
    ['marcador (fuera del XFB)', [320, 48], [24, 32, 96]],
  ];
  const pixels = await page.evaluate((points) => {
    const context = document.getElementById('screen').getContext('2d');
    return points.map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3)));
  }, expected.map((e) => e[1]));
  expected.forEach(([name, , want], i) => check(near(pixels[i], want), `canvas de la página, ${name} = (${want}): ${pixels[i]}`));
}
// SMG_SCREENSHOT=<file.png>: the page's canvas as the presenter painted it
if (process.env.SMG_SCREENSHOT && shown && shown.frames > 0) {
  await page.locator('#screen').screenshot({ path: process.env.SMG_SCREENSHOT });
  console.log(`captura del canvas: ${process.env.SMG_SCREENSHOT}`);
}
// Guest arrays drawn many times a frame (?arrays=1: 200 draws of a 96 KB array, the vertex cache invalidated between
// them, as the game's models): the frame is drawn, without filling Aurora's storage buffer (Aurora patch 0015)
{
  const many = await browser.newPage();
  await many.goto(`http://127.0.0.1:${port}/gx_bridge.html?arrays=1`);
  const done = await many.waitForFunction(() => globalThis.bridge && (globalThis.bridge.result || globalThis.bridge.exit !== null),
    null, { timeout: 180000 }).then(() => true, () => false);
  const r = done ? await many.evaluate(() => ({ result: globalThis.bridge.result, exit: globalThis.bridge.exit, lines: globalThis.bridge.lines })) : {};
  const full = (r.lines || []).filter((l) => /is full|abort|FATAL/i.test(l));
  check(r.result && r.result.xfb && r.exit === null && full.length === 0,
        `arrays grandes dibujados 200 veces por fotograma: sin llenar el buffer ni abortar (${full.join('; ') || 'ok'})`);
  await many.close();
}
// Draws that reach further and further into one 96 KB array within a frame (?reach=1), as a model's shapes do: Aurora
// uploaded it again, larger, at each step (12 + 24 + 48 + 96 = 180 KB a frame); with the previous frame's reach it
// uploads it once (Aurora patch 0029). The last frame's storage bytes: the array once, plus the scene's small ones.
{
  const reach = await browser.newPage();
  await reach.goto(`http://127.0.0.1:${port}/gx_bridge.html?reach=1`);
  const r = await reach.waitForFunction(() => globalThis.bridge && (globalThis.bridge.result || globalThis.bridge.exit !== null),
    null, { timeout: 180000 }).then(() => reach.evaluate(() => globalThis.bridge.result), () => null);
  const kb = r && typeof r.lastStorage === 'number' ? Math.round(r.lastStorage / 1024) : null;
  check(r && r.frames >= 2 && kb !== null && kb >= 96 && kb < 140,
        `un array alcanzado cada vez más lejos se sube una vez por fotograma: ${kb} KB de almacenamiento en el último (el array, 96 KB)`);
  await reach.close();
}
// A capture of the GX stream (?capture=2, the tour's gxcapture=, web/host/aurora_bridge.cpp): two whole frames of
// the scene, posted to the page; then replayed three times over by gx_replay (?bench=, tools/perf/gx_bench.mjs), which
// draws them all. The first try never started: the failure trace, full at 4 MB, returned before the frame's end.
{
  const cap = await browser.newPage();
  await cap.goto(`http://127.0.0.1:${port}/gx_bridge.html?capture=2`);
  const got = await cap.waitForFunction(() => globalThis.smgGxCapture, null, { timeout: 120000 })
    .then(() => cap.evaluate(() => ({ frames: globalThis.smgGxCapture.frames, bytes: Array.from(globalThis.smgGxCapture.bytes) })),
          () => null);
  await cap.close();
  let finishes = 0, spans = 0, wellFormed = got !== null, lastIsFinish = false;
  for (let at = 0; got && at < got.bytes.length;) {
    const b = got.bytes;
    if (b[at] === 0x53 && at + 5 <= b.length) {
      at += 5 + ((b[at + 1] << 24) >>> 0) + (b[at + 2] << 16) + (b[at + 3] << 8) + b[at + 4];
      spans++;
      lastIsFinish = false;
    } else if (b[at] === 0x4d && at + 4 <= b.length) {
      lastIsFinish = b[at + 1] !== 0;
      finishes += lastIsFinish ? 1 : 0;
      at += 4;
    } else {
      wellFormed = false;
      break;
    }
  }
  check(got && got.frames === 2 && wellFormed && finishes === 2 && lastIsFinish && spans > 0,
        `la captura del flujo GX: ${got ? `${got.frames} fotogramas, ${got.bytes.length} bytes, ${spans} trozos, ${finishes} fines de fotograma` : 'no llegó'}`);
  if (got) {
    const bench = await browser.newPage();
    const body = Buffer.from(got.bytes);
    await bench.route('**/capture.bin', (route) => route.fulfill({ body, contentType: 'application/octet-stream' }));
    await bench.goto(`http://127.0.0.1:${port}/gx_replay.html?bench=capture.bin&loops=3`);
    const replay = await bench.waitForFunction(() => globalThis.replay.frames !== null || globalThis.replay.fatal || globalThis.replay.error,
      null, { timeout: 120000 }).then(() => bench.evaluate(() => globalThis.replay), () => null);
    check(replay && !replay.fatal && !replay.error && replay.expected === 6 && replay.frames === 6 &&
          (replay.loops || []).length === 3,
          `y su reproducción en bucle: ${replay ? `${replay.frames} de ${replay.expected} fotogramas en ${(replay.loops || []).length} pasadas${replay.fatal || replay.error ? `, ${replay.fatal || replay.error}` : ''}` : 'no terminó'}`);
    await bench.close();
  }
}
// The game's EFB clear quad (?clearquad=1, web/bridge/gx_bridge_scene.c): after Nebula's marker, the quad's viewport
// holds the largest depth again and what is drawn after it with LEQUAL shows; around the viewport the depth stays
// (Aurora patch 0016)
{
  const quad = await browser.newPage();
  await quad.goto(`http://127.0.0.1:${port}/gx_bridge.html?clearquad=1`);
  const painted = await quad.waitForFunction(() => globalThis.smgPresenter && globalThis.smgPresenter.frames >= 3,
    null, { timeout: 120000 }).then(() => true, () => false);
  const points = [['dentro del viewport del quad', [160, 100], [230, 60, 90]],
                  ['fuera del viewport, tapado', [232, 100], [90, 220, 230]],
                  ['fuera del segundo cuadrado', [70, 100], [90, 220, 230]]];
  const pixels = painted ? await quad.evaluate((p) => {
    const context = document.getElementById('screen').getContext('2d');
    return p.map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3)));
  }, points.map((e) => e[1])) : [];
  check(painted, 'el clear quad del EFB: la página pinta fotogramas');
  points.forEach(([name, , want], i) => check(painted && near(pixels[i], want), `clear quad del EFB, ${name} = (${want}): ${pixels[i]}`));
  await quad.close();
}
// A TEV stage reading a texcoord no texgen makes (?untexgen=1, web/bridge/gx_bridge_scene.c): undefined on console,
// where the game goes on; Aurora stopped ("unhandled tcg src 21"). With patch 0022 the frames go on and the log says it.
{
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/gx_bridge.html?untexgen=1`);
  const painted = await page.waitForFunction(() => globalThis.smgPresenter && globalThis.smgPresenter.frames >= 5,
    null, { timeout: 120000 }).then(() => true, () => false);
  const fatal = await page.evaluate(() => (globalThis.bridge && globalThis.bridge.fatal) || '');
  const said = await page.evaluate(() => (globalThis.bridge && globalThis.bridge.lines) || []);
  check(painted && !fatal, `una etapa TEV que lee una coordenada sin generador no para el renderizador (${fatal || 'sigue dibujando'})`);
  check(said.some((l) => /no texgen makes it/.test(l)), 'y el registro lo dice');
  await page.close();
}
// Draws under three vertices (?zerostrip=1, web/bridge/gx_bridge_scene.c): a strip and a fan of 0 vertices and a strip
// of 2, which the console draws as nothing. Aurora reserved about 4 GB of indices for them and its render thread was
// lost, as in the game's EggStarGalaxy (Aurora patch 0025): the frames must go on, the triangle still drawn.
{
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/gx_bridge.html?zerostrip=1`);
  const painted = await page.waitForFunction(() => globalThis.smgPresenter && globalThis.smgPresenter.frames >= 5,
    null, { timeout: 120000 }).then(() => true, () => false);
  const fatal = await page.evaluate(() => (globalThis.bridge && globalThis.bridge.fatal) || '');
  const triangle = painted ? await page.evaluate(() =>
    Array.from(document.getElementById('screen').getContext('2d').getImageData(320, 272, 1, 1).data.slice(0, 3))) : [];
  check(painted && !fatal, `dibujos de menos de tres vértices: el renderizador sigue dibujando (${fatal || (painted ? 'sigue' : 'parado')})`);
  check(painted && near(triangle, [240, 176, 16]), `y el triángulo de la escena sigue ahí: ${triangle}`);
  await page.close();
}
// The export of Aurora's pipelines on the game's thread (?hostnew=1, web/bridge/bridge_main.c), as the host makes it at
// each stage change: its buffer is the host's memory. With the game's operator new (JKRHeap) on that thread it was the
// game's memory, or address 0 when its heap gave none: the export wrote there, over the binary's static data
// (CocoonExGalaxy's crash, "table index is out of bounds").
{
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/gx_bridge.html?hostnew=1`);
  const result = await page.waitForFunction(() => globalThis.bridge && globalThis.bridge.hostnew, null,
    { timeout: 120000 }).then((h) => h.jsonValue(), () => null);
  check(result && result.gameThread === 1, `exportación de pipelines: llamada desde el hilo del juego (${JSON.stringify(result)})`);
  check(result && result.size >= 12 && result.hostMemory === 1,
        `exportación de pipelines: su memoria es del host, ni del montón del juego ni la dirección 0 (${result && result.address})`);
  await page.close();
}
// An abort() in a thread of the engine (?abort=1, after the report): the page hears it, with its C stack
{
  const aborting = await browser.newPage();
  await aborting.goto(`http://127.0.0.1:${port}/gx_bridge.html?abort=1`);
  const heard = await aborting.waitForFunction(() => globalThis.bridge && globalThis.bridge.fatal, null, { timeout: 120000 })
    .then(() => true, () => false);
  const fatal = heard ? await aborting.evaluate(() => globalThis.bridge.fatal) : '';
  const stack = heard ? await aborting.evaluate(() => globalThis.bridge.fatalStack || '') : '';
  check(heard && /abort\(\)/.test(fatal) && /wasm-function\[\d+\]|__wrap_abort|abort/.test(stack),
        `un abort() en un hilo del motor llega a la página con su pila ("${fatal}", ${stack.split('\n').length} líneas)`);
  await aborting.close();
}
// The render thread's description (the host's stall report): its phase, queue and counters
{
  const status = lines.find((l) => l.startsWith('[bridge] status: '));
  check(status && /render thread [a-z' ]+ for \d+ ms; \d+ items queued \(of 16384\); [1-9]\d* spans read, [1-9]\d* PE markers answered, [1-9]\d* frames drawn, \d+ frames refused by Aurora/.test(status),
        `descripción del hilo de render para el informe de bloqueos: "${(status || '').slice(17, 140)}…"`);
}
// A renderer failure (?fault=1: the scene writes 0xC8, neither a GX command nor a Nebula marker, at its fourth frame).
// The page must hear it, and the log must hold the GX trace, which tools/gx_trace.py walks to the faulty byte.
{
  const faulty = await browser.newPage();
  await faulty.goto(`http://127.0.0.1:${port}/gx_bridge.html?fault=1`);
  const heard = await faulty.waitForFunction(() => globalThis.bridge && globalThis.bridge.fatal, null, { timeout: 120000 })
    .then(() => true, () => false);
  const fault = heard ? await faulty.evaluate(() => globalThis.bridge.fatal) : '';
  // Aurora's message depends on the bytes after 0xC8 (read as a draw): an unsupported primitive or an overrun
  check(heard && fault.length > 0, `fallo del renderizador comunicado a la página: "${fault}"`);
  await faulty.waitForFunction(() => globalThis.bridge.lines.some((l) => l.startsWith('[gx-trace] end')), null,
    { timeout: 30000 }).catch(() => {});
  const faultLines = await faulty.evaluate(() => globalThis.bridge.lines);
  const traced = faultLines.some((l) => l.startsWith('[gx-trace] begin')) && faultLines.some((l) => l.startsWith('[gx-trace] end'));
  check(traced, 'el registro contiene la traza GX para reproducir el fallo');
  if (traced) {
    const { mkdtempSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { execFileSync } = await import('node:child_process');
    const file = join(mkdtempSync(join(tmpdir(), 'smg-trace-')), 'log.txt');
    writeFileSync(file, faultLines.join('\n'));
    let walk = '';
    try {
      walk = execFileSync('python3', ['-I', join(root, 'tools/gx_trace.py'), file, '--all'], { encoding: 'utf8' });
    } catch (error) {
      walk = String(error.stdout || '');
    }
    check(/!! 0xC8 is not a GX command/.test(walk), 'tools/gx_trace.py recorre la traza hasta el byte 0xC8 inyectado');
    check(/NEBULA HOST MARKER kind 16 \(clear quad\)/.test(walk) && /NEBULA HOST MARKER kind 15 \(bloom\)/.test(walk),
          'la traza contiene los marcadores de Nebula de la escena (borrado y bloom), que el recorrido salta');
    if (verbose) console.log(walk);
  }
  await faulty.close();
}
// The end of the process after Aurora has drawn (?exit=1: once reported, the scene exits with code 4 as the host does
// when the game stops). The page must hear the code: the real game's first stop (an OSPanic after 6 frames drawn) never
// reached it, the engine went on running.
{
  const ending = await browser.newPage();
  await ending.goto(`http://127.0.0.1:${port}/gx_bridge.html?exit=1`);
  const ended = await ending.waitForFunction(() => globalThis.bridge && globalThis.bridge.exit !== null, null,
    { timeout: 60000 }).then(() => true, () => false);
  const code = ended ? await ending.evaluate(() => globalThis.bridge.exit) : null;
  const endLines = await ending.evaluate(() => globalThis.bridge.lines);
  check(endLines.some((l) => l.includes('[bridge] exiting with code 4')) && code === 4,
        `tras dibujar, la salida del proceso llega a la página con su código (${code})`);
  if (verbose || code !== 4) console.log(endLines.slice(-12).join('\n'));
  await ending.close();
}
if (failures) console.log('--- últimas líneas ---\n' + [...lines.slice(-25), ...consoleLines.slice(-15)].join('\n'));
// Draw state set once per render pass (Aurora patch 0028): the index buffer is bound whole once per pass and each
// draw gives its first index; the uniform, texture and blend state is set only when it changes. And the EFB copies'
// bind groups, reused (patch 0030). Counted in the render thread's worker on WebGPU's own methods, over several frames
// of the scene (same pixels: the checks above).
{
  const counting = await browser.newPage();
  const counters = [];
  counting.on('worker', (worker) => counters.push(worker));
  await counting.goto(`http://127.0.0.1:${port}/gx_bridge.html`);
  await counting.waitForFunction(() => globalThis.smgPresenter && globalThis.smgPresenter.frames >= 2, null,
    { timeout: 120000 }).catch(() => {});
  // Every worker gets the counters; only the render thread draws. A worker busy in wasm never answers: not waited for.
  const wrap = () => {
    if (typeof GPURenderPassEncoder === 'undefined' || globalThis.__smgCalls) return;
    // Per pass: the most index buffer bindings and indexed draws any one pass had
    const calls = globalThis.__smgCalls = { passes: 0, setIndexBuffer: 0, drawIndexed: 0, maxSetIndexBuffer: 0, maxDrawIndexed: 0,
                                            copyBindGroups: 0 };
    // Bind groups made for the EFB copies' conversion (their layout's label): reused from the cache once made
    const createBindGroup = GPUDevice.prototype.createBindGroup;
    GPUDevice.prototype.createBindGroup = function (descriptor) {
      if (descriptor && descriptor.layout && /^TexCopyConv/.test(descriptor.layout.label || '')) calls.copyBindGroups++;
      return createBindGroup.call(this, descriptor);
    };
    const begin = GPUCommandEncoder.prototype.beginRenderPass;
    GPUCommandEncoder.prototype.beginRenderPass = function (...args) {
      const pass = begin.apply(this, args);
      pass.__smgCounts = { setIndexBuffer: 0, drawIndexed: 0 };
      calls.passes++;
      return pass;
    };
    for (const name of ['setIndexBuffer', 'drawIndexed']) {
      const max = name === 'setIndexBuffer' ? 'maxSetIndexBuffer' : 'maxDrawIndexed';
      const original = GPURenderPassEncoder.prototype[name];
      GPURenderPassEncoder.prototype[name] = function (...args) {
        calls[name]++;
        if (this.__smgCounts) calls[max] = Math.max(calls[max], ++this.__smgCounts[name]);
        return original.apply(this, args);
      };
    }
  };
  const within = (promise) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), 3000))]);
  await Promise.all(counters.map((w) => within(w.evaluate(wrap).catch(() => null))));
  const frames0 = await counting.evaluate(() => globalThis.smgPresenter.frames);
  await counting.waitForFunction((f) => globalThis.smgPresenter.frames >= f + 4, frames0, { timeout: 60000 }).catch(() => {});
  const totals = { passes: 0, setIndexBuffer: 0, drawIndexed: 0, maxSetIndexBuffer: 0, maxDrawIndexed: 0, copyBindGroups: 0 };
  for (const w of counters) {
    const c = await within(w.evaluate(() => globalThis.__smgCalls || null).catch(() => null));
    if (!c) continue;
    for (const k of ['passes', 'setIndexBuffer', 'drawIndexed', 'copyBindGroups']) totals[k] += c[k];
    for (const k of ['maxSetIndexBuffer', 'maxDrawIndexed']) totals[k] = Math.max(totals[k], c[k]);
  }
  console.log('llamadas de WebGPU:', JSON.stringify(totals));
  check(totals.maxDrawIndexed >= 2,
        `la escena tiene pases con varios dibujos indexados (hasta ${totals.maxDrawIndexed}; ${totals.drawIndexed} en ${totals.passes} pases)`);
  check(totals.setIndexBuffer > 0 && totals.maxSetIndexBuffer === 1,
        `el búfer de índices se fija una vez por pase: como mucho ${totals.maxSetIndexBuffer} en un pase, ${totals.setIndexBuffer} en total`);
  // The scene copies the EFB to textures each frame (the copy checks above): with the bind groups cached (Aurora patch
  // 0030) the frames counted make none; before, one per copy and frame
  check(totals.passes > 0 && totals.copyBindGroups === 0,
        `las copias del EFB reutilizan sus grupos de enlaces: ${totals.copyBindGroups} creados en ${totals.passes} pases`);
  await counting.close();
}
await browser.close();
server.kill();
console.log(failures ? `${failures} fallos` : 'todas las comprobaciones pasaron');
process.exit(failures ? 1 : 0);
