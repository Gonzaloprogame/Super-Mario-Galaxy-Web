# Probar el motor con tu copia del juego

Estado verificado el 2026-10-28. El motor con renderizador (`smg_web`) reúne el módulo de juego, el host que lee tu
`game.pak` y Aurora sobre el WebGPU del navegador. **No se ha ejecutado nunca con el juego real**: en este entorno no
hay copia del juego y no puede haberla. Lo que sí está verificado está más abajo, y lo que falta comprobar es
precisamente lo que tu prueba puede responder.

## Qué necesitas

- Tu copia de Super Mario Galaxy (RMGE01), de tu propio disco, en formato **RVZ** de Dolphin, o como `game.pak`
  ([`ARCHIVOS_DEL_JUEGO.md`](ARCHIVOS_DEL_JUEGO.md), [`RVZ.md`](RVZ.md)). El repositorio no contiene ni descarga
  ningún archivo del juego.
- Un navegador de escritorio con WebGPU: Chrome o Edge recientes en un equipo con GPU. Firefox y Safari ofrecen WebGPU
  según versión y sistema; no están probados.
- El sitio servido con aislamiento de origen cruzado (COOP/COEP), que ya da `tools/serve.py`.

## Qué instalar en tu equipo

Linux o macOS; en Windows, dentro de WSL2 (los scripts son de shell POSIX). Hace falta: `git`, `python3`, `cmake`
(3.24 o posterior), `ninja` y `cargo` (Rust). `tools/fetch_sources.sh` usa `cargo` para descargar SQLite (el *crate*
`libsqlite3-sys`). Además, Emscripten 6.0.13:

```sh
git clone https://github.com/emscripten-core/emsdk.git ~/emsdk
cd ~/emsdk && ./emsdk install 6.0.13 && ./emsdk activate 6.0.13
```

## Cómo arrancarlo

Desde la carpeta del repositorio (`<emsdk>` es la carpeta donde instalaste emsdk; con el ejemplo de arriba,
`~/emsdk`):

```sh
source ~/emsdk/emsdk_env.sh
tools/fetch_sources.sh
tools/build_web.sh
python3 tools/serve.py 8080 build/site
```

La primera compilación tarda: son unas 1.900 unidades del juego más Aurora y sus dependencias. El servidor sigue en
marcha hasta que lo detengas con Ctrl+C.

Abre `http://127.0.0.1:8080` y:

1. Selecciona tu `.rvz` o tu `game.pak`. No sale del navegador: el motor lo lee por trozos dentro de un *worker*.
2. Elige el modo **Con gráficos (Aurora, WebGPU)** y el **idioma de la consola** (de partida, el del navegador).
   «Segundos» en 0 ejecuta sin límite.
3. Pulsa **Arrancar el motor**.

La tarjeta «Pantalla» solo muestra fotogramas que el motor ha enviado: el XFB que el VI del juego tiene seleccionado.
Debajo se indica cuántos van. Si el motor se detiene, el estado muestra su código de salida real y el registro, el
motivo.

## Qué está verificado (sin el juego)

- **El puente gráfico, con una escena de prueba dibujada por la librería GX del propio módulo de juego**
  (`web/tests/bridge_smoke.mjs`, 50 comprobaciones). Cubre vértices directos e indexados, listas de visualización,
  texturas RGB565 y C8 con TLUT, copias del EFB a textura, la copia a pantalla con su borrado, y las lecturas del EFB
  dentro y fuera de una *callback* de token. La comprobación final lee el canvas de la página. Detalle en
  [`PUENTE_FIFO.md`](PUENTE_FIFO.md).
- **La página del motor en los dos modos** (`web/tests/browser_smoke.mjs`), con una partición sintética que no
  contiene datos del juego. Con gráficos, Aurora arranca sobre WebGPU en el *worker* del motor, el módulo de juego
  llega a su cargador de datos de `main.dol`, se detiene porque la partición está vacía, y la página muestra el código
  de salida real (3).
- **El cierre ordenado:** antes de terminar el proceso se detiene el hilo de render y se apaga Aurora. Sin esto,
  `exit()` se quedaba esperando para siempre y la página nunca se enteraba de que el motor había parado.
- **El fin del motor llega a la página aunque Emscripten no lo comunique:** el host lo anuncia en el canal del
  presentador (`[host] exit N`) y la página cierra el *worker*. `browser_smoke.mjs` lo comprueba descartando el
  mensaje de salida de Emscripten: con el anuncio la página termina con el código 3; sin él (comprobado quitándolo) se
  queda en «Motor en marcha», como en el teléfono. `bridge_smoke.mjs` (`?exit=1`) comprueba además que la salida
  tras dibujar llega con su código.
- **El idioma de la consola** (`browser_smoke.mjs`, con una partición sintética que solo tiene carpetas vacías
  `UsEnglish` y `UsSpanish`): el elegido en la página llega al juego si el disco tiene su carpeta; si no, se usa el
  inglés y el registro lo dice.

## Qué no hay todavía

- **Sonido.** El audio avanza a su ritmo, pero no suena.
- **Partidas en otro dispositivo:** se guardan en el navegador (IndexedDB), no se exportan todavía.
- **Presentación directa de WebGPU en un canvas.** La imagen llega por una lectura del XFB y un canvas 2D (1,2 MB por
  fotograma, uno o dos fotogramas de retraso).
- **Rendimiento:** sin medir con el juego. Los dibujos esperan a su *pipeline*, así que la primera aparición de cada
  material detiene el fotograma un momento (`PUENTE_FIFO.md`, copia a pantalla).

## Primera prueba con el juego real (2026-10-29, Android)

Con la imagen RVZ del usuario, en Chrome para Android:

- El motor leyó la partición del `.rvz` (4.286.328.832 bytes, `main.dol` de 6.283.264 bytes) y Aurora arrancó sobre
  la GPU del teléfono.
- **El código del juego se ejecutó:** sus propios mensajes (`original arenaLo …`, `setupAramHeap …`, `D-Wait end`,
  `Table SetupFinish 0`) muestran que cargó sus datos y empezó a arrancar.
- Tras 3.579 bytes de flujo GX, Aurora se detuvo con `unsupported primitive type 240`: leyó 0xF0 como si empezara un
  dibujo, y 0xF0 no es una orden GX. Aurora trata como dibujo cualquier byte ≥ 0x80, así que su lectura del flujo se
  había desalineado antes de ese punto.
- La página siguió diciendo «Motor en marcha»: abortar solo el hilo de render no llegaba a la página. Corregido.

**Causa (encontrada con la traza GX que el usuario copió del registro):** `tools/gx_trace.py`, que lee el flujo con
los tamaños del hardware, independientemente de Aurora, se detuvo en el mismo byte (posición 1775). El flujo no
estaba desalineado: ese 0xF0 es un **marcador de host de Nebula** (`native/msl/include/nebula_gx_fifo.h`) de 12 bytes:
0xF0, el tipo (16, «clear quad»: el siguiente dibujo es el cuadrado que borra el EFB) y sus datos. No es una orden de
la consola. El renderizador de Nebula lo lee, y el juego escribe los de tipo 15 (bloom) y 16 sean cuales sean las
opciones del host. Aurora no lo conocía.

**Corrección:** parche 0014 de Aurora, que salta los marcadores de Nebula. Su autor lo permite: «else the quad draws
as written».

- `gx_replay.html` reproduce la traza del teléfono con el mismo puente y sin el juego. Sin el parche reproduce el
  mismo error, `unsupported primitive type 240`; con él, Aurora lee el flujo entero y dibuja el fotograma (1 de 1).
  La traza es del usuario y no se guarda en el repositorio.
- Prueba de regresión sin datos del juego: la escena de `bridge_smoke.mjs` escribe los mismos marcadores (bloom y
  clear quad) en cada fotograma. Sin el parche falla, como el teléfono; con él pasan todas las comprobaciones.

