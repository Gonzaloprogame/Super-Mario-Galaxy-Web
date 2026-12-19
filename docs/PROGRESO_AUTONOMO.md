# Progreso del trabajo autónomo

Registro de trabajo para poder retomarlo donde se quedó. Cada bloque dice qué se encontró, por qué, qué se cambió,
cómo se comprobó y qué queda. Nada se marca como hecho sin una prueba que lo respalde.

## Estado de partida (2026-11-03)

- Rama `ccr-8700b376-tetafz`, commit `6a4d025`. 26 parches de Aurora (`web/aurora/patches`, hasta 0026).
- Pruebas: `browser_smoke.mjs` (página, motor, pantalla de carga, vigía), `bridge_smoke.mjs` (puente GX → Aurora),
  `run_thp_video_test.sh`, `run_os_tests.sh`, `run_rvz_tests.sh`, pruebas de consola, audio y servicios del host.
- Comprobado con el disco del usuario: título, archivo, prólogo y sus vídeos, jardín del castillo,
  `HeavensDoorGalaxy`, `AstroGalaxy` (carga), `EggStarGalaxy` (arreglada, parche 0025).
- Abierto: cuelgue en el libro del prólogo en el PC del usuario (no reproducido aquí). 40 de 44 escenarios sin probar.

## Corrección de un dato anterior

`MOTOR_WEB.md` decía que el hilo de la NAND gasta el 100 % de su CPU esperando activamente. **No está comprobado y
probablemente es falso:** el hilo espera con `pthread_cond_wait` (`web/host/console_services.c`, `nand_main`), y el
perfilador del navegador también dio «100 %» a los hilos del reloj dormidos en `_do_futex_wait`: cuenta como ocupado un
hilo bloqueado en una espera.

## Tareas

| # | Tarea | Estado |
|---|---|---|
| 1 | Gira automática de los 44 escenarios (herramienta en el repositorio) | hecho: 44 de 44 cargan y dibujan (sin jugar) |
| 2 | Mandos físicos (Gamepad API) | hecho con mando simulado; falta un mando real |
| 3 | Cuelgue del libro del prólogo | el usuario lo probó con lo publicado (bloque 14): pasó entero al primer intento; un solo intento |
| 4 | Arreglar lo que encuentre la gira | CocoonExGalaxy arreglada (bloque 3); sigue la gira |

## Para reanudar

Se actualiza al cerrar cada bloque. `$S` es la carpeta de trabajo local de cada sesión (fuera del repositorio: disco
del usuario, NAND, capturas y registros, que no se suben nunca). **Una sesión nueva empieza con `$S` vacía.**

- **Estado (2026-11-05): versión 1.0.0-rc.1 publicada** (gh-pages `e0c21ad`; código del commit `ef52a54`; bloque 22).
  La etiqueta `v1.0.0-rc.1` existe solo en local: subirla da 403 en este entorno (el proxy solo deja subir ramas).
  - Hito 7 al 62 %, por partes: A (todas las misiones) y B (la historia, con ganchos) hechas; C (el final) a medias:
    vídeos y epílogo sí, la vuelta a la partida sin ver; D (partida real) pendiente del usuario.
  - Memoria −42 %, y aviso de la sesión cerrada de golpe.
- **Montar en una sesión nueva:**
  - emsdk 6.0.13 (`docs/ENTORNO.md`), `tools/fetch_sources.sh`, `tools/build_web.sh`;
  - pruebas: `browser_smoke` 68/68, `bridge_smoke` 56/56, `run_index_writer_test.sh`;
  - con el disco hace falta que el usuario vuelva a dar su `.rvz`;
  - ruta: `node tools/story_route.mjs --disc <rvz> --route tools/routes/historia.txt --out <dir>`;
  - misiones: `tools/routes/misiones.txt` con `tools/galaxy_tour.mjs`.
- **Versión 1.0.0-rc.2 publicada (2026-11-18)**: la misma página que la rc.1 con lo comprobado en el bloque 24
  (README, hoja de ruta y `docs/progreso.json` al día; hito 7 sigue al 62 %).
- **Estado (2026-11-18), bloque 24:** las 105 misiones jugadas a ciegas 2 min, 105/105 sin roturas; el final
  entero con gráficos llega a los créditos sin roturas. Lo que falta solo lo puede comprobar una partida real.
- **Versión 1.0.0-rc.3 (2026-12-11), bloque 25:** el arreglo del puntero de los menús; el final comprobado a toda
  velocidad hasta el guardado y el título (parte C hecha, hito 7 al 75 %); los hosts de diagnóstico decodifican los
  vídeos.
- **Después de la rc.3 (2026-12-11), bloques 26 y 27, en la rama sin publicar:** fin de dibujo adelantado; la
  página en seis idiomas, con más movimiento y con aviso de errores en tiempo real; `docs/HERRAMIENTAS_WII.md`.
  Pruebas: `browser_smoke` 79/79, `bridge_smoke`, `i18n_check`, `audio_worklet_check` y `run_os_tests.sh`, todas.
  Bloque 28: los tirones del sonido (el AI espera al bloque tarde; colchón adaptable en la página) y de la imagen.
  Bloque 29: optimización medida por hilo (`tools/perf/thread_cpu.mjs`); parches de Aurora 0028 (estado de dibujo
  una vez por pase) y 0029 (cada array, una subida por fotograma); SIMD probado y descartado; el renderizador solo,
  con una captura del flujo GX reproducida en bucle (`tools/perf/gx_bench.mjs`).
- **Siguiente:**
  1. La partida real del usuario (`docs/PRUEBA_DE_PARTIDA.md`). Al acabar los créditos el juego debe mostrar avisos
     (piden A), guardar y volver al título; si se queda en negro, el PC no mantuvo los 60 fps en los créditos (bloque
     25). Si confirma el principio a fin, la versión pasa a 1.0.0.
  2. El rendimiento en PC: primero que los créditos no dependan de mantener los 60 fps (que el juego no espere a
     cada fotograma dibujado); luego `writeBuffer` y las copias del EFB (bloque 13).
- **Ojo:**
  - Las tareas de fondo se cortan a los 30 min si no se les da `timeout` (2 h como mucho).
  - No uses `pkill -f` con un patrón que case con tu propia orden.
  - Pedir una misión que no existe lee fuera de la tabla de misiones y, en Chromium, mata la pestaña (bloque 21):
    usa `tools/routes/misiones.txt`.
- **Bloqueados:** PAL y japonesa (Nebula solo prepara RMGE01); mando real.

## Bloques de trabajo

(se añaden abajo, el más reciente al final)

### Bloque 1: gira automática y mandos (2026-11-03)

**Gira automática de escenarios.** `tools/galaxy_tour.mjs` arranca el motor con el disco del usuario en Chromium,
recorre una lista de escenarios con `?tour=` y anota por parada: tiempo de carga, paradas del juego y si se recuperan,
errores y advertencias del renderizador, si siguió dibujando y una captura (solo en la carpeta de salida local: son
imágenes del juego). Se para en el primer cuelgue (una parada que no se recupera en `--hang` segundos) y dice en qué
escenario fue. No dice que un escenario sea jugable: eso hay que comprobarlo jugando.

- Primer intento: ninguna parada registrada en 12 minutos. La herramienta no guardaba el registro mientras corría; se
  añadió `log_tail.txt` en cada lectura.
- Fallo encontrado en la propia herramienta: el registro acaba en salto de línea, así que el último elemento de
  `split('\n')` está vacío y la primera línea nueva de la lectura siguiente ocupaba su sitio; se perdía una línea por
  lectura (por ejemplo, un aviso de bloqueo). Corregido (`seen = lines.length - 1`).
- En el contenedor, sin GPU real, el juego dibuja unos 4 fotogramas por segundo (205 ms por fotograma esperando a la
  GPU por software): cada parada tarda varios minutos.

**Mandos físicos (Gamepad API).** `web/shell/controls.js`: la distribución estándar del navegador (Xbox, PlayStation y
la mayoría de los Bluetooth), leída en cada fotograma mientras el motor corre. Palanca izquierda = Nunchuk; A/✕ = A;
B/○ = B; X, Y y RB = agitar; LT = Z; LB = C; cruceta; Start = +; Select = −; Guía = HOME; clic de las palancas = 1 y 2;
palanca derecha = puntero. Zona muerta 0,18. Prueba nueva en `browser_smoke.mjs` con un mando simulado
(`navigator.getGamepads`): A y LT, la palanca, el puntero y soltarlo todo. **Ejecutada: 44 PASS, 0 FAIL** en
`browser_smoke.mjs` (A+LT = 10240, palanca 63/63, puntero de 5000 a -3000, al soltar 0/0/0). Falta un mando real.

**Dato de la NAND corregido** en `docs/MOTOR_WEB.md` (ver arriba): el hilo duerme en `pthread_cond_wait`
(`web/host/console_services.c`, `nand_main`), no espera activamente.

**Versiones PAL (RMGP01) y japonesa (RMGJ01): bloqueado.** El host ya reconoce las tres (`headless_host.c`, también
las carpetas de idioma de cada una), pero el módulo de juego se compila solo para RMGE01: el propio Nebula lo fija
(`third_party/nebula/native/CMakeLists.txt`, `NEBULA_GAME_VERSION` con RMGE01 como único valor) y la página rechaza
los demás discos para no arrancar código de una región con los datos de otra. Petari tiene ramas por región
(`VERSION`), pero compilarlas sin un disco PAL o japonés con el que probarlas sería código sin comprobar. Queda a la
espera de que Nebula prepare esas regiones o de tener un disco de esas versiones para probar.

### Bloque 2: primera tanda de la gira (2026-11-03)

| Escenario | Carga | Resultado |
|---|---|---|
| BattleShipGalaxy | 5,6 s | cargó y dibujó 900 fotogramas de escena; una parada de 5 s que se recuperó |
| BeltConveyerExGalaxy | 4,1 s | cargó y dibujó |
| BreakDownPlanetGalaxy | 2,7 s | cargó y dibujó |
| CannonFleetGalaxy | 7,6 s | cargó y dibujó |
| CocoonExGalaxy | 4,2 s | **el motor murió** tras unos minutos dibujando: `RuntimeError: table index is out of bounds` |

«Cargó y dibujó» no es «jugable»: nadie ha jugado esos escenarios. Ningún aviso de Aurora en las cuatro primeras.

**El error del motor no traía su pila.** `boot_worker.post.js` mandaba a la página solo el mensaje
(`Error en el motor: …`), así que ni la gira ni el registro que copia un usuario decían dónde fue. Ahora manda también
`error.stack` y la página lo escribe en el registro (`[página] Error en el motor: …; pila:`), como ya hacía con los
abortos. La gira guarda además el registro entero (`log_end.txt`) cuando la página acaba en error.

### Bloque 3: el fallo de CocoonExGalaxy (2026-11-03, en curso)

- **Se reproduce:** con la misma secuencia de cinco escenarios, el motor muere otra vez a los 115 s de CocoonExGalaxy
  (la primera vez, a los 110 s). CocoonExGalaxy sola, 3000 fotogramas de escena (12 min): sin fallo. Depende de lo
  que vino antes.
- **Dónde (pila nueva, `tools/wasm_symbols.py`):** `svc_game_stage` (el host) ← `GameScene::draw()` ←
  `nebula_game_main` ← `boot_thread` ← `fiber_entry`. Desensamblado en el desplazamiento del fallo (`0x625723`):
  el `call_indirect` de un `std::visit` dentro de la exportación de pipelines (parche 0026,
  `web_pipeline_cache_export`, que el host llama al cambiar de escenario y cada 600 escenas). Lee el índice del
  `std::variant` (byte en +2776 de cada elemento de 2784 bytes, un `KnownPipeline`) y toma el puntero de función de
  una tabla de 2 entradas: el índice no es 0 ni 1, así que un elemento está **corrupto**. El 255 (sin valor) habría
  dado `bad_variant_access`, no este error.
