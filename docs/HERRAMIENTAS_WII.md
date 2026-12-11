# Herramientas de la comunidad para Wii y Super Mario Galaxy

Repositorios útiles para este port y para cualquier juego de Wii o GameCube, buscados en diciembre de 2026. Cada
enlace sale de una búsqueda o de una página leída de verdad (fuentes al final). Donde no se ha comprobado la licencia,
se dice. «Todos» los repositorios no se pueden listar: hay miles de copias y proyectos abandonados. Aquí está lo que la
comunidad usa y mantiene.

**Normas que siguen valiendo con estas herramientas:**
- Ninguna trae archivos de Nintendo, ni este repositorio los incluirá: cada persona usa su propia copia del juego.
- Petari prohíbe aportar código de descompilación generado por IA. Las herramientas de descompilación de la tabla son
  para personas; este proyecto no aporta código de descompilación.
- Licencias distintas: este repositorio es GPL-3.0. Antes de copiar código de cualquiera de ellas, comprueba que su
  licencia es compatible. Enlazar o usar una herramienta no obliga a nada.

Leyenda: ✅ ya la usa este proyecto · ⭐ especialmente útil para este port.

## 1. La base de este port

| Herramienta | Repositorio | Para qué sirve | Licencia |
|---|---|---|---|
| ✅ Petari | https://github.com/SMGCommunity/Petari | Descompilación de Super Mario Galaxy 1 | CC0 |
| ✅ Nebula | https://github.com/keepvaibin/nebula | Compila el juego entero a código nativo sobre Petari | GPL-3.0 |
| ✅ Aurora | https://github.com/encounter/aurora | Capa de compatibilidad GX de GameCube y Wii (aquí, sobre WebGPU) | MIT |
| Garigari | https://github.com/SMGCommunity (organización) | Descompilación de Super Mario Galaxy 2, en curso | sin comprobar |

## 2. Descompilación y análisis de código

| Herramienta | Repositorio | Para qué sirve | Licencia |
|---|---|---|---|
| ⭐ decomp-toolkit (dtk) | https://github.com/encounter/decomp-toolkit | Parte el DOL en objetos, genera el enlazado; lee discos (ISO, WIA/RVZ, WBFS, CISO, NFS, GCZ) | Apache-2.0 |
| dtk-template | https://github.com/encounter/dtk-template | Plantilla para empezar una descompilación con dtk | sin comprobar |
| ⭐ objdiff | https://github.com/encounter/objdiff | Compara objetos compilados con los originales, función a función | Apache-2.0 / MIT (según fuente) |
| decomp.me | https://github.com/decompme/decomp.me | Web colaborativa para casar funciones | MIT |
| Ghidra GameCube Loader | https://github.com/Cuyler36/Ghidra-GameCube-Loader | Carga DOL, REL y volcados de RAM en Ghidra, con mapas de símbolos | Apache-2.0 |
| ida-wii-loaders | https://github.com/jamchamb/ida-wii-loaders | Cargadores de DOL y REL para IDA Pro | sin comprobar |
| HopperPPC-Plugin | https://github.com/Sappharad/HopperPPC-Plugin | DOL y REL en Hopper | sin comprobar |
| ppcdis | https://github.com/SeekyCt/ppcdis | Desensamblado de PowerPC para descompilaciones | sin comprobar |

Otras descompilaciones de GameCube y Wii con el mismo método (útiles como referencia de bibliotecas compartidas,
JSystem, RVL SDK): Wind Waker `zeldaret/tww`, Twilight Princess `zeldaret/tp`, Super Mario Sunshine `doldecomp/sms`,
Melee `doldecomp/melee`, Skyward Sword `lepelog/ss-dtk`, Mario Kart Double Dash `doldecomp/mkdd`, Metroid Prime
`PrimeDecomp/prime`, Pikmin 2 `projectPiki/pikmin2`, Mario Party 4 `mariopartyrd/marioparty4` (completa). Lista
completa en https://github.com/command-tab/awesome-gamecube-development.

## 3. Discos e imágenes

| Herramienta | Repositorio | Para qué sirve | Licencia |
|---|---|---|---|
| ⭐ nod-rs (nodtool) | https://github.com/encounter/nod-rs | Biblioteca y herramienta para leer, convertir y verificar ISO, WIA/RVZ, WBFS | sin comprobar |
| Wiimms ISO Tools (wit) | https://github.com/Wiimm/wiimms-iso-tools | Extraer, comprobar y convertir discos de Wii (ISO, WBFS, WIA, CISO, WDF, GCZ) | GPL-2.0 |
| Dolphin | https://github.com/dolphin-emu/dolphin | El emulador; su herramienta convierte discos a RVZ (el formato que lee esta página) | GPL-2.0 o posterior |

