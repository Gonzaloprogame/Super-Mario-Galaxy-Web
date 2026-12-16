# Herramientas de perfil del motor

Perfilan los workers del motor en Chromium con el perfilador del navegador (CDP) y leen el resultado con los nombres
de las funciones de wasm. Usadas en los bloques 13 y siguientes de `docs/PROGRESO_AUTONOMO.md`.

1. Arranca Chromium con `--remote-debugging-port=<puerto>` y el motor jugando (por ejemplo, con `tools/galaxy_tour.mjs`
   o a mano).
2. `PROF_DUMP=<carpeta> node tools/perf/prof.mjs <puerto> <segundos> [top]`: muestrea cada worker; imprime lo más caro
   por tiempo propio y total, y con `PROF_DUMP` guarda cada perfil (`.cpuprofile`).
3. Copia el mapa de símbolos del mismo binario (`build/all/engine/smg_web.js.symbols`) **antes de recompilar**: un mapa
   de otro binario da nombres falsos.
4. Lectura:
   - `node tools/perf/prof_named.mjs <carpeta> <símbolos> [top]`: tiempo propio por función, sin las esperas.
   - `node tools/perf/prof_total.mjs <perfil> <símbolos> [top]`: tiempo inclusivo por función.
   - `node tools/perf/prof_callees.mjs <perfil> <símbolos> <nombre>`: lo que cuesta cada función llamada desde esa.
   - `node tools/perf/prof_callers.mjs <perfil> <símbolos> <nombre>`: quién llama a esa función.
   - `node tools/perf/prof_js_under.mjs <perfil> <símbolos> <nombre>`: el JavaScript (WebGPU) que hay debajo.
5. `node tools/perf/thread_cpu.mjs <segundos> [top] [puerto de depuración]`: el tiempo de CPU de cada hilo del
   navegador, leído de `/proc` (Linux). Con el puerto de depuración, también los fotogramas que la página pintó en ese
   tiempo y la CPU de cada hilo **por fotograma pintado**. Es la medida a usar en este contenedor: la GPU por software
   (SwiftShader, los hilos `Thread<NN>` del proceso de GPU) ocupa casi todos los núcleos, y los tiempos de pared del
   informe del motor salen inflados y con mucho ruido (procesar el flujo, de 17 a 34 ms entre tandas iguales). Los
   hilos del motor son `DedicatedWorker` del proceso de la página: el de render es el que más gasta, el del juego el
   segundo. El perfilador (paso 2) no llega al hilo del juego: no vuelve nunca a su bucle de eventos.
6. **El renderizador solo, sin ruido:** `tools/perf/gx_bench.mjs`. Primero se graba un trozo del flujo GX del juego con
   una gira. En la lista de paradas va el ajuste `gxcapture=DESPUÉS:FOTOGRAMAS`, por ejemplo `gxcapture=900:120` y en
   la línea siguiente `PeachCastleGardenGalaxy:1`. A la gira se le pasa `--gx-capture <archivo>`. Así se graban 120
   fotogramas enteros a partir del fotograma de escena 900 de la primera parada. Luego
   `node tools/perf/gx_bench.mjs --site <sitio> --capture <archivo> [--loops 12] [--warm 2]` los reproduce en bucle con
   `bridge/gx_replay` y da el tiempo de cada pasada y la CPU de cada hilo por fotograma. Es siempre la misma carga y no
   hay hilo del juego al lado. La memoria del juego es ceros, así que el trabajo de la GPU no es el del juego. El de
   la CPU del renderizador sí lo es: leer el flujo, los dibujos, los búferes. **La captura es un dato del juego:** se
   queda en la carpeta temporal y no se sube ni se comparte.

Ojo: el perfilador cuenta como ocupado un hilo bloqueado en una espera (`_do_futex_wait`); compruébalo con `top -H`.
En la salida de `wasm-dis`, la función `$N` es el símbolo `N - 320` (en el binario de noviembre de 2026 había 320 importaciones;
compruébalo en el tuyo).
