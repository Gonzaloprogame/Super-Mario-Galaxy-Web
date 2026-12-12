// The game's sound: the ring of 16-bit stereo samples the engine's audio interface fills (web/host/audio_output.h),
// in the engine's shared memory, played at the browser's rate. The game's rate (32 or 48 kHz, the ring's `rate`) is
// resampled linearly.
// It holds some sound before playing (the cushion) so that a late block from the game (web/host/console_services.c:
// the AI waits for it) is not heard:
//   - the cushion starts at 48 ms and grows by 32 ms each time the sound runs out (up to 192 ms); after a minute
//     without running out it shrinks again, 8 ms at a time, down to 48 ms;
//   - it starts (and starts again after running out) from the cushion, the sound piled up before dropped, so the
//     sound is never further behind the picture than the cushion;
//   - the sound held is kept near the cushion by playing up to 0.5 % faster or slower (not heard), instead of
//     skipping; only far behind (a hidden tab) it skips ahead;
//   - running out fades the last sample away and starting again fades in, in about 3 ms: no clicks.
// The header's words 6 and 7 count the times it ran out and the frames it skipped, for the host's report.
const HEADER_WORDS = 8; // magic, capacity, rate, write, read, dropped, dry, skipped (web/host/audio_output.h)
const DRY = 6;
const SKIPPED = 7;
const BASE_CUSHION = 1536; // frames of the game's rate: 48 ms at 32 kHz
const MAX_CUSHION = 6144; // 192 ms
const GROW = 1024; // 32 ms more after each time it runs out
const SHRINK = 256; // 8 ms less after a minute without running out
const CALM_SECONDS = 60;
const MAX_SPEED_CHANGE = 0.005;
const FADE_SAMPLES = 128; // of the browser's rate
const START_SLACK = 1024; // more than this over the cushion when it starts is dropped

class SmgAudio extends AudioWorkletProcessor {
  constructor() {
    super();
    this.header = null;
    this.samples = null;
    this.capacity = 0;
    this.playing = false;
    this.frac = 0;
    this.volume = 1;
    this.cushion = BASE_CUSHION;
    this.calm = 0; // output samples since it last ran out
    this.gain = 0; // the fade's level
    this.lastLeft = 0; // the last sample out, faded away when the sound runs out
    this.lastRight = 0;
    this.port.onmessage = ({ data }) => {
      if (data.type === 'ring') {
        this.header = new Int32Array(data.buffer, data.address, HEADER_WORDS);
        this.capacity = this.header[1];
        this.samples = new Int16Array(data.buffer, data.address + HEADER_WORDS * 4, this.capacity * 2);
      } else if (data.type === 'volume') {
        this.volume = data.value;
      }
    };
  }

  // Silence after the last sample out, faded away
  fadeOut(left, right, from) {
    for (let i = from; i < left.length; i++) {
      this.gain = Math.max(0, this.gain - 1 / FADE_SAMPLES);
      left[i] = this.lastLeft * this.gain;
      right[i] = this.lastRight * this.gain;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const left = out[0];
    const right = out[1] || out[0];
    if (this.header === null) {
      return true;
    }
    const write = Atomics.load(this.header, 3);
    let read = Atomics.load(this.header, 4);
    let pending = (write - read) | 0;
    // Far behind (the tab was hidden, the page busy for long): straight back to the cushion
    if (pending > Math.min(this.capacity, 2 * this.cushion + 4096)) {
      Atomics.add(this.header, SKIPPED, pending - this.cushion);
      read = (write - this.cushion) | 0;
      pending = this.cushion;
    }
    if (!this.playing) {
      if (pending < this.cushion) {
        this.fadeOut(left, right, 0);
        return true;
      }
      if (pending > this.cushion + START_SLACK) {
        Atomics.add(this.header, SKIPPED, pending - this.cushion);
        read = (write - this.cushion) | 0;
        pending = this.cushion;
      }
      this.playing = true;
    }
    const rate = this.header[2] || 32000;
    // Up to 0.5 % faster with more than the cushion held, slower with less
    const error = Math.max(-1, Math.min(1, (pending - this.cushion) / this.cushion));
    const step = (rate / sampleRate) * (1 + error * MAX_SPEED_CHANGE);
    const scale = this.volume / 32768;
    for (let i = 0; i < left.length; i++) {
      if (pending < 2) {
        // Out of sound: counted, a larger cushion from now on, and the last sample faded away
        Atomics.add(this.header, DRY, 1);
        this.playing = false;
        this.cushion = Math.min(MAX_CUSHION, this.cushion + GROW);
        this.calm = 0;
        this.fadeOut(left, right, i);
        break;
      }
      const a = ((read >>> 0) % this.capacity) * 2;
      const b = (((read + 1) >>> 0) % this.capacity) * 2;
      const t = this.frac;
      this.gain = Math.min(1, this.gain + 1 / FADE_SAMPLES);
      this.lastLeft = (this.samples[a] + (this.samples[b] - this.samples[a]) * t) * scale;
      this.lastRight = (this.samples[a + 1] + (this.samples[b + 1] - this.samples[a + 1]) * t) * scale;
      left[i] = this.lastLeft * this.gain;
      right[i] = this.lastRight * this.gain;
      this.frac += step;
      while (this.frac >= 1) {
        this.frac -= 1;
        read = (read + 1) | 0;
        pending--;
      }
    }
    if (this.playing) {
      this.calm += left.length;
      if (this.calm > CALM_SECONDS * sampleRate && this.cushion > BASE_CUSHION) {
        this.cushion = Math.max(BASE_CUSHION, this.cushion - SHRINK);
        this.calm = 0;
      }
    }
    Atomics.store(this.header, 4, read);
    return true;
  }
}

registerProcessor('smg-audio', SmgAudio);