## 4. Formatos de archivo del juego

| Herramienta | Repositorio | Formatos | Licencia |
|---|---|---|---|
| ⭐ WiiExplorer | https://github.com/SuperHackio/WiiExplorer | Archivos RARC y U8 | sin comprobar |
| Wiimms SZS Tools (wszst) | https://github.com/Wiimm/wiimms-szs-tools | SZS/Yaz0, U8 y formatos de Mario Kart Wii | GPL-2.0 |
| ⭐ pyjmap | https://github.com/SunakazeKun/pyjmap | BCSV/JMap (las tablas de Galaxy), CSV ↔ BCSV | sin comprobar |
| pygapa | https://github.com/SunakazeKun/pygapa | Partículas y efectos (Effect.arc) | sin comprobar |
| ⭐ j3dview | https://github.com/RenolY2/j3dview | Ver modelos BMD/BDL y sus animaciones (BCK, BTK, BRK, BTP, BVA, BPK) | sin comprobar |
| SuperBMD | https://github.com/RenolY2/SuperBMD | BMD/BDL ↔ DAE/FBX | sin comprobar |
| j3d-animation-editor | https://github.com/tarsa129/j3d-animation-editor | Animaciones J3D (BCK) desde FBX, BVH | sin comprobar |
| btk-conv / bark-conv | https://github.com/RenolY2/btk-conv · https://github.com/RenolY2/bark-conv | BTK y BRK ↔ JSON | sin comprobar |
| NeoKclCreate | https://github.com/SuperHackio/NeoKclCreate | Colisiones KCL y PA desde OBJ | sin comprobar |
| pyKCLCreate | https://github.com/gayfrogog/pyKCLCreate | Colisiones KCL y PA (Python) | sin comprobar |
| Tomato | https://github.com/ZyphronG/Tomato | Textos BMG y TBL de Galaxy 1 ↔ XML | sin comprobar |
| MSBT_Editor | https://github.com/penguin117117/MSBT_Editor | Textos MSBT y MSBF (Galaxy 2) | sin comprobar |
| BRFNTify Next | https://github.com/RoadrunnerWMC/BRFNTify-Next | Fuentes NW4R (BRFNT) | sin comprobar |
| Switch Toolbox | https://github.com/KillzXGaming/Switch-Toolbox | Muchos formatos; en Wii, diseños BRLYT/BRLAN | GPL-3.0 |
| BrawlCrate | https://github.com/JadedSpacies/BrawlCrate | BRRES (MDL0, TEX0, CHR0…) de juegos de Wii | sin comprobar |
| THP-Converter | https://github.com/Lord-Giganticus/THP-Conveter | Vídeos THP ↔ MP4 | sin comprobar |

## 5. Sonido

| Herramienta | Repositorio | Para qué sirve | Licencia |
|---|---|---|---|
| ⭐ vgmstream | https://github.com/vgmstream/vgmstream | Reproduce y decodifica AST, BRSTM y cientos de formatos de juegos (solo decodifica) | sin comprobar |
| Nintendo-AST-Creator | https://github.com/gheskett/Nintendo-AST-Creator | WAV → AST con bucle (la música de Galaxy) | sin comprobar |
| revolution | https://github.com/Extrasklep/revolution | BRSTM: decodificar y codificar (C++) | sin comprobar |
| VGAudio | https://github.com/masagrator/VGAudio | BRSTM y otros (no AST) | sin comprobar |

## 6. Editores y modificaciones de Super Mario Galaxy

| Herramienta | Repositorio | Para qué sirve | Licencia |
|---|---|---|---|
| Whitehole Despaghettification | https://github.com/SunakazeKun/Whitehole-Despaghettification | Editor de niveles de Galaxy 1 y 2, con editor BCSV | sin comprobar |
| Whitehole Neo | SMGCommunity/Whitehole-Neo (visto solo a través de un espejo) | Reescritura más estable de Whitehole | sin comprobar |
| Whitehole (original) | https://github.com/Arisotura/Whitehole (citado en índices) · https://github.com/TheSunCat/Whitehole | El editor original y una copia mantenida | sin comprobar |
| Launch Cam Plus | https://github.com/SuperHackio/LaunchCamPlus | Cámaras de ambos juegos | sin comprobar |
| Scenaristar | https://github.com/SuperHackio/Scenaristar | Escenarios de Galaxy 2 | sin comprobar |
| Takochu | https://github.com/shibbo/Takochu | Editor de niveles (archivado) | sin comprobar |
| Syati | https://github.com/SunakazeKun/Syati | Código propio para Galaxy 2 (cabeceras, cargador) | sin comprobar |
| Galaxy Level Engine | https://github.com/SuperHackio/GalaxyLevelEngine | Ampliación de Galaxy 2 | sin comprobar |
| SMG2 Project Template | https://github.com/SunakazeKun/SMG2-Project-Template | Plantilla de ampliación de Galaxy 2 | sin comprobar |
| SlideCalculator | https://github.com/Gabbo089/SlideCalculator | Complemento de Blender: curvas → coordenadas de Whitehole | sin comprobar |
| ⭐ noclip.website | https://github.com/magcius/noclip.website | Visor web de niveles de muchos juegos, Galaxy incluido (TypeScript, WebGL/WebGPU): referencia de render en el navegador | sin comprobar |
| Base de datos de objetos | https://smgcommunity.github.io/galaxydatabase | Qué hace cada objeto de los niveles | — |