## Segunda prueba con el juego real (2026-10-29, Android)

Con el parche 0014, Aurora dibujó 6 fotogramas del juego sin errores. Después:

- El juego se detuvo con `OSPanic` en `FileRipper.cpp:112`, «File isn't exist.»: pidió un archivo que el disco no
  tiene.
- **Causa:** el host respondía 0 a todos los ajustes de la consola (`sc_get`). Para el idioma, 0 es japonés, y la
  tabla del juego (`Language.cpp`) lleva a la carpeta `JpJapanese`, que el disco norteamericano no trae (tiene
  `UsEnglish`, `UsFrench` y `UsSpanish`).
- **Corrección:** el host responde los ajustes de la consola como el host de Nebula (`native/host/host_main.cpp`):
  inglés, estéreo, barra de sensores arriba, etc. Hay una diferencia: la relación de aspecto es 4:3 y no 16:9, porque
  la página muestra el XFB de 640×480 tal cual, sin el estiramiento horizontal de un televisor panorámico. El idioma se
  elige en la página. El host solo lo acepta si la tabla de archivos del disco tiene la carpeta que el juego leerá; si
  no, usa el inglés (o el japonés) y lo dice en el registro (`[host] system language: …`).
- La página volvió a quedarse en «Motor en marcha» con el reloj del host informando, aunque el host había llamado a
  `exit(3)`. El `exit` de Emscripten no terminó el *runtime*, y sin él no llega `onExit`. La causa exacta (algo que
  mantiene vivo el *runtime*, o un destructor que espera) no se pudo reproducir sin el juego: con las particiones
  sintéticas y con la escena del puente, `exit` sí llega. **Corrección:** el host anuncia su salida en el canal del
  presentador y después usa `emscripten_force_exit`. La página termina con ese anuncio aunque falte el de Emscripten,
  y cierra el *worker*.
- La tarjeta «Pantalla» mostró 0 fotogramas: el juego todavía no había seleccionado un XFB con imagen para el VI. Hay
  que volver a mirarlo cuando el juego avance.

## Tercera prueba con el juego real (2026-10-29, Android)

- El idioma elegido llegó al juego (`[host] system language: Spanish`, `NebulaText: UsSpanish`). El juego cargó sus
  datos (893 lecturas del disco, 22,6 MB) y no se detuvo.
- **Aurora dibujó el juego de forma continua y la página lo mostró:** 4.538 fotogramas dibujados y 4.532 mostrados en
  unos 3 minutos y 20 segundos (unos 23 por segundo de media; al final, unos 25). En total, 145 MB de flujo GX, sin
  errores del renderizador.
- La pantalla mostraba el **menú HOME** de Nebula, con sus tres filas, sobre fondo negro.
- **Causa:** el host respondía 0 a todas las preguntas del menú HOME (`hbm`). Para `NEBULA_HBM_VIEW`, 0 significa «el
  menú está abierto, con la primera fila seleccionada», así que el juego lo dibujaba en cada fotograma. El host de
  Nebula sin renderizador responde -1 (cerrado). Otras respuestas por defecto también diferían de las suyas: la
  velocidad del texto, la escala de detalle (LOD), el subfotograma del DSP de audio y el alcance de la luz.
- **Corrección:** las respuestas por defecto (`web/host/host_services.c`) son ahora las del host de Nebula sin
  renderizador, salvo la relación de aspecto. `web/tests/host_services_test.c` (en `run_os_tests.sh`) comprueba las
  que cambian lo que hace el juego. Con los valores anteriores falla en 4 comprobaciones, entre ellas la del menú; con
  los nuevos, pasan todas.
- Todavía no hay mandos ni menú HOME propio: el juego no recibe entrada, así que se quedará en la primera pantalla que
  espere un botón.

## Cuarta prueba con el juego real (2026-10-29, Android)

- Sin el menú HOME, la pantalla quedó **negra**, aunque Aurora seguía dibujando y la página mostrando: 3.165
  fotogramas dibujados y 3.160 mostrados.
- Cada fotograma traía unos 5,5 KB de flujo GX, frente a unos 32 KB con el menú. El juego dibujaba poco.
- **Lo que faltaba frente al host de Nebula sin renderizador:**
  - **Mando:** Nebula conecta un Wiimote con Nunchuk en reposo cuando el juego arranca WPAD, y le da un informe
    cada 10 ms. El host web no conectaba ninguno.
  - **Audio:** Nebula tiene un reloj de la interfaz de audio (AI) que toma cada bloque al final de su duración y
    avisa al juego (`nebula_game_ai_interrupt`). El host web nunca avisaba.
  - **NAND:** Nebula responde con un sistema de archivos real. El host web fallaba en todo.
- **Corrección:** `web/host/console_services.c` hace las tres cosas como el host de Nebula: el Wiimote en reposo, el
  reloj del audio y una NAND en memoria, con `/tmp` y la carpeta de partidas del juego creadas. Lo comprueba
  `web/tests/console_services_test.c` (en `run_os_tests.sh`):
  - las operaciones de la NAND y sus códigos de resultado, incluidas la apertura segura, el renombrado y el borrado
    de carpetas;
  - unos 100 informes del mando por segundo, en el formato que pide el juego;
  - un aviso de audio cada 5 ms con bloques de 640 bytes a 32 kHz.
- El informe del host cuenta ahora las operaciones de NAND (y las fallidas), los informes del mando y los bloques de
  audio.
- No está comprobado que esto fuera lo que dejaba la pantalla negra. Era la diferencia que quedaba con el host de
  Nebula, que es el que su autor usa para probar el juego sin renderizador.

## Quinta prueba con el juego real (2026-10-29, Android)

- Con el mando, el reloj del audio y la NAND, **el juego llegó a la selección de partida** (`[host] stage:
  FileSelect`). El mando dio sus informes, el audio avanzó y la NAND respondió: una petición, que falló porque todavía
  no hay partida guardada.
- La pantalla mostró, en español y bien dibujado, el aviso del juego de que **se perdió la conexión con el Nunchuk**,
  que pide pulsar A.
- **Causa:** el orden de la conexión. El juego arranca WPAD (`KPADInit`) en el constructor de `WPadHolder` y registra
  sus funciones de conexión y de extensión al final de ese constructor. El host conectaba el mando 10 ms después de
  arrancar WPAD. En el teléfono, más lento, la conexión se procesó antes de que el juego registrara esas funciones, así
  que nunca supo que había un Nunchuk.
- **Corrección:** el host conecta el mando la primera vez que el juego lee sus mandos (`wpad_sample`, en cada
  fotograma), cuando `WPadHolder` ya está construido. En una consola el mando también se conecta mucho después de
  arrancar WPAD. `console_services_test.c` comprueba que el mando no se conecta al arrancar WPAD y sí en la primera
  lectura. Con el módulo anterior esa comprobación falla.
- **Otros cambios:**
  - durante una carga larga el mando y el audio se pararon 10 segundos; tras una espera así, el mando ya no envía de
    golpe los informes atrasados;
  - el registro solo anota el escenario cuando cambia (el juego lo repite en cada paso).

## Sexta prueba con el juego real (2026-10-29, Android)

- Con los controles, el usuario pasó la pantalla de título (A y B) y la selección de partida con el puntero, y creó
  su archivo. La NAND en memoria funcionó: 20 operaciones, 3 fallidas porque los archivos aún no existían.
- El juego cargó su primer nivel (`[host] stage: PeachCastleGardenGalaxy`) y la pantalla se quedó **negra**.
- Desde ese momento **todo lo del dibujo se paró a la vez**: ni flujo GX (813.307.906 bytes), ni marcadores PE, ni
  fotogramas de Aurora (4.604), ni lecturas del disco. El VI, el mando y el audio seguían. Los marcadores PE, que el
  juego manda en cada fotograma, también pararon: el bucle principal del juego estaba bloqueado, no solo sin dibujar.
