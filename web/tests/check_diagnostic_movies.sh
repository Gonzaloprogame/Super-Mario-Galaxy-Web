#!/bin/sh
# Los hosts de diagnóstico (smg_headless y smg_headless_web) llevan el decodificador de vídeos THP (SMG_HOST_THP,
# web/game/CMakeLists.txt). Sin él, el reproductor del juego espera cada fotograma y un vídeo no acaba nunca: el final
# del juego (sus vídeos, luego los créditos, los avisos y el guardado) no se podía recorrer en el modo de diagnóstico,
# el único que corre a toda velocidad en el contenedor (docs/PROGRESO_AUTONOMO.md, bloque 25).
# Comprueba, en el mapa de símbolos de cada binario enlazado, el servicio del host y el decodificador de Nebula
# (su decode_huffman). El recorrido completo, con el disco del usuario, es tools/story_route.mjs en modo diagnostic.
#   web/tests/check_diagnostic_movies.sh [directorio de compilación]   (por defecto build/all)
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
BUILD=${1:-$ROOT/build/all}
status=0
for name in smg_headless smg_headless_web; do
    map=$BUILD/game/$name.js.symbols
    if [ ! -f "$map" ]; then
        echo "FAIL: falta $map (ninja -C $BUILD $name)"
        status=1
        continue
    fi
    if grep -q ':svc_thp_video_decode$' "$map" && grep -q 'decode_huffman(' "$map"; then
        echo "ok: $name decodifica los vídeos del juego"
    else
        echo "FAIL: $name no lleva el decodificador THP (el juego esperaría para siempre en sus vídeos)"
        status=1
    fi
done
exit $status
