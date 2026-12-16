// The browser's threads and the CPU each has used, from /proc (Linux): tools/perf/thread_cpu.mjs and gx_bench.mjs.
import { readdirSync, readFileSync } from 'node:fs';

export const hz = 100; // USER_HZ, the unit of utime and stime (100 on Linux for every architecture in use)

export function browserPids() {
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

export function sample(pids) {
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
