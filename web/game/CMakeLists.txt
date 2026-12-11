# El módulo de juego (Petari, fork de Nebula, más la capa SDK nativa de Nebula) compilado a wasm32 con Emscripten.
# Reproduce las opciones de third_party/nebula/native/CMakeLists.txt; las diferencias de la plataforma web están
# marcadas y se documentan en docs/COMPILACION_WASM.md.
cmake_minimum_required(VERSION 3.24)
project(SmgWebGame LANGUAGES C CXX)

if(NOT EMSCRIPTEN)
    message(FATAL_ERROR "Configura con emcmake cmake (toolchain de Emscripten).")
endif()

include("${CMAKE_CURRENT_SOURCE_DIR}/../cmake/SmgGame.cmake")
set(nebula "${SMG_NEBULA_NATIVE}")
set(petari "${SMG_PETARI}")
if(NOT EXISTS "${petari}/src/Game/System/GameSystem.cpp")
    message(FATAL_ERROR "No se encuentra ${petari}: ejecuta tools/fetch_sources.sh")
endif()

# Unidades del juego y del SDK reutilizado: la misma selección que el CMake de Nebula.
file(GLOB_RECURSE game_sources CONFIGURE_DEPENDS
    "${petari}/src/Game/*.cpp" "${petari}/src/Game/*.c"
    "${petari}/src/JSystem/*.cpp" "${petari}/src/JSystem/*.c"
    "${petari}/src/nw4r/*.cpp" "${petari}/src/nw4r/*.c"
    "${petari}/src/RVLFaceLib/*.c" "${petari}/src/RVLFaceLib/*.cpp")
file(GLOB sdk_sources CONFIGURE_DEPENDS
    "${petari}/src/RVL_SDK/gx/*.c"
    "${petari}/src/RVL_SDK/gd/*.c"
    "${petari}/src/RVL_SDK/mem/*.c"
    "${petari}/src/RVL_SDK/kpad/*.c"
    "${petari}/src/RVL_SDK/dvd/dvdfs.c"
    "${petari}/src/RVL_SDK/arc/arc.c"
    "${petari}/src/RVL_SDK/wenc/wenc.c")
list(REMOVE_ITEM sdk_sources "${petari}/src/RVL_SDK/gx/GXFifo.c")
foreach(unit OSThread OSMutex OSMessage OSAlarm OSTime OSArena OSAlloc)
    list(APPEND sdk_sources "${petari}/src/RVL_SDK/os/${unit}.c")
endforeach()
file(GLOB_RECURSE layer_sources CONFIGURE_DEPENDS "${nebula}/sdk/*.cpp" "${nebula}/sdk/*.c")
list(FILTER layer_sources EXCLUDE REGEX "/tests/")

# Sustituciones web de la capa de plataforma (web/platform): cada fichero listado reemplaza al de Nebula.
file(GLOB web_platform_sources CONFIGURE_DEPENDS "${SMG_WEB_PLATFORM}/*.c" "${SMG_WEB_PLATFORM}/*.cpp")
foreach(replacement ${web_platform_sources})
    file(STRINGS "${replacement}" replaces REGEX "^/\\* REPLACES: ")
    if(replaces)
        string(REGEX REPLACE "^/\\* REPLACES: ([^ ]+) .*" "\\1" replaced "${replaces}")
        list(REMOVE_ITEM layer_sources "${nebula}/${replaced}")
    endif()
endforeach()

# Nebula's sdk/memory.c, unchanged, on wasm's linear memory (web/platform/memory_shim_wasm.c).
set_source_files_properties("${nebula}/sdk/memory.c" PROPERTIES
    COMPILE_OPTIONS "-include;${SMG_WEB_PLATFORM}/include/web_memory_shim.h")
# Nebula's sdk/gx/gx_fifo.c, unchanged: its command ring without double mapping (web/platform/gx_fifo_shim_wasm.c).
set_source_files_properties("${nebula}/sdk/gx/gx_fifo.c" PROPERTIES
    COMPILE_OPTIONS "-include;${SMG_WEB_PLATFORM}/include/web_gx_fifo_shim.h")

add_library(smg_game STATIC
    ${game_sources}
    ${sdk_sources}
    ${layer_sources}
    ${web_platform_sources}
    "${nebula}/msl/src/msl_runtime.c")

smg_game_options(smg_game)

