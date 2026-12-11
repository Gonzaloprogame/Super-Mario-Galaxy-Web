// Los idiomas de la página (web/shell/i18n.js), sin navegador: cada idioma tiene todos los textos del español, con
// las mismas variables; el marcado de los textos _html es solo <code> y <strong>; y cada clave que usan la página y
// sus scripts existe.
//   node web/tests/i18n_check.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const shell = join(dirname(fileURLToPath(import.meta.url)), '..', 'shell');
const context = { URLSearchParams, localStorage: { getItem: () => null, setItem() {} }, navigator: { languages: ['es-ES'] } };
context.globalThis = context;
vm.runInNewContext(readFileSync(join(shell, 'i18n.js'), 'utf8'), context);
const { strings, langs, t } = context.smgI18n;

let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const vars = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

check(langs.join(',') === 'es,en,pt,fr,it,de', `seis idiomas: ${langs.join(', ')}`);
const keys = Object.keys(strings.es);
for (const lang of langs) {
  const missing = keys.filter((k) => strings[lang][k] === undefined);
  const extra = Object.keys(strings[lang]).filter((k) => strings.es[k] === undefined);
  const badVars = keys.filter((k) => strings[lang][k] !== undefined && vars(strings[lang][k]) !== vars(strings.es[k]));
  check(missing.length === 0 && extra.length === 0, `${lang}: todas las claves (faltan: ${missing.join(' ') || 'ninguna'}; sobran: ${extra.join(' ') || 'ninguna'})`);
  check(badVars.length === 0, `${lang}: las mismas variables que el español (${badVars.join(' ') || 'todas'})`);
  const badHtml = Object.entries(strings[lang]).filter(([k, v]) =>
    (k.endsWith('_html') ? v.replace(/<\/?(code|strong)>/g, '') : v).includes('<'));
  check(badHtml.length === 0, `${lang}: marcado solo <code>/<strong>, y solo en los textos _html (${badHtml.map(([k]) => k).join(' ') || 'bien'})`);
}

// The keys the page and its scripts use
const used = new Set();
const html = readFileSync(join(shell, 'index.html'), 'utf8');
for (const m of html.matchAll(/data-i18n(?:-html|-title|-aria)?="([^"]+)"/g)) used.add(m[1]);
for (const file of ['app.js', 'report.js', 'controls.js', 'fps.js', 'boot_worker.post.js']) {
  const code = readFileSync(join(shell, file), 'utf8');
  for (const m of code.matchAll(/\bt\('([\w.]+)'/g)) used.add(m[1]);
  for (const m of code.matchAll(/(?:key|labelKey): '([\w.]+)'/g)) used.add(m[1]);
  for (const m of code.matchAll(/setStatus\('([\w.]+)'/g)) used.add(m[1]);
  for (const m of code.matchAll(/'(loading\.[\w.]+)'/g)) used.add(m[1]);
}
for (const kind of ['stall', 'watch', 'abort', 'error']) used.add(`report.kind.${kind}`);
const unknown = [...used].filter((k) => strings.es[k] === undefined);
check(used.size > 80 && unknown.length === 0, `las ${used.size} claves que usan la página y sus scripts existen (${unknown.join(' ') || 'todas'})`);
check(t('status.exit', { code: 3 }) === 'El motor se detuvo con el código 3. El motivo aparece en el registro.',
      't() pone las variables en su sitio');

console.log(failures ? `${failures} comprobaciones fallaron` : 'todas las comprobaciones pasaron');
process.exit(failures ? 1 : 0);
