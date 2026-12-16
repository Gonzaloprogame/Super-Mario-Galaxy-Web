<div align="center">

<img src="docs/img/logo_galaxy_web_port.svg" width="720" alt="Galaxy Web Port">

# 🌌 Galaxy Web Port

### Un port de *Super Mario Galaxy* al navegador · candidata a la 1.0.0

**El código original del juego, compilado a WebAssembly y dibujado con WebGPU.**
**Sin instalar nada. Sin emulador. Con tu propia copia del juego.**

[![Estado](https://img.shields.io/badge/estado-candidata%201.0.0-ffb36b?style=for-the-badge)](#-estado-del-proyecto)
[![Versión](https://img.shields.io/badge/versi%C3%B3n-1.0.0--rc.4-7b8cff?style=for-the-badge)](#-novedades-de-la-100-rc4)
[![Licencia](https://img.shields.io/badge/licencia-GPL--3.0-b06bff?style=for-the-badge)](LICENSE)

[![WebAssembly](https://img.shields.io/badge/WebAssembly-654FF0?logo=webassembly&logoColor=white)](#-cómo-funciona)
[![WebGPU](https://img.shields.io/badge/WebGPU-005A9C?logoColor=white)](#-requisitos)
[![Chrome](https://img.shields.io/badge/Chrome%20%2F%20Edge-recientes-4cd6a0)](#-requisitos)

### [▶ Probar en el navegador](https://gonzaloprogame.github.io/Super-Mario-Galaxy-Web/)

[Requisitos](#-requisitos) ·
[Copyright](#%EF%B8%8F-aviso-de-copyright-y-legalidad) ·
[Estado y fallos](#-estado-del-proyecto) ·
[Cómo jugar](#-cómo-jugar) ·
[Preguntas](#-preguntas-frecuentes) ·
[Compilar](#%EF%B8%8F-compilar-desde-el-código)

<img src="docs/img/interfaz.png" width="640" alt="La página de Galaxy Web, antes de cargar el juego">

</div>

---

> [!WARNING]
> ### 🚧 Versión 1.0.0-rc.4, candidata a la 1.0.0: falta confirmar jugando de principio a fin
> Comprobado con un disco real:
> - **Las 105 misiones** a las que se puede entrar cargan y aguantan jugadas a ciegas 2 minutos cada una, sin
>   errores ni cierres de la página.
> - **La historia avanza con la lógica del propio juego**: estrellas, el Observatorio con sus Grandes Estrellas, los
>   jefes, y la batalla final con los vídeos del final, el epílogo, los créditos, el guardado y la vuelta al título.
>   Esto se comprobó con ganchos de prueba que toman las estrellas, no jugando.
>
> **Nadie la ha jugado aún de principio a fin con un mando o un teclado.** Puede haber niveles que no se puedan pasar,
> errores gráficos, sonidos que fallen o partes lentas: los teléfonos van a unos 28 fps. Cuando una partida real lo
> confirme ([lista de la partida](docs/PRUEBA_DE_PARTIDA.md)), esta versión pasará a llamarse 1.0.0. 🌟

> [!IMPORTANT]
> ### 🛑 Este repositorio no contiene ningún archivo de Nintendo
> Ni ROM, ni ejecutables, ni modelos, texturas, música, vídeos ni logotipos del juego. **Necesitas tu propia
> copia** de *Super Mario Galaxy*, hecha a partir de **tu** disco. Lee el
> [aviso de copyright](#%EF%B8%8F-aviso-de-copyright-y-legalidad) antes de usarlo.

---

## ✨ Qué es

**Galaxy Web** ejecuta **la lógica original de *Super Mario Galaxy*** dentro del navegador. No es un remake, ni un
clon, ni un emulador de Wii:

- 🧠 **El juego:** la decompilación [Petari](https://github.com/SMGCommunity/Petari), en el fork nativo de
  [Nebula](https://github.com/keepvaibin/nebula), compilada a **WebAssembly** con Emscripten. Es el código del juego
  traducido a C++, no una imitación.
- 🎨 **Los gráficos:** cada orden gráfica del juego (el flujo GX de la consola) llega a
  [Aurora](https://github.com/encounter/aurora), que la traduce y la dibuja con el **WebGPU** del navegador.
- 🔊 **El sonido:** el programa de audio del juego (el DSP de JAudio) se mezcla con la implementación de Nebula y
  suena a través de un `AudioWorklet`.
- 💿 **El disco:** la página lee tu imagen **RVZ** de Dolphin **directamente y por trozos**, sin claves de la
  consola ni conversiones. **El archivo nunca sale de tu dispositivo.**
- 💾 **Las partidas:** se guardan en el propio navegador (IndexedDB) y se recuperan al volver.

## ⚙️ Cómo funciona

```mermaid
flowchart LR
  RVZ["💿 Tu imagen .rvz"] --> Lector["Lector RVZ<br/>(bloques de 1 MB)"]
  Lector --> Juego["🧠 Juego: Petari + Nebula<br/>(WebAssembly)"]
  Juego -- "flujo GX" --> Aurora["🎨 Aurora<br/>(WebGPU)"] --> Pantalla["🖥️ Canvas"]
  Juego -- "DSP JAudio + AI" --> Mezclador["🔊 Mezclador de Nebula"] --> Audio["AudioWorklet"]
  Controles["🎮 Táctil / teclado / ratón"] -- "Wiimote + Nunchuk" --> Juego
  Juego -- "partidas (NAND)" --> IDB["💾 IndexedDB"]
```

Todo ocurre **en tu navegador**: no hay servidor que ejecute el juego, no se suben archivos a ninguna parte y la
página funciona como un sitio estático (GitHub Pages).

---

## 🖥️ Requisitos

> [!NOTE]
> Estas cifras salen de lo que se ha medido hasta ahora: un teléfono Android de gama media-alta (unos **28 fps** de
> media en el primer nivel, entre 22 y 33 según la escena) y un equipo de escritorio con Chrome. Son **orientativas** y se irán ajustando con más pruebas.
> Si lo pruebas en otro dispositivo, ¡cuéntanos cómo va!

| | 🟡 Mínimos | 🟢 Recomendados |
|---|---|---|
| **Navegador** | Chrome o Edge **121 o posterior** con **WebGPU** activo | La última versión de Chrome o Edge |
| **Sistema** | Windows 10, macOS 12, ChromeOS o **Android 12** con WebGPU | Windows 11, macOS reciente o un Android reciente |
| **Procesador** | 4 núcleos (teléfono de gama media de 2021 en adelante) | 6 núcleos o más, de escritorio o teléfono de gama alta |
| **Memoria (RAM)** | **4 GB** (la página usa unos 600 MB en el primer nivel) | **8 GB** o más |
| **Gráficos** | GPU integrada compatible con WebGPU | GPU dedicada o integrada reciente |
| **Almacenamiento** | ~3,3 GB libres para tu archivo `.rvz` | SSD o memoria interna rápida |
| **Conexión** | Solo para cargar la página (unos 15 MB) | Igual: el juego no usa la red al jugar |
| **Controles** | Pantalla táctil, o teclado y ratón | Teclado y ratón, o una tablet en horizontal |

**Imprescindible en cualquier caso:**

- ✅ **WebGPU** (compruébalo en [webgpureport.org](https://webgpureport.org/)).
- ✅ **`SharedArrayBuffer`**: la página lo activa sola con un *service worker* (`coi-serviceworker`); si ves un
  aviso de aislamiento, recarga la página una vez.
- ✅ Una pestaña en **primer plano**: los navegadores frenan las pestañas ocultas y el juego se detiene.

**Sin probar todavía:** Firefox y Safari (su WebGPU es más reciente y no se ha comprobado con el motor) y los
navegadores integrados en otras apps. Sin WebGPU, el motor no puede dibujar.

---

## ⚖️ Aviso de copyright y legalidad

> [!CAUTION]
> ***Super Mario Galaxy*, Mario y todos sus personajes, nombres, imágenes, músicas y marcas son propiedad de
> Nintendo.** Galaxy Web es un proyecto **no oficial**, hecho por aficionados, **sin relación con Nintendo** y **sin
> su aprobación ni respaldo**.

- 📦 **No se distribuye nada del juego.** Este repositorio y la página publicada no contienen ni descargan ROM,
  imágenes de disco, ejecutables, modelos, texturas, música, vídeos ni logotipos de Nintendo. Las capturas de este
  README muestran solo la interfaz, sin el juego.
- 💿 **Tu copia, tu responsabilidad.** Solo debes usar una copia de seguridad hecha **por ti** a partir de **un disco
  original que poseas**. Descargar el juego de internet o compartir tu archivo con otras personas puede ser ilegal en
  tu país. **No pidas ni compartas archivos del juego** en las *issues*, *pull requests* ni en ningún canal del
  proyecto: se borrarán.
- 🔒 **Privacidad.** Tu archivo se lee por trozos dentro del navegador; **no se sube a ningún servidor**. Las partidas
  se guardan solo en tu navegador.
- 🧩 **El código.** Este proyecto es la **capa web**: el host, la página, el lector RVZ y los parches de Aurora. El
  código del juego viene de Petari (CC0) a través de Nebula (GPL-3.0), y se compila desde copias sin modificar en
  `third_party/`. Este proyecto **no genera código de decompilación ni envía cambios a Petari**; las restricciones
  de Petari sobre contribuciones generadas por IA se respetan.
- 📜 **Licencia:** GPL-3.0 ([`LICENSE`](LICENSE)), la de Nebula, del que este trabajo deriva.

Si eres titular de derechos y crees que algo de este repositorio infringe los tuyos, abre una *issue* y se revisará
de inmediato.

---

## 📊 Estado del proyecto

**Versión 1.0.0-rc.4** ([novedades](#-novedades-de-la-100-rc4)). Así está cada parte, con lo que de verdad se ha
comprobado (*fecha de esta tabla: 11 de diciembre de 2026*):

| Parte | Estado | Detalle |
|---|:---:|---|
| Arranque y pantalla de título | ✅ | Comprobado con un disco real, en escritorio y Android |
| Pantalla de carga | ✅ | Pasos reales del arranque y barra de shaders guardados (desde la segunda sesión) |
| Elegir archivo y crear partida | ✅ | Las partidas se guardan y se recuperan |
| Prólogo (el libro de cuentos) | ✅ | Avanza con A; se colgaba en la segunda página en un PC y, con el reloj arreglado, en ese PC ya pasa entero (un intento) |
| Vídeos (THP) | ✅ | Los dos vídeos del prólogo, completos: 12.667 fotogramas, ninguno rechazado, ~3,5 ms cada uno |
| Jardín del castillo (primer nivel) | ✅ | Escenario, Mario, cielo, efectos y HUD |
| Primera galaxia (*HeavensDoorGalaxy*) | ✅ | Se juega en un PC; una advertencia de Aurora corregida por el camino (parche 0022) |
| Observatorio (*AstroGalaxy*) | 🧪 | Carga sin errores con 1 a 6 Grandes Estrellas (lo que el juego abre para cada número); sin jugar a fondo |
| *EggStarGalaxy* | ✅ | Se colgaba siempre; **arreglado** (parche 0025) y comprobado 4 minutos con el disco |
| Todas las misiones | 🧪 | **Las 105 misiones a las que se puede entrar cargan y aguantan** jugadas a ciegas: la 1 de los 44 escenarios con gráficos, y las 105 en modo diagnóstico, 2 minutos cada una con pulsaciones al azar, sin errores ni cierres; **ninguna jugada a mano**. Un aviso conocido en *SurfingLv1* (parche 0022) |
| *CocoonExGalaxy* | 🧪 | El motor moría allí tras varias galaxias: **arreglado** (el host pisaba memoria del motor) y comprobado con la gira; sin jugar |
| Progreso de la historia | 🧪 | Con ganchos de prueba que toman las estrellas: el jardín lleva al Observatorio; las Grandes Estrellas de los jefes devuelven a él; la última pone los vídeos del final (16.638 fotogramas, 0 rechazados), el epílogo y sus créditos, y después el juego guarda y vuelve al título (comprobado a toda velocidad), sin errores |
| Jugar cada galaxia | ⏳ | Cargar y aguantar no es poder pasarla: falta jugarlas a mano ([lista](docs/PRUEBA_DE_PARTIDA.md)) |
| Memoria y cierres de la página | 🧪 | La página usa un 42 % menos de RAM (de 1061 a 613 MB en el jardín). Si el navegador la cierra de golpe, la visita siguiente lo avisa y deja copiar lo que pasó |
| Controles: táctil, teclado y ratón | ✅ | Palanca, botones, puntero y agitar |
| Sonido (música y efectos) | 🧪 | La mezcla funciona y sus niveles son correctos; sin confirmar en un teléfono |
| Rendimiento | 🧪 | Android, jardín del castillo, con lo publicado: 22–33 fps por tramos de 10 s, media ~28; el procesado del flujo GX es lo que más cuesta |
| Cargas de escenario | 🧪 | El disco ya es rápido (~0,4 s por carga); el registro mide cada carga (`[host] load …`) |
| Versiones PAL y japonesa | ⏳ | Solo se ha probado la norteamericana (RMGE01) |
| Jugar de principio a fin | ⏳ | **Sin confirmar**: es lo que falta para la 1.0.0 (parte D del hito 7, `docs/HOJA_DE_RUTA.md`) |

### 🐞 Fallos conocidos

- 🚪 **La página se cerraba de golpe en momentos de mucha carga:** la causa probable, el motor reservando y
  escribiendo 512 MB de memoria que no usaba, está arreglada en la 1.0.0-rc.1: la página usa un 42 % menos de RAM. Si
  aun así el navegador la cierra, al volver a abrirla verás un aviso con la escena y las últimas líneas del registro:
  pulsa «📋 Copiar lo que pasó» y mándalo en una *issue*.
- 🎬 **Tras los créditos del final, en equipos lentos:** los créditos solo avanzan mientras suena su música. Si el
  juego va por debajo de unos 55 fps durante los créditos, la canción acaba antes y la pantalla se queda en negro sin
  guardar. A toda velocidad el final guarda y vuelve al título. Si te pasa, cuéntalo en una *issue*: es lo primero
  del trabajo de rendimiento.
- 🖱️ **El puntero en los menús:** había que pulsar A dos veces; arreglado en la 1.0.0-rc.3 (ver «Novedades»). Si te
  sigue pasando, cuéntalo.
- 🧊 **Cuelgue del libro del prólogo, arreglado en la prueba hecha:** en un PC el juego se paraba en la segunda página
  del libro; con el reloj arreglado (ver «Novedades») ese PC ya lo pasa entero, en un primer intento. Si vuelve a
  pasar, el aviso de bloqueo dice lo último que hizo el juego: copia el registro con «Copiar el registro».
- 🐢 **Velocidad:** en un teléfono Android, unos 28 fps de media en el primer nivel (22–33 según la escena); en
  escritorio con GPU por software es mucho más lento.
- ⏸️ **Pausas la primera vez:** cada combinación de efectos nueva crea un *pipeline* gráfico en mitad del juego (una
  pausa pequeña). Desde la segunda sesión en el mismo navegador se preparan antes de jugar, en la pantalla de carga.
- 🌠 **Efectos:** puede haber efectos de luz, transparencias o resplandores que no se vean igual que en la consola.
- 💥 **Si algo se para:** la página lo dice. Si el juego se cuelga sin error, el estado avisa de que el hilo del juego
  no responde y los informes siguen llegando al registro (líneas `[vigía]`). El botón «Copiar el registro» guarda todo
  lo necesario para investigarlo.

¿Has encontrado otro? Abre una *issue* con el **registro del motor** (botón «Copiar el registro»), tu dispositivo y
navegador, y qué estabas haciendo. **No adjuntes archivos del juego.**

### 🌟 Por qué es un buen comienzo

Llegar hasta aquí ha supuesto resolver problemas que no tienen nada de trivial:

- 🧩 Compilar **casi 1.900 unidades** de código (juego, JSystem, nw4r y el SDK de Nebula) a WebAssembly, con hilos.
- 🎨 Enseñar a Aurora a entender el flujo gráfico **tal y como lo escribe la consola**: memoria por direcciones
  físicas, copias del EFB, el truco del *clear quad* para limpiar la profundidad, matrices cargadas por índice…
- 🔊 Hacer sonar el programa de audio del juego en una página web.
- 💿 Leer el formato RVZ de Dolphin directamente en el navegador, sin claves ni conversiones.
- ⚡ Medir y optimizar: menos de la mitad de tiempo por fotograma que en las primeras versiones, y un arranque en
  Android que pasaba de más de un minuto de lecturas a unos pocos segundos.
- 🎬 Reproducir los vídeos del juego con el decodificador de Nebula, píxel a píxel igual que en su versión de PC.
- 🔎 Diagnosticar cuelgues que no dejan error: un registro que sigue llegando aunque el juego se pare, y un aviso que
  dice dónde se quedó (en qué servicio, qué orden gráfica, si el juego espera o da vueltas).
- 🗺️ Recorrer **las 105 misiones** a las que se puede entrar y **la historia hasta el final** (estrellas, el
  Observatorio, los jefes, los vídeos del final) con los ganchos de prueba de Nebula, para encontrar lo que se rompe
  antes de que lo encuentre quien juega.
- 🧠 Bajar la memoria de la página un **42 %** y el trabajo de dibujar cada fotograma un **15 %**.

---

## 🎮 Cómo jugar

1. Abre **[la página](https://gonzaloprogame.github.io/Super-Mario-Galaxy-Web/)** en Chrome o Edge con WebGPU.
2. Arrastra o elige tu archivo **`.rvz`**, y elige el idioma.
3. Pulsa **▶ Arrancar el motor**. La página baja sola hasta la pantalla y el sonido se activa con ese clic.
4. Espera a que acabe la **pantalla de carga**. La primera vez en un navegador no hay shaders guardados; desde la
   segunda, verás la barra mientras se preparan los de sesiones anteriores.
5. Usa **⛶ Pantalla completa** y el control de **🔊 volumen** si quieres. En la esquina de la pantalla verás los
   **fotogramas por segundo** (verde 50 o más, ámbar desde 28, rojo por debajo) con una gráfica de los últimos
   segundos; **📈 FPS** lo oculta o lo vuelve a mostrar.

| Wiimote + Nunchuk | ⌨️ Teclado | 👆 Táctil / 🖱️ ratón | 🎮 Mando (Xbox, PlayStation…) |
|---|---|---|---|
| **A** / **B** | Espacio / Mayús | Botones A y B · clic / clic derecho | A / ✕ · B / ○ |
| **Palanca** | W A S D | Palanca de la pantalla | Palanca izquierda |
| **Z** / **C** | Z / C | Botones Z y C | LT / L2 · LB / L1 |
| **Agitar** (el giro) | Q o E | Botón «Agitar» | X, Y, RB / R1 |
| **Puntero** | — | Tocar la pantalla o mover el ratón sobre ella | Palanca derecha |
| Cruceta, **+**, **−**, **HOME**, **1**, **2** | Flechas, P, M, H, 1, 2 | Botones de la pantalla | Cruceta, Start, Select, Guía, clic de las palancas |

### 💻 En tu ordenador, sin depender de la página

**Para jugar o probar lo publicado** (no hace falta compilar; solo Python 3 y Chrome o Edge con WebGPU):

1. Descarga el sitio publicado:
   [gh-pages.zip](https://github.com/gonzaloprogame/Super-Mario-Galaxy-Web/archive/refs/heads/gh-pages.zip) (~40 MB,
   solo el motor y la página: ningún archivo del juego).
2. Descomprímelo y, dentro de la carpeta, ejecuta `python3 servir.py` (en Windows, `py servir.py`). Abre el navegador
   en `http://127.0.0.1:8080`; solo escucha en tu ordenador.
3. Elige tu `.rvz` como en la página. Tu disco no se copia a ningún sitio: la página lo lee desde donde está.

Las partidas guardadas y los shaders se guardan por dirección: los de `127.0.0.1:8080` son distintos de los de la
página publicada.

**Para cambiar el código y compilarlo:** clona la rama de desarrollo
(`git clone -b ccr-8700b376-tetafz https://github.com/gonzaloprogame/Super-Mario-Galaxy-Web.git`) y sigue la
sección «🛠️ Compilar desde el código», más abajo.

### 💿 Tu copia del juego

Necesitas una copia de seguridad de **tu** disco de *Super Mario Galaxy* **(Norteamérica, RMGE01)** en formato
**RVZ** de [Dolphin](https://dolphin-emu.org/):

1. Haz la copia de tu disco con las herramientas de tu consola (por ejemplo, CleanRip en una Wii).
2. Ábrela en Dolphin, pulsa con el botón derecho en el juego y elige **«Convertir archivo…»**.
3. Elige el formato **RVZ** con compresión **Zstandard** (la de Dolphin por defecto) o sin compresión.

Las imágenes **ISO** y **WBFS** guardan la partición del juego cifrada: hay que convertirlas a RVZ. Más detalles
en [`docs/ARCHIVOS_DEL_JUEGO.md`](docs/ARCHIVOS_DEL_JUEGO.md).

---

## ❓ Preguntas frecuentes

<details>
<summary><b>¿Se puede jugar de principio a fin?</b></summary>

Todavía no está confirmado. Todas las misiones cargan y aguantan, y la historia llega hasta el final cuando se toman
las estrellas con los ganchos de prueba, pero nadie ha terminado aún una partida jugando a mano. Es justo lo que falta
para la 1.0.0: si la juegas, la [lista de la partida](docs/PRUEBA_DE_PARTIDA.md) dice qué comprobar.
</details>

<details>
<summary><b>¿Qué hago si la página se cierra sola?</b></summary>

Vuelve a abrirla: si se cerró con el juego en marcha, verás un aviso con la escena, la memoria y las últimas líneas
del registro. Pulsa «📋 Copiar lo que pasó» y mándalo en una *issue*, junto con tu dispositivo y navegador.
</details>

<details>
<summary><b>¿Puedo guardar o llevarme la partida?</b></summary>

Sí. En «💾 Partida guardada» puedes descargarla como archivo y cargarla en otro navegador o en la copia local (ver
«En tu ordenador»). Al cargar una, la de antes se guarda aparte. No la subas a repositorios públicos.
</details>

<details>
<summary><b>¿Es un emulador?</b></summary>

No. Un emulador imita el hardware de la Wii y ejecuta el programa original de la consola. Galaxy Web ejecuta el
**código del juego reconstruido en C++** (la decompilación Petari), compilado para el navegador, y traduce sus
órdenes gráficas y de sonido a tecnologías web.
</details>

<details>
<summary><b>¿Por qué no se incluye el juego?</b></summary>

Porque pertenece a Nintendo. Distribuirlo sería ilegal y pondría en peligro el proyecto. Cada persona usa su propia
copia, y la página la lee sin enviarla a ninguna parte.
</details>

<details>
<summary><b>¿Mi archivo se sube a algún sitio?</b></summary>

No. Se lee por trozos dentro de tu navegador. La página es estática y no tiene servidor que reciba archivos.
</details>

<details>
<summary><b>¿Funciona en iPhone o con Firefox?</b></summary>

No se ha probado todavía. Hacen falta WebGPU y `SharedArrayBuffer`; si tu navegador los ofrece, puedes intentarlo y
contarnos qué pasa.
</details>

<details>
<summary><b>¿Puedo usar un mando?</b></summary>

Sí, en principio: los mandos que el navegador reconoce con la distribución estándar (Xbox, PlayStation y la mayoría
de los Bluetooth). Conéctalo y pulsa un botón; la tabla de controles dice qué hace cada uno. Está comprobado con un
mando simulado en Chromium, **todavía no con uno real**: si el tuyo no responde, cuéntanos cuál es y en qué navegador.
</details>

<details>
<summary><b>¿Se pierden las partidas?</b></summary>

Se guardan en el almacenamiento del navegador para esa página. Si borras los datos del sitio, se borran también.
</details>

---

## 🆕 Novedades de la 1.0.0-rc.4

Bloques 26 a 30 de `docs/PROGRESO_AUTONOMO.md`:

- 🌍 **La página en seis idiomas:** español, English, português, français, italiano y deutsch. Sigue el idioma del
  navegador, se cambia con los botones de arriba y se recuerda. El idioma del juego se elige aparte, como antes.
- ✨ **Una interfaz con más vida:** estrellas que titilan (se paran mientras juegas), tarjetas que aparecen al cargar y
  botones que responden. Respeta la opción del sistema de reducir el movimiento.
- 🚨 **Aviso de errores en tiempo real:** si mientras juegas el motor informa de un problema (el juego se para, el
  hilo no responde, un error del renderizador), sale un aviso sobre la pantalla con un informe para copiar o para
  abrir un issue en GitHub ya relleno. No gasta nada mientras todo va bien (no hay temporizadores) y nunca envía nada
  por su cuenta. Se puede apagar en «Opciones».
- 🧰 **Herramientas de la comunidad:** [`docs/HERRAMIENTAS_WII.md`](docs/HERRAMIENTAS_WII.md), una lista comprobada de
  repositorios para Wii, GameCube y Galaxy, con su licencia y para qué sirve cada uno.
- 🔊 **Menos tirones en el sonido:** cuando el juego llega tarde con un bloque de sonido (al cargar, o en equipos
  lentos), ya no se repite el anterior: se espera al nuevo y la página lo cubre con un pequeño colchón que crece si
  hace falta, sin chasquidos. Medido en el jardín del castillo: de 33 bloques repetidos a 1, y ningún corte.
- 🎞️ **Menos tirones en la imagen:** los fotogramas se pintan al ritmo de la pantalla, y la página no hace trabajo
  pesado cada pocos segundos mientras juegas. El informe de errores cuenta los tirones que veas.
- ⚡ **Rendimiento:** el juego ya no espera a que cada fotograma se envíe a la GPU, solo a que se lea. En el entorno
  de pruebas no se nota (allí la GPU emulada es el límite); ayuda en equipos donde el render espera al juego.
- 🚀 **Un renderizador más ligero:** el estado de dibujo se fija una vez por pase, cada array se sube una sola vez por
  fotograma y las copias de la imagen reutilizan lo que ya crearon (de 11 objetos nuevos por fotograma a 0 en el
  jardín). Medido en Android: unos 30 fps en el jardín del castillo (antes 22–33).
- 🖼️ **Los 44 escenarios con gráficos:** todos cargan y dibujan sin errores del renderizador.
- 📈 **De dónde salen los bajones:** cada 10 s, el registro dice cuánto tardan los fotogramas y en qué esperan los
  más lentos (al juego, a la GPU, a compilar shaders o a subir texturas). Si notas tirones, «Copiar el registro» nos
  dice qué arreglar.

## 🆕 Novedades de la 1.0.0-rc.3

Bloque 25 de `docs/PROGRESO_AUTONOMO.md`:

- 🖱️ **Los menús responden a A a la primera con el puntero.** Un botón del menú solo acepta A si ya estaba señalado
  en los fotogramas anteriores; al hacer clic justo al llegar con el ratón, A llegaba a la vez que el puntero y el
  juego la ignoraba. Ahora, si el puntero se acaba de mover, A sale cuando lleva 150 ms quieto, y un clic muy corto
  se mantiene lo justo para que el juego lo vea. Vale para el ratón y el botón A de la pantalla táctil.
- 🏁 **El final, hasta el título:** a toda velocidad, tras los créditos el juego muestra sus avisos, guarda y vuelve
  a la pantalla de título. Se ha encontrado por qué antes se quedaba en negro: los créditos cuentan fotogramas solo
  mientras suena su música, y con gráficos en el entorno de pruebas (GPU emulada, unos 11 fps) la canción acababa
  antes. En un equipo que mantenga los 60 fps no pasa (ver «Fallos conocidos»).
- 🧰 **Herramientas de prueba:** el modo de diagnóstico, que corre a toda velocidad, ya reproduce los vídeos del
  juego, y las giras pueden hacer capturas periódicas (`--shots-every`).

## 🆕 Novedades de la 1.0.0-rc.2

La página es la misma que en la rc.1; lo nuevo es lo comprobado (bloque 24 de `docs/PROGRESO_AUTONOMO.md`):

- 🎮 **Las 105 misiones, jugadas a ciegas 2 minutos cada una** con pulsaciones al azar, en tres tandas: 105 de 105
  sin cierres de la página, cuelgues, accesos a memoria inválidos ni errores de gráficos. No dice que cada misión se
  pueda pasar: dice que jugarla, mal, no rompe el motor.
- 🏁 **El final entero con gráficos:** la batalla final, los vídeos del final sin tocar nada (16 638 fotogramas,
  ninguno rechazado), el epílogo y sus créditos, una hora sin errores.
- 🔍 **El fallo de puntero nulo visto al probar la historia era de la herramienta de pruebas**, que cambiaba de nivel
  en mitad de una escena del Observatorio. Comprobado con una compilación que revisa cada acceso a memoria: jugando no
  pasa.
- 🧰 **Herramientas de prueba:** pulsaciones a ciegas solo desde una escena (`--play-from-scene`), para recorrer el
  final sin saltarse los vídeos.

## 🆕 Novedades de la 1.0.0-rc.1

Todo lo publicado desde la 0.1.1-experimental:

- 🧠 **La página usa un 42 % menos de memoria** (de 1061 a 613 MB en el jardín del castillo): el motor ya no rellena
  de ceros los 512 MB que reserva para la memoria de la consola. Era la causa probable de que el navegador cerrara la
  pestaña en momentos de mucha carga.
- 🚨 **Aviso de la sesión cerrada de golpe:** si el navegador cierra la página mientras juegas, la visita siguiente lo
  dice, con la escena, la memoria y las últimas líneas del registro para copiarlas.
- 💾 **Descargar y cargar la partida** en «💾 Partida guardada», como copia de seguridad o para llevarla a otro
  navegador o a la copia local.
- 💻 **Úsalo en tu ordenador:** descarga el sitio y arráncalo con `servir.py` (ver «Cómo jugar»).
- 🗺️ **Todas las misiones y la historia, comprobadas:** las 105 misiones a las que se puede entrar cargan y aguantan
  sin errores. La ruta de la historia (`tools/story_route.mjs`, con los ganchos de prueba de Nebula: tomar estrellas,
  Grandes Estrellas, jefes…) llega a los vídeos del final y al epílogo.
- 🔎 **Si el juego se para por un archivo que falta, el registro dice cuál** buscaba.

- 🏎️ **Dibujar es más rápido:** los índices de cada primitiva (el juego manda unas 39 000 por fotograma) se escriben
  directamente en su sitio en vez de construirse aparte y copiarse. Procesar el flujo de dibujo bajó de 17,4 a 14,8 ms
  por fotograma en el jardín del castillo (−15 %), comprobado con una prueba que lo compara con el método anterior en
  21 490 casos y con los 44 escenarios. Sin medir todavía en un teléfono.
- 📈 **Contador de fps nuevo:** una placa sobre la esquina de la pantalla, también en pantalla completa, con los
  fotogramas que la página pinta de verdad en el último segundo, en verde, ámbar o rojo según la velocidad, y una
  gráfica de los últimos 24 segundos. Se oculta con su botón y la página lo recuerda. En los móviles, los botones de
  la pantalla ya no se parten en dos líneas.
- 🎬 **Vídeos del juego:** los vídeos THP se reproducen con el decodificador de Nebula. En WebAssembly no existe su
  instrucción de multiplicar y sumar exacta, así que se calcula de otra forma con el mismo resultado: probado contra
  la biblioteca de C en 3 millones de casos, con los mismos píxeles en el navegador que en nativo y frente a ffmpeg
  con fotogramas reales.
- 🏃 **El hilo del juego trabaja un 20 % menos:** el registro de diagnóstico de las últimas llamadas al host leía el
  reloj del navegador miles de veces por fotograma; ahora usa los retrazados contados.
- 🖼️ **Cada fotograma llega a la pantalla sin copias de más:** el motor lo deja en memoria compartida y la página lo
  pinta desde allí, en vez de copiarlo y clonarlo en un mensaje. En el entorno de desarrollo, terminar cada fotograma
  pasó de 15,2 ms a 9,8 ms en el jardín del castillo (sin medir todavía en un teléfono).
- ⏱️ **Arreglado el cuelgue a toda velocidad:** el juego calcula cuánto tarda cada fotograma con el tiempo entre dos
  retrazados de la pantalla. El motor entregaba seguidos los que se acumulaban mientras el juego estaba ocupado, y el
  reloj del navegador, de microsegundos, daba el mismo instante a los dos: el intervalo salía 0 y el bucle principal
  del juego (`MainLoopFramework::calcCombinationRatio`) no acababa nunca. Ahora el reloj del motor no repite nunca un
  valor, como el de la consola, sin tocar el código del juego. Jugando a ciegas, antes se colgaban 3 de 6 giras por
  los 44 escenarios; con el arreglo, 0 de 8 (352 paradas). Una prueba nueva lee el reloj un millón de veces: sin el arreglo, 396.780
  lecturas repetían valor; con él, ninguna.
- 💥 **El motor ya no muere tras varias galaxias:** la lista de *shaders* que se guarda para la pantalla de carga se
  creaba en el hilo del juego con su propio gestor de memoria, que a veces devolvía la dirección 0: la lista se
  escribía encima de datos del motor, y tras unas cuantas galaxias el motor moría (`table index is out of bounds`,
  en *CocoonExGalaxy*). Ahora usa la memoria del host; una prueba nueva lo comprueba.
- 🧾 **Los errores del motor traen su pila** en el registro, para saber dónde fue.
- 🕹️ **El modo diagnóstico recibe los controles:** el hilo del mando no llegaba a arrancar (no quedaban hilos libres
  para él) y el juego no veía las pulsaciones. Ahora el motor cuenta sus hilos al arrancar y, si faltaran, lo dice.
- 🧠 **Alarma de memoria:** si algo escribe a través de un puntero nulo (lo que mató a *CocoonExGalaxy*), el registro lo
  dice (`[host] memory error`).
- 🔎 **El aviso de bloqueo dice qué hizo el juego por última vez** (el objeto que creaba, el escenario, la GX…), para
  localizar cuelgues que no dejan error.
- ⏱️ **Cargas medidas:** de media 1,3 s de trabajo del propio juego por galaxia; con gráficos, el resto es esperar al
  renderizador.
- 🎮 **Mandos físicos** (Gamepad API, distribución estándar); probados con un mando simulado, falta uno real.
- 🧊 **EggStarGalaxy ya no se cuelga:** el juego manda una tira de triángulos de 0 vértices, y Aurora reservaba unos
  4 GB para ella (parche 0025).
- 🎨 **Una advertencia en lugar de una parada:** una etapa de textura que lee coordenadas que nadie genera ya no
  detiene el renderizador (parche 0022).
- ⏳ **Pantalla de carga:** pasos reales del arranque y una barra de shaders. Mientras juegas se guarda la lista de
  *pipelines* que usa el juego, y en la siguiente sesión se preparan antes de empezar: al entrar en una galaxia ya
  conocida, se pasa de crear 62 en mitad del juego a 0. Una lista dañada se rechaza y nunca impide arrancar.
- 🔎 **Registro de vigía:** si el juego se cuelga, sus informes siguen llegando a la página por memoria compartida, y
  el aviso de bloqueo dice en qué servicio del motor está el juego, en qué orden gráfica está Aurora, cuántas veces
  cambió de hilo y si espera algo o da vueltas en un bucle.
- 📏 **Medidas:** cada carga de escenario dice cuánto tardó y cuánto fue disco y *pipelines*.
- 🗺️ **Gira de galaxias** (`?tour=Galaxia:misión,…`): el motor cambia de galaxia solo, para buscar fallos galaxia a
  galaxia sin jugar hasta cada una.
- 📺 **Panel para directos:** [`overlay.html`](https://gonzaloprogame.github.io/Super-Mario-Galaxy-Web/overlay.html),
  para Streamlabs u OBS, con el avance del port y la terminal de desarrollo en vivo
  ([`docs/DIRECTO.md`](docs/DIRECTO.md)).

## 🆕 Novedades de la 0.1.1-experimental

Una versión de mantenimiento, a partir de una auditoría del código con
[Ponytail](https://github.com/DietrichGebert/ponytail):

- 💾 **Partidas más seguras:** la copia de la partida se carga entera o nada (antes, una copia dañada podía
  sustituirse en el siguiente guardado por una memoria a medias), y cada sesión guarda aparte la partida de la que
  parte (`RMGE01.anterior` en IndexedDB).
- ⏸️ **Menos parones al cargar:** la cola entre el juego y el renderizador es cuatro veces más grande; al llenarse
  paraba el juego entero, sonido incluido.
- 🧪 **Pruebas nuevas:** la carga de la partida (todo o nada) y el sonido (orden de bytes, vuelta del anillo, anillo
  lleno), ambas comprobadas contra el fallo que vigilan.
- 🧹 **Limpieza:** una sola conexión a IndexedDB, el volumen sin temporizador, CSS que sobraba y un error falso
  (`0x08000000`) que salía en todos los registros.

## 🆕 Novedades de la 0.1.0-experimental

- 🎨 **El nivel se ve completo:** corregidos el *clear quad* del EFB (parche 0016) y las matrices cargadas por índice
  (parche 0018) en Aurora.
- 🔊 **Sonido:** el mezclador JAudio de Nebula y un `AudioWorklet`.
- 🚀 **Arranque rápido:** el lector RVZ lee la imagen en bloques de 1 MB (en Android, las lecturas sumaban 85 s).
- ⚡ **Rendimiento:** los datos de cada fotograma ya no copian 71 MB (parche 0019); procesado del flujo GX un 40 %
  más rápido (parche 0020).
- 💎 **Interfaz nueva:** pantalla completa, volumen, zona para soltar el archivo y registro plegable.

## 🗺️ Próximos pasos

- [x] Comprobar en el PC del usuario que el cuelgue del libro del prólogo ya no sale (pasa entero en un primer intento).
- [x] Recorrer los 44 escenarios con la gira de prueba y arreglar lo que se pare (los 44 cargan y dibujan).
- [x] Recorrer todas las misiones a las que se puede entrar (105) y la historia hasta el final con ganchos de prueba.
- [ ] **Para la 1.0.0:** una partida real de principio a fin ([lista](docs/PRUEBA_DE_PARTIDA.md)).
- [ ] Jugar cada galaxia de principio a fin.
- [ ] Oír y ajustar el sonido en dispositivos reales.
- [ ] Más fotogramas por segundo en teléfonos.
- [x] Vídeos THP.
- [x] Pantalla de carga con los shaders guardados.
- [x] Mandos físicos (Gamepad API); falta probarlos con un mando real.
- [ ] Versiones PAL y japonesa.

La hoja de ruta completa está en [`docs/HOJA_DE_RUTA.md`](docs/HOJA_DE_RUTA.md).

---

## 🛠️ Compilar desde el código

```sh
source <emsdk>/emsdk_env.sh                     # Emscripten 6.0.13
tools/fetch_sources.sh                          # fuentes de referencia en third_party/ (revisiones fijas)
tools/build_web.sh                              # compila y monta el sitio en build/site
python3 tools/serve.py 8080 build/site          # http://127.0.0.1:8080 (con COOP/COEP)
```

Pruebas:

```sh
web/tests/run_os_tests.sh                       # capa nativa en wasm (Node)
web/tests/run_rvz_tests.sh                      # lector RVZ (necesita cargo)
node web/tests/browser_smoke.mjs                # la página y el motor en Chromium
node web/tests/bridge_smoke.mjs build/site/bridge   # GX del juego -> Aurora, en Chromium
web/tests/run_index_writer_test.sh              # índices de Aurora (parche 0027), nativo y wasm
```

Con tu disco (los informes y capturas se quedan en la carpeta de salida; no los subas):

```sh
node tools/galaxy_tour.mjs --disc <tu .rvz> --stages tools/routes/misiones.txt --out <carpeta>   # misiones
node tools/story_route.mjs --disc <tu .rvz> --route tools/routes/historia.txt --out <carpeta>   # la historia
tools/code_index.sh check web/host/headless_host.c   # análisis C/C++ local con clangd, como wasm32
```

Versiones y dependencias en [`docs/ENTORNO.md`](docs/ENTORNO.md).

## 📚 Documentación

| Documento | Contenido |
|---|---|
| [`docs/MOTOR_WEB.md`](docs/MOTOR_WEB.md) | El motor con el juego real: hallazgos, correcciones y rendimiento |
| [`docs/ARQUITECTURA_WEB.md`](docs/ARQUITECTURA_WEB.md) | Arquitectura del port |
| [`docs/PUENTE_FIFO.md`](docs/PUENTE_FIFO.md) | El flujo GX del juego dibujado por Aurora, y los parches de Aurora |
| [`docs/BACKEND_WEBGPU.md`](docs/BACKEND_WEBGPU.md) | Aurora sobre el WebGPU del navegador |
| [`docs/RVZ.md`](docs/RVZ.md) | Lectura de la imagen RVZ |
| [`docs/COMPILACION_WASM.md`](docs/COMPILACION_WASM.md) | Compilación a wasm: resultados y errores |
| [`docs/DIAGNOSTICO.md`](docs/DIAGNOSTICO.md) | Análisis de Petari y Nebula |
| [`docs/ARCHIVOS_DEL_JUEGO.md`](docs/ARCHIVOS_DEL_JUEGO.md) | Cómo aportar legalmente los archivos del juego |
| [`docs/ENTORNO.md`](docs/ENTORNO.md) | Herramientas e instalación |
| [`docs/HOJA_DE_RUTA.md`](docs/HOJA_DE_RUTA.md) | Hitos y próximos pasos (el hito 7, por partes) |
| [`docs/PRUEBA_DE_PARTIDA.md`](docs/PRUEBA_DE_PARTIDA.md) | Lista para una partida real: lo que falta para la 1.0.0 |
| [`docs/HERRAMIENTAS_WII.md`](docs/HERRAMIENTAS_WII.md) | Herramientas de la comunidad para Wii y Galaxy, comprobadas |
| [`docs/PROGRESO_AUTONOMO.md`](docs/PROGRESO_AUTONOMO.md) | El registro de trabajo, por bloques, con cada medida y prueba |
| [`tools/perf/LEEME.md`](tools/perf/LEEME.md) | Cómo perfilar el motor |
| [`docs/DIRECTO.md`](docs/DIRECTO.md) | El panel para directos y la terminal en vivo |

## 🗂️ Estructura

| Ruta | Contenido |
|---|---|
| `web/shell/` | La página: interfaz, controles, presentación y sonido |
| `web/host/` | El host de `nebula_game_api.h`: disco RVZ, NAND, Wiimote, audio y puente a Aurora |
| `web/aurora/` | Aurora para el navegador: CMake y parches |
| `web/platform/` | Capa de plataforma web (sustitutos de la capa nativa de Nebula) |
| `web/game/`, `web/engine/`, `web/cmake/` | Compilación del módulo de juego y del motor |
| `web/bridge/`, `web/tests/` | Pruebas |
| `tools/` | Descarga de fuentes, compilación, servidor, giras de prueba y utilidades |
| `tools/routes/` | Rutas de prueba: las misiones que existen y la historia |
| `tools/perf/` | Herramientas de perfil del motor |
| `third_party/` | Copias de referencia sin modificar (no versionadas) |

## 🤝 Contribuir

¡Toda ayuda es bienvenida! Probar en tu dispositivo y contar cómo va, informar de fallos con el registro, revisar
la documentación o mejorar el código. Dos normas: **nunca** compartas archivos del juego, y respeta las licencias y
las normas de contribución de los proyectos de los que depende este (en especial, las de Petari).

## 💜 Créditos

- [**Petari**](https://github.com/SMGCommunity/Petari): la decompilación de *Super Mario Galaxy* (CC0 1.0).
- [**Nebula**](https://github.com/keepvaibin/nebula): el fork nativo, su SDK y su mezclador de audio (GPL-3.0).
- [**Aurora**](https://github.com/encounter/aurora): la implementación de GX sobre WebGPU (MIT).
- [**Dolphin**](https://dolphin-emu.org/): el formato RVZ · [**Zstandard**](https://github.com/facebook/zstd).
- [**Emscripten**](https://emscripten.org/): la compilación a WebAssembly.
- [**coi-serviceworker**](https://github.com/gzuidhof/coi-serviceworker) (MIT): aislamiento entre orígenes en
  GitHub Pages.

---

<div align="center">

**Galaxy Web** es un proyecto de aficionados, sin ánimo de lucro y sin relación con Nintendo.
*Super Mario Galaxy* es una marca de Nintendo. Este proyecto no distribuye ningún recurso del juego.

⭐ Si te gusta el proyecto, ¡dale una estrella al repositorio! ⭐

</div>