- **Causa: sin determinar.** No hay datos para elegir entre las hipótesis:
  - el hilo de render se quedó en un paso (por ejemplo, Aurora rechaza empezar fotogramas si la GPU del teléfono
    pierde el dispositivo), y el juego espera a que le devuelva espacio del FIFO;
  - el juego espera otra cosa. El nivel empieza con una película THP, y el host todavía no las decodifica.
- **Diagnóstico añadido:** si el flujo GX se para 5 segundos mientras el reloj sigue, el host escribe en el registro
  una línea `[host] stall: …` (y la repite cada 30 s). Incluye:
  - si el juego sigue leyendo los mandos (es decir, si su bucle principal corre);
  - cuántos fotogramas de película pidió decodificar;
  - las lecturas de disco y de NAND, y los bloques de audio;
  - qué hace el hilo de render y desde cuándo, su cola y sus contadores.

  Además, la primera vez que el juego pide una película, el registro lo dice.
- **Comprobado:** `bridge_smoke.mjs` comprueba la descripción del hilo de render. **Sin comprobar:** el aviso de bloqueo
  completo. Necesita un bloqueo de verdad, y con las particiones de prueba el juego no llega tan lejos.

## Séptima prueba con el juego real (2026-10-29, Android): el informe de bloqueos

El informe de bloqueos apareció varias veces. Durante el arranque hubo paradas de 6, 6, 20 y 26 segundos, sin
dibujo y sin lecturas del mando, y el juego se recuperó cada vez. La última apareció justo al cargar el nivel:

- el hilo de render **no estaba atascado**: estaba esperando el flujo del juego, con la cola vacía y todos los
  marcadores PE respondidos;
- el bucle principal del juego estaba parado: ninguna lectura del mando;
- **no era la película**: el juego no pidió decodificar ningún fotograma.

**Hipótesis:** el juego no está bloqueado, sino cargando muy despacio. En este puerto los hilos del juego se turnan
sobre un único hilo de wasm, y las lecturas del disco se completan al instante, así que el hilo que carga puede
retener la CPU y el bucle principal no avanza mientras tanto. Si construir el nivel cuesta en el teléfono decenas de
veces más que en un PC, la parada puede durar minutos. El usuario esperó unos 40 s en la sexta prueba. **Sin
comprobar.**

**Diagnóstico añadido:** el informe de bloqueos incluye ahora la actividad del juego mientras dura la parada:

- lecturas del disco;
- órdenes al DSP de audio (el hilo de audio del juego);
- vaciados de caché para la GPU (al cargar recursos);
- objetos nombrados (al construir el nivel).

Si estos contadores suben, el juego está trabajando; si no, está bloqueado.

## Pruebas con el disco del usuario en el entorno de desarrollo (2026-10-29)

El usuario dio acceso a su copia (`.rvz`) para depurar. Estuvo solo en el espacio temporal de la sesión: nunca entró en
el repositorio ni en la página publicada.

La prueba usó la página real en el Chromium sin pantalla del contenedor, con WebGPU por software (sin GPU, unos 6
fotogramas por segundo), manejada con teclado y ratón como lo haría un jugador. El juego llegó al título, a la
selección de partida, creó el archivo (con icono), y al pulsar «Jugar con este archivo» cargó su primer nivel. Sin
gráficos, en Node, llega al título en menos de 10 s y va a 60 fotogramas por segundo.

**Fallo 1, corregido: listas de dibujo leídas tarde.**
- Al cargar el nivel, Aurora se detuvo con `draw vertex data overrun`. Había leído una lista de dibujo de 512 bytes
  llena de un patrón (`ff f5 00 00 00 00 00 00`) que no son órdenes GX.
- `GXCallDisplayList` deja en el flujo solo la dirección de la lista, y Aurora la lee de la memoria del juego cuando
  llega a ella, en su propio hilo. Con el renderizado por software iba segundos por detrás (cientos de elementos en
  cola), y el juego ya había reutilizado esa memoria al cargar el nivel.
- El renderizador de Nebula lee el flujo en cada marcador PE, en el hilo del juego, antes de que este siga.
- Hacer esperar al juego en cada marcador no sirve aquí: todos los hilos del juego comparten un único hilo de wasm, y
  la espera los paraba todos. Así se probó: el arranque se quedó en 17 lecturas de disco.
- **Corrección:** `web/platform/gx_display_list_inline_wasm.c`, enlazado con `--wrap=GXCallDisplayList`, copia las
  órdenes de la lista en el flujo en el momento de la llamada. Una lista son órdenes GX normales (sin llamadas ni
  marcadores de Nebula), así que ejecutarla en el flujo equivale a llamarla.
- **Comprobado:**
  - con el disco del usuario, el nivel cargó sin ese error;
  - la escena del puente sobrescribe su lista con ese mismo patrón justo después de llamarla. Sin la copia,
    `bridge_smoke.mjs` falla (el motor aborta); con ella pasa entera.

**Fallo 2, corregido: el hilo de render abortaba en el nivel.**
- La pila del aborto se pudo leer con el mapa de símbolos que cada compilación genera ahora (`--emit-symbol-map`; se
  traduce con `tools/wasm_symbols.py`). Terminaba en `push_storage` de Aurora: su buffer de *storage* por fotograma
  está mapeado con un tamaño fijo, y al crecer aborta.
- La causa estaba en el parche 0009. Cada `GXInvalidateVtxCache`, que el juego llama entre la mayoría de las formas,
  borraba la subida de cada array. Además, cada dibujo que llegaba más lejos en un array volvía a subirlo entero, y
  las formas de un modelo comparten sus arrays.
- **Corrección, parche 0015 de Aurora:**
  - una subida se reutiliza dentro de su fotograma, hasta que el juego escribe esa memoria para la GPU (sus
    vaciados de caché, que el puente pasa en el orden del flujo: `aurora_guest_written`);
  - si un array tiene que crecer, la nueva subida es al menos el doble de la anterior;
  - un buffer mapeado lleno descarta los datos con un error, en vez de abortar;
  - la lectura del EFB tolera ese caso;
  - el buffer de *storage* pasa de 8 a 16 MiB.
- **Comprobado:**
  - `bridge_smoke.mjs` (`?arrays=1`: 200 dibujos de un array de 96 KB por fotograma) aborta sin el parche y pasa
    con él;
  - con el disco, el pico de *storage* en el nivel bajó a unos 2,4 MB por fotograma (el informe del host lista los
    picos de cada buffer), sin ningún buffer lleno. El juego llegó al nivel y mostró la historia del prólogo, que
    espera a que se pulse A.
- Además, el juego ya no puede adelantarse al renderizador más de 6 marcadores PE (`web/platform/gx_pacing_wasm.c`).
  Espera dentro de su propio sistema operativo, así que sus otros hilos siguen.
- **La página detecta el aborto de un hilo del motor.** `abort()` se enlaza con `--wrap`
  (`web/platform/abort_report_wasm.c`) y avisa a la página desde el propio hilo, por el canal del presentador, con la
  pila de C. La página lo muestra como error y la pila queda en el registro. `bridge_smoke.mjs` (`?abort=1`) lo
  comprueba.