- **Descartado:** carrera en el mapa de Aurora (`g_knownPipelines`): todos los accesos van con `g_pipelineMutex`.
  Desbordamiento de la pila: el hilo de arranque tiene 256 KB de pila C (`os_native.c`, `kBootStackSize` 512 KB,
  la mitad para Asyncify), y la ordenación no mantiene pivotes entre niveles.
- **Siguiente medida:** compilación de diagnóstico local (no se sube; `build/site_diag`) que comprueba el índice de
  cada entrada en el mapa, en la copia y tras ordenar, y escribe `[diag]` con sus bytes. Dirá si la corrupción ya
  está en el mapa de Aurora (memoria pisada por otro) o aparece en la exportación.
- **Resultado del diagnóstico:** ningún `[diag]` en el mapa, la copia ni la ordenación, y el mismo fallo en el mismo
  sitio. Los elementos eran válidos: lo corrupto era otra cosa.
- **Causa:** `web/platform/operator_new_wasm.cpp` manda el `new` del hilo del juego al montón del juego (JKRHeap), y su
  regla dice que el host no puede asignar con `new` en las llamadas que el juego le hace en ese hilo. La exportación de
  pipelines (parche 0026, que llama `svc_game_stage` en el hilo del juego) la rompía: sus `std::vector` tomaban memoria
  del juego, y **JKRHeap devuelve nulo cuando su montón actual no tiene sitio**: el vector escribía entonces en la
  dirección 0, encima de los datos estáticos del binario (punteros de función y tablas virtuales incluidos). Con
  cientos de pipelines, cientos de KB. Por eso depende de la historia (cuántos pipelines y qué montón está activo) y el
  fallo es «table index is out of bounds».
- **Arreglo:** un ámbito de asignaciones del host, `nebula_web_host_allocations(1/0)` en `operator_new_wasm.cpp`:
  mientras está abierto, el `new` del hilo del juego va a `malloc`. `smg_bridge_pipeline_cache_export`
  (`web/host/aurora_bridge.cpp`) lo abre alrededor de la exportación (declarado `weak`: `gx_replay` no tiene juego).
  Revisadas las demás funciones del puente que llama el hilo del juego: ninguna asigna.
- **Prueba nueva:** `bridge_smoke.mjs`, `?hostnew=1` (`web/bridge/bridge_main.c`): la exportación desde el hilo del
  juego debe devolver memoria del host (ni nula ni dentro de la arena). **Sin el arreglo falla**: «12 bytes at 0, at
  address 0». Con él: «12 bytes at 0x4de7b50, the host's memory».
- **Comprobado en el juego:** la misma secuencia de cinco escenarios con el arreglo: las cinco paradas completas,
  CocoonExGalaxy 166 s (antes moría a los 110–115 s), la gira terminada. La exportación sigue funcionando (300
  pipelines guardados). Publicado en gh-pages (`5e5d471`).
- **Posible relación con el cuelgue del libro:** el fallo escribía sobre datos estáticos del motor a cada cambio de
  escenario y cada 600 escenas, así que pudo también colgar el juego en cualquier sitio. Sin comprobar: hay que
  repetir el prólogo en el PC del usuario con esta versión.

### Bloque 4: detector de escrituras por puntero nulo (2026-11-03)

- **Por qué:** el fallo de CocoonExGalaxy era una escritura en la dirección 0, que WebAssembly no detiene (en una
  consola o un PC habría parado en el acto). Cualquier otra del mismo tipo puede romper el motor más tarde y en otro
  sitio, o colgarlo, como quizá el libro del prólogo.
- **Qué:** por debajo de 1024 la memoria de wasm no contiene nada (los datos de Emscripten empiezan ahí, `GLOBAL_BASE`;
  la arena del juego está en 512 MB). El informe del host (cada 10 s y al parar el juego) la revisa y, si ha cambiado,
  escribe `[host] memory error: N bytes below address 1024 have been written, the first at X (bytes…)`. La gira lo
  anota como problema de la parada.
- **Fallo encontrado de paso:** cuando el juego paraba (`svc_fatal`), su informe final iba por el registro de vigía y
  la página podía ver la salida del motor antes que él: se perdía justo el informe que importa. Ahora va por `stderr`,
  en orden (el hilo del juego es el que está ahí: no está colgado).
- **Pruebas:** `browser_smoke.mjs`: `?hangtest=nullwrite` (el host escribe 32 bytes en la dirección 64) debe dar la
  alarma con esos bytes; un arranque normal no debe darla. 48 PASS, 0 FAIL (con `SMG_SITE`, una copia del sitio,
  porque la gira usaba `build/site`).

### Bloque 5: tanda 01 de la gira (2026-11-03)

Los tres que faltaban de la tanda 00 y los ocho de la 01, con el arreglo del bloque 3 (sin la alarma del bloque 4, que
se compiló a mitad). Once de once cargaron y dibujaron 900 fotogramas de escena; ningún aviso de Aurora.

| Escenario | Carga | Paradas del juego |
|---|---|---|
| CosmosGardenGalaxy | 14 s* | 1, recuperada |
| CubeBubbleExLv1Galaxy | 7,8 s* | 0 |
| CubeBubbleExLv2Galaxy | 5,6 s | 0 |
| DarkRoomGalaxy | 6,2 s | 0 |
| FactoryGalaxy | 15,5 s* | 1, recuperada |
| FishTunnelGalaxy | 5,2 s | 0 |
| FlipPanelExGalaxy | 2,8 s | 0 |
| FloaterOtaKingGalaxy | 4,7 s | 0 |
| HeavenlyBeachGalaxy | 10 s | 0 |
| HellProminenceGalaxy | 10 s | 0 |
| HoneyBeeExGalaxy | 3,1 s | 0 |

\* Coincidieron con compilaciones en el contenedor (4 núcleos): su carga no es representativa.

Llevamos 16 escenarios de la gira, más los 4 comprobados antes: 20 de 44 (corregido: aquí ponía 24). Ninguno jugado.

### Bloque 6: tanda 02 de la gira, con la alarma de puntero nulo (2026-11-03)

Ocho de ocho cargaron y dibujaron 900 fotogramas de escena, sin avisos de Aurora. Primera tanda con el motor del
bloque 4: en 161 informes del host, **ninguna alarma de memoria** (nada escribió por debajo de la dirección 1024).

| Escenario | Carga | Paradas del juego |
|---|---|---|
| HoneyBeeKingdomGalaxy | 9,4 s | 1, recuperada |
| IceVolcanoGalaxy | 9,2 s | 0 |
| KoopaBattleVs1Galaxy | 6,8 s | 0 |
| KoopaBattleVs2Galaxy | 7,6 s | 0 |
| KoopaBattleVs3Galaxy | 10,8 s | 0 |
| KoopaJrShipLv1Galaxy | 8,1 s | 0 |
| OceanFloaterLandGalaxy | 7,9 s | 0 |
| OceanPhantomCaveGalaxy | 11,6 s | 0 |

Llevamos 28 de 44 (24 de la gira y 4 de antes; corregido: aquí ponía 32). Ninguno jugado. Las tandas 03 y 04 van encadenadas
(`$S/tour/out_03`, `out_04`).

### Bloque 7: tanda 03 de la gira (2026-11-03)

Ocho de ocho cargaron y dibujaron, sin avisos de Aurora ni alarmas de memoria (150 informes).

| Escenario | Carga | Paradas del juego |
|---|---|---|
| OceanRingGalaxy | 6,5 s | 1, recuperada |
| PeachCastleFinalGalaxy | 4,9 s | 0 |
| PhantomGalaxy | 10,2 s | 0 |
| ReverseKingdomGalaxy | 9,6 s | 0 |
| SandClockGalaxy | 8 s | 0 |
| SkullSharkGalaxy | 5,3 s | 0 |
| SnowCapsuleGalaxy | 3,4 s | 0 |
| StarDustGalaxy | 6,7 s | 0 |

Llevamos 36 de 44 (32 de la gira y 4 de antes). Ninguno jugado. Falta la tanda 04, en curso.

**Tanda 04, SurfingLv1Galaxy:** cargó (4 s) y dibujó, con el aviso del parche 0022: `a stage reads texcoord 1, but no
texgen makes it (texgen source 21, type 1)`. Es el caso ya tratado (una etapa TEV que lee una coordenada que el juego no
genera, indefinido en la consola; aquí coordenadas 0, en lugar de parar). Se avisa al crear el pipeline, como mucho 8
veces por sesión. Puede ser una diferencia visual pequeña en algún efecto de ese nivel: **pendiente de mirar jugando**.

### Bloque 8: tanda 04 y fin de la gira (2026-11-03)

| Escenario | Carga | Paradas del juego |
|---|---|---|
| SurfingLv1Galaxy | 4 s | 0 (aviso del parche 0022, arriba) |
| SurfingLv2Galaxy | 4,4 s | 0 |
| TamakoroExLv1Galaxy | 3,1 s | 0 |
| TamakoroExLv2Galaxy | 4,1 s | 0 |
| TearDropGalaxy | 4 s | 0 |
| TeresaMario2DGalaxy | 4 s | 0 |
| TransformationExGalaxy | 5,1 s | 1, recuperada |
| TriLegLv1Galaxy | 6,6 s | 0 |

Sin alarmas de memoria (127 informes).

**Resultado de la gira (comprobado contra la lista de 44):** los 40 escenarios de la gira terminaron «cargó y dibujó»
(CocoonExGalaxy, tras el arreglo del bloque 3) y los otros 4 se comprobaron antes: **44 de 44 cargan y dibujan**.
Encontrado y arreglado por el camino: el fallo de memoria de la exportación de pipelines. Queda un aviso conocido
(SurfingLv1). **Ninguno se ha jugado**: el hito «jugable de principio a fin» sigue abierto.

### Bloque 9: en modo diagnóstico el juego no recibía los controles (2026-11-04)

- **Encontrado** al preparar el libro del prólogo en modo diagnóstico (el juego a toda velocidad): el informe decía
  `Wii Remote reports 0` aunque se pulsaba A; el juego seguía en el menú.
- **Causa:** en el navegador cada hilo corre en un worker del conjunto de Emscripten (`PTHREAD_POOL_SIZE`). Uno creado
  más allá necesita un worker nuevo, que solo arranca cuando el hilo que lo crea vuelve al bucle de eventos: el hilo
  del juego no vuelve nunca, así que ese hilo se crea **y no corre nunca, sin error**. La compilación sin renderizador
  tenía 4 workers y el host crea 5 hilos (su reloj, el reloj del SO de Nebula, la NAND, el audio y el mando): el del
  mando, el último (se crea cuando el juego arranca WPAD), no arrancaba. Con gráficos hay 8 para 6: por eso allí iba.
- **Arreglo:** `web/cmake/SmgGame.cmake`, conjunto de 6. Y una comprobación al arrancar (`check_thread_pool`,
  `headless_host.c`): cuenta los workers libres frente a los hilos que el host va a crear y, si no llegan, para con un
  error claro (`the thread pool has N workers and the host needs M`) en lugar de dejar un hilo muerto.
- **Comprobado:** con 4, la comprobación para el motor con ese error; con 6, arranca (`6 workers for the host's 5
  threads`), y con el disco el mando llega (`Wii Remote reports` ~100 por segundo). `browser_smoke.mjs` comprueba la
  línea en los dos modos.
- **Pruebas:** `browser_smoke.mjs` 50 PASS, 0 FAIL; `bridge_smoke.mjs` 56 PASS, 0 FAIL.
- **Libro del prólogo en modo diagnóstico** (ya con mando): partida nueva y 8 minutos pulsando A cada 2,5 s, el juego
  a toda velocidad: sin paradas, sin cuelgue y sin alarmas de memoria. **No se puede confirmar qué página se veía**: sin
  renderizador no hay pantalla, y en ese modo no se decodifican los vídeos, así que el flujo puede no ser igual al del
  PC del usuario. No reproducido; sigue pendiente de su prueba con la versión publicada.

