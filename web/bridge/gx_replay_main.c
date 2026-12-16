/* Replays a GX trace (a renderer failure's, copied from the engine's log: web/host/aurora_bridge.cpp) through the same
   bridge to Aurora, without the game: the spans and PE markers in their order. The page (gx_replay.html) writes the
   decoded trace to /trace.bin before main runs (or, for tools/perf/gx_bench.mjs, a capture: /trace.bin and /loops).
   The game's memory is zeros (a texture or array the trace names reads as zero); what a replay shows is whether Aurora
   reads the stream to its end, and what it draws of it.
   Reports {markers, frames, fatal} on globalThis.replay. */
#include <emscripten.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include <nebula_game_api.h>

#include "aurora_bridge.h"

/* The game module's side of the bridge, which a replay has no game for */
void nebula_game_gx_release(size_t size) {
    (void)size; /* the trace's spans stay allocated */
}

void nebula_game_gx_event(int finish, uint16_t token) {
    (void)finish;
    (void)token;
}

/* The game's memory as zeros, at the module's physical layout and sizes (native/sdk/memory.c): MEM1 64 MB, MEM2
   256 MB, the image window 128 MB. With MEM2 at 64 MB, as before, the game's textures and copies above it were "not
   guest memory": a replay skipped them (tools/perf/gx_bench.mjs measured less work than the game's). */
int nebula_game_memory_regions(NebulaGameMemoryRegion* out, int max) {
    static uint8_t* mem1;
    static uint8_t* mem2;
    static uint8_t* image;
    enum { kMem1Size = 64 << 20, kMem2Size = 256 << 20, kImageSize = 128 << 20 };
    if (mem1 == NULL) {
        mem1 = calloc(1, kMem1Size);
        mem2 = calloc(1, kMem2Size);
        image = calloc(1, kImageSize);
    }
    const NebulaGameMemoryRegion regions[3] = {
        {0x00000000u, kMem1Size, mem1}, {0x10000000u, kMem2Size, mem2}, {0x08000000u, kImageSize, image}};
    for (int i = 0; i < 3 && i < max; i++) {
        out[i] = regions[i];
    }
    return 3;
}

int main(void) {
    FILE* file = fopen("/trace.bin", "rb");
    if (file == NULL) {
        fprintf(stderr, "[replay] no trace\n");
        return 2;
    }
    fseek(file, 0, SEEK_END);
    const long size = ftell(file);
    fseek(file, 0, SEEK_SET);
    uint8_t* trace = malloc((size_t)size);
    if (fread(trace, 1, (size_t)size, file) != (size_t)size) {
        fprintf(stderr, "[replay] the trace cannot be read\n");
        return 2;
    }
    fclose(file);
    if (!smg_bridge_start(1)) {
        fprintf(stderr, "[replay] Aurora did not start\n");
        return 2;
    }
    /* /loops (tools/perf/gx_bench.mjs): the trace given that many times over, a measure of the renderer alone; each
       pass's time in globalThis.replay.loops */
    int loops = 1;
    FILE* loopFile = fopen("/loops", "rb");
    if (loopFile != NULL) {
        if (fscanf(loopFile, "%d", &loops) != 1 || loops < 1) {
            loops = 1;
        }
        fclose(loopFile);
    }
    uint32_t spans = 0, markers = 0, finishes = 0;
    for (int loop = 0; loop < loops; loop++) {
        struct timespec start;
        clock_gettime(CLOCK_MONOTONIC, &start);
        for (long at = 0; at < size;) {
            if (trace[at] == 'S' && at + 5 <= size) {
                const uint32_t length = (uint32_t)trace[at + 1] << 24 | (uint32_t)trace[at + 2] << 16 |
                                        (uint32_t)trace[at + 3] << 8 | trace[at + 4];
                smg_bridge_submit(trace + at + 5, length); /* stays valid: the trace is never freed */
                at += 5 + length;
                spans++;
            } else if (trace[at] == 'M' && at + 4 <= size) {
                const int finish = trace[at + 1] != 0;
                smg_bridge_pe_marker(finish, (uint16_t)(trace[at + 2] << 8 | trace[at + 3]));
                at += 4;
                markers++;
                finishes += finish;
            } else {
                fprintf(stderr, "[replay] the trace is malformed at %ld\n", at);
                return 2;
            }
        }
        if (loop == 0) {
            printf("[replay] %u spans and %u PE markers (%u draw done) given to Aurora\n", spans, markers, finishes);
        }
        /* Every draw done ends a frame: wait for them while they come (a renderer failure is reported to the page
           meanwhile), giving up after 60 s without one */
        for (uint32_t waited = 0, seen = smg_bridge_frames(); smg_bridge_frames() < finishes && waited < 60000; waited++) {
            if (smg_bridge_frames() != seen) {
                seen = smg_bridge_frames();
                waited = 0;
            }
            struct timespec pause = {0, 1000 * 1000};
            nanosleep(&pause, NULL);
        }
        struct timespec end;
        clock_gettime(CLOCK_MONOTONIC, &end);
        const double ms = (double)(end.tv_sec - start.tv_sec) * 1e3 + (double)(end.tv_nsec - start.tv_nsec) / 1e6;
        if (loops > 1) {
            printf("[replay] pass %d: %.1f ms, %.2f ms per frame\n", loop + 1, ms,
                   ms / (double)(finishes / (uint32_t)(loop + 1)));
            char phases[512];
            smg_bridge_phase_times(phases, sizeof(phases)); /* the render thread's phases over this pass */
            printf("[replay] pass %d phases: %s\n", loop + 1, phases);
            MAIN_THREAD_ASYNC_EM_ASM({ (globalThis.replay.loops = globalThis.replay.loops || []).push($0); }, ms);
        }
        if (smg_bridge_frames() < finishes) {
            break;
        }
    }
    printf("[replay] Aurora drew %u of %u frames\n", smg_bridge_frames(), finishes);
    MAIN_THREAD_ASYNC_EM_ASM({ globalThis.replay.frames = $0; globalThis.replay.expected = $1; }, smg_bridge_frames(),
                             finishes);
    /* Not exit(): with Aurora's thread alive, exit's C++ static destructors wait forever on the page's thread, which
       then stops answering (docs/PUENTE_FIFO.md). The page keeps showing the last frame. */
    for (;;) {
        struct timespec pause = {1, 0};
        nanosleep(&pause, NULL);
    }
}