**Siguiente prueba con el disco:**
- Con la NAND restaurada, el juego entró directamente al nivel con el archivo ya creado.
- La historia del prólogo avanzó con A.
- La escena 3D posterior (con bandas de cine) se ve de un azul plano, sin errores de Aurora.
  - Causa: el «clear quad» del EFB (`MainLoopFramework::clearEfb`, `MR::clearZBuffer`). En la consola escribe la
    profundidad máxima desde una textura Z, con la comparación «siempre». Aurora no tiene texturas Z: el quad
    escribía su propia profundidad, cercana, y todo el 3D dibujado después fallaba la prueba de profundidad.
  - **Corrección, parche 0016 de Aurora:** con el marcador de tipo 16 de Nebula, el dibujo siguiente, si es el quad
    esperado (4 vértices, `GX_QUADS`), borra la profundidad de su *viewport* al valor del marcador y pinta solo su
    color. Es lo que el autor del marcador pide al renderizador.
  - **Comprobado:** `bridge_smoke.mjs` (`?clearquad=1`) reproduce el quad del juego. Sin el parche, el cuadrado
    dibujado después queda oculto; con él, se ve, y fuera del *viewport* del quad la profundidad se conserva.
- Con WebGPU por software, cada fotograma 3D tarda unos 5 s en el contenedor.

**El escenario, después del parche 0016:** ya se veían los objetos, pero no el escenario.
- Para encontrarlo, el parche 0017 añade diagnósticos que la página activa mientras el juego corre
  (`globalThis.smgRenderDebug[0]`): una máscara que quita una parte del *pipeline* (niebla, iluminación, todo salvo
  la textura o el color, la prueba de transparencia o la de profundidad), recuentos de los estados que usan las
  dibujadas, y el registro de un fotograma completo (bit 6: cada dibujada, copia y marcador, con sus texturas y si
  son copias del EFB), que llega a la página en un solo mensaje (`globalThis.smgFrameLog`).
- El registro mostró unas 36 000 dibujadas antes de que el *bloom* copie la escena, y esa copia, plana.
- Causa: los modelos del escenario cargan sus matrices por índice (`LOAD_INDX`) desde la memoria del juego. La CPU de
  la consola las escribía en *big-endian*; el juego nativo las escribe en el orden del host, mientras que los datos
  de los archivos siguen en *big-endian*. Aurora las leía en *big-endian*: matrices basura (en el teléfono, polígonos
  estirados de colores planos; en el contenedor, nada). El renderizador de Nebula las lee en el orden del host
  (`runtime/src/gx/fifo_parser.cpp`, `read_indexed_values`).
- **Corrección, parche 0018 de Aurora:** las cargas por índice desde la memoria del juego se leen en el orden del
  host.
- **Comprobado con el disco:** en el primer nivel se ven el escenario, Mario, el cielo y el HUD. `bridge_smoke.mjs`
  (50) y `browser_smoke.mjs` (31) pasan.
- **Sin prueba automática:** una prueba del puente con una matriz cargada por índice no llegó a ser válida (la base
  del *array* de matrices no llegaba a Aurora en el puente, sin causa encontrada) y se quitó.

## Vídeos THP (2026-11-02)

El reproductor del juego (`THPSimplePlayerWrapper`) da al host la parte de vídeo de cada fotograma: un JPEG baseline
4:2:0 sin relleno de bytes. El host del motor (`web/host/thp_video.cpp`) lee su tamaño del segmento SOF0, lo decodifica
con el decodificador de Nebula (`third_party/nebula/runtime/src/native_thp_video.cpp`, compilado sin cambios) en los
planos Y, U y V del juego (texturas I8 en mosaicos de 8×4) y avisa al puente de Aurora de que esos rangos cambiaron
(`smg_bridge_coherent`), porque el juego no vacía la caché sobre ellos. Nebula hace lo mismo en su host.

**Multiplicar y sumar exacto.** El decodificador de Nebula reproduce los píxeles de la consola con operaciones de
multiplicar y sumar con un solo redondeo. Su encabezado usa intrínsecos de x86 y CPUID, que no existen en
WebAssembly, y wasm no tiene esa instrucción (`std::fma` es una rutina por software, demasiado lenta). En el motor web,
`web/host/compat/galaxy/fused_multiply_add.h` ocupa su lugar: el producto de dos float es exacto en double, el error de
la suma se calcula con TwoSum y, si la suma no es exacta, se redondea a impar antes de pasar a float (Boldo y
Melquiond, 2008). El resultado es el de una FMA de verdad.

**Comprobado:**

- `web/tests/run_thp_video_test.sh`: la operación coincide con `fmaf` de la biblioteca de C en 3.000.007 casos, de
  ellos 1.000.000 construidos para caer justo en un punto medio entre dos float (donde una suma en double se equivoca).
  Con el redondeo a impar quitado a propósito, el test falla (500.415 casos distintos).
- El mismo test decodifica 300 fotogramas sintéticos: nativo con el encabezado de Nebula, nativo con el web y
  WebAssembly en Node dan la misma suma de comprobación de los planos.
- Con el disco del usuario, fuera del juego y sin publicar nada: cinco fotogramas de un vídeo del prólogo (640×368)
  decodificados por el camino del host comparados con el decodificador independiente de ffmpeg dan unos **50 dB de
  PSNR** en los tres planos (la mitad de los píxeles idénticos; el resto difiere por la IDCT). En WebAssembly salen
  idénticos al nativo y cuestan **unos 3 ms por fotograma** en el contenedor.
- El motor compila con el decodificador, y el informe del host añade una línea `[host] movies: …` (fotogramas
  decodificados, rechazados y tiempo medio).

**En el juego (prueba del usuario en su PC, 2026-11-02).** Las páginas del libro y el principio del jardín no piden
ningún fotograma THP: los vídeos del prólogo los lanza un objeto del nivel (`MovieStarter`) más adelante. La hipótesis
de la sexta prueba («el nivel empieza con una película THP») era falsa. Al llegar a ese punto, el registro dice
`movie frame 1 (THP, 640x368, …): decoded` y después `movies: 12667 frames decoded, 0 refused, 3.48 ms a frame`: los
dos vídeos del prólogo completos, sin un solo fotograma rechazado, y el juego siguió hasta `HeavensDoorGalaxy`.

Allí Aurora se detuvo con `unhandled tcg src 21`: una etapa TEV leía una coordenada de textura que ningún generador
crea. Lo arregla el parche de Aurora 0022 (`PUENTE_FIFO.md`).

## Cuelgues del hilo del juego: el registro de vigía (2026-11-02)

En la primera galaxia (`HeavensDoorGalaxy`) el juego se colgó en el PC del usuario sin ningún error: el registro
terminaba en un informe normal y la página seguía en «Motor en marcha». El motivo de ese silencio: Emscripten hace
pasar la salida de errores de cada hilo por el hilo principal del worker, que es el del juego, y **espera** a que la
escriba. Con el hilo del juego colgado, el hilo del reloj se quedaba parado en su siguiente informe y el aviso de
bloqueo (`[host] stall: …`) no llegaba nunca.

Ahora los informes del host (`host_log` en `web/host/headless_host.c`) van a un anillo de 32 KB en la memoria
compartida, que la página lee por su cuenta cada segundo (`web/shell/app.js`), sin pasar por el hilo del juego. Si el
resto del registro lleva más de 8 s en silencio mientras el anillo avanza, la página marca esas líneas con `[vigía]` y
dice en su estado que el hilo del juego no responde. Además, el aviso de bloqueo dice en qué servicio del host está el
hilo del juego y desde cuándo (envío al renderizador, lectura del EFB, disco, mezcla de audio, vídeos), o que no está
en ninguno. Sin la página (las compilaciones de Node), los informes siguen yendo a la salida de errores.

**Comprobado:** `browser_smoke.mjs` arranca la página con `?hangtest=1`, que hace que el host cuelgue a propósito el
hilo del juego dentro de un servicio. Los informes y el aviso de bloqueo llegan como `[vigía]`, el aviso nombra el
servicio y la página lo dice en su estado. Con la primera versión, que escribía también en la salida de errores, esa
comprobación fallaba.