### Bloque 10: cargas medidas, y un cuelgue a toda velocidad (2026-11-04)

**Cargas.** De los registros de la gira con gráficos (40 cargas): media 6,8 s, de los que el disco son 680 ms (10 %) y
los pipelines creados durante la carga, 0. La misma gira en modo diagnóstico (`--mode diagnostic`: el juego a toda
velocidad, sin renderizador): **media 1,27 s** (disco 159 ms), la más lenta OceanPhantomCaveGalaxy, 2,3 s. El trabajo
del propio juego al cargar (objetos, archivos, disco) es rápido; el resto, con gráficos, es esperar al renderizador, que
aquí es una GPU por software que comparte los 4 núcleos con el juego. Con una GPU real hay que medirlo en el PC o el
móvil (`[host] load …` en el registro). Precargar modelos y texturas no ataca lo que se ve aquí.

**Un cuelgue en StarDustGalaxy, en modo diagnóstico.** La parada 32 de 40, nada más cargar: ningún GX en 125 s, el
juego **fuera de cualquier servicio del host**, los hilos **sin cambiar** y la sonda sin ejecutarse: el hilo del juego
da vueltas en su propio código sin ceder. Es la misma firma que el cuelgue del libro en el PC del usuario, y en modo
gráfico (4 fotogramas por segundo) no ha salido nunca. StarDustGalaxy sola: sin cuelgue; la misma secuencia de 32 otra
vez: sin cuelgue. **No es determinista**: una vez en unas 70 cargas a toda velocidad.

- Herramientas: `galaxy_tour.mjs --mode diagnostic` y `--debug-port` (para el perfilador del navegador durante un
  cuelgue); el motor de diagnóstico emite ahora su mapa de símbolos (`smg_headless_web.js.symbols`, no se publica).
- En curso: repetir la gira de diagnóstico hasta cazarlo y perfilar el hilo atascado en ese momento.
- **Cazador:** 8 giras más de diagnóstico de los 40 escenarios (320 cargas a toda velocidad, con `--debug-port` y el
  perfilador listo): **ningún cuelgue**. Es raro (una vez en unas 350 cargas); no se puede contar con reproducirlo.
- **Para que el próximo diga dónde:** el aviso de bloqueo lleva ahora **las últimas llamadas del juego al host**
  (`the game's last calls to the host: …`): las 8 más recientes distintas, con cuántas veces y hace cuánto (el objeto
  que creaba, en Shift-JIS escapado, el escenario, los fotogramas de escena, la GX, la mezcla de audio…). Un bucle del
  juego no llama al host, así que lo último que hizo dice dónde estaba. Visto en un aviso real (BattleShipGalaxy, la
  espera al renderizador al cargar): objetos creados → escenas → GX → audio → cola del renderizador. Prueba nueva en
  `browser_smoke.mjs` (51 PASS, 0 FAIL). El hilo atascado del cuelgue de StarDust era `boot_thread`, el principal del
  juego (índice de tabla 13911, `$S/tools/table_index.py`).
- **Cazador, segunda vuelta** (con el rastro; un reinicio del contenedor por medio): 10 giras más de los 40 escenarios
  a toda velocidad, sin cuelgues. En total, unas 720 cargas en modo diagnóstico y **un solo cuelgue** (StarDustGalaxy).
  Queda vigilado: si vuelve, aquí o en el PC del usuario, el aviso dirá lo último que hizo el juego.

### Bloque 11: jugando a ciegas, el cuelgue sale mucho más (2026-11-04)

`galaxy_tour.mjs --play <semilla>` (palanca y botones al azar cada 0,7 s; comprobado que llegan: las palabras de
control cambian, 1024 = B, 2048 = A, palanca 71/71…). Los 44 escenarios en modo diagnóstico, 30 s de juego cada uno,
semilla 1: **cuelgue en CubeBubbleExLv2Galaxy**, la parada 9. La misma firma que el de StarDust (`boot_thread` en un
bucle propio, sin cambios de hilo, fuera del host), y ya con el rastro:

- los últimos objetos creados, 8,6 s antes (Shift-JIS descodificado): 壊れる籠 (jaula rompible), 壊れる籠壊れモデル (su
  modelo roto), 中継惑星Ｄ y Ａ (planetas de enlace), スターピースディレクターピース (el director de trozos de estrella),
  影描画[ボリューム球] (sombra de una esfera);
- después, 192 fotogramas de escena normales; el último 5,2 s antes del aviso: el bucle empezó dentro de un fotograma,
  unos 3,4 s después de crear esos objetos. No señala a ninguno: es la pista de dónde estaba.

Jugando sale una vez en 9 escenarios, frente a una en ~720 cargas sin jugar: se puede cazar. En curso:
`$S/catch3/run.sh 5` (semillas 1 a 5, con el perfilador al detectar 20 s sin GX).

### Bloque 12: la causa del cuelgue a toda velocidad (2026-11-04)

**Cazado con el perfilador** (jugando a ciegas, `$S/catch3`, tres veces: BreakDownPlanet, KoopaBattleVs2…). El hilo
del juego pasa el 100 % en `nebula_game_main` (el bucle principal, con mucho código del juego en línea), sin llamar a
nada. En su desensamblado, de los 11 bucles sin llamadas, uno no tiene fin si su paso es 0:
`x = G; while (x < 2 * campo) x += G`, con `G` una global en 962800 que vale 670000 al arrancar y luego
`OSGetTick() - anterior`. En el código: **`MainLoopFramework::calcCombinationRatio`** suma `JUTVideo::getVideoInterval()`
hasta pasar dos fotogramas, y **`JUTVideo::preRetraceProc`** guarda ese intervalo en cada retrazado
(`sVideoInterval = tick - sVideoLastTick`).

**Causa:** en la consola dos retrazados están a 16,7 ms; Nebula entrega los que llegaron mientras el juego estaba
ocupado uno tras otro, y en el navegador el reloj monótono (`performance.now()`) tiene microsegundos de resolución: los
dos leen el mismo instante, el intervalo es 0 y el bucle no acaba. Por eso solo a toda velocidad y dependiendo del
momento; y es la firma del cuelgue del libro en el PC del usuario (sin comprobar que sea el mismo).

**Arreglo, en la plataforma (sin tocar el juego):** `web/platform/monotonic_clock_wasm.c`, con
`--wrap=clock_gettime` (`web/cmake/SmgGame.cmake`): el reloj monótono no repite valor; una lectura que no pasa la
anterior devuelve la anterior más 20 ns (algo más de un tick de la consola, 16,5 ns). Como la base de tiempos de la
consola, que nunca se repite.

**Pruebas:** `web/tests/monotonic_clock_test.c` en `run_os_tests.sh`, un millón de lecturas seguidas de `OSGetTick`:
sin el arreglo **396.780 iguales a la anterior**; con él, 0 (PASS). Todas las pruebas del SO pasan; `browser_smoke`
51 PASS, `bridge_smoke` 56 PASS.

**Prueba en el juego** (`$S/catch4/run.sh 4`: giras de diagnóstico de los 44 escenarios jugando a ciegas, 1800
fotogramas de escena cada parada, con el perfilador a la espera). Antes del arreglo, **3 cuelgues en 6 giras** (bloque
11 con la semilla 1; `$S/catch3/first` con la semilla 1; `$S/catch3` con las semillas 1 a 4, cuelgue en la 4). Con el
arreglo, semillas 1 a 4: **0 cuelgues en 4 giras, 176 de 176 paradas cargan y dibujan, ninguna con problemas**. Es una
prueba fuerte pero no definitiva: con la frecuencia de antes, 4 giras limpias saldrían por azar un 6 % de las veces.
Con las semillas 5 a 8 (`$S/catch5`): **otras 4 giras completas, 176 de 176 paradas limpias**. En total, con el
arreglo, **8 giras, 352 de 352 paradas, 0 cuelgues** (antes, 3 en 6; con aquella frecuencia, 8 limpias saldrían por
azar un 0,4 % de las veces).

De dónde salen los retrazados seguidos: la interrupción pendiente ya es un solo bit, como en la consola
(`os_native.c`, `sPending`); es el reloj del host (`clock_main`, `headless_host.c`), que va por plazos absolutos y, si
se despierta tarde, recupera de golpe los retrazados atrasados. Si el juego atiende uno entre dos de ellos, el
intervalo es casi 0. Con el arreglo vale 20 ns y `calcCombinationRatio` da ese fotograma ~1 millón de vueltas (~1 ms);
`mCombinationRatio` no se lee en ninguna otra parte del código del juego, así que no se toca el reloj del host.

Publicado en gh-pages (`f977c04`: `smg_web.wasm`, `smg_headless_web.wasm`, `bridge/gx_bridge.wasm`).

### Bloque 13: el hilo de render, perfilado en el jardín del castillo; la presentación sin copias (2026-11-04)

**Perfil** (`$S/perf1`: el jardín del castillo con gráficos, 20 s con el perfilador del navegador; nombres con
`smg_web.js.symbols` del mismo binario). El trabajo del hilo de render (sin las esperas): procesar el flujo GX 59 %
(`draw_prim_as_written`, `process`, `push`…), terminar el fotograma 16 % (`writeBuffer` 13 %) y **presentar 12 %**: cada
fotograma se copiaba en JS (`slice` de unos 1,2 MB) y el `BroadcastChannel` lo clonaba otra vez.

- De paso: el perfilador dio al hilo de la NAND un 100 % «propio» en `nand_main`. **No gira**: llama a
  `pthread_cond_timedwait` (desensamblado) y el sistema da a cada worker como mucho un 17 % de CPU (`top -H`); es un
  artefacto del perfilador con un hilo bloqueado desde antes de empezar. La corrección del principio sigue en pie.

**Cambio:** los fotogramas van por la memoria compartida (`smg_bridge_present_memory`, `web/host/aurora_bridge.h`): tres
huecos con un número de secuencia (impar mientras se escribe). El hilo de render desentrelaza las filas directamente en
uno y publica solo cuál (`{type: 'frame', slot, sequence}`). La página (`present.js`, `attachMemory`) copia una vez a un
`ImageData` que reutiliza y descarta el fotograma si la secuencia cambió. Solo se usa cuando la página marca los huecos
como leídos: una página antigua (en caché) con un motor nuevo sigue por el camino de antes, y también las páginas del
puente (`gx_bridge.html`, `gx_replay.html`), que no reciben la memoria. Un `SharedArrayBuffer` no se puede mandar por
`BroadcastChannel` (comprobado en este Chromium: el mensaje no llega), por eso la memoria la da el host del motor.

**Comprobado:**
- `browser_smoke.mjs` 54 PASS: 3 nuevas (el motor da los huecos y la página los marca; un fotograma anunciado por su
  hueco se pinta con sus píxeles; uno reescrito se descarta). `bridge_smoke.mjs` 56 PASS (el camino de antes).
- Con el disco, el jardín del castillo, 3000 fotogramas, el mismo escenario (`$S/perf2`): todos los fotogramas por la
  memoria compartida (`350 shown on the page (350 through shared memory)`). Por fotograma, **terminar pasó de 15,2 ms a
  9,8 ms**; procesar el flujo no cambia (17,6 → 16,4 ms, ruido). La parada entera tardó 750 s en vez de 940 s
  (4,1 frente a 3,3 fps en este contenedor, con la GPU por software). La imagen es la misma.
- **Sin medir en el teléfono**: allí terminar costaba unos 8 ms.

**Comprobado en los 44 escenarios** (gira con gráficos con lo publicado, `$S/gfx44`, 300 fotogramas por parada; la
gira cuenta ahora los fotogramas que la página pinta): **44 de 44 cargan, dibujan y se ven en la página** (de 309 a
~330 fotogramas pintados cada una, todos por la memoria compartida); carga media 7,9 s (GPU por software, con la gira
larga de diagnóstico a la vez). Solo un aviso, el ya conocido de SurfingLv1 (coordenada de textura sin texgen, parche
0022). Las capturas revisadas se ven bien, sin fotogramas mezclados.

