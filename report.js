// The live error report, while the game runs: a small notice over the screen when the engine reports a problem, with
// a report to copy or to take to a GitHub issue. It costs nothing while all goes well: no timer and no polling, only a
// look at each line the log already receives (app.js, log) and at error statuses (app.js, setStatus). The report is
// put together only when asked for. Nothing leaves the browser by itself: copying it or opening the issue (a form the
// user still has to send) is the user's choice.
// What counts as a problem is what the host and the page themselves call one:
//   [host] stall: (no GX from the game for a while: web/host/headless_host.c), with or without the "[vigía] " mark;
//   [página] el hilo del juego lleva … (the game's thread does not answer: app.js, readWatch);
//   [aurora ERROR / FATAL …] (the renderer: web/host/aurora_bridge.cpp, log_callback);
//   [host] memory error (a write through a null pointer: web/host/headless_host.c);
//   an error status (the engine or the renderer stopped).
// globalThis.smgReport, for app.js and the tests: { enabled, events, start(), line(), status(), text(), issueUrl() }.
'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const ISSUES = 'https://github.com/gonzaloprogame/Super-Mario-Galaxy-Web/issues/new';
  const MAX_EVENTS = 30;
  const MATCH = /^(?:\[vigía\] )?(?:\[host\] stall:|\[host\] memory error|\[aurora (?:ERROR|FATAL)[: ])|^\[página\] el hilo del juego lleva/;
  // A stalled game that goes on again: noted in the report, not a new problem
  const RESUMED = /^(?:\[vigía\] )?\[host\] the game's stream resumed after/;
  const kindOf = (text) => (/\[host\] stall:/.test(text) ? 'stall'
    : /^\[página\] el hilo/.test(text) ? 'watch' : /FATAL/.test(text) ? 'abort' : 'error');

  const report = {
    enabled: true, running: false, events: [], count: 0, startedAt: 0, mode: '', labelKey: '', dismissed: new Set(),
    start({ mode, labelKey }) {
      this.running = true;
      this.events = [];
      this.count = 0;
      this.dismissed.clear();
      this.startedAt = performance.now();
      this.mode = mode;
      this.labelKey = labelKey;
      $('report').hidden = true;
    },
    // Each log line: one test of its start, and nothing else unless it is a problem
    line(text) {
      if (!this.running || !this.enabled) return;
      if (MATCH.test(text)) {
        this.add(kindOf(text), text);
      } else if (this.count > 0 && RESUMED.test(text) && this.events.length < MAX_EVENTS) {
        this.events.push({ kind: 'resumed', at: (performance.now() - this.startedAt) / 1000, text });
      }
    },
    status(text, kind, key) {
      // The hung thread's status repeats the watch line, already counted
      if (kind !== 'error' || key === 'status.hung' || !this.running || !this.enabled) return;
      this.add('abort', text);
    },
    add(kind, text) {
      this.count++;
      if (this.events.length < MAX_EVENTS) {
        this.events.push({ kind, at: (performance.now() - this.startedAt) / 1000, text: text.slice(0, 600) });
      }
      if (this.dismissed.has(kind)) return; // hidden by the user: back only for a new kind of problem
      // Over the screen when it is shown (also in full screen); without it (the diagnostic mode hides it), under the
      // status
      const box = $('report');
      const frame = document.querySelector('#screen-card:not([hidden]) .frame');
      if (frame) {
        if (box.parentElement !== frame) frame.append(box);
        delete box.dataset.place;
      } else if (box.dataset.place !== 'page') {
        $('crash-note').after(box);
        box.dataset.place = 'page';
      }
      $('report-count').textContent = t('report.count', { count: this.count });
      $('report-kind').textContent = t(`report.kind.${kind}`);
      $('report-kind').dataset.kind = kind;
      $('report').hidden = false;
    },
    // The report, made when asked for
    text() {
      const scene = globalThis.smgSessionTrace?.scene || '?';
      const memory = globalThis.smgSessionTrace?.memory || '?';
      const fps = globalThis.smgFps ? Math.round(globalThis.smgFps.fps) : '?';
      const version = (/v\d[\w.-]*/.exec(document.title) || ['?'])[0];
      const since = globalThis.smgLogSince ? globalThis.smgLogSince(0) : { lines: [] };
      const lines = since.lines.slice(-40);
      const presenter = globalThis.smgPresenter;
      return [
        `Galaxy Web Port ${version} · ${this.mode} · ${t(this.labelKey || 'engine.graphics')}`,
        `${navigator.userAgent}`,
        `Escena: ${scene} · memoria del motor: ${memory} · fps: ${fps} · idioma de la página: ${smgI18n.lang}`,
        presenter ? `Fotogramas pintados: ${presenter.frames} · tirones (huecos largos entre fotogramas): ` +
                    `${presenter.hitches} · sustituidos antes de pintarse: ${presenter.superseded}` : '',
        '',
        `Avisos (${this.count}):`,
        ...this.events.map((e) => `  [${e.at.toFixed(1)} s] ${e.kind}: ${e.text}`),
        '',
        'Últimas líneas del registro:',
        ...lines,
      ].join('\n');
    },
    // A new issue with the report in it (the URL kept under the length GitHub accepts: the log's oldest lines go
    // first). The user reads it and sends it, or not.
    issueUrl() {
      const first = this.events[0];
      const title = `Informe: ${first ? t(`report.kind.${first.kind}`) : '?'} (${globalThis.smgSessionTrace?.scene || '?'})`;
      let body = this.text();
      const make = () => `${ISSUES}?title=${encodeURIComponent(title)}&body=${encodeURIComponent('```\n' + body + '\n```')}`;
      let url = make();
      while (url.length > 7500 && body.includes('\n')) {
        body = body.slice(0, body.lastIndexOf('\n'));
        url = make();
      }
      return url;
    },
  };
  globalThis.smgReport = report;

  // The option, remembered in this browser
  try { report.enabled = localStorage.getItem('smg-informe') !== 'off'; } catch { /* no storage */ }
  $('report-on').checked = report.enabled;
  $('report-on').addEventListener('change', () => {
    report.enabled = $('report-on').checked;
    if (!report.enabled) $('report').hidden = true;
    try { localStorage.setItem('smg-informe', report.enabled ? 'on' : 'off'); } catch { /* no storage */ }
  });

  $('report-hide').addEventListener('click', () => {
    report.dismissed.add($('report-kind').dataset.kind);
    $('report').hidden = true;
  });
  $('report-view').addEventListener('click', () => {
    $('report-text').textContent = report.text();
    $('report-issue').href = report.issueUrl();
    const dialog = $('report-dialog');
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
  });
  $('report-close').addEventListener('click', () => $('report-dialog').close());
  $('report-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('report-text').textContent);
      $('report-copy').textContent = t('copied');
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('report-text'));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      $('report-copy').textContent = t('selected');
    }
    setTimeout(() => { $('report-copy').textContent = t('report.copy'); }, 2000);
  });
  smgI18n.onChange(() => {
    if (!$('report').hidden) {
      $('report-count').textContent = t('report.count', { count: report.count });
      $('report-kind').textContent = t(`report.kind.${$('report-kind').dataset.kind}`);
    }
  });
})();