La primera versión decidía que el juego estaba colgado cuando el registro llevaba 8 s en silencio; como los
informes ya no pasan por la salida de errores, eso daba falsas alarmas en partidas normales. Ahora la señal es el
**latido** del hilo del juego: un contador en el anillo que sube con cada servicio del host que llama (dibujo, disco,
audio…) y con cada fotograma de escena. En una partida real la página avisó solo cuando empezó el cuelgue, no durante
los minutos previos de carga, título, menús y prólogo.

**Qué hace el hilo del juego cuando no llama al host (2026-11-03).** En el PC del usuario el juego se paró en el libro
del prólogo sin estar dentro de ningún servicio: sin dibujar, sin disco y sin mandar órdenes al audio. Eso es, o bien
que todos sus hilos esperan algo que no llega (el planificador de Nebula durmiendo por falta de trabajo), o bien que
uno de ellos da vueltas sin ceder. El aviso de bloqueo lo distingue ahora con dos medidas:

- las **conmutaciones** entre hilos del juego (`web/platform/context_switch_wasm.c`) durante la parada y la entrada
  (índice en la tabla de funciones) del hilo que corre;
- una **sonda**: el hilo del reloj le pasa al hilo del juego una tarea vacía a los 4 s de parada. Si espera, la
  ejecuta; si está en un bucle sin ceder, no.

`browser_smoke.mjs` comprueba los dos casos (`?hangtest=1`, un bucle sin ceder: la sonda no se ejecuta;
`?hangtest=yield`, una espera que cede: sí).

## Qué cuesta cargar un escenario (2026-11-03)

Para decidir si merece la pena precargar algo antes de jugar, el registro mide ahora cada carga:

- `[host] load 'A' -> 'B': X s from the last scene to the first; disc N reads in Y ms; pipelines n created in z ms`:
  el tiempo desde la última escena del escenario anterior hasta la primera del nuevo, y lo que fue disco y creación
  de *pipelines* (parche de Aurora 0023). El resto es trabajo del propio juego (descomprimir sus archivos y montar la
  escena) y esperas al renderizador.
- `[host] pipelines in the last 10 s: …`: los *pipelines* creados, su tiempo, los que esperan en cola y el más lento.

En el contenedor (sin GPU real, CPU lenta), del título a `HeavensDoorGalaxy`: 6,3 s de carga, de ellos 0,4 s de disco
y 0 ms de *pipelines*. Crear un *pipeline* cuesta poco en la CPU (62 en 14 ms al entrar en la galaxia); el navegador
compila el *shader* después, en la GPU, y eso aparece como espera al empezar los fotogramas siguientes. Precargar
todo el disco no es posible (el juego solo tiene los 88 MB de la consola y decide qué carga) y el disco ya es rápido.
**Pendiente:** las cifras del PC del usuario, que dirán si una caché persistente de *pipelines* compensa.

## Pantalla de carga y shaders guardados (2026-11-03)

Antes de que empiece el juego, la página muestra una pantalla de carga con los pasos reales del arranque (motor,
disco, renderizador) y una barra de **shaders preparados**. Nada avanza por tiempo: cada paso cambia cuando el motor
lo dice, y la barra es la cuenta del hilo de render en la memoria compartida.

- Mientras se juega, el host manda a la página la lista de *pipelines* que conoce Aurora (parche 0026, al cambiar de
  escenario y cada ~600 fotogramas si ha crecido) y la página la guarda en IndexedDB junto a la partida
  (`RMGE01.pipelines`).
- En el siguiente arranque, el hilo de render importa esa lista y crea cada *pipeline* **antes** de que empiece el
  juego. En el navegador cada dibujo espera a su *pipeline*, así que cada uno que faltaba era una pausa en mitad del
  juego.
- Seguridad: un registro cuyo tipo, tamaño o versión no coincide con este Aurora se descarta; una lista ilegible se
  rechaza entera y el juego arranca igual; si una precarga no termina (la página se cierra o un *pipeline* no se puede
  crear), queda una marca y el siguiente arranque descarta la lista antes de empezar.
- Texturas: no se precargan. El juego decide qué carga en su memoria y cuándo, y decodificarlas cuesta poco; una
  barra de «texturas» sería inventada.

**Comprobado** con el disco del usuario en el contenedor, entrando en `HeavensDoorGalaxy`:

| Sesión | Antes de jugar | *Pipelines* creados al entrar en la galaxia |
|---|---|---|
| 1 (sin lista) | — | 62, en mitad del juego |
| 3 (lista de 102 de la sesión anterior) | 102 creados en 109 ms en la pantalla de carga | **0** |

`browser_smoke.mjs` comprueba que la pantalla aparece y se va al empezar el juego, que sin lista lo dice, que una
lista ilegible se rechaza sin impedir el arranque y que una precarga sin terminar hace que se descarte la lista.

### «Preparar todos los shaders» (2026-12-16)

La lista guardada solo conoce lo ya jugado: la primera vez que se entra en una galaxia, sus *pipelines* se crean
en mitad del juego (en el contenedor, unos 60 por escenario, seguidos de una espera larga a la GPU). El botón
«⚡ Preparar todos los shaders», en las opciones, los aprende todos de una vez:

- Arranca el motor con gráficos (aunque el modo diga diagnóstico) y la gira del host con las 44 paradas de
  `WARMUP_STOPS` (`web/shell/app.js`: el jardín, las galaxias de `kGalaxyStages` de Nebula con su primera misión y la
  galaxia final), 300 fotogramas de escena cada una, y el ajuste `warmup=1`.
- Con `warmup=1`, el host avisa a la página en cada parada (`{type: 'warmup'}`: la barra de estado dice «galaxia N
  de 44») y, al terminar, manda la lista de *pipelines* aunque no haya cambiado. La página la guarda como en
  cualquier sesión (`RMGE01.pipelines`, con lo que ya había) y cierra el motor.
- Sin sonido. **La partida guardada no se da al motor y lo que el motor guarde no se conserva**: la gira cambia de
  galaxia con las llamadas del juego y no debe tocar la partida del usuario.
- Lo que no cubre: lo que solo aparece al avanzar dentro de un nivel o en otras misiones. Eso se sigue aprendiendo
  jugando, como antes.
- Pruebas: `browser_smoke.mjs` (con el disco de prueba: el host recibe las 44 paradas y el ajuste, motor con
  gráficos, partida intacta, sin sonido) y, con el disco del usuario, `web/tests/warmup_disc_check.mjs` (las 44
  paradas, la lista guardada, la partida intacta y el arranque siguiente compilando la lista entera).

**Comprobado** con el disco del usuario en el contenedor (GPU emulada, unos 4 fps), `warmup_disc_check.mjs`:

| Qué | Resultado |
|---|---|
| Paradas | 44 de 44, sin errores del renderizador ni de la página |
| Tiempo | 46,8 min aquí; en un equipo con GPU real, menos (cada parada es su carga más 300 fotogramas) |
| Shaders aprendidos | 1435 (3,9 MB de lista); los que más suman: la primera mitad de la lista de galaxias |
| Partida guardada | igual byte a byte |
| Arranque siguiente | 1435 aceptados, 0 rechazados, **1435 compilados en 364 ms** en la pantalla de carga |

La primera pasada dio un fallo de la propia prueba: comparaba el estado en español y el navegador de la prueba
estaba en inglés (el texto en inglés era el correcto). Corregido (la prueba fija el idioma), sin repetir la hora de
gira.

### Shaders guardados, compilados en segundo plano (parche 0032, 2026-12-19)

En el PC del usuario (Edge, Windows) la precarga de la lista entera (1501) retuvo el primer fotograma **301 s**: crear
cada *pipeline* cuesta menos de 1 ms en el hilo de render, pero el navegador los compila uno detrás de otro en el hilo
del proceso de la GPU, y el primer fotograma espera a todos. La barra se quedó en «14 de 1501» porque contaba los
encargados, no los compilados. Después, el juego fue a 60 fps sin crear ningún shader nuevo.