**Jugando a ciegas más tiempo** (`$S/long1`, semilla 9, modo diagnóstico, 5400 fotogramas por parada, unos 90 s de
juego, con lo publicado): **44 de 44 sin cuelgues ni errores** (37 en la primera tanda; terminó en la parada 38 porque
la gira daba al motor una hora fija, 216 000 retrazados, salida 0; ahora la duración sale de las paradas y sus
fotogramas; las 7 restantes en `out_9b`).

**Lo que queda, medido** (`$S/perf2`, con el cambio; trabajo del hilo de render = 100 %):
- procesar el flujo 67 %: `draw_prim` 42 % (unas 39 000 primitivas por fotograma, cada una con su paso por
  `draw_prim_as_written`: 14 % propio, `push_gx_draw` 12 %, del que `hash_texture_source` 2,5 %, índices 12 %), las
  copias del EFB 11 % (al partir el pase se codifican sus dibujos: llamadas a WebGPU, `setBindGroup` 2 %,
  `setIndexBuffer` y `setBlendConstant` 1 % cada una) y el bucle de comandos 10 %;
- `writeBuffer` 15 %: cinco escrituras por fotograma, unos 6 MB (almacenamiento 2,5 MB: las matrices de vértices del
  juego, que se suben otra vez en cada fotograma; uniformes 1,7 MB, unos 2 KB por dibujo). Guardarlas entre fotogramas
  pide un búfer persistente en Aurora con su invalidación (`aurora_guest_written`): ganancia estimada ~6 %, cambio
  grande; pendiente.

**Probado y descartado: hashear cada textura del juego una vez por fotograma.** Las texturas que vienen de los
registros del juego no tienen identidad y Aurora hashea su contenido en cada enlace (`sync_guest_textures`, a
propósito: así ve si el juego la reescribe). Un parche (0027, retirado) guardaba el resultado dentro del fotograma,
olvidándolo si el juego vaciaba su caché sobre esa memoria. Medido en el jardín (`$S/perf4`, con contadores): ahorró
el 24 % de los bytes hasheados (131 MB frente a 413 MB), pero en el perfil el hash pasó del 2,5 % al 1,9 % del hilo
de render y la búsqueda costó otro ~0,5 %: **ganancia neta ~0**, dentro del ruido (procesar 16,4 → 15,7 ms). La
mayoría de las texturas se enlaza una sola vez por fotograma; lo que ahorraría sería guardarlas entre fotogramas, y
eso depende de que el juego vacíe siempre su caché antes de que la GPU lea (sin comprobar para las lecturas del
disco). No se hace.

**El hilo del juego gastaba ~13 % en leer el reloj para el rastro de diagnóstico** (bloque 10, mío). Perfil del jardín
(`$S/perf4`): de las 187 muestras de `svc_gpu_coherent`, 163 eran `clock_gettime` (llamada a JS) y 6 su trabajo; el
juego lo llama miles de veces por fotograma (cada vaciado de caché de `J3DModel::viewCalc` y del audio), y
`SERVICE_ENTER` leía el reloj dos veces. Ahora el rastro y «dentro del servicio desde» usan los retrazados contados
(`retrace_ms`, una lectura atómica, pasos de 16,7 ms) y una llamada repetida sin detalle se cuenta en su sitio.
**Medido** (`$S/perf5`, mismos 20 s del jardín): trabajo del hilo del juego **1729 → 1385 muestras (−20 %)**,
`svc_gpu_coherent` 10,8 % → 1,3 %, el reloj 16,9 % → 6,6 % (lo que queda son lecturas del propio juego, `OSGetTick`, y
dos por subtrama en el mezclador de Nebula, que no se toca). `browser_smoke` 54 PASS (con el aviso de bloqueo y su
rastro). Comprobado de paso en el desensamblado que `OSGetTick` pasa por `__wrap_clock_gettime` (el reloj del
bloque 12): el perfilador pierde ese marco al ponerlo en línea.

**La mezcla de audio en el hilo del juego** (11,7 % de su trabajo en el jardín, `svc_audio_dsp`): en la consola el DSP
mezcla en paralelo con la CPU; aquí la mezcla bloquea el único hilo de wasm de todas las fibras del juego. El contrato
de Nebula lo fija (`nebula_game_api.h`, `audio_dsp`: «run at once on the simulation thread; returns 1 when the words
completed a subframe»): sacarla a otro hilo pide cambiar la interfaz de Nebula, que se mantiene intacta. No se hace.

**Por qué el teléfono suma y no solapa** (27 fps: 20 ms procesar + 8 terminar + 8 esperando al juego): al final de cada
fotograma el juego espera a que la GPU acabe ese fotograma (`MainLoopFramework::endFrame` → `waitDrawDoneAndSetAlarm`
→ `GXDrawDone`), como en la consola; durante la lógica del fotograma siguiente no sale GX y el hilo de render espera.
Solaparlos pediría contestar el fin de dibujo antes de tiempo, y el juego reescribiría vértices, matrices y listas
mientras Aurora aún los lee: no se hace. Cada ms que se quita al hilo de render es un ms menos por fotograma.

### Bloque 14: prueba del usuario (2026-11-04)

- **Libro del prólogo:** el usuario lo probó con la versión publicada (gh-pages con el reloj del bloque 12) y pasó
  entero, en su primer intento. Antes se colgaba en la segunda página en su PC. Es un solo intento: encaja con que la
  causa fuera el reloj, pero no lo demuestra; si vuelve a salir, el aviso de bloqueo y «Copiar el registro» dicen dónde.
- **Fps en el teléfono:** sin medir. El usuario no tiene el teléfono a mano y calcula unos 30–40 fps, pero es una
  estimación, no una medida: la última medida sigue siendo ~27 fps (antes de la presentación por memoria compartida).

### Bloque 15: contador de fps (2026-11-04)

- **Pedido por el usuario:** un indicador de fps más bonito. La página no tenía contador propio (solo la línea de
  fotogramas recibidos bajo la pantalla).
- **Hecho:** `web/shell/fps.js` y su placa en `index.html`. Mide los fotogramas que la página pinta de verdad
  (`presenter.frames`, contados en `present.js` en cada fotograma puesto en el lienzo) sobre el último segundo, cada
  250 ms; con 0 fotogramas da 0, nada estimado. Colores: verde 50 o más, ámbar desde 28, rojo por debajo; gráfica de
  48 puntos (24 s) con marcas en 30 y 60. Sobre la esquina del lienzo, sin recibir toques (`pointer-events: none`),
  también en pantalla completa; más pequeña en móviles. Botón «📈 FPS» para ocultarla (se recuerda con
  `localStorage`, con `try` por si no hay almacenamiento).
- **Pruebas (`browser_smoke.mjs`):** con ~30 fotogramas por segundo enviados durante 1,6 s, la placa se ve y su número
  queda a 8 o menos del ritmo enviado; su color corresponde al número; el botón la oculta y la vuelve a mostrar.
- **Vista previa** con una imagen sintética (degradado, nada del juego) en escritorio y móvil: `$S/fpsprev`.
- **Resultado:** `browser_smoke.mjs` 57 de 57 con la copia al día del sitio (`SMG_SITE=$S/site2`; `build/site` tenía un
  `present.js` anterior a la memoria compartida y falló por eso, no por el contador).

### Bloque 16: medida en el teléfono del usuario (2026-11-04)

Con lo publicado y el contador nuevo, el usuario jugó en su teléfono Android y pasó el registro y una captura (no se
guardan en el repositorio). Del registro, por informe de 10 s (600 retrazados) en `PeachCastleGardenGalaxy`:

| Tramo (10 s) | Fotogramas pintados | fps | Procesar el flujo GX (ms) | Terminar (ms) | Esperando al juego (ms) |
|---|---|---|---|---|---|
| 1 (tras la carga) | 221 | 22,1 | 22,5 | 7,9 | 13,9 |
| 2 | 216 | 21,6 | 22,9 | 7,9 | 14,6 |
| 3 | 281 | 28,1 | 17,7 | 6,2 | 10,9 |
| 4 | 270 | 27,0 | 18,3 | 6,7 | 11,4 |
| 5 | 318 | 31,8 | 16,2 | 6,0 | 8,8 |
| 6 | 306 | 30,6 | 16,6 | 6,0 | 9,5 |
| 7 | 329 | 32,9 | 16,0 | 5,9 | 8,0 |
| 8 | 295 | 29,5 | 15,5 | 9,0 | 8,5 |
| 9 (la escena de la nave) | 246 | 24,6 | 21,9 | 6,9 | 11,1 |

- **Media:** 2482 fotogramas en 90 s, **27,6 fps**; entre 22 y 33 según la escena. La captura (23 fps, en rojo)
  es de la escena de la nave (707 dibujos en el último fotograma frente a ~438 en el jardín).
- **Lectura:** la medida anterior (~27 fps) apenas cambia de media. Terminar el fotograma ya cuesta 6–8 ms (antes ~8),
  pero lo que manda es **procesar el flujo GX: 16–22 ms**, más de la mitad del fotograma. Es el siguiente objetivo.
- **Arreglo de interfaz a raíz de la captura:** en el móvil, los botones «📈 FPS» y «Pantalla completa» se partían en
  dos líneas (57 px de alto en 360 y 412 px de ancho, reproducido aquí). Ahora no se parten; en pantallas de 520 px o
  menos el de pantalla completa muestra solo su icono (el nombre sigue para lectores de pantalla y en `title`).
  Comprobación nueva en `browser_smoke.mjs` (360 px: una línea por botón, sin desbordar); 58 de 58.

### Bloque 17: descargarlo para usarlo en local (2026-11-04)

- **Pedido por el usuario:** poder descargarlo todo y seguir en su ordenador.
- **Hecho:** `web/shell/servir.py` (se copia al sitio con `tools/build_web.sh` y está publicado en gh-pages): sirve la
  carpeta donde está, solo en `127.0.0.1`, con COOP/COEP, y abre el navegador (`--sin-navegador` para no abrirlo).
  `LEEME.md` de gh-pages, que estaba desfasado (hablaba de `game.pak` y de un commit viejo), explica cómo usarlo.
  README: sección «En tu ordenador, sin depender de la página» (zip de gh-pages o clonar la rama de desarrollo).
- **Comprobado:** el zip real de GitHub (`archive/refs/heads/gh-pages.zip`, 12 MB) descargado aquí, descomprimido y
  servido con `servir.py`: la página queda aislada (`crossOriginIsolated`), lista para elegir el juego y con el
  contador de fps. No comprobado aquí: Windows (`py servir.py`) ni macOS.
- **El usuario lo confirmó en su ordenador:** clonó la rama gh-pages, arrancó `servir.py` y la página funciona
  (sistema sin especificar).
- **Para que Claude pruebe en el ordenador del usuario:** hace falta una sesión que corra allí (la app de escritorio
  de Claude o `claude remote-control` en la carpeta clonada) o que el usuario comparta la carpeta en la app de
  escritorio (Ajustes, Claude Code, Remote Control) para que esta sesión pueda pedirla.

### Bloque 18: índices escritos en su sitio (parche 0027) (2026-11-04)

**Por qué:** en el teléfono, procesar el flujo GX es más de la mitad del fotograma (bloque 16). Perfil del jardín con
el binario de entonces (`$S/perf6`, 20 s): construir los índices de cada primitiva era el **12,6 %** del trabajo del
hilo de render (`prepare_idx_buffer` 6,7 %: un `append` por índice con su comprobación de capacidad, en un búfer
aparte; `push_indices` 5,9 %: la copia de ese búfer al del fotograma). El juego manda unas 39 000 primitivas por
fotograma y Aurora las fusiona en unos pocos cientos de dibujos, así que esto se repite decenas de miles de veces.

