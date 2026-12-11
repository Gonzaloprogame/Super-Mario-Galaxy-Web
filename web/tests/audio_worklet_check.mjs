// El reproductor de sonido de la página (web/shell/audio_worklet.js), sin navegador: un anillo como el del host
// (web/host/audio_output.h) con bloques de 560 fotogramas a 32 kHz (17,5 ms, los del juego) y el reproductor llamado
// cada 128 muestras a 48 kHz, en tiempo simulado. Comprueba que:
//   - a ritmo normal no se queda sin sonido ni salta, y la onda sale sin saltos;
//   - un bloque que llega 80 ms tarde lo deja sin sonido una vez, sin chasquido (se apaga y vuelve suave), y el colchón
//     crece: un segundo retraso de 60 ms ya no se oye;
//   - un juego un 0,3 % más rápido que el reloj del navegador no hace saltar nada (se corrige con la velocidad);
//   - muy atrás (pestaña oculta) salta, y lo cuenta.
//   node web/tests/audio_worklet_check.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'shell', 'audio_worklet.js'), 'utf8');
const OUT_RATE = 48000, IN_RATE = 32000, BLOCK = 560, QUANTUM = 128, CAPACITY = 16384;

let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

// One player and its ring; produce(t) says how many blocks the game has handed over by time t (seconds)
function simulate({ seconds, produce, hidden = () => false, frequency = 440 }) {
  let Processor = null;
  const context = {
    sampleRate: OUT_RATE, Atomics, Int32Array, Int16Array, Math,
    AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null }; } },
    registerProcessor: (name, cls) => { Processor = cls; },
  };
  vm.runInNewContext(source, context);
  const player = new Processor();
  const buffer = new SharedArrayBuffer(32 + CAPACITY * 4);
  const header = new Int32Array(buffer, 0, 8);
  const samples = new Int16Array(buffer, 32, CAPACITY * 2);
  header.set([0x534d4741, CAPACITY, IN_RATE, 0, 0, 0, 0, 0]);
  player.port.onmessage({ data: { type: 'ring', buffer, address: 0 } });
  let blocks = 0, frame = 0;
  const left = new Float32Array(QUANTUM), right = new Float32Array(QUANTUM);
  const out = [];
  const quanta = Math.round((seconds * OUT_RATE) / QUANTUM);
  for (let q = 0; q < quanta; q++) {
    const t = (q * QUANTUM) / OUT_RATE;
    for (const due = produce(t); blocks < due; blocks++) {
      const write = Atomics.load(header, 3);
      if (((write - Atomics.load(header, 4)) | 0) + BLOCK > CAPACITY) continue; // the host drops it (dropped)
      for (let i = 0; i < BLOCK; i++, frame++) {
        const v = Math.round(10000 * Math.sin((2 * Math.PI * frequency * frame) / IN_RATE));
        const slot = ((write + i) >>> 0) % CAPACITY;
        samples[slot * 2] = v;
        samples[slot * 2 + 1] = v;
      }
      Atomics.store(header, 3, (write + BLOCK) | 0);
    }
    if (hidden(t)) continue; // the browser does not run the player
    player.process([], [[left, right]]);
    for (let i = 0; i < QUANTUM; i++) out.push(left[i]);
  }
  return { player, out, dry: header[6], skipped: header[7], pending: (header[3] - header[4]) | 0 };
}

// The largest jump between two samples out: a sine of 440 Hz at 10 000 / 32 768 moves at most 0,018 per sample
const maxJump = (out, from = 0) => {
  let max = 0;
  for (let i = Math.max(1, from); i < out.length; i++) max = Math.max(max, Math.abs(out[i] - out[i - 1]));
  return max;
};
const onTime = (t) => Math.floor((t * IN_RATE) / BLOCK) + 1;

{
  const r = simulate({ seconds: 20, produce: onTime });
  check(r.dry === 0 && r.skipped === 0, `a tiempo: nunca sin sonido ni saltos (sin sonido ${r.dry}, saltados ${r.skipped})`);
  check(maxJump(r.out, OUT_RATE) < 0.025, `a tiempo: la onda sale sin saltos (salto máximo ${maxJump(r.out, OUT_RATE).toFixed(4)})`);
  check(Math.abs(r.pending - r.player.cushion) < 2 * BLOCK, `a tiempo: guarda lo del colchón (${r.pending} fotogramas, colchón ${r.player.cushion})`);
}
{
  // The game late twice (as the AI waits for it: nothing comes, then the missed blocks at once): 80 ms at 5 s, 60 ms at 12 s
  const late = (t) => {
    const hold = (at, ms) => (t >= at && t < at + ms / 1000 ? onTime(at) : null);
    return hold(5, 80) ?? hold(12, 60) ?? onTime(t);
  };
  const first = simulate({ seconds: 10, produce: late });
  check(first.dry === 1, `un bloque 80 ms tarde: se queda sin sonido una vez (${first.dry})`);
  check(maxJump(first.out, OUT_RATE) < 0.025,
        `sin chasquido: se apaga y vuelve suave (salto máximo ${maxJump(first.out, OUT_RATE).toFixed(4)})`);
  check(first.player.cushion > 1536, `el colchón crece tras quedarse sin sonido (${first.player.cushion} fotogramas)`);
  const both = simulate({ seconds: 20, produce: late });
  check(both.dry === 1, `el segundo retraso, de 60 ms, ya no se oye (veces sin sonido en total: ${both.dry})`);
}
{
  // A game 0,3 % faster than the browser's clock (the two clocks drift): kept near the cushion by the speed, no skip
  const r = simulate({ seconds: 120, produce: (t) => onTime(t * 1.003) });
  check(r.skipped === 0 && r.dry === 0 && r.pending < 2 * r.player.cushion,
        `reloj un 0,3 % más rápido: ni saltos ni cortes en 2 min (guarda ${r.pending}, colchón ${r.player.cushion})`);
}
{
  // The player started 0,5 s after the game's sound (the browser starts sound late): it starts from the cushion, not
  // 0,5 s behind the picture
  const r = simulate({ seconds: 3, produce: onTime, hidden: (t) => t < 0.5 });
  check(r.pending < r.player.cushion + 2 * 560 && r.skipped > 0,
        `al empezar tarde parte del colchón, no del sonido acumulado (guarda ${r.pending}, colchón ${r.player.cushion})`);
}
{
  // A hidden tab for 2 s: far behind, it skips back to the cushion, and counts it
  const r = simulate({ seconds: 6, produce: onTime, hidden: (t) => t >= 2 && t < 4 });
  check(r.skipped > 0 && r.pending < 2 * r.player.cushion, `muy atrás (pestaña oculta): salta y lo cuenta (${r.skipped} fotogramas)`);
}

console.log(failures ? `${failures} comprobaciones fallaron` : 'todas las comprobaciones pasaron');
process.exit(failures ? 1 : 0);