Ahora la pantalla de carga solo pone la lista en cola, y el juego arranca. Al empezar cada fotograma, el hilo de render
pide al navegador unos pocos más (8 a la vez como mucho) con `createRenderPipelineAsync`, en el orden en que el juego
los usó: el navegador puede compilarlos fuera de ese hilo y en paralelo. Los que devuelve se guardan, y así el
navegador los mantiene en su caché: cuando el juego pide uno de ellos, crearlo es inmediato. Si el juego necesita uno
antes de su turno, se crea como siempre y su turno se salta. Al acabar, el registro dice
`pipelines kept from earlier sessions: N compiled in the background in X ms (F failed)`.

**Comprobado** en el contenedor con el disco (gira jardín → HeavenlyBeachGalaxy:2 → BattleShipGalaxy:2, 600
fotogramas cada parada; la lista, de 274 *pipelines*, sale de la gira A):

| Gira | Antes del juego | Carga de HeavenlyBeach | Carga de BattleShip |
|---|---|---|---|
| A, sin lista | — | 16,3 s (disco en frío: 5,3 s de lecturas) | 12,0 s |
| B, lista compilada de fondo (0032) | 0 ms; los 274, de fondo en 24 s, 0 fallos | 9,0 s | 7,8 s |
| C, precarga antigua (bloqueante) | 243 ms | 9,1 s | 7,2 s |

B y C quedan igual al entrar en las galaxias, y B no hace esperar al primer fotograma. Las tres sin errores del
renderizador. Aquí la GPU emulada compila deprisa (C solo esperó 243 ms); lo que este cambio arregla, los 301 s del PC
del usuario, falta comprobarlo allí.

## Gira de galaxias (2026-11-02)

`?tour=Galaxia:misión,Galaxia:misión,…&tourframes=N` hace que el host cambie de galaxia cada N fotogramas de escena
con el propio cambio de escenario del juego (`NEBULA_TEST_CHANGE_STAGE`), como la gira de prueba del host de Nebula
(`GALAXY_TEST_GALAXY_TOUR`). Sirve para encontrar, galaxia a galaxia, lo que el motor web no sabe dibujar o ejecutar,
sin jugar hasta cada una. La lista de galaxias se da en la URL; no está en el repositorio. Cada parada queda en el
registro (`[host] tour: stop i of N, …`).

Primera tanda, con el disco del usuario en el contenedor (sin GPU real, todo mucho más lento que en un PC):

| Galaxia | Resultado |
|---|---|
| `HeavensDoorGalaxy` | Carga y se juega. Una parada de 9 s al entrar (el hilo de render empezando un fotograma mientras la GPU por software compila *pipelines*), y sigue. |
| `AstroGalaxy` | Igual: paradas de 10 y 18 s al cargar, y sigue. |
| `EggStarGalaxy` | Se colgaba siempre; **arreglado** con el parche de Aurora 0025 (abajo). Se juega: 4 min sin una parada. |

El cuelgue de `EggStarGalaxy`, según el aviso de bloqueo: el hilo de render lleva todo el tiempo en
`aurora::gx::fifo::drain()` (Aurora interpretando la GX del fotograma) sin avanzar; la cola hacia él se llena
(16.384 de 16.384) y el hilo de audio del juego (`JASAudioThread` → `JASDSPChannel::updateProc`) espera sitio dentro
de `gpu_coherent`. El perfilador del navegador confirma el hilo de audio, pero el hilo de render no le responde: está en
un bucle de WebAssembly que no devuelve el control. (El perfil también daba un 100 % al hilo de la NAND, pero **no es
una espera activa**: ese hilo duerme en `pthread_cond_wait`, `web/host/console_services.c`, y el perfilador da el
mismo 100 % a los hilos del reloj dormidos en `_do_futex_wait`. Cuenta como ocupado un hilo bloqueado. Corregido el
2026-11-03, ver `docs/PROGRESO_AUTONOMO.md`.)

**Causa (2026-11-03).** El parche de Aurora 0024 cuenta las órdenes que lee su procesador. En el aviso de bloqueo, dos
informes separados 30 s dieron el mismo número y la misma última orden: `0x98`, una tira de triángulos de **0
vértices**. Para tiras y abanicos, Aurora reservaba `(vértices - 3) * 3 + 3` índices sin comprobar que hubiera 3
vértices: con 0, la resta sin signo da unos 4.000 millones y la reserva unos 4 GB, que en la compilación de 32 bits
del navegador vuelve a desbordarse y deja al hilo de render perdido. La consola no dibuja nada para eso. El parche
0025 reserva bien con menos de 3 vértices y salta los dibujos de 0. `bridge_smoke.mjs` (`?zerostrip=1`) dibuja con el
SDK del juego una tira y un abanico de 0 vértices y una tira de 2: sin el parche el renderizador se para, con él
sigue y el resto de la escena se ve igual.

## Rendimiento

**Medición:** el informe del host da, cada 10 s, el tiempo por fotograma del hilo de render en cada fase
(`[host] render thread:`): esperando al juego, empezando el fotograma, procesando el flujo GX y terminándolo (envío y
presentación). Con `-DSMG_PROFILING_FUNCS=ON` el wasm guarda los nombres de sus funciones para el perfilador del
navegador (no para el sitio publicado).

**Primer nivel, en el contenedor (WebGPU por software), antes:** unos 130 ms por fotograma esperando a la GPU al
empezar, 20 ms procesando el flujo y 29 ms terminando. El perfil del hilo de render puso el 12,7 % de su tiempo (unos
40 % de su trabajo) en `_emwgpuBufferUnmap`: Aurora mapeaba cada fotograma un búfer de 71 MB y, en el navegador,
`Unmap` copia todos los bytes mapeados aunque el nivel use unos 13 MB.

**Parche 0019 de Aurora:** los datos del fotograma van a memoria normal y solo los bytes usados de cada región van
al búfer con `Queue::WriteBuffer`. Cada hueco queda libre cuando la GPU termina su fotograma: el fotograma copia 4
bytes a una «valla» del hueco, que se mapea (la misma contrapresión de antes, sin la copia).
- Sin esa contrapresión la CPU se adelantaba sin límite a la GPU (fallos en `bridge_smoke.mjs`, `table index is out
  of bounds`); con `Queue::OnSubmittedWorkDone` el juego se paraba al arrancar. La valla mapeada no tiene ninguno de
  los dos problemas.
- **Comprobado con el disco:** el primer nivel se ve igual; terminar el fotograma pasó de unos 29 ms a unos 13 ms, y
  el hilo de render de un 30 % a un 20 % de ocupación. La espera a la GPU del contenedor no cambia (es su GPU por
  software). `bridge_smoke.mjs` y `browser_smoke.mjs` pasan.
- Lo siguiente en el perfil es el procesado del flujo GX (unos 22 ms por fotograma en el nivel).

**En el teléfono del usuario (primer nivel, con el parche 0019):** unos 27 fotogramas por segundo; por fotograma,
unos 20 ms procesando el flujo GX, 8 ms terminando, 8 ms esperando al juego y 0,1 ms esperando a la GPU. El límite es
la CPU del hilo de render, no la GPU.

**Parche 0020 de Aurora:** el flujo de un nivel trae unas 39 000 primitivas por fotograma (tiras cortas de las listas
de los modelos). Para cada una, Aurora volvía a calcular el tamaño de cada atributo indexado antes de leer sus índices;
ahora la disposición de los atributos indexados se calcula una vez por formato de vértice (cuando cambia).
- **Comprobado con el disco (contenedor):** procesar el flujo pasó de unos 22,5 ms a unos 13 ms por fotograma; el nivel
  se ve igual. `bridge_smoke.mjs` (50) y `browser_smoke.mjs` (31) pasan.