**Cambio (parche de Aurora 0027):**
- `lib/gx/index_writer.hpp`: `idx_buffer_length` y `write_idx_buffer`, que escriben los índices directamente.
  Los valores y la cuenta son los de `prepare_idx_buffer`, incluidas sus rarezas: una lista de cuadriláteros cuyo
  número no es múltiplo de 4 escribe también el último cuadrilátero incompleto, y la cuenta se devuelve como u16.
- `gfx::map_indices`: reserva el sitio en el búfer de índices del fotograma, con el mismo límite de búfer lleno que
  `push`, sacado a `overflows`. Además, `ByteBuffer::append_uninitialized`.
- Las dos llamadas que generaban índices (`handle_draw_unmerged` y la fusión de `draw_prim_as_written`) escriben en
  su sitio. `prepare_idx_buffer` desaparece. La tercera (`DRAW_INDEXED`) copia índices ya hechos y no cambia.
- Única diferencia de comportamiento: una lista de cuadriláteros de más de 65 532 vértices hacía que el bucle u16
  original no acabara nunca; ahora termina.

**Prueba nueva:** `web/tests/run_index_writer_test.sh` compara `write_idx_buffer` con una copia del original en todas
las primitivas, de 0 a 300 vértices, recuentos grandes y 10 comienzos, incluidos los que desbordan u16: 21 490 casos,
0 fallos, en nativo y en WebAssembly. Con un fallo puesto a propósito (la paridad de las tiras), 3030 fallos.

**Medido** (jardín, 3000 fotogramas, el mismo guion `perfrun.sh` en `$S`, dos tandas alternas de cada versión):

| | Procesar el flujo (ms/fotograma) | Terminar (ms/fotograma) |
|---|---|---|
| Antes (`perf6`, `perf6b`) | 17,24 · 17,49 | 8,57 · 9,86 |
| Con 0027 (`perf7`, `perf7b`) | 14,19 · 15,33 | 9,94 · 10,01 |

- Procesar baja de 17,4 a 14,8 ms de media (**−15 %**). Los índices pasan del 12,6 % al 4,7 % del trabajo
  (`map_indices` + `write_idx_buffer`); `draw_prim_as_written` baja del 44 % al 37 %.
- Terminar varía entre 8,6 y 9,9 ms ya sin el cambio (GPU emulada en este contenedor). El búfer de índices mide lo
  mismo en las dos versiones (539 KB de pico), así que su subida media (+0,8 ms) se toma como ruido. Contando
  terminar, el total baja de 26,6 a 24,8 ms (−7 %).
- Sin medir en el teléfono: allí procesar costaba 16–22 ms, y la proporción de índices debería ser parecida.
- **Pruebas:** `browser_smoke.mjs` 58 de 58 y `bridge_smoke.mjs` 56 de 56 con el motor nuevo (`SMG_SITE=$S/site3`).
- **Gira con gráficos con el motor nuevo** (`$S/gfx44b`, 300 fotogramas por parada): **44 de 44 cargan, dibujan y se
  ven** (de 311 a 468 fotogramas pintados), sin errores nuevos; solo el aviso conocido de SurfingLv1. Capturas
  comparadas con la gira anterior (`$S/gfx44`): la misma proporción de negro en las 37 comunes (no falta geometría);
  la más distinta, revisada a ojo, es el mismo escenario en otro momento de su presentación. Publicado en gh-pages.

### Bloque 19: herramientas, ganchos de prueba y la ruta de la historia (2026-11-04)

**Pedido por el usuario:** dejar la optimización y avanzar el hito 7 («Jugable de principio a fin»). Antes, plugins
y herramientas para analizar mejor el código y gastar menos tokens. También pidió «descompilar todo Petari»; no se
hace por dos razones:
- No hace falta: Nebula compila desde Petari el 99,90 % de las funciones de RMGE01, y no falta ningún actor del juego.
- Petari prohíbe la descompilación hecha por IA, y es también regla del propio usuario.

**Hallazgo (exploración):** el código no es lo que falta, falta evidencia.
- El enlace no deja símbolos sin resolver. Los únicos stubs son 26 funciones del SDK que el DOL de RMGE01 no tiene
  (`third_party/nebula/native/sdk/stubs/dead_only.cpp`).
- Nebula trae ganchos de prueba (`nebula_game_api.h`, `NEBULA_TEST_*`) para tomar estrellas, matar actores, fijar
  Grandes Estrellas y banderas, etc. El host web solo usaba el cambio de escenario.

**Herramientas:**
- Tarjeta de plugins (`agent-context-kit`, `no-cape`, `karellen-lsp-mcp`): los instala el usuario; ninguno
  instalado de momento.
- `tools/code_index.sh`: clangd y clang-tidy de emsdk con una base de compilación fiel al build (las opciones de
  `emcc --cflags`: objetivo wasm32 y sysroot de Emscripten), sin enviar código fuera. `headless_host.c`: 0
  diagnósticos; un error puesto a propósito sí se detecta.
- `CLAUDE.md`: reglas, rutas, comandos y trampas.

**Ganchos en la gira web** (`web/host/headless_host.c`, `tour_parse` y `svc_test_scene_frame`):
- Eventos por parada en `?tour=`, con la semántica de `GALAXY_TEST_*` de Nebula: `Stage:1/star@600/grandstar@…/`
  `defeat:<modelo>@…/actors@…/kill@…/movieN@…/shake@…/mario@…/luigi@…/tp:x;y;z@…/wait@…`.
- Ajustes: `grandstars=N`, `flag=Nombre`, `player=…`.
- Lo desconocido se dice en el registro.
- `galaxy_tour.mjs` anota por parada los eventos, las escenas (desde la escena en la que empezó la parada) y los
  fotogramas de vídeo.

**Fallo del host encontrado y arreglado:** `svc_log` no terminaba las líneas del juego. El contrato de Nebula dice
«one line… without a trailing newline», así que la siguiente línea del host quedaba pegada y la gira no veía los
cambios de escena.

**Pruebas:** `browser_smoke.mjs` 60/60 (2 nuevas: lectura de la gira y avisos de lo desconocido) y
`bridge_smoke.mjs` 56/56.

**Ruta de la historia** (`tools/story_route.mjs`, `tools/routes/historia.txt`; con el disco del usuario, modo
diagnóstico, `$S/route1` y `$S/route2`):

| # | Segmento | Resultado |
|---|---|---|
| 1 | Prólogo: `star@` en el jardín | el juego va solo al Observatorio ✅ |
| 2-7 | Observatorio con 1, 2, 3, 4, 5 y 6 Grandes Estrellas | carga sin errores ✅ (el 5 falló la primera vez por la medida de la gira, no por el juego; repetido con el arreglo: bien) |
| 8 | Primera batalla con Bowser, `grandstar@` | vuelve al Observatorio ✅ |
| 9 | Segunda batalla con Bowser, `grandstar@` | vuelve al Observatorio ✅ |
| 10 | Flota de Bowser Jr., `grandstar@` | vuelve al Observatorio ✅ |
| 11 | Batalla final, `grandstar@` (sin gráficos) | el juego **empieza el vídeo del final**; sin decodificador en esta compilación, se queda en la escena |
| 13 | El epílogo entero (40 000 fotogramas de espera, con gráficos) | cortado a las 2 h, el máximo de una tarea: el juego siguió en `EpilogueDemoStage` dibujando todo ese tiempo, a casi 60 fotogramas de juego por segundo, **sin errores ni cierres**. Los créditos debieron de acabar mucho antes: probablemente espera una pulsación (se prueba con `play`, segmento 14) |
| 14 | El epílogo pulsando botones al azar (`play 7`) | sin conclusión: `grandstar@` se hizo, pero el juego volvió a la pantalla de archivos **sin vídeo** (0 fotogramas) ni epílogo, quizá porque las pulsaciones saltaron escenas o porque Mario perdió las vidas cayendo antes del fotograma 900. Parado a mano tras 1 h en la pantalla de archivos (allí la parada no avanza). La gira guardaba el registro entero solo al terminar; ahora lo guarda cada minuto (`log_full.txt`) |
| 12 | Batalla final con gráficos, `grandstar@` y 12 000 fotogramas de espera | los vídeos del final: **10 115 fotogramas, 0 rechazados**; después el juego pasa solo al epílogo (`EpilogueDemoStage`) ✅. Sin errores ni cuelgues. La parada terminó antes del final del epílogo: los créditos y el aviso de guardar, sin ver aún |

**Qué demuestra:** la lógica de progreso del juego (estrellas, Observatorio, jefes, el inicio del final) funciona en
el motor web sin cuelgues. **No** demuestra que cada nivel se pueda pasar jugando: los ganchos toman las estrellas.
Para eso está `docs/PRUEBA_DE_PARTIDA.md` (la lista para una partida real). El hito 7 queda desglosado en partes
comprobables en `docs/HOJA_DE_RUTA.md`.

### Bloque 20: la página se cerraba de golpe en momentos de mucha carga (2026-11-04)

**Informe del usuario:** cierres «en momentos aleatorios, donde requiera de muchos recursos, y se cierra la página».
Una página que se cierra sola, sin un error del motor, es casi siempre el navegador matando la pestaña por la memoria.

**Medido** (Chromium del contenedor, memoria residente por proceso con `$S/mem/sample.sh`, jardín del castillo, 600
fotogramas más 1500 de espera):
- La memoria de WebAssembly del motor es **fija**: 1061 MB en los 196 informes de la batalla final. No hay fuga en
  el juego, pero la cifra es enorme para un teléfono.
- El proceso de la página llegaba a **1061 MB residentes** ya en la pantalla de archivos.

**Causa:**
- `web/platform/memory_shim_wasm.c` (nuestro sustituto de `mmap` en wasm) reservaba la arena de la consola, 512 MB
  alineados a su tamaño para que los 29 bits bajos sean la dirección física, y la **rellenaba entera de ceros**.
  Escribir los 512 MB obliga al sistema a dar a la página toda esa RAM.
- En el PC, Nebula reserva ese espacio sin memoria detrás («The reservation is address space only», `memory.c`) y
  solo activa MEM1 y MEM2 (88 MB como mucho).
- La memoria que WebAssembly acaba de crecer ya viene a cero.

**Arreglo:** no se rellena la arena si está entera por encima del final del montón de antes (`sbrk(0)`): es memoria
recién crecida, ya a cero. Si el asignador devuelve memoria usada antes, se rellena como siempre.

**Comprobado:**

| Jardín del castillo | Antes | Con el arreglo |
|---|---|---|
| Página (máximo residente) | 1061 MB | **613 MB** (−448 MB, −42 %) |
| El juego | cargó y dibujó, 2771 fotogramas en pantalla | cargó y dibujó, 2779 |

El proceso de la GPU (unos 650-700 MB) es aquí una GPU emulada en la CPU, así que no se puede comparar con un
teléfono.

**Aviso de la sesión cerrada de golpe** (`web/shell/app.js`, `sessionTrace`): mientras el motor corre, la página
guarda cada 5 s la escena, la memoria, los fps y las últimas líneas del registro. Si el navegador mata la pestaña, la
visita siguiente lo dice y deja copiar lo que pasó, para investigar los cierres que queden. Tres comprobaciones nuevas
en `browser_smoke.mjs`.

**Pruebas con el arreglo:** `browser_smoke.mjs` 68/68 y la ruta de la historia sin gráficos, 11 de 11 segmentos bien (`$S/route4`).

**Falta:** confirmar en el dispositivo del usuario que los cierres bajan o desaparecen. Si siguen, el aviso trae la
escena y la memoria de cada uno.

### Bloque 21: la pestaña que muere y las misiones que no existen (2026-11-05)

**Gira de misiones 2 y 3** (las 44 galaxias, ordenadas por misión para que cada parada cambie de galaxia; con el
mismo escenario, el juego no recarga la escena):
- El proceso de la página murió 3 de 3 veces al pasar de `BattleShipGalaxy:2` a la parada siguiente.
- Chromium: `Received signal 11 SEGV_ACCERR …724652fc`.
- Con el motor de antes del arreglo de memoria, igual: no lo causa ese arreglo.
- Los 32 bits bajos de la dirección son siempre `0x724652fc` (unos 1828 MB) en una memoria de 1055 MB: es un
  acceso fuera de la memoria de WebAssembly, siempre el mismo.