# ---- Host headless (web/host/headless_host.c): primera prueba de ejecución del módulo completo ----
# Lee game.pak o la imagen RVZ del usuario (web/host/rvz_reader.c, con el descompresor de zstd).
include("${CMAKE_CURRENT_SOURCE_DIR}/../cmake/Zstd.cmake")
add_executable(smg_headless "${CMAKE_CURRENT_SOURCE_DIR}/../host/headless_host.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/../host/host_services.c" "${CMAKE_CURRENT_SOURCE_DIR}/../host/rvz_reader.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/../host/console_services.c")
target_include_directories(smg_headless PRIVATE "${nebula}/include")
target_compile_options(smg_headless PRIVATE -pthread)
target_link_libraries(smg_headless PRIVATE smg_game smg_zstd)
# smg_headless.js.symbols (not published): the function names of a stack in Node, where an access out of bounds is a
# RuntimeError with its stack (in Chromium the same access killed the page: docs/PROGRESO_AUTONOMO.md, block 21)
target_link_options(smg_headless PRIVATE ${SMG_WEB_LINK_OPTIONS} -sNODERAWFS -sENVIRONMENT=node --emit-symbol-map)
# SMG_SAFE_HEAP=ON (diagnosis only, never published): every load and store of the Node host checked by Emscripten, so
# a write through a null pointer stops with its stack instead of corrupting the module's data (docs/PROGRESO_AUTONOMO.md,
# block 24). Only a relink: cmake -DSMG_SAFE_HEAP=ON build/all && ninja -C build/all smg_headless
option(SMG_SAFE_HEAP "Node host with Emscripten's SAFE_HEAP=2 (diagnosis)" OFF)
if(SMG_SAFE_HEAP)
    # 2: unaligned accesses (legal on the console) only warned; ASSERTIONS: SAFE_HEAP=2 calls warnOnce, defined only with it
    target_link_options(smg_headless PRIVATE -sSAFE_HEAP=2 -sASSERTIONS=1)
    target_compile_definitions(smg_headless PRIVATE SMG_SAFE_HEAP=1)
endif()

# Variante para navegador del mismo host: el programa se ejecuta dentro de un Worker dedicado (web/shell/boot_worker.post.js),
# que puede bloquear (Atomics.wait) y lee el game.pak del usuario por trozos (WORKERFS), sin copiarlo a memoria.
# Requiere aislamiento de origen cruzado (COOP/COEP) para SharedArrayBuffer.
add_executable(smg_headless_web "${CMAKE_CURRENT_SOURCE_DIR}/../host/headless_host.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/../host/host_services.c" "${CMAKE_CURRENT_SOURCE_DIR}/../host/rvz_reader.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/../host/console_services.c")
target_include_directories(smg_headless_web PRIVATE "${nebula}/include")
target_compile_options(smg_headless_web PRIVATE -pthread)
target_link_libraries(smg_headless_web PRIVATE smg_game smg_zstd)
target_link_options(smg_headless_web PRIVATE ${SMG_WEB_LINK_OPTIONS}
    -sENVIRONMENT=worker -sMODULARIZE -sEXPORT_NAME=createSmgModule -sINVOKE_RUN=0
    -lworkerfs.js "-sEXPORTED_RUNTIME_METHODS=['callMain','FS','WORKERFS']"
    "--extern-post-js=${CMAKE_CURRENT_SOURCE_DIR}/../shell/boot_worker.post.js"
    # smg_headless_web.js.symbols (not published): wasm function indices to names (tools/wasm_symbols.py), for a stack
    # or a profile of the diagnostic mode, where the game runs at full speed
    --emit-symbol-map)
set_property(TARGET smg_headless_web APPEND PROPERTY LINK_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/../shell/boot_worker.post.js")

# THP movies in the diagnostic hosts too (SMG_HOST_THP: Nebula's decoder behind web/host/thp_video.cpp, as in smg_web):
# the game's movie player waits for each frame to be decoded, and without a decoder the story's movies never ended, so
# the ending (its movies, then its credits, messages and save) could not be run where the game runs at full speed
# (docs/PROGRESO_AUTONOMO.md, block 25). web/host/compat first: its fused_multiply_add.h replaces Nebula's x86 one.
foreach(target smg_headless smg_headless_web)
    target_sources(${target} PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/../host/thp_video.cpp"
        "${nebula}/../runtime/src/native_thp_video.cpp")
    target_include_directories(${target} PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/../host/compat" "${nebula}/../runtime/include")
    target_compile_definitions(${target} PRIVATE SMG_HOST_THP=1)
    set_target_properties(${target} PROPERTIES CXX_STANDARD 20)  # the decoder's std::span
    smg_ppc_divide(${target})
endforeach()