**Presentación sin copias:** cada fotograma se copiaba en JS y lo clonaba el `BroadcastChannel` (12 % del trabajo del
hilo de render en el jardín del castillo). Ahora el hilo de render escribe las filas en uno de tres huecos de la memoria
compartida, con un número de secuencia, y publica solo cuál; la página copia una vez y descarta un hueco reescrito
(`smg_bridge_present_memory`, `web/shell/present.js`). Solo cuando la página marca los huecos como leídos: una página
antigua, o las del puente, siguen con los píxeles en el mensaje.
- **Comprobado con el disco (contenedor):** terminar el fotograma pasó de unos 15,2 ms a 9,8 ms; la imagen es la misma.
  `browser_smoke.mjs` (54) y `bridge_smoke.mjs` (56) pasan. Sin medir en el teléfono.

**Índices escritos en su sitio (parche 0027):** los índices de cada primitiva se añadían uno a uno a un búfer aparte y
luego se copiaban al del fotograma (12,6 % del hilo de render). Ahora `write_idx_buffer` (`lib/gx/index_writer.hpp`)
los escribe en el sitio que reserva `gfx::map_indices`, con los mismos valores y cuentas
(`web/tests/run_index_writer_test.sh`, 21 490 casos contra el original).
- **Comprobado con el disco (contenedor):** procesar el flujo pasó de 17,4 a 14,8 ms por fotograma en el jardín (dos
  tandas por versión); 44 de 44 escenarios con gráficos; `browser_smoke.mjs` (58) y `bridge_smoke.mjs` (56) pasan.
  Sin medir en el teléfono.

**El estado de cada dibujo, una vez por pase (parche 0028):** Aurora fijaba en cada dibujo GX el búfer de índices, los
grupos de enlace de uniformes y de texturas y el color de mezcla, aunque fueran los mismos que el dibujo anterior. En
la web cada una es una llamada a JavaScript, y una orden que el proceso de GPU del navegador decodifica y valida.
Ahora `gx::render` recuerda lo que dejó en el pase (`gfx::PassDrawState`) y solo llama cuando cambia; el búfer de
índices se fija entero una vez por pase y cada dibujo da su primer índice (`DrawIndexed`, los rangos están alineados).
Se olvida al empezar cada pase y tras cualquier otro tipo de dibujo, que puede tocar los mismos huecos.
- **Comprobado** (`bridge_smoke.mjs`, que cuenta las llamadas en el hilo de render): antes, hasta 5 veces el búfer de
  índices en un mismo pase; ahora 1. Los mismos píxeles en todas las comprobaciones de la escena.
- **Con el disco (contenedor, jardín, dos parejas alternas):** fotogramas pintados de 4,4 y 4,3 por segundo a 4,6 y
  4,6; el proceso de GPU, −10 % (hilo de órdenes) y −18 % (hilo principal) por fotograma, igual en las dos parejas.
  El hilo de render, −10 % de media, dentro del ruido de esta máquina. La imagen es la misma.

**Cada array del juego, subido una vez por fotograma (parche 0029):** cada fotograma empieza sin arrays subidos. El
primer dibujo sube la parte de un array que alcanza, y los siguientes, que alcanzan más lejos, lo subían otra vez,
más grande (al doble cada vez), varias veces por fotograma. Medido con contadores en el jardín: de ~1,45 MB de arrays
por fotograma, ~1,4 MB eran esas subidas repetidas, sin ninguna escritura del juego entre medias. Ahora Aurora recuerda
hasta dónde llegó cada array en el fotograma anterior y la primera subida del fotograma toma ese tamaño de una vez.
Los bytes se siguen copiando en cada fotograma desde la memoria del juego: no se reutiliza nada viejo.
- **Medido** (contadores temporales, mismos recorridos): en el jardín, de 1,45 a 0,78 MB por fotograma (−46 %) y de
  67 000 a 29 000 subidas; con la playa y el acorazado, de 1,69 GB a 0,93 GB en 1 200 fotogramas.
- **Prueba:** `bridge_smoke.mjs`, escena `?reach=1` (dibujos que llegan cada vez más lejos en un array de 96 KB): 97
  KB de almacenamiento en el último fotograma; sin el parche, 181 KB (12 + 24 + 48 + 96).
- **Descartado: guardar los arrays entre fotogramas.** Con contadores en 7 escenarios (4 200 fotogramas): solo el
  1,5 % de los bytes se podría reutilizar, y aparecieron arrays que el juego cambia sin vaciar su caché (1 980 subidas,
  108 KB en el jardín): con esa caché se verían datos viejos.
- **Descartado: no repetir uniformes iguales.** Solo el 13 % de los uniformes (unos 1,8 KB cada uno) coincide con alguno
  de los 8 anteriores: ~100 KB por fotograma.

**Los grupos de enlaces de las copias del EFB, reutilizados (parche 0030):** cada copia del EFB a una textura pasa por
un pase de conversión con un grupo de enlaces: la vista de origen, el muestreador y su rango de uniformes. El rango iba
dentro del grupo, y como cambia en cada fotograma, Aurora creaba un grupo nuevo por copia y fotograma. En la web,
`createBindGroup` es de las llamadas más caras: 11 por fotograma en el jardín eran el 2,6 % del hilo de render. Ahora
el uniforme se enlaza con desplazamiento dinámico y el grupo sale de la caché de Aurora (`bind_group_ref`), así que se
reutiliza mientras la vista sea la misma.
- **Contado** (`tools/perf/gx_bench.mjs --calls 1`, los 120 fotogramas del jardín): `createBindGroup` de 11 a 0 por
  fotograma; las demás llamadas, iguales.
- **Prueba:** `bridge_smoke.mjs` cuenta los grupos creados para las copias en los fotogramas de la escena: 0 en 308
  pases; sin el parche, 84 en 294 (falla).
- **Con el disco:** el jardín, la playa y el acorazado cargan y dibujan igual (giras de 900 fotogramas, sin errores
  de Aurora). La diferencia media por píxel entre versiones (1,5, 15,2 y 13,6) es la misma que entre dos tandas de la
  versión anterior (1,3, 12,7 y 14,0): las animaciones y el momento de la captura cambian de una tanda a otra.
- El ahorro de tiempo (~2,6 % del hilo de render, según el perfil) no se distingue del ruido de este contenedor.

**Arranque lento en el teléfono:** más de un minuto hasta la pantalla de archivos, con pausas de 6 a 24 s.
- El informe mide ahora el tiempo de las lecturas del disco (`disc reads N (bytes, X ms)`) y, en cada pausa, la
  lectura en curso. En el teléfono, las 1166 lecturas del arranque y el primer nivel (30 MB) sumaban 85 s, unos 73 ms
  cada una; en el contenedor, 1,6 s. Cada acceso al archivo del usuario tiene allí un retraso fijo.
- **Corrección:** el lector RVZ lee la imagen en bloques de 1 MB y guarda los 16 últimos (`web/host/rvz_reader.c`).
  El tamaño sale de repetir esas 1184 lecturas con el lector fuera del navegador: 1 MB × 16 accede al archivo 57
  veces (57 MB); 4 MB × 4, 45 veces pero 179 MB (en el contenedor las lecturas subieron a 4,8 s); 256 KB × 16, 168
  veces.
- **Comprobado en el contenedor:** el juego llega a la pantalla de archivos en menos de 10 s y las lecturas suman
  494 ms (750 ms hasta cargar el nivel). `run_rvz_tests.sh` y `browser_smoke.mjs` pasan. **Sin comprobar todavía en
  el teléfono.**

**Partidas guardadas:** la página guarda la NAND en IndexedDB, por disco, y se la devuelve al motor al arrancar.
## Pantalla y gráficos (2026-12-19)