**En Node el mismo acceso es un error con su pila** (`smg_headless`, ahora con `--emit-symbol-map`):
`RuntimeError: memory access out of bounds` en
`strcmp ← MR::isEqualString ← ScenarioData::getValueString ← GalaxyStatusAccessor::getCometName ← EventDirector::init ← GameScene::init`.
Fue al cargar `BeltConveyerExGalaxy:2`, la parada 3.

**Causa: la prueba, no el juego.** La gira pedía la misión 2 de todas las galaxias, y las pequeñas solo tienen una.
Con una misión que no existe, el juego lee fuera de la tabla de misiones de esa galaxia (`ScenarioData`) y sigue un
puntero basura. Jugando no pasa: la pantalla de misiones solo ofrece las que existen.

Lo mismo explica el «File isn't exist.» del primer intento (`HeavensDoorGalaxy` del 1 al 7: una misión que no
existe). Las 10 transiciones entre las misiones 1 y 2, que existen, no fallaron.

**Lo que sí enseña:** en este Chromium un acceso fuera de la memoria de WebAssembly **mata la pestaña** en vez de dar
un error. Si en una partida real hubiera un acceso así, el usuario vería justo «se cierra la página». El aviso de la
sesión cerrada de golpe (bloque 20) y la gira (`page crash`, `browser.log`) lo registran. Con su texto se puede
buscar en Node con la pila.

**Siguiente para la parte A del hito 7:** pedir solo las misiones que existen. Hace falta el número de misiones de
cada galaxia, sacado del disco del usuario en local, sin subirlo.

**Las misiones que existen, todas** (`tools/routes/misiones.txt`, `$S/missions/all`; modo diagnóstico, 900
fotogramas por parada, jugando a ciegas, semilla 5): las 61 misiones 2-5 de las galaxias que las tienen, según
`kGalaxyStages` de Nebula, **cargan y aguantan sin errores ni cierres, 61 de 61**. Con la misión 1 de los 44
escenarios (bloques 1 y 13), quedan recorridas todas las misiones a las que se puede entrar, sin las ocultas. Siguen
sin estar jugadas: cargar y aguantar a ciegas no es pasarlas.

### Bloque 22: versión 1.0.0-rc.1 (2026-11-05)

**Pedido por el usuario:** publicar la 1.0.0, «la versión oficial». Como el principio a fin no está confirmado
jugando, eligió publicarla como **1.0.0-rc.1** (candidata) y subir la etiqueta. Pasará a 1.0.0 sin más cambios cuando
su partida real lo confirme.

**Hecho:**
- Página, README (aviso de cabecera, tabla de estado, novedades, próximos pasos), panel y hoja de ruta con la versión.
- Sitio compilado entero desde la rama con `tools/build_web.sh`.
- Publicado en gh-pages (`e0c21ad`).
- Etiqueta anotada `v1.0.0-rc.1` creada en local, en el commit `7cb9c7c`. **No se pudo subir**: `git push origin
  v1.0.0-rc.1` da HTTP 403 en este entorno, que solo deja subir ramas, y aquí no hay herramienta para crear
  etiquetas ni releases en GitHub. La puede crear el usuario en GitHub (Releases, «Draft a new release», etiqueta
  `v1.0.0-rc.1` sobre ese commit) o desde su copia local.

**Comprobado antes de publicar** (con ese mismo sitio compilado):
- `browser_smoke` 68/68, `bridge_smoke` 56/56, índices 21 490/21 490;
- el jardín con gráficos: cargó y dibujó, 979 fotogramas en pantalla, sin problemas;
- la ruta de la historia, segmentos 1, 8 y 11 (prólogo, primera batalla con Bowser, batalla final): 3 de 3 bien.

**No se dice** que sea jugable de principio a fin. El mensaje de felicitación que pidió el usuario queda para cuando
lo sea.

### Bloque 23: intentar «pasarse el juego» sin jugar a mano (2026-11-05)

**Pedido por el usuario:** que me pase yo el juego, porque en su móvil va a 17-18 fps. Jugar a mano no se puede
aquí: la GPU es emulada, va a unos 4 fps y solo se pueden mandar pulsaciones a ciegas. Se intentó lo más parecido.

**1. Una partida continua con el gancho `star@`** (`tools/routes/partida_completa.txt`, 101 misiones):
- Paró en la tercera parada.
- Tras la Gran Estrella de la Puerta, `star@` en `EggStarGalaxy:1` dio un **error de memoria: 7 bytes escritos por
  un puntero nulo** (la dirección 72), el juego no volvió al Observatorio, y la pestaña murió en la parada siguiente.
- El gancho de Nebula (`GameScene.cpp`, `sPendingStar`) solo pone la escena en «estrella conseguida»
  (`requestPowerStarGetDemo`). No hace lo que hace la estrella al tocarla (`PowerStar::exeStageClearDemo`: su
  cámara, sus animaciones, Luigi…).
- Es muy probable que el puntero nulo sea **del gancho y no del juego**, pero **sin comprobar**: la pila de esa
  escritura no se ha obtenido.

**2. Tocar las estrellas de verdad:**
- Una gira de descubrimiento con `actors@` en las 102 misiones da las estrellas visibles al empezar: **34**. Las
  otras **67** aparecen tras un objetivo (un jefe, monedas, una carrera…).
- Arreglado de paso: el registro de la página se reescribía entero en cada línea, y la gira se paró en la parada 41
  (bloque 23, `ccdd990`).
- `tools/make_star_route.mjs` genera en local la ruta que coloca a Mario sobre cada estrella (las posiciones son
  datos del juego, fuera del repositorio).
- **Resultado: no recoge ninguna.** Mario queda en el centro de la estrella y cae al suelo de debajo. Probado también
  más tarde, pasada la presentación de la misión, a 1800 y 2600 fotogramas: igual. Se ve en `actors@`: Mario debajo
  y la estrella sigue ahí. Sin saber por qué; habría que leer cómo detecta la estrella el contacto.

**Conclusión:**
- Con estas herramientas no se puede completar el juego entero de forma fiable sin jugar.
- Lo comprobado antes sigue en pie: las 105 misiones cargan; la historia avanza con `grandstar@` en los jefes y el
  final llega a sus vídeos y al epílogo (bloques 19 y 22).
- La partida real (parte D del hito 7) sigue siendo de una persona.

**Pendiente:** la pila del puntero nulo de `star@` en `EggStarGalaxy:1`, para descartar que pase jugando. Se puede
reproducir en Node (`smg_headless`, bloque 21) con un vigilante de escrituras en las direcciones bajas.

**Ojo:** `kill` dentro de un bucle que busca en las órdenes de los procesos también encuentra la propia orden si su
texto casa con el patrón (aquí `*chrom*touch1*`): mató la shell. Mata solo PID concretos.

### Bloque 24: jugable de principio a fin, lo primero (2026-11-17)

**Pedido por el usuario:** que el juego sea jugable de principio a fin sin errores; el rendimiento, después, en PC.

**El puntero nulo del bloque 23, con su pila.**
- Herramienta: el host de Node con `-sSAFE_HEAP=2 -sASSERTIONS=1` (opción `SMG_SAFE_HEAP`, desactivada por
  defecto). Para cada lectura o escritura por un puntero nulo, con su pila.
  - `=2`: los accesos sin alinear, legales en la consola, solo avisan.
  - `ASSERTIONS`: `=2` llama a `warnOnce`, que solo existe con él.
  - El detector de escrituras bajas del host se apaga en esa compilación: leer esas direcciones era la primera falsa
    alarma.
- Con la Gran Estrella de la Puerta y luego el paso a `EggStarGalaxy:1` forzado por la gira:
  `GameSystem::updateSceneController → … → StorySequenceExecutorWaitTimeKeepDemoEnd::execute →
  MR::getSceneObjHolder → GameSystemSceneController::getSceneObjHolder`, una lectura por puntero nulo. La secuencia
  de historia del Observatorio que sigue a la Gran Estrella pide la escena mientras la gira la está cambiando.
- **Sin forzar el cambio** (la Gran Estrella y 12 000 fotogramas en el Observatorio): **ningún acceso inválido**, y
  el juego termina con normalidad. El aviso de «stack cookie» del final sale tras la salida: es la comprobación de
  `ASSERTIONS` sobre la pila de un hilo del juego, no un fallo.
- **Conclusión:** el fallo lo provocaba la gira, al cambiar de escenario en mitad de una secuencia de historia. Al
  jugar no se puede. Las rutas no deben forzar un cambio mientras el Observatorio cuenta su historia.

`build/all` vuelve a tener `SMG_SAFE_HEAP=OFF` (se usó solo para este diagnóstico; nunca afectó a lo publicado).

**Jugar cada misión a ciegas, 2 min.** Las 105 misiones, en tres tandas de 35 (`--play 11`, 7200 fotogramas de
escena, modo diagnóstico, cuelgue a los 300 s). Cada tanda tarda algo más de una hora.
- Tanda 1: 35/35 «cargó y dibujó», sin problemas.
- Tanda 2: 35/35, sin problemas.
- Tanda 3: 35/35, sin problemas.
- Ni cierres de la pestaña, ni cuelgues, ni escrituras por puntero nulo, ni errores de Aurora. Esto no dice que cada
  misión se pueda pasar: dice que jugarla, mal, 2 minutos, no rompe el motor.

**El final entero con gráficos** (segmento 15 de `tools/routes/historia.txt`, `--play-from-scene EpilogueDemoStage`):
- La Gran Estrella de la batalla final; los vídeos del final sin tocar nada: 16 638 fotogramas decodificados,
  ninguno rechazado; la escena `EpilogueDemoStage`.
- En el epílogo, pulsaciones a ciegas: el juego siguió leyendo el disco unos 24 min (los créditos) y dibujando hasta
  el final de la parada (unos 11 min más). Sin cuelgues ni paradas: «bien», 60 min.
- **Lo que no se ve desde aquí:** tras los créditos no hubo petición a la NAND (no guardó) ni otra escena. No se sabe
  si el juego esperaba una pulsación concreta o si los créditos aún no habían terminado del todo. Lo dirá la partida
  real (`docs/PRUEBA_DE_PARTIDA.md`): queda como punto a comprobar.

**El puntero en los menús («A dos veces»).** Los informes del mando salen cada 10 ms y Nebula los encola: la página
no pierde pulsaciones. Parece cosa de cómo el menú del juego atiende el puntero; sin poder comprobarlo desde aquí,
queda pendiente. No impide jugar.

**Estado:** nada de lo que se puede probar desde aquí rompe la partida. Falta la partida real del usuario para decir
«jugable de principio a fin».

**Versión 1.0.0-rc.2 (2026-11-18).** Pedida por el usuario, con la hoja de ruta y el README al día. La página no
cambia respecto a la rc.1 salvo el número de versión; el hito 7 sigue al 62 % (la parte C, a medias, no cumple aún
su criterio: falta la vuelta a la partida tras los créditos).

### Bloque 25: tras los créditos, y el puntero de los menús (2026-12-11)

**El puntero en los menús («A dos veces»), arreglado** (commit `26383a3`).
- Causa, en las fuentes de Petari (`ButtonPaneController`): un botón solo acepta A si ya estaba señalado en los
  fotogramas anteriores (`trySelect` pide el estado `Pointing`, que `exeWait` pone un fotograma después). Un clic
  justo al llegar con el ratón mandaba A en el mismo informe que el salto del puntero, y el menú la ignoraba. Un clic
  muy corto podía soltarse antes de que el juego lo viera.
- Arreglo (`web/shell/controls.js`, `pressA`): si el puntero acaba de moverse, A sale cuando lleva 150 ms quieto; si
  ya estaba quieto, sale al momento; una pulsación soltada antes de salir se mantiene 60 ms. Vale para el ratón y el
  botón A táctil.
