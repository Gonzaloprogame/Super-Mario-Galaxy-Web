/* Aurora as the renderer of the game's GX stream (web/host/aurora_bridge.cpp). */
#pragma once

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* Starts the render thread: it owns the WebGPU device and Aurora (WebGPU objects belong to the thread that made
   them). Returns 1 once Aurora is ready, 0 if it could not start. headless: render the EFB offscreen (tests). */
int smg_bridge_start(int headless);
/* The pipelines the page kept from earlier sessions (Aurora patch 0026): set before smg_bridge_start, which builds them
   before it returns; their progress {phase 0 none / 1 building / 2 done, done, total, rejected} in shared memory; and
   the blob of the pipelines known now, for the page to keep. */
void smg_bridge_set_pipeline_cache(const uint8_t* data, size_t size);
/* The page's «Gráficos»: the EFB's internal resolution (a multiple of the game's, 0.5 to 4) and the multisampling (1
   or 4); before smg_bridge_start */
void smg_bridge_set_graphics(float scale, uint32_t msaa);
uint32_t* smg_bridge_preload_progress(void);
uint32_t smg_bridge_pipeline_cache_count(void);
void smg_bridge_pipeline_cache_export(const uint8_t** data, size_t* size);

/* Before the process exits (any thread but the render thread): the render thread ends its frame, shuts Aurora down
   and returns; then exit() can run the C++ static destructors (with Aurora alive one of them waits forever). */
void smg_bridge_stop(void);

/* What the render thread is doing (its phase and for how long), its queue and counters: one line, for the host's
   report when the game's stream stops. */
void smg_bridge_describe(char* out, size_t size);

/* The largest frame each of Aurora's fixed frame buffers has held so far, in KB, with their sizes: one line. */
void smg_bridge_buffer_peaks(char* out, size_t size);

/* The diagnostic view: each frame, the largest RGBA8 copy the game made, posted to the page ({type: 'debug'}). */
void smg_bridge_set_debug_copies(int on);
/* Diagnostics: the word the page writes the renderer's mask to (AURORA_DEBUG_*, Aurora patch 0017), and the counts of
   the pipeline states built */
int32_t* smg_bridge_render_debug(void);
void smg_bridge_debug_stats(char* out, size_t size);
/* Where the render thread's time went since the last call, per frame drawn */
void smg_bridge_phase_times(char* out, size_t size);
/* Frame pacing since the last call: frames, median and 95th percentile times, the slow ones and where the slowest three
   spent their time (waiting for the game, processing, waiting for the GPU, ending; pipelines, textures). */
void smg_bridge_pacing(char* out, size_t size);

/* The end of the process with Aurora: smg_bridge_stop, then the exit with `code` that the page hears (onExit). */
void smg_bridge_exit(int code);

/* A capture of the GX stream for a measure of the renderer alone: from the next frame, `frames` whole frames, posted to
   the page as {type: 'gxcapture', frames, bytes} (tools/perf/gx_bench.mjs). */
void smg_bridge_gx_capture(uint32_t frames);
/* From the game's simulation thread, in stream order (the host's gx_submit and gx_pe_marker). They do not allocate:
   the game owns operator new on that thread (web/platform/operator_new_wasm.cpp). */
void smg_bridge_submit(const uint8_t* bytes, size_t size);
/* The host's gpu_coherent: the game wrote [physical, physical + size) for the GPU (its cache flushes), in stream order
   with its spans. */
void smg_bridge_coherent(uint32_t physical, uint32_t size);
void smg_bridge_pe_marker(int finish, uint16_t token);
/* The game's lead: PE markers given and not yet answered (the game's pacing, web/platform/gx_pacing_wasm.c). */
unsigned smg_host_gx_markers_behind(void);
/* The host's gx_peek_efb: an EFB pixel (type 0 colour as GXPeekARGB, 1 depth as GXPeekZ) at the stream position of
   draw-sync token `token` (0: where the game peeks), answered from a capture of an earlier frame; 0 until the first. */
uint32_t smg_bridge_peek_efb(uint16_t x, uint16_t y, uint32_t type, uint16_t token);
/* The host's vi_frame: the XFB the VI shows from this retrace (physical address, 0: none) and whether it is black.
   The bridge posts that XFB's display copy to the page (BroadcastChannel "smg-present", web/shell/present.js). */
void smg_bridge_vi_frame(uint32_t xfb, int black);
/* Frames posted to the page. */
uint32_t smg_bridge_presented(void);
/* The frames' slots in shared memory, for the page (web/shell/present.js, attachMemory): a 16-byte header whose word 0
   the page sets to 1 once it reads them, then 3 slots of a 16-byte header (word 0: sequence, odd while written) and
   up to 640 x 576 RGBA rows. Until the page sets that word the frames go in the messages, as before. Allocated by the
   first call (from the host's thread, not the game's). */
uint8_t* smg_bridge_present_memory(void);
/* Of the frames posted, those that went through the shared slots. */
uint32_t smg_bridge_presented_shared(void);
/* The XFB the VI shows (physical address, 0: none). */
uint32_t smg_bridge_vi_xfb(void);
/* Tests: the game's peeks since the last call, and in *captured how many were answered from a capture. */
int smg_bridge_game_peeks(uint32_t* captured);

/* Tests. smg_bridge_frames: frames Aurora has drawn. smg_bridge_set_peeks: EFB points (x, y) whose colour is read at
   each frame's end (GXPeekARGB's 0xAARRGGBB, through Aurora's readback). smg_bridge_get_peeks: 1 and the colours once
   a readback has completed, else 0. */
uint32_t smg_bridge_frames(void);
/* Tests: the frames whose draw-done was answered before Aurora submitted them (all, since block 26) */
uint32_t smg_bridge_done_before_submit(void);
/* The bytes of Aurora's storage buffer (guest arrays and the like) that the last frame drawn used */
uint32_t smg_bridge_last_storage(void);
int smg_bridge_set_peeks(const uint16_t (*points)[2], uint32_t count);
int smg_bridge_get_peeks(uint32_t* argb, uint32_t count);

/* Tests. smg_bridge_set_xfb_probe: a display copy destination (GXCopyDisp, width x height) read back at each frame's
   end. smg_bridge_get_xfb: 1 and the colours (0xAARRGGBB) at the points, once a readback has completed, else 0. */
void smg_bridge_set_xfb_probe(const void* xfb, uint32_t width, uint32_t height);
int smg_bridge_get_xfb(const uint16_t (*points)[2], uint32_t count, uint32_t* argb);

#ifdef __cplusplus
}
#endif