**«Pantalla» 16:9 (panorámica).** El juego ya sabe dibujar para una tele ancha: lo decide con el ajuste de la consola
(`SCGetAspectRatio`). Con 16:9 el host le responde «tele 16:9» (`headless_host.c`, `sAspectWide`; argumento 9) y el
juego abre su cámara y ajusta su HUD como en la consola; la imagen sigue siendo de 640 píxeles de ancho, y la página la
muestra estirada a 16:9 (`--screen-aspect`), como hace la tele. Lo lee el juego al arrancar: vale para esa partida.
Comprobado con el disco en el jardín (`galaxy_tour.mjs --aspect 16:9`): el registro dice `television: 16:9`, carga y
dibuja, y la imagen enseña más escenario a los lados.

**«Gráficos».** La resolución interna, un múltiplo de la del juego (parche de Aurora 0031,
`aurora_set_frame_buffer_scale`; `aurora_bridge.cpp`, `smg_bridge_set_graphics`; argumento 10): **Rendimiento** ×0,75
(móviles lentos) y **Original** ×1 (por defecto, como la consola).

- Hubo también Alta ×2 y Ultra ×3, publicados un día y **retirados**: la imagen que ve la página es la copia de
  pantalla que el juego deja en su memoria, de 640×456 sea cual sea la resolución interna (comprobado en las capturas
  de los cuatro modos). Costaban 4 y 9 veces los píxeles sin verse mejor; el usuario lo notó (26 fps en el título y
  «no se ve» mejor). Para una imagen de más resolución habría que presentar la textura de Aurora directamente, no la
  copia de la memoria del juego.
- El multimuestreo (MSAA ×4) tampoco se ofrece: con él el juego dibujó 944 fotogramas y ninguno llegó a la página.
- Comprobado con el disco en el jardín: todos los modos cargan y dibujan, sin errores del renderizador.

**Pantalla completa.** La imagen ocupa todo lo que deja la pantalla a su forma (`--screen-ratio`): antes se quedaba
en sus 640 píxeles. Con ratón se ocultan los controles táctiles; en una pantalla táctil quedan debajo.
`browser_smoke.mjs` lo mide a 16:9 (1280×720 en una ventana de 1280×720).

## Controles

El juego ve un Wiimote con Nunchuk. La página escribe el estado de los controles directamente en la memoria compartida
del motor (`web/shell/controls.js`, palabras `SMG_INPUT_*` de `web/host/console_services.h`). El hilo del Wiimote del
host construye con ese estado cada informe, cada 10 ms y en el formato que pide el juego.

- **Pantalla táctil:**
  - tocar la pantalla del juego apunta con el puntero, que se queda donde se tocó;
  - debajo están la palanca del Nunchuk, la cruceta, A, B, Z, C, «Agitar» (el giro), −, HOME, +, 1 y 2. Se pueden
    pulsar varios a la vez.
- **Teclado** (los valores por defecto de Nebula): espacio o Intro A, Mayús B, Z o Ctrl Z, C, Q o E agitar, WASD
  palanca, flechas cruceta, P o = más, M o − menos, H HOME, 1 y 2.
- **Ratón:** sobre la pantalla mueve el puntero; el botón izquierdo es A y el derecho B.
- **Puntero:** el informe lleva dos puntos IR colocados como en Nebula (`runtime/src/native_input.cpp`), para que el
  KPAD del propio juego los resuelva en esa posición. También pasa al juego la posición exacta.

**Comprobado:**
- `console_services_test.c` comprueba los bytes de los informes: botones, palanca, C y Z, y los puntos IR del puntero
  en el centro y en una esquina, en los formatos 0x31, 0x33 y 0x37.
- `browser_smoke.mjs` comprueba con el motor real que:
  - la página recibe las palabras del host (marcadas por él con «SMGI»);
  - el teclado, el botón B táctil y el ratón escriben lo que deben.

**Sin comprobar todavía:** que el juego coloque el puntero exactamente donde se toca. Depende del KPAD del juego, y
hay que verlo con el disco.

## Diagnóstico de fallos del renderizador

- Si Aurora se detiene por un error, la página lo muestra como estado de error y detiene el motor. El registro incluye
  la **traza GX**: todo lo que el juego dio a Aurora, en base64, entre `[gx-trace] begin` y `[gx-trace] end` (hasta
  256 KB). «Copiar el registro» la copia junto con el resto.
- `gx_replay.html` (en `bridge/` del sitio, o `node web/tests/replay_trace.mjs build/site/bridge <registro>`) da la
  traza a Aurora con el mismo puente, sin el juego y con su memoria a ceros. Así se reproduce el fallo aquí.
- `python3 -I tools/gx_trace.py <registro copiado>` recorre la traza orden a orden con los tamaños del hardware y el
  formato de vértice que el propio flujo establece. Es independiente de Aurora y se detiene en el primer byte que no
  es una orden, mostrando las órdenes anteriores.
- Verificado con un fallo inyectado (`gx_bridge.html?fault=1`, en `bridge_smoke.mjs`): la página recibe el fallo, el
  registro contiene la traza y `gx_trace.py` llega al byte inyectado.

## Ritmo de los fotogramas: de dónde salen los bajones (2026-12-16)

Cada 10 s el registro trae una línea `[host] frame pacing in the last 10 s: …`:

- cuántos fotogramas hubo, la mediana y el percentil 95 del tiempo entre dos fotogramas terminados;
- cuántos pasaron del doble de la mediana y cuántos de 50 ms;
- los tres más lentos, cada uno partido en lo que esperó:
  - **al juego** («waiting for the game»): el hilo del juego no tenía el fotograma listo (CPU del juego, carga, audio);
  - **procesando** («processing»): el puente traduciendo las órdenes GX;
  - **a la GPU** («waiting for the GPU»): Aurora no podía empezar el fotograma porque la GPU iba atrasada;
  - **al terminar** («ending»): enviar el trabajo a WebGPU;
  - y cuántos pipelines y KB de texturas nuevos se crearon en ese fotograma (un tirón con pipelines es la compilación
    de un shader; uno con muchas KB es una subida de texturas).

`gx_bridge.html` escribe la misma medida al final (`[bridge] pacing: …`) y `bridge_smoke.mjs` la comprueba.

Lo que dice en este contenedor (GPU emulada por software), gira jugando por el jardín, HeavenlyBeachGalaxy:2 y
BattleShipGalaxy:2: el tiempo se va casi todo en esperar a la GPU (200–300 ms por fotograma), así que aquí no sirve
para saber qué falla en un móvil. Los tirones grandes (7 y 9 s) llegan al entrar en un escenario, en la misma tanda de
10 s que el fotograma que crea 58–63 pipelines y 4,6–8 MB de texturas. Ese fotograma tarda poco (229–488 ms), y el
tirón grande es una espera a la GPU con 0 pipelines: la GPU sigue con ese trabajo, y lo paga un fotograma posterior.
En un móvil real hay que leer la línea en el registro que copia el usuario.

## Qué puede pasar y qué contar

Es la primera vez que el juego real pasará por esta cadena. Lo esperable es encontrar fallos nuevos. Para cada
prueba, lo útil es:

- el registro del motor completo (se puede copiar de la página);
- el estado final: código de salida, o si sigue en marcha;
- cuántos fotogramas muestra la tarjeta «Pantalla» y qué se ve (una captura de pantalla);
- los errores de la consola del navegador, sobre todo los de WebGPU y los mensajes `[aurora …]`;
- navegador, versión, sistema operativo y GPU.

Algunos casos y qué indicarían:

- **El registro termina en un error `[host] the game stopped: …`:** el módulo de juego se detuvo por su cuenta; el
  texto dice dónde.
- **«Aurora did not start on this browser's WebGPU»:** el navegador no dio un adaptador WebGPU.
- **Errores `[aurora ERROR …]` con direcciones (`… is not guest memory`, `Texture map …`):** recursos que el juego usa
  de una forma que el puente no cubre todavía.
- **La pantalla queda negra con fotogramas contando:** el XFB llega, pero vacío o en negro (`VISetBlack`).