- Prueba: tres comprobaciones nuevas en `web/tests/browser_smoke.mjs` (salto y clic, clic quieto, salto y toque
  rápido). Con el código anterior fallan dos; con el nuevo pasan todas. Falta que el usuario lo confirme en un menú
  real del juego.

**Qué pasa al acabar los créditos.** En el bloque 24, con gráficos, el juego no guardaba ni cambiaba de escena.
- Lo que debe pasar (Petari, `StaffRoll` y `StorySequenceExecutor`, `cDemoEpilogueNormal`): créditos, logotipo final,
  avisos que esperan A, guardado (`startGameDataSaveSequence`) y vuelta al título.
- Con una compilación de diagnóstico local (no se sube: `Spine::update` envuelto con `--wrap` para anotar los
  estados del juego), el juego se quedaba para siempre en `StaffRollNrvLineScroll`.
- **Causa:** en RMGE01 `StaffRoll::movement` solo cuenta un paso (`_4C`) mientras `MR::isPlayingStageBgm()`, y pasa
  al logotipo final con unos 13 750 pasos (`14211 − (448 − 220) / 0,5 − 1`). En el contenedor la GPU emulada tarda
  unos 81 ms en empezar cada fotograma: el juego va a unos 11 fps en los créditos (1 420 pasos de `LineScroll` en
  unos 7 800 retrazados). La música, en tiempo real, acaba antes: el contador se quedó en 2 329.
  - La pila del final de la música (`JASDSPChannel::updateProc → JASChannel::dspUpdateCallback →
    JASAramStream::channelCallback → finishTask`): los canales del flujo acaban solos, al terminar la canción. Nadie
    la para: ni la música ni el audio fallan.
- **Consecuencia:** el final depende de la velocidad. Por debajo de un 92 % de 60 fps de media en los créditos el
  juego se queda en negro (en la consola nunca baja). Es un punto para el rendimiento en PC.
- **Para comprobarlo a toda velocidad**, los hosts de diagnóstico decodifican ya los vídeos THP (`SMG_HOST_THP`,
  `web/game/CMakeLists.txt`): sin decodificador el reproductor esperaba cada fotograma y los vídeos del final no
  acababan nunca. Prueba: `web/tests/check_diagnostic_movies.sh` (falla con el código anterior).
- **Resultado, en modo diagnóstico** (ruta del final, `--play 7` desde `EpilogueDemoStage`): los vídeos del final
  (16 638 fotogramas, 0 rechazados), los créditos enteros, los avisos pasados con las pulsaciones, el guardado (10
  peticiones a la NAND, 9 bien: la que falla es la consulta de un archivo que aún no existe) y la escena
  `FileSelect` (el título). Sin cuelgues ni errores hasta el final de la parada. No se abrió la partida guardada para
  ver su contenido.

**Parte C del hito 7: hecha** a toda velocidad. Con gráficos, en un PC que mantenga los 60 fps en los créditos, lo
dirá la partida real (parte D). Hito 7 al 75 %.

**Herramientas:** `tools/galaxy_tour.mjs --shots-every <s>` (y `shots_every` en las rutas): capturas periódicas, solo
para la carpeta local.

### Bloque 26: el fin de dibujo, contestado antes de enviar el fotograma (2026-12-11)

- **Qué cambia** (`web/host/aurora_bridge.cpp`): el hilo de render contesta el `GXDrawDone` del juego en cuanto ha
  leído el fotograma (Aurora ya copió sus datos a sus propios búferes: `push`, `push_storage`,
  `queue_texture_upload_data` y `push_encoder_task` copian). Antes lo contestaba después de enviarlo a la GPU. El
  juego empieza el fotograma siguiente mientras se envía el anterior.
- **Prueba:** `bridge_smoke` cuenta los fines de dibujo contestados antes de enviar (`doneEarly`, informe de
  `web/bridge/bridge_main.c`): 8 de 7 fotogramas (el último marcador llega sin fotograma detrás). La compilación
  anterior falla esa comprobación.
- **Medida** (jardín del castillo, 1 200 fotogramas, con gráficos, tandas alternas): 46,6 / 48,4 / 49,4 / 50,1
  fotogramas cada 10 s (vieja, nueva, vieja, nueva). Dentro del ruido. En este contenedor el render nunca espera al
  juego (la GPU emulada tarda unos 175 ms en empezar cada fotograma; «espera» 0,0 en las cuatro), así que aquí no
  puede ganar nada. Donde el render sí espera al juego (en el móvil eran unos 8 ms por fotograma), el juego ya no
  espera al envío. Se queda: no empeora nada y quita una espera en los equipos rápidos.
- **Sigue abierto:** que los créditos no dependan de mantener los 60 fps (bloque 25).

### Bloque 27: herramientas de la comunidad, idiomas de la página e informe de errores en tiempo real (2026-12-11)

Lo pidió el usuario antes de la versión final.

- **Herramientas** (`docs/HERRAMIENTAS_WII.md`): lista comprobada de repositorios para Wii, GameCube y Galaxy, por
  categorías (base del port, descompilación, discos, formatos, sonido, editores de Galaxy, parches, homebrew), con
  enlace, uso y licencia donde se comprobó («sin comprobar» si no). Todas las URL salen de búsquedas o páginas leídas;
  «todos los repositorios» literalmente no se puede (miles de copias y abandonados). Ninguna herramienta se incluye.
- **Idiomas de la página** (`web/shell/i18n.js`): español, inglés, portugués, francés, italiano y alemán.
  - Elección: `?lang=`, luego la elegida antes (`localStorage` `smg-idioma`), luego el idioma del navegador; si no,
    español. Botones en la cabecera; el cambio reescribe al momento los textos, el estado y los pasos de carga.
  - Se traducen los textos de la página; el registro del motor no (lo leen las herramientas y las pruebas). El idioma
    de la consola sigue siendo aparte (es el del juego).
  - Prueba: `web/tests/i18n_check.mjs` (todas las claves en los seis idiomas, mismas variables, marcado limitado a
    `<code>`/`<strong>`, y cada clave usada existe) y 5 comprobaciones nuevas en `browser_smoke`. Las pruebas de la
    página piden español al navegador (Chromium sin interfaz dice inglés).
- **Interfaz:** más movimiento, barato: estrellas que titilan (en pausa mientras el juego corre), tarjetas que entran
  al cargar, brillo en la insignia, botones que responden al pasar y pulsar, foco visible. Todo con `transform` y
  `opacity`, y nada con `prefers-reduced-motion`.
- **Informe de errores en tiempo real** (`web/shell/report.js`, opción «Avisar de errores mientras juego», activada y
  recordada): sin temporizadores ni sondeos. Mira el comienzo de cada línea que el registro ya recibe y los estados
  de error. Cuenta como problema lo que el motor llama así: `[host] stall:`, el hilo del juego sin respuesta,
  `[aurora ERROR/FATAL]`, `[host] memory error` y la parada por error. En los registros de partidas normales
  guardados en `$S` (créditos, jardín) no aparece ninguna de esas líneas salvo los `stall` del cuelgue de los
  créditos, que sí son un problema.
  - Un aviso sobre la pantalla (también a pantalla completa); «Ver informe» lo arma en ese momento: versión, modo,
    navegador, escena, memoria, fps, los avisos y las últimas 40 líneas. Se copia, o se abre el formulario de un issue
    nuevo en GitHub ya relleno (el usuario lo envía o no). Nunca se envía nada solo.
  - Prueba: en `browser_smoke`, el bloqueo de prueba muestra el aviso, el informe trae la línea del bloqueo y el
    enlace es el del formulario con menos de 7 500 caracteres; con la opción apagada no hay aviso.

### Bloque 28: los tirones del sonido y de la imagen; la issue #2 (2026-12-11)

El usuario: «hay mini tirones que molestan demasiado, y más por el audio», y la issue #2 (el informe en tiempo real,
desde un móvil Android).

- **La issue #2:** un `stall` a los 12 s, antes de la primera escena. El hilo de render pasó 6,2 s empezando un
  fotograma (`aurora_begin_frame`) justo después de precargar 163 shaders: lo más probable es que la GPU del móvil
  los compilara de verdad en ese momento. El juego siguió solo a los 7 s (`the game's stream resumed after 7 s`).
  No es un cuelgue; es un coste de arranque en ese móvil. El informe no decía que se recuperó: ahora sí (línea
  `resumed` en los avisos).
- **Cómo va el sonido:** el hilo del AI (`web/host/console_services.c`) toma cada 17,5 ms el bloque que el juego dejó
  preparado y lanza la interrupción. Con ella, el hilo de sonido del juego (JAudio, `updateDac`) deja preparado el
  siguiente: un solo bloque de margen. Aquí los hilos del juego comparten uno (Nebula), y las interrupciones llegan
  cuando el juego llama al sistema; un servicio del host que bloquea (leer el disco) los para a todos.
- **Medida** (contadores nuevos: bloques tomados otra vez, retrasos, dónde estaba el hilo del juego; y en la página,
  veces sin sonido y fotogramas saltados, en las dos palabras libres de la cabecera del anillo). Jardín del castillo,
  con gráficos, 1 200 fotogramas:
  - antes: 33 bloques repetidos (un tirón que se oye cada uno), todos al cargar la escena: 22 en el código del juego,
    6 dentro de `disc_read`; el peor, 80,8 ms tarde. El reproductor de la página nunca se quedó sin sonido. En un
    móvil, con la CPU más lenta, los retrasos serán más largos y también durante el juego.
- **Arreglos:**
  - El AI espera al bloque nuevo (hasta 100 ms) en vez de repetir el anterior; el calendario se mantiene, así que
    después toma los siguientes antes hasta ir a tiempo. En la consola el AI repetiría el bloque; aquí el retraso es
    cosa del port, no del juego.
  - El reproductor de la página (`web/shell/audio_worklet.js`): colchón de 48 ms que crece 32 ms cada vez que se queda
    sin sonido (hasta 192 ms) y baja tras un minuto tranquilo; corrige la velocidad ±0,5 % en vez de saltar; se apaga
    y vuelve con fundidos de unos 3 ms (sin chasquidos); empieza desde el colchón (nunca más atrás de la imagen que el
    colchón).
  - La imagen: los fotogramas se pintan en el refresco de la pantalla (`requestAnimationFrame`), solo el último. Antes
    se pintaban al llegar, y dos en el mismo refresco dejaban uno sin ver y el siguiente refresco sin nada nuevo.
  - La traza de la sesión ya no copia todo el texto del registro cada 5 s (megabytes tras una hora, en el hilo que
    pinta): toma las últimas líneas de la lista.
  - El informe trae los tirones de imagen (huecos entre fotogramas de más de 40 ms y de 2,5 veces lo normal).
- **Resultado, mismo recorrido:** 15 424 bloques, 52 esperas, **1 repetido** (un retraso de 121,8 ms, más que el
  límite), 0 veces sin sonido, 0 saltados. El render, igual (53 fotogramas cada 10 s, antes 51).
- **Pruebas:**
  - `console_services_test`: un juego que llega tarde una vez no repite bloque y se cuenta; uno que no prepara nada
    repite solo tras 100 ms y dice dónde estaba; parar mientras espera.
  - `web/tests/audio_worklet_check.mjs`: el reproductor con tiempo simulado. Con el reproductor anterior fallan 7 de 9:
    el corte daba un salto de 0,28 en la onda, un chasquido.
  - `browser_smoke`: dos fotogramas a la vez se pintan una sola vez; el informe trae los tirones.
- **Pendiente:** medirlo en el móvil del usuario; el informe en tiempo real ahora trae los contadores de sonido y de
  tirones para eso.

### Bloque 29: optimización, primera tanda (2026-12-15)

El usuario: «quiero que lleguemos a la optimización máxima». No hay un máximo que se pueda declarar: se mide, se
cambia lo que más pesa y se vuelve a medir.