## 7. Parches de disco y código

| Herramienta | Repositorio | Para qué sirve | Licencia |
|---|---|---|---|
| Riivolution | https://riivolution.github.io/wiki/Riivolution (código de AerialX, enlazado desde su wiki) | Aplicar parches a un juego sin tocar el disco | sin comprobar |
| RiivolutionIsoBuilder | https://github.com/Asu-chan/RiivolutionIsoBuilder | Aplicar un XML de Riivolution a una ISO | sin comprobar |
| Wiinject | https://github.com/haroohie-club/Wiinject | Ensambla código PowerPC como parches de memoria de Riivolution | sin comprobar |

## 8. Homebrew y desarrollo para la consola

| Herramienta | Repositorio | Para qué sirve | Licencia |
|---|---|---|---|
| libogc (devkitPro) | https://github.com/devkitPro/libogc | Biblioteca C para homebrew de Wii y GameCube | sin comprobar |
| GRRLIB | https://github.com/GRRLIB/GRRLIB | Gráficos 2D/3D sobre libogc | sin comprobar |
| Homebrew Channel | https://github.com/fail0verflow/hbc | El canal de homebrew (archivado) | sin comprobar |
| Swiss | https://github.com/emukidid/swiss-gc | Utilidad todo en uno de GameCube | sin comprobar |

## Qué puede aportar cada una a este port

- **Ya en uso:** Petari, Nebula y Aurora (`tools/fetch_sources.sh`). El lector de RVZ de la página es propio
  (`web/host/rvz_reader.c`) y sigue el formato de Dolphin.
- **Para diagnosticar:** objdiff y el Ghidra GameCube Loader, para comparar con el binario original cuando el motor y
  la consola se comportan distinto. vgmstream sirve para comprobar si un fallo de sonido está en el juego o en la
  mezcla web.
- **Para la parte gráfica:** noclip.website es la referencia más cercana: dibuja los niveles de Galaxy en el
  navegador. j3dview muestra un modelo concreto cuando hay que aislar un error de dibujo.
- **Para las pruebas:** pyjmap y WiiExplorer leen las tablas y archivos del juego del usuario, en su equipo, sin
  subir nada; con ellos una prueba podría listar qué escenarios y misiones existen.

## Fuentes

- Lista de herramientas de Luma's Workshop: https://lumasworkshop.com/wiki/Tools_and_Resources
- awesome-gamecube-development: https://github.com/command-tab/awesome-gamecube-development
- decomp-toolkit: https://github.com/mattbruv/decomp-toolkit · https://awesome.ecosyste.ms/projects/github.com%2Fencounter%2Fdecomp-toolkit
- objdiff: https://www.github.com/encounter/objdiff
- nod-rs: https://github.com/encounter/nod-rs
- Aurora: https://awesome.ecosyste.ms/projects/github.com%2Fencounter%2Faurora
- Petari y SMGCommunity: https://github.com/smgcommunity/petari · https://www.github.com/SMGCommunity
- Whitehole: https://github.com/TheSunCat/Whitehole · https://gamebrew.org/wiki/Whitehole_Wii
- Wiimms: https://wit.wiimm.de · https://gamebrew.org/wiki/Wiimms_SZS_Tools
- Dolphin: https://en.wikipedia.org/wiki/Dolphin_(emulator)
- noclip.website: https://github.com/magcius/noclip.website/blob/master/README.md
- BrawlCrate: https://github.com/JadedSpacies/BrawlCrate
- libogc: https://github.com/devkitPro/libogc
- vgmstream: https://github.com:443/vgmstream/vgmstream
- Ghidra GameCube Loader: https://awesome.ecosyste.ms/projects/github.com%2Fcuyler36%2Fghidra-gamecube-loader
- Riivolution: https://riivolution.github.io/wiki/Riivolution · https://github.com/Asu-chan/RiivolutionIsoBuilder
- Switch Toolbox: https://awesome.ecosyste.ms/projects/github.com%2FKillzXGaming%2FSwitch-Toolbox
- decomp.me: https://www.github.com/decompme/decomp.me
