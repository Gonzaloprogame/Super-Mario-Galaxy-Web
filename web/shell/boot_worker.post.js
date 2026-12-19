// Appended to smg_headless_web.js and smg_web.js (--extern-post-js): that script is the engine's worker. The page
// starts it with new Worker('smg_web.js') (or the diagnostic smg_headless_web.js); the pthreads' workers load the same
// script under the name "em-pthread" and run Emscripten's own pthread code, not this.
//
// Here the Emscripten program runs inside a dedicated worker: it may block (Atomics.wait) and it reads the user's
// game.pak in slices through WORKERFS, never copying the partition (about 4 GB) into memory.
// Messages to the page: {type: 'log' | 'status' | 'exit' | 'error', ...}.
if (globalThis.WorkerGlobalScope && globalThis.name !== 'em-pthread') {
  const post = (type, data) => self.postMessage(Object.assign({ type }, data));

  self.onmessage = async (event) => {
    const { file, seconds, language, label, nand, debug, hangtest, tour, tourFrames, pipelines, wide, graphics } = event.data;
    // Each status has its key in the page's languages (web/shell/i18n.js) and its Spanish text, as the log
    post('status', { key: 'status.compiling', text: 'Compilando e instanciando el módulo WebAssembly…' });
    let module;
    try {
      module = await createSmgModule({
        print: (text) => post('log', { text }),
        printErr: (text) => post('log', { text }),
        onExit: (code) => post('exit', { code }),
        onAbort: (what) => post('error', { key: 'status.aborted', vars: { text: String(what) }, text: `El motor abortó: ${what}` }),
      });
    } catch (error) {
      post('error', { key: 'status.noinstance', vars: { text: String(error) },
                      text: `El módulo WebAssembly no se pudo instanciar: ${error}` });
      return;
    }
    module.FS.mkdir('/game');
    module.FS.mount(module.WORKERFS, { files: [file] }, '/game');
    post('status', { key: 'status.running', vars: { label }, text: `Motor en marcha (${label}).` });
    try {
      // The NAND the page kept (IndexedDB), as a file for the host: web/host/headless_host.c, restore_nand
      let nandPath = '';
      if (nand) {
        module.FS.writeFile('/nand.bin', nand);
        nandPath = '/nand.bin';
      }
      // The shaders the page kept from earlier sessions (Aurora patch 0026), as a file for the host: argument 8
      let pipelinePath = '';
      if (pipelines && pipelines.length) {
        module.FS.writeFile('/pipelines.bin', pipelines);
        pipelinePath = '/pipelines.bin';
      }
      module.callMain([`/game/${file.name}`, String(seconds), String(language), nandPath,
                      debug ? 'debug' : hangtest || '', tour || '', String(tourFrames || ''), pipelinePath,
                      wide ? 'wide' : '', graphics || '']);
    } catch (error) {
      // exit() unwinds with an ExitStatus; onExit has reported it.
      if (!(error && error.name === 'ExitStatus')) {
        // With its stack (wasm function indices: tools/wasm_symbols.py names them), so a crash says where it was
        post('error', { key: 'status.engineerror', vars: { text: String(error) }, text: `Error en el motor: ${error}`,
                        stack: (error && error.stack) || '' });
      }
    }
  };
}