- **Cómo medir aquí:** la GPU por software ocupa casi todos los núcleos del contenedor, y los tiempos de pared del
  informe tienen mucho ruido (procesar el flujo, de 17 a 34 ms entre dos tandas iguales). Herramienta nueva:
  `tools/perf/thread_cpu.mjs`, la CPU de cada hilo **por fotograma pintado** (de `/proc` y del contador de la página).
  Jardín del castillo, con gráficos, ventana de 60 s, tandas alternas. Aun así varía ±10 % entre tandas.
- **Dónde va el tiempo** (versión de la rama, 4f339a0): hilo de render ~20 ms de CPU por fotograma, hilo del juego
  ~8 ms. Perfil del hilo de render: procesar el flujo GX 66 % (`draw_prim_as_written` 16 % propio, `push_gx_draw`
  14 %, de él `hash_texture_source` 3 %; copias del EFB 12 %), terminar el fotograma 19 %, `writeBuffer` 15 %.
- **Probado y descartado: WebAssembly SIMD** (`-msimd128` en todo el binario; 100 414 instrucciones SIMD). Render 21,0
  y 17,8 ms por fotograma sin él, 21,2 y 20,5 con él: no mejora. No se queda.
- **Hecho: el estado de cada dibujo, una vez por pase** (parche de Aurora 0028; detalle en `docs/MOTOR_WEB.md`).
  Aurora fijaba en cada dibujo el búfer de índices, los uniformes, las texturas y el color de mezcla aunque no
  cambiaran. Ahora solo cuando cambian, y el búfer de índices una vez por pase.
  - Medido, dos parejas alternas: fotogramas pintados 4,4 y 4,3 → 4,6 y 4,6 por segundo; proceso de GPU −10 % y −18 %
    por fotograma (las dos parejas iguales). El hilo de render −10 % de media, pero el del juego, que el parche no
    toca, también bajó: no se cuenta como ganancia segura. La imagen, la misma (diferencia media por píxel entre
    versiones como entre dos tandas de la misma).
  - Prueba: `bridge_smoke.mjs` cuenta en el hilo de render las veces que se fija el búfer de índices en cada pase
    (antes hasta 5, ahora 1). Falla con el binario anterior.
- **Descartado sin probar:**
  - JSPI en vez de Asyncify: las fibras de Emscripten 6.0.13 (`emscripten_fiber_swap`) solo funcionan con Asyncify, y
    Safari no tiene JSPI.
  - Quitar Asyncify de Aurora: el hilo de render cede al navegador con `emscripten_sleep` desde dentro del
    procesado (esperas a la GPU), así que esas funciones tienen que estar instrumentadas.
- **Hecho: cada array del juego, subido una vez por fotograma** (parche de Aurora 0029; detalle en `docs/MOTOR_WEB.md`).
  Contadores temporales en Aurora mostraron que ~1,4 de los ~1,45 MB de arrays por fotograma del jardín eran el mismo
  array subido otra vez, más grande, a medida que los dibujos llegaban más lejos; ahora la primera subida toma el
  alcance del fotograma anterior.
  - Medido con contadores: −46 % de bytes de arrays (1,45 → 0,78 MB por fotograma) y −57 % de subidas.
  - Por tiempo de CPU no se distingue: dos parejas alternas, render 17,9 → 16,9 y 16,8 → 19,3 ms, con el hilo del
    juego (que el parche no toca) moviéndose igual o más (−7 % y +34 %). La imagen, la misma; `browser_smoke` 79/79.
  - Prueba: `bridge_smoke.mjs`, escena `?reach=1`: 97 KB por fotograma con el parche, 181 KB sin él (falla).
- **Descartados con medida:** guardar arrays entre fotogramas (1,5 % reutilizable y 108 KB que el juego cambia sin
  avisar: datos viejos); no repetir uniformes iguales (13 % de coincidencias).
- **Herramienta: el renderizador solo** (`tools/perf/gx_bench.mjs`; uso en `tools/perf/LEEME.md`).
  - Una gira con el ajuste `gxcapture=900:120` graba 120 fotogramas enteros del flujo GX del jardín
    (`galaxy_tour.mjs --gx-capture`). Son 186 MB, 1,55 MB por fotograma; es un dato del juego y se queda en `$S`.
  - `bridge/gx_replay` los reproduce en bucle, sin el juego y con su memoria en ceros.
  - Al montarla salieron tres fallos, arreglados:
    - La captura no empezaba nunca: con la traza de fallos ya llena (4 MB), la función volvía antes de mirar el fin
      del fotograma.
    - El reproductor tenía MEM2 de 64 MB, y el juego 256: las texturas y copias por encima salían «not guest memory»
      y no se hacían.
    - La página del reproductor rehacía todo su registro en cada línea: coste cuadrático, de 200 a 1500 ms por
      fotograma en cuatro pasadas.
  - Pruebas: `bridge_smoke.mjs` captura dos fotogramas de la escena y los reproduce tres veces (62/62).
  - Resultado: las pasadas son estables (44–49 ms por fotograma, los marca la GPU por software). Pero la CPU del hilo
    de render varía igual que en el juego: 10,4, 11,8, 12,9 y 13,2 ms en cuatro tandas, y 14,6, 12,9 y 14,1 fijando el
    hilo en un núcleo propio (descartado). El ruido es de la máquina compartida, no del juego.
  - Lo que sí da sin ruido: las llamadas a WebGPU por fotograma (`--calls 1`). En el jardín son 2260: 1170
    `setBindGroup`, 745 `drawIndexed`, 159 `setPipeline`, 41 copias de búfer y 11 `createBindGroup`. Esos 1170
    `setBindGroup` (760 de ellos, los datos inmediatos de cada dibujo) son el 3,6 % del hilo de render en el perfil.
- **Hecho: los grupos de enlaces de las copias del EFB, reutilizados** (parche de Aurora 0030; detalle en
  `docs/MOTOR_WEB.md`).
  - Cada copia del EFB creaba un grupo nuevo por fotograma porque llevaba dentro su desplazamiento de uniformes. Ahora
    el desplazamiento es dinámico y el grupo sale de la caché de Aurora.
  - Contado en el jardín (`gx_bench.mjs --calls 1`): `createBindGroup`, de 11 a 0 por fotograma. Según el perfil, eso
    era el 2,6 % del hilo de render; por tiempo no se distingue del ruido.
  - La imagen: tres escenarios en giras alternas, misma diferencia entre versiones que entre dos tandas de la misma.
  - Prueba: `bridge_smoke.mjs` cuenta los grupos creados para las copias de la escena: 0; sin el parche, 84 (falla).
- **Visto y aplazado: los datos inmediatos de cada dibujo por `firstInstance`.** Quitaría ~760 `setBindGroup` y
  ~146 KB de uniformes por fotograma (~2–3 % del hilo de render), pero el sombreador de fragmentos también los lee (la
  niebla por distancia) y el modo de líneas ya usa `instance_index`: un cambio grande en la generación de sombreadores
  para una ganancia que aquí no se puede medir por tiempo.

### Bloque 30: el hito 5 hacia el 100 % (2026-12-16)

El usuario quiere el hito 5 (gráficos) al 100 %. Su criterio, «las escenas se dibujan como en la consola», tiene dos
partes: que el renderizador no falle en ningún escenario (esto se comprueba aquí) y que una persona lo vea (no).
- **Gira con gráficos de los 44 escenarios** (300 fotogramas cada uno, versión con los parches 0028 a 0030): 44 de 44
  cargan y dibujan. En todo el registro, un solo mensaje de Aurora: en SurfingLv1Galaxy, una etapa TEV lee una
  coordenada de textura que ningún generador hace (indefinido en la consola; el parche 0022 la dibuja con 0). Ningún
  «not guest memory», ninguna copia ni formato sin soporte.
- `docs/PRUEBA_DE_PARTIDA.md` tiene una sección nueva, «La imagen», con lo que hay que mirar al jugar.
- Panel: hito 5 del 85 al 90 %. El 100 % llega con la confirmación visual del usuario.
- El usuario midió en Android la versión publicada (10f28da): unos 30 fps en el jardín (antes 22–33, media ~28).
- El usuario nota bajones de vez en cuando y pide priorizar la estabilidad. Para saber de dónde salen sin adivinar,
  **medida del ritmo de los fotogramas** (`smg_bridge_pacing`, `docs/MOTOR_WEB.md`): cada 10 s, mediana, percentil
  95 y los tres fotogramas más lentos partidos en espera al juego / procesado / espera a la GPU / final, con pipelines
  y texturas nuevas. Prueba en `bridge_smoke.mjs`.
  - Aquí (gira jugando por 3 escenarios): todo es espera a la GPU emulada (mediana 200–300 ms); los tirones grandes
    son la entrada a cada escenario: esperas a la GPU después del fotograma que crea 58–63 pipelines y 4,6–8 MB de
    texturas. No dice nada del móvil: falta el
    registro del usuario tras jugar.
  - Pruebas: `browser_smoke` 79/79 (una pasada con 1 fallo mientras la gira cargaba la máquina; repetida sola, 79/79),
    `bridge_smoke`, `run_os_tests`, i18n y sonido pasan.
- Versión 1.0.0-rc.4 publicada (gh-pages 5dcaca6): bloques 26 a 30 en las novedades del README.
- **Botón «Preparar todos los shaders»** (petición del usuario; `docs/MOTOR_WEB.md`): la gira del host por las 44
  galaxias con `warmup=1`, sin sonido ni partida, y la lista de shaders guardada para la pantalla de carga. Con el
  disco: 44 de 44 paradas en 46,8 min (GPU emulada), 1435 shaders, partida intacta, y el arranque siguiente los compila
  todos en 364 ms. `browser_smoke` 82/82.

### Bloque 31: pantalla, gráficos y shaders de fondo (2026-12-19)

El usuario, ya jugando a unos 50–60 fps en su PC: «toca mejorar la optimización, añadir el widescreen, añadir modos de
gráficos en ajustes y mejorar la estabilidad». Antes, su registro: la precarga de 1501 shaders retuvo el primer
fotograma 301 s en Edge/Windows (la barra parada en «14 de 1501»).
- **«Pantalla» 16:9** (`docs/MOTOR_WEB.md`, «Pantalla y gráficos»): el host responde 16:9 a `SCGetAspectRatio` y el
  juego dibuja para tele ancha; la página estira la imagen. Comprobado con el disco en el jardín.
- **«Gráficos»**: Rendimiento ×0,75 y Original ×1 (parche 0031). Alta ×2 y Ultra ×3 se publicaron y se retiraron el
  mismo día: la página ve la copia de 640×456 de la memoria del juego, así que costaban 4 y 9 veces más sin verse mejor
  (el usuario: 26 fps y «no se ve» mejor). MSAA ×4 probado y retirado: 944 fotogramas dibujados, 0 en la página.
- **Pantalla completa** (el usuario: «no está a tamaño completo»): la imagen se quedaba en 640 píxeles; ahora llena la
  pantalla a su forma, y con ratón se ocultan los controles táctiles. Segundo aviso del usuario (captura a 1920×1080):
  la imagen salía desplazada 600 px a la derecha y cortada, porque el marco (`.frame`) seguía con su `max-width:
  720px`. La prueba solo medía el ancho; ahora mide también la posición (centrada y entera). Reproducido antes del
  arreglo (x=280 en 1280×720) y arreglado (x=0).
- **Shaders de fondo** (parche 0032): la lista guardada ya no bloquea el arranque; se compila con
  `createRenderPipelineAsync`, 8 a la vez, mientras se juega. En el contenedor, igual de rápido al entrar en las
  galaxias que la precarga antigua y sin espera inicial. Falta comprobarlo en el PC del usuario.
- `galaxy_tour.mjs`: `--aspect`, `--graphics`, `--pipelines-in`, `--pipelines-out`.
- Pruebas: `browser_smoke` 88/88 (nuevas: pantalla 16:9, pantalla completa —tamaño y posición— y gráficos), i18n.

