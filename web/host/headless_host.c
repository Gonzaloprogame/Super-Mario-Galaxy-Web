/* A headless host for the game module on WebAssembly: Nebula's NebulaHostServices (nebula_game_api.h) with no
   renderer, no sound and no input yet (a Wii Remote at rest, the audio interface's clock and a NAND in memory, as
   Nebula's host without a renderer: web/host/console_services.c). It loads the user's game.pak, runs the game, consumes the GX command stream
   without drawing it (counting it), drives the 60 Hz retrace and reports what the game did. It is the first runtime
   check of the web build (docs/COMPILACION_WASM.md), in Node.js and in a browser worker.

   Built with SMG_HOST_AURORA (smg_web, web/engine) it draws: the GX stream, the PE markers, the EFB peeks and the
   VI's frame go to Aurora on the browser's WebGPU (web/host/aurora_bridge.cpp), which posts the XFB the VI shows to
   the page (web/shell/present.js).

   Written in C on purpose: the game module brings the game's own C++ library (MSL), whose std:: templates would merge
   with libc++'s in one wasm binary (Nebula keeps them in separate native modules for that reason).

   Usage (Node.js, built with NODERAWFS):  node smg_headless.js <game.pak> [seconds] */
#include <inttypes.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

#if defined(__EMSCRIPTEN__)
#include <emscripten.h>
#include <emscripten/heap.h>
#endif

#include <nebula_game_api.h>

#include "console_services.h"
#include "host_services.h"
#include "rvz_reader.h"
#if defined(SMG_HOST_AURORA)
#include "audio_output.h"
#include "aurora_bridge.h"
#endif
#if defined(SMG_HOST_AURORA) || defined(SMG_HOST_THP)
#include "thp_video.h"
#endif

/* ---- game.pak: the decrypted game partition at its own offsets (crates/nebula-import) ----
   Or the user's RVZ disc image (Dolphin), whose game partition is read in place (web/host/rvz_reader.c): the same
   bytes, without writing game.pak. */

typedef struct {
    FILE* file;
    RvzReader* rvz; /* NULL: the file is game.pak */
    uint64_t size;
    char id[7];
    uint8_t* fst;
    size_t fst_size;
    uint8_t* dol;
    size_t dol_size;
} Pak;

static Pak sPak;

static uint32_t load_be32(const uint8_t* p) {
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}

/* Every end of the process: with Aurora, its render thread is stopped first (smg_bridge_stop). The page is told the
   code on the presenter's channel (web/shell/present.js) before the exit, and ends the worker itself: Emscripten's
   exit does not always reach the page (onExit). In the real game's first stop, after Aurora had drawn, it did not: the
   worker went on running (the retrace clock reporting), as when exit halts without ending the runtime because something
   keeps it alive. emscripten_force_exit clears that. */
static void host_exit(int code) {
#if defined(SMG_HOST_AURORA)
    smg_bridge_stop();
#endif
#if defined(__EMSCRIPTEN__)
    fprintf(stderr, "[host] exit %d\n", code);
    EM_ASM(
        {
            if (typeof BroadcastChannel !== 'undefined') {
                const channel = new BroadcastChannel('smg-present');
                channel.postMessage({type : 'exit', code : $0});
                channel.close();
            }
        },
        code);
    emscripten_force_exit(code);
#endif
    exit(code);
}

static void die(const char* format, ...) {
    va_list args;
    va_start(args, format);
    fputs("[host] error: ", stderr);
    vfprintf(stderr, format, args);
    fputc('\n', stderr);
    va_end(args);
    host_exit(2);
}

static int read_at(uint64_t offset, void* dst, size_t size) {
    if (offset > sPak.size || sPak.size - offset < size) {
        return 0;
    }
    if (sPak.rvz != NULL) {
        if (!rvz_read(sPak.rvz, offset, dst, size)) {
            fprintf(stderr, "[host] the RVZ image cannot be read: %s\n", rvz_last_error(sPak.rvz));
            return 0;
        }
        return 1;
    }
    if (fseeko(sPak.file, (off_t)offset, SEEK_SET) != 0) {
        return 0;
    }
    return fread(dst, 1, size, sPak.file) == size;
}

static uint8_t* read_block(uint64_t offset, size_t size, const char* what) {
    uint8_t* block = (uint8_t*)malloc(size);
    if (block == NULL || !read_at(offset, block, size)) {
        die("%s cannot be read from the game partition", what);
    }
    return block;
}

/* The checks Nebula's host makes on game.pak (native/host/host_main.cpp, open_pak): the release, then boot.bin's
   offsets of main.dol and the file table, in 4-byte units on Wii discs. */
static void open_pak(const char* path) {
    uint8_t boot[0x440];
    sPak.file = fopen(path, "rb");
    if (sPak.file == NULL) {
        die("%s cannot be opened", path);
    }
    fseeko(sPak.file, 0, SEEK_END);
    sPak.size = (uint64_t)ftello(sPak.file);
    /* What the file is, from its first bytes */
    uint8_t magic[0x424] = {0};
    fseeko(sPak.file, 0, SEEK_SET);
    const size_t got = fread(magic, 1, sizeof(magic), sPak.file);
    if (got >= 4 && (memcmp(magic, "RVZ\x01", 4) == 0 || memcmp(magic, "WIA\x01", 4) == 0)) {
        char error[256];
        sPak.rvz = rvz_open(sPak.file, error, sizeof(error));
        if (sPak.rvz == NULL) {
            die("%s: %s", path, error);
        }
        sPak.size = rvz_partition_size(sPak.rvz);
        fprintf(stderr, "[host] %s: an RVZ image of %s; its game partition is read in place (%" PRIu64 " bytes)\n",
                path, rvz_disc_id(sPak.rvz), sPak.size);
    } else if (got >= 4 && memcmp(magic, "WBFS", 4) == 0) {
        die("%s is a WBFS image, whose game partition is encrypted: convert it to RVZ in Dolphin (or make game.pak "
            "with Nebula's importer, docs/ARCHIVOS_DEL_JUEGO.md)", path);
    } else if (got == sizeof(magic) && load_be32(magic + 0x18) == 0x5D1C9EA3u && load_be32(magic + 0x420) == 0) {
        /* A disc's own header, which (unlike game.pak's boot.bin) does not point to a main.dol: a disc image */
        die("%s is a disc image (ISO), whose game partition is encrypted: convert it to RVZ in Dolphin (or make "
            "game.pak with Nebula's importer, docs/ARCHIVOS_DEL_JUEGO.md)", path);
    }
    if (!read_at(0, boot, sizeof(boot))) {
        die("%s is too short for a game partition", path);
    }
    memcpy(sPak.id, boot, 6);
    sPak.id[6] = 0;
    if (strcmp(sPak.id, "RMGE01") != 0 && strcmp(sPak.id, "RMGP01") != 0 && strcmp(sPak.id, "RMGJ01") != 0) {
        die("%s holds %.6s, not Super Mario Galaxy for North America, Europe or Japan", path, sPak.id);
    }
    const uint64_t dol = (uint64_t)load_be32(boot + 0x420) << 2;
    const uint64_t fst = (uint64_t)load_be32(boot + 0x424) << 2;
    const uint64_t fst_size = (uint64_t)load_be32(boot + 0x428) << 2;
    if (dol + 0x100 > sPak.size || fst + fst_size > sPak.size) {
        die("%s: boot.bin points past the partition", path);
    }
    sPak.fst = read_block(fst, (size_t)fst_size, "the file table");
    sPak.fst_size = (size_t)fst_size;
    uint8_t header[0x100];
    if (!read_at(dol, header, sizeof(header))) {
        die("main.dol's header cannot be read");
    }
    uint64_t end = 0x100;
    for (int s = 0; s < 18; s++) {
        const uint64_t size = load_be32(header + 0x90 + s * 4);
        const uint64_t section_end = (uint64_t)load_be32(header + s * 4) + size;
        if (size != 0 && section_end > end) {
            end = section_end;
        }
    }
    sPak.dol = read_block(dol, (size_t)end, "main.dol");
    sPak.dol_size = (size_t)end;
    fprintf(stderr, "[host] %s: %s, %" PRIu64 " bytes, main.dol %zu bytes, file table %zu bytes\n", path, sPak.id,
            sPak.size, sPak.dol_size, sPak.fst_size);
}

/* ---- what the game did ---- */

static _Atomic uint64_t sGxBytes, sGxSpans, sDiscReads, sDiscBytes, sRetraces, sFrames;
static _Atomic uint32_t sPeMarkers;
static char sStage[64];

static uint64_t now_micros(void);
/* The host's time by the retraces counted so far (ms, 16.7 ms steps): an atomic read where now_micros calls out to
   JS (the browser's clock). The hot services mark their calls with it: the game calls gpu_coherent and audio_dsp
   thousands of times a frame, and two clock reads in each were most of what those calls cost (some 13 % of the game
   thread's work in the castle garden). */
static inline uint64_t retrace_ms(void) {
    return atomic_load_explicit(&sRetraces, memory_order_relaxed) * 1000 / 60;
}

/* ---- the watch log: the host's reports in a ring of shared memory the page reads by itself ----
   The engine's stderr reaches the page through the game's thread: Emscripten proxies a pthread's write to the worker's
   main thread, where the game runs, and waits for it. If the game's thread hangs, the clock thread itself stops at its
   next report, and the stall report never comes (the log goes silent just when it matters). So when the page reads
   this ring (sWatchReader: the engine runs in the page's worker), the reports go only here, written without waiting
   for anyone; the page reads it every second (web/shell/app.js) and adds its lines to the log. `beat` is the game's
   thread's heartbeat: counted at each host service it calls (SERVICE_ENTER, each scene frame); when it stops for 8 s
   while the ring goes on, the page says the game's thread does not answer and marks the lines "[vigía]". Without the
   page (the Node builds) the reports go to stderr. `written` counts every byte ever written; the text is at
   written % SMG_WATCH_SIZE. */
#define SMG_WATCH_SIZE 32768u
static struct {
    _Alignas(8) _Atomic uint32_t written;
    uint32_t size;
    _Atomic uint32_t beat;
    uint32_t reserved;
    char text[SMG_WATCH_SIZE];
} sWatch = {.size = SMG_WATCH_SIZE};
static pthread_mutex_t sWatchLock = PTHREAD_MUTEX_INITIALIZER;
static _Atomic int sWatchReader;

static void host_log(const char* format, ...) {
    char line[4096]; /* a stall report, with its trail of the game's calls, can pass 2 KB */
    va_list args;
    va_start(args, format);
    int n = vsnprintf(line, sizeof(line), format, args);
    va_end(args);
    if (n < 0) {
        return;
    }
    if ((size_t)n >= sizeof(line)) {
        n = (int)sizeof(line) - 1;
    }
    if (!atomic_load(&sWatchReader)) {
        fputs(line, stderr);
        return;
    }
    pthread_mutex_lock(&sWatchLock);
    const uint32_t at = atomic_load(&sWatch.written);
    for (int i = 0; i < n; i++) {
        sWatch.text[(at + (uint32_t)i) % SMG_WATCH_SIZE] = line[i];
    }
    atomic_store(&sWatch.written, at + (uint32_t)n);
    pthread_mutex_unlock(&sWatchLock);
}

/* The game's last calls to the host, for the stall report: when its thread loops in its own code it calls nothing,
   and only what it did last says where it was (the object it was making, the stage, the scene's frames, the GX it
   sent). The 8 most recent distinct calls, the newest last: a call already there (the same service and detail) moves
   to the end with its count and time, so frequent calls (the audio mix, the renderer's queue) take one place each.
   Written by the game's thread only; the clock thread reads it while it may change, which at worst costs a wrong word
   in a report. */
#define SMG_TRAIL 8
typedef struct {
    const char* what;
    char detail[96];
    uint64_t at; /* retrace_ms */
    uint32_t count;
} TrailEntry;
static TrailEntry sTrail[SMG_TRAIL];
static _Atomic int sTrailCount;

static void trail(const char* what, const char* detail) {
    /* The same call again, without detail (the hot services): counted in place */
    const int last = atomic_load_explicit(&sTrailCount, memory_order_relaxed) - 1;
    if (detail == NULL && last >= 0 && sTrail[last].what == what && sTrail[last].detail[0] == '\0') {
        sTrail[last].count++;
        sTrail[last].at = retrace_ms();
        return;
    }
    char text[sizeof(sTrail[0].detail)] = "";
    /* The game's names are Shift-JIS: their other bytes as \xNN, so the log stays text */
    for (size_t i = 0, o = 0; detail != NULL && detail[i] != '\0' && o + 5 < sizeof(text); i++) {
        const unsigned char c = (unsigned char)detail[i];
        if (c >= 0x20 && c < 0x7F) {
            text[o++] = (char)c;
        } else {
            o += (size_t)snprintf(text + o, sizeof(text) - o, "\\x%02x", c);
        }
    }
    int count = atomic_load_explicit(&sTrailCount, memory_order_relaxed);
    TrailEntry entry = {what, "", retrace_ms(), 1};
    memcpy(entry.detail, text, sizeof(text));
    for (int i = count - 1; i >= 0; i--) {
        if (sTrail[i].what == what && strcmp(sTrail[i].detail, text) == 0) {
            entry.count = sTrail[i].count + 1;
            memmove(&sTrail[i], &sTrail[i + 1], (size_t)(count - 1 - i) * sizeof(TrailEntry));
            count--;
            break;
        }
    }
    if (count == SMG_TRAIL) {
        memmove(&sTrail[0], &sTrail[1], (SMG_TRAIL - 1) * sizeof(TrailEntry));
        count--;
    }
    sTrail[count] = entry;
    atomic_store_explicit(&sTrailCount, count + 1, memory_order_release);
}

/* "X 'detail' (N times, the last M ms ago); ..." from the oldest to the newest */
static void describe_trail(char* out, size_t size) {
    const int count = atomic_load_explicit(&sTrailCount, memory_order_acquire);
    const uint64_t now = retrace_ms();
    size_t used = (size_t)snprintf(out, size, "the game's last calls to the host:");
    for (int i = 0; i < count && used < size; i++) {
        const TrailEntry* const entry = &sTrail[i];
        used += (size_t)snprintf(out + used, size - used, "%s %s%s%s%s (%u times, the last %" PRIu64 " ms ago)",
                                 i > 0 ? ";" : "", entry->what != NULL ? entry->what : "?",
                                 entry->detail[0] != '\0' ? " '" : "", entry->detail, entry->detail[0] != '\0' ? "'" : "",
                                 entry->count, now > entry->at ? now - entry->at : 0);
    }
    if (count == 0) {
        snprintf(out + used, size - used, " none yet");
    }
}

/* Where the game's thread is in the host: set around the services that can wait (the renderer's queue and answers,
   the disc, the audio mix, the movie decoder), for the stall report. */
static _Atomic(const char*) sInService;
static _Atomic uint64_t sInServiceSince;
#define SERVICE_ENTER(name)                              \
    do {                                                 \
        atomic_fetch_add(&sWatch.beat, 1);               \
        atomic_store(&sInServiceSince, retrace_ms());    \
        atomic_store(&sInService, (const char*)(name));  \
        trail((const char*)(name), NULL);                \
    } while (0)
#define SERVICE_LEAVE() atomic_store(&sInService, (const char*)NULL)

/* For the audio interface's count of the blocks the game was late with (web/host/console_services.c) */
const char* smg_host_service_now(void) {
    return atomic_load(&sInService);
}

/* ---- services ---- */

/* One line of the game's reports (OSReport) or of Nebula's log, without its newline (nebula_game_api.h): ended here,
   so the next line (the host's own, which the page and the tour read from the start of a line) is not glued to it */
static void svc_log(void* user, const char* text) {
    (void)user;
    const size_t length = strlen(text);
    fputs(text, stderr);
    if (length == 0 || text[length - 1] != '\n') {
        fputc('\n', stderr);
    }
}

static void report(void);

/* The disc paths the game asked for and did not find (web/platform/dvd_missing_note_wasm.c) */
void smg_dvd_missing_report(void);

static void svc_fatal(void* user, const char* text) {
    (void)user;
    fprintf(stderr, "[host] the game stopped: %s\n", text);
    /* A stop for a missing file ("File isn't exist.") does not say which: the last ones asked for */
    smg_dvd_missing_report();
    /* The final report through stderr, in order with these lines: the game's own thread is here (it does not hang), and
       through the watch log the page could see the engine's exit before the report (browser_smoke.mjs) */
    atomic_store(&sWatchReader, 0);
    report();
    host_exit(3);
}

#if defined(SMG_HOST_AURORA)
/* The GX command stream, its PE markers and the EFB peeks: drawn by Aurora, which releases the spans and answers the
   markers as its render thread reaches them. */
static void svc_gx_submit(void* user, const uint8_t* bytes, size_t size) {
    (void)user;
    atomic_fetch_add(&sGxBytes, size);
    atomic_fetch_add(&sGxSpans, 1);
    SERVICE_ENTER("gx_submit (the renderer's queue)");
    smg_bridge_submit(bytes, size);
    SERVICE_LEAVE();
}

static void svc_gx_pe_marker(void* user, int finish, uint16_t token) {
    (void)user;
    atomic_fetch_add(&sPeMarkers, 1);
    SERVICE_ENTER("gx_pe_marker (the renderer's queue)");
    smg_bridge_pe_marker(finish, token);
    SERVICE_LEAVE();
}

static uint32_t svc_gx_peek_efb(void* user, uint16_t x, uint16_t y, uint32_t type, uint16_t token) {
    (void)user;
    SERVICE_ENTER("gx_peek_efb (waiting for the renderer's answer)");
    const uint32_t value = smg_bridge_peek_efb(x, y, type, token);
    SERVICE_LEAVE();
    return value;
}
#else
/* The GX command stream: counted and released; drawing it is the renderer's work (docs/ARQUITECTURA_WEB.md). */
static void svc_gx_submit(void* user, const uint8_t* bytes, size_t size) {
    (void)user;
    (void)bytes;
    atomic_fetch_add(&sGxBytes, size);
    atomic_fetch_add(&sGxSpans, 1);
    nebula_game_gx_release(size);
}

/* With nothing drawn, every draw-sync token and draw done completes as soon as the stream reaches it. */
static void svc_gx_pe_marker(void* user, int finish, uint16_t token) {
    (void)user;
    atomic_fetch_add(&sPeMarkers, 1);
    nebula_game_gx_event(finish, token);
}
#endif

static const uint8_t* svc_disc_fst(void* user, size_t* size) {
    (void)user;
    *size = sPak.fst_size;
    return sPak.fst;
}

/* The disc reads' time, for the report: the total, and the read in progress (when it started, its size) for the stall
   report */
static _Atomic uint64_t sDiscMicros, sDiscBusySinceMicros, sDiscBusySize;

static uint64_t now_micros(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000000u + (uint64_t)t.tv_nsec / 1000u;
}

static void svc_disc_read(void* user, uint64_t offset, uint32_t size, void* dst, uint32_t slot) {
    (void)user;
    atomic_fetch_add(&sDiscReads, 1);
    const uint64_t start = now_micros();
    atomic_store(&sDiscBusySize, size);
    atomic_store(&sDiscBusySinceMicros, start);
    SERVICE_ENTER("disc_read");
    const int ok = read_at(offset, dst, size);
    SERVICE_LEAVE();
    atomic_store(&sDiscBusySinceMicros, 0);
    atomic_fetch_add(&sDiscMicros, now_micros() - start);
    if (!ok) {
        nebula_game_disc_complete(slot, -1);
        return;
    }
    atomic_fetch_add(&sDiscBytes, size);
    nebula_game_disc_complete(slot, (int32_t)size);
}

static const uint8_t* svc_disc_dol(void* user, size_t* size) {
    (void)user;
    *size = sPak.dol_size;
    return sPak.dol;
}

static const char* svc_disc_id(void* user) {
    (void)user;
    return sPak.id;
}

static void svc_vi_frame(void* user, uint32_t xfb, int black, uint32_t retrace) {
    (void)user;
    (void)retrace;
    atomic_fetch_add(&sFrames, 1);
#if defined(SMG_HOST_AURORA)
    smg_bridge_vi_frame(xfb, black);
#else
    (void)xfb;
    (void)black;
#endif
}

/* Movies (THP). Nebula's decoder writes the frame's planes (web/host/thp_video.cpp); the first frame and any refused one
   are said in the log. The diagnostic hosts decode them too (SMG_HOST_THP, web/game/CMakeLists.txt), with nothing to
   show them on: the game's player waits for each frame to be decoded, so without a decoder a movie never ended, and the
   story's movies (the ending's, before its credits and its save) could not be passed there, where the game runs at full
   speed (docs/PROGRESO_AUTONOMO.md, block 25). A build with neither refuses the frame as a failed decode. */
static _Atomic uint64_t sThpDecodes;

static int32_t svc_thp_video_decode(void* user, const void* frame, uint32_t size, void* y, void* u, void* v) {
    (void)user;
    const uint64_t n = atomic_fetch_add(&sThpDecodes, 1);
#if defined(SMG_HOST_AURORA) || defined(SMG_HOST_THP)
    SERVICE_ENTER("thp_video_decode");
    const int32_t result = smg_thp_video_decode(frame, size, y, u, v);
    SERVICE_LEAVE();
    uint16_t width = 0, height = 0;
    if (n == 0 || result != 0) {
        smg_thp_frame_size(frame, size, &width, &height);
        fprintf(stderr, "[host] movie frame %" PRIu64 " (THP, %ux%u, %u bytes): %s (decoder error %d)\n", n + 1,
                width, height, size, result == 0 ? "decoded" : "REFUSED", (int)result);
    }
    return result;
#else
    (void)frame;
    (void)y;
    (void)u;
    (void)v;
    if (n == 0) {
        fprintf(stderr, "[host] the game plays a movie (THP, frame of %u bytes): this build has no decoder\n", size);
    }
    return -1;
#endif
}

static void svc_power(void* user, uint32_t what) {
    (void)user;
    fprintf(stderr, "[host] power request %u\n", what);
    host_exit(0);
}

/* ---- the galaxy tour (the page's ?tour=, docs/MOTOR_WEB.md): each stop in turn, through the game's own stage change
   (MR::requestChangeStageInGameMoving, NEBULA_TEST_CHANGE_STAGE), every `frames` scene frames. The way Nebula's host
   visits galaxies (GALAXY_TEST_GALAXY_TOUR): to find, galaxy by galaxy, what the web engine cannot draw or run, without
   playing to each one. The list comes from the page, not from this repository.
   Each stop can carry test events, and the run settings, the hooks Nebula's host takes from GALAXY_TEST_EVENTS,
   GALAXY_TEST_TELEPORT, GALAXY_TEST_GRAND_STARS and GALAXY_TEST_EVENT_FLAGS (third_party/nebula/native/host/host_main.cpp,
   nebula_game_api.h NEBULA_TEST_*), performed by the game with its own calls:
     Stage:scenario/kind@frame/...   kind, at that scene frame counted from the stop's stage change: star, grandstar (the
       stop's star collected: its result, the get demo, the save and what follows), defeat:<model> (the live actors with
       that model killed, as their defeat ends), actors (the live actors with a model, logged), kill (a miss), movieN,
       shake, mario/luigi (the player from the next scene), tp:x;y;z (the player placed there for 30 frames), wait
       (nothing: the stop lasts until then). A stop lasts its `frames`, or until 20 s after its last event.
     grandstars=N, flag=Name (several), player=mario|luigi: once, from the second scene frame, before the first stop
       (the save holds Grand Stars 1-N, and the stage played starts again with them; the event flag on; the player). ---- */
#define SMG_TOUR_MAX 160
#define SMG_TOUR_EVENTS 16
#define SMG_TOUR_FLAGS 16
enum { TOUR_WAIT = 0, TOUR_TELEPORT = 0x100 };
typedef struct {
    uint32_t kind; /* NEBULA_TEST_*, TOUR_WAIT or TOUR_TELEPORT */
    uint32_t frame;
    int32_t value; /* the star (-1: the stop's scenario), the movie, the player */
    int fired;
    float position[3];
    char name[48]; /* the model (NEBULA_TEST_KILL_ACTOR), and the event as written, for the log */
} TourEvent;
static struct {
    char stage[64];
    int32_t scenario;
    TourEvent events[SMG_TOUR_EVENTS];
    size_t eventCount;
    uint64_t length; /* scene frames the stop lasts */
} sTour[SMG_TOUR_MAX];
static size_t sTourStops, sTourNext;
static uint64_t sTourFrames = 1200, sTourSince, sSceneFrames, sTourStartMicros;
static int sTourDone;
static char sTourFlags[SMG_TOUR_FLAGS][48];
static size_t sTourFlagCount, sTourFlagNext;
static int32_t sTourGrandStars, sTourPlayer = -1;
static int sTourGrandStarsSet, sTourPlayerSet;
/* gxcapture=AFTER:COUNT: COUNT frames of the GX stream captured AFTER scene frames into the first stop
   (smg_bridge_gx_capture; tools/perf/gx_bench.mjs) */
static uint64_t sTourCaptureAfter;
static uint32_t sTourCaptureFrames;
/* warmup: the page's «Preparar todos los shaders» (web/shell/app.js). Each stop and the end are posted to the page, and
   at the end the pipelines known are posted to be kept, whatever their count (docs/MOTOR_WEB.md) */
static int sTourWarmup;

/* One event, "kind@frame"; 0 when it is not one */
static int tour_event_parse(const char* text, TourEvent* event) {
    memset(event, 0, sizeof(*event));
    event->value = -1;
    snprintf(event->name, sizeof(event->name), "%s", text);
    const char* at = strrchr(text, '@');
    if (at == NULL || at[1] == '\0') {
        return 0;
    }
    event->frame = (uint32_t)strtoul(at + 1, NULL, 10);
    char kind[64];
    snprintf(kind, sizeof(kind), "%.*s", (int)(at - text < 63 ? at - text : 63), text);
    if (strcmp(kind, "star") == 0) {
        event->kind = NEBULA_TEST_GET_STAR;
    } else if (strcmp(kind, "grandstar") == 0) {
        event->kind = NEBULA_TEST_GET_GRAND_STAR;
    } else if (strcmp(kind, "kill") == 0) {
        event->kind = NEBULA_TEST_KILL_PLAYER;
    } else if (strcmp(kind, "actors") == 0) {
        event->kind = NEBULA_TEST_LIST_ACTORS;
    } else if (strcmp(kind, "shake") == 0) {
        event->kind = NEBULA_TEST_SHAKE_CAMERA;
    } else if (strcmp(kind, "wait") == 0) {
        event->kind = TOUR_WAIT;
    } else if (strcmp(kind, "mario") == 0 || strcmp(kind, "luigi") == 0) {
        event->kind = NEBULA_TEST_SET_PLAYER;
        event->value = kind[0] == 'l' ? 1 : 0;
    } else if (strncmp(kind, "movie", 5) == 0 && kind[5] >= '0' && kind[5] <= '9') {
        event->kind = NEBULA_TEST_START_MOVIE;
        event->value = atoi(kind + 5);
    } else if (strncmp(kind, "defeat:", 7) == 0 && kind[7] != '\0') {
        event->kind = NEBULA_TEST_KILL_ACTOR;
        snprintf(event->name, sizeof(event->name), "%s", kind + 7);
    } else if (strncmp(kind, "tp:", 3) == 0 &&
               sscanf(kind + 3, "%f;%f;%f", &event->position[0], &event->position[1], &event->position[2]) == 3) {
        event->kind = TOUR_TELEPORT;
    } else {
        return 0;
    }
    return 1;
}

/* A run setting, "name=value"; 0 when it is not one */
static int tour_setting_parse(const char* text) {
    if (strncmp(text, "grandstars=", 11) == 0) {
        sTourGrandStars = atoi(text + 11);
    } else if (strncmp(text, "flag=", 5) == 0 && text[5] != '\0' && sTourFlagCount < SMG_TOUR_FLAGS) {
        snprintf(sTourFlags[sTourFlagCount++], sizeof(sTourFlags[0]), "%s", text + 5);
    } else if (strcmp(text, "player=mario") == 0 || strcmp(text, "player=luigi") == 0) {
        sTourPlayer = text[7] == 'l' ? 1 : 0;
    } else if (strncmp(text, "gxcapture=", 10) == 0 && strchr(text, ':') != NULL) {
        sTourCaptureAfter = (uint64_t)atoi(text + 10);
        sTourCaptureFrames = (uint32_t)atoi(strchr(text, ':') + 1);
    } else if (strcmp(text, "warmup=1") == 0) {
        sTourWarmup = 1;
    } else {
        return 0;
    }
    return 1;
}

/* "Stage:scenario/event/...,setting,..." (scenario 1 when left out) */
static void tour_parse(const char* spec, const char* frames) {
    if (frames != NULL && atoi(frames) >= 60) {
        sTourFrames = (uint64_t)atoi(frames);
    }
    size_t events = 0;
    const char* p = spec;
    while (*p != '\0') {
        const char* end = strchr(p, ',');
        const size_t length = end != NULL ? (size_t)(end - p) : strlen(p);
        char entry[512];
        snprintf(entry, sizeof(entry), "%.*s", (int)(length < sizeof(entry) - 1 ? length : sizeof(entry) - 1), p);
        char* slash = strchr(entry, '/');
        const char* equals = strchr(entry, '=');
        if (equals != NULL && (slash == NULL || equals < slash)) {
            if (!tour_setting_parse(entry)) {
                host_log("[host] tour: unknown setting '%s' (ignored)\n", entry);
            }
        } else if (entry[0] != '\0' && sTourStops < SMG_TOUR_MAX) {
            if (slash != NULL) {
                *slash = '\0';
            }
            char* colon = strchr(entry, ':');
            int scenario = 1;
            if (colon != NULL) {
                *colon = '\0';
                scenario = atoi(colon + 1);
            }
            snprintf(sTour[sTourStops].stage, sizeof(sTour[sTourStops].stage), "%s", entry);
            sTour[sTourStops].scenario = scenario > 0 ? scenario : 1;
            uint64_t last = 0;
            for (char* item = slash != NULL ? slash + 1 : NULL; item != NULL && *item != '\0';) {
                char* next = strchr(item, '/');
                if (next != NULL) {
                    *next = '\0';
                }
                TourEvent* event = &sTour[sTourStops].events[sTour[sTourStops].eventCount];
                if (sTour[sTourStops].eventCount == SMG_TOUR_EVENTS) {
                    host_log("[host] tour: more than %d events at %s; '%s' and those after it ignored\n",
                             SMG_TOUR_EVENTS, entry, item);
                    break;
                }
                if (tour_event_parse(item, event)) {
                    sTour[sTourStops].eventCount++;
                    events++;
                    last = event->frame + (event->kind == TOUR_TELEPORT ? 30u : 0u) > last
                               ? event->frame + (event->kind == TOUR_TELEPORT ? 30u : 0u)
                               : last;
                } else {
                    host_log("[host] tour: unknown test event '%s' at %s (ignored)\n", item, entry);
                }
                item = next != NULL ? next + 1 : NULL;
            }
            /* After its last event, 20 s for what follows (a star's demo, a defeat's reward, the next scene) */
            sTour[sTourStops].length =
                sTour[sTourStops].eventCount > 0 && last + 1200u > sTourFrames ? last + 1200u : sTourFrames;
            sTourStops++;
        }
        if (end == NULL) {
            break;
        }
        p = end + 1;
    }
    host_log("[host] tour: %zu stops, %" PRIu64 " scene frames apart, %zu test events; settings: grand stars %d, "
             "%zu event flags, player %s%s\n",
             sTourStops, sTourFrames, events, (int)sTourGrandStars, sTourFlagCount,
             sTourPlayer < 0 ? "as saved" : sTourPlayer == 1 ? "luigi" : "mario",
             sTourWarmup ? ", preparing shaders" : "");
}

/* The pipelines known now, posted to the page to keep (IndexedDB) for the next session's loading screen (Aurora patch
   0026): when their count changed since the last post, or always with `force` */
static void post_pipelines(int force) {
#if defined(SMG_HOST_AURORA) && defined(__EMSCRIPTEN__)
    static uint32_t keptCount;
    const uint32_t count = smg_bridge_pipeline_cache_count();
    if (count == keptCount && !force) {
        return;
    }
    keptCount = count;
    const uint8_t* blob = NULL;
    size_t size = 0;
    smg_bridge_pipeline_cache_export(&blob, &size);
    EM_ASM(
        {
            if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
                postMessage({type : 'pipelines', data : HEAPU8.slice($0, $0 + $1), count : $2});
            }
        },
        blob, size, count);
#else
    (void)force;
#endif
}

/* The shader preparation's progress, for the page: stop `stop` of `stops` (0 of N: started; N+1: done) */
static void post_warmup(size_t stop, size_t stops, const char* stage) {
#if defined(__EMSCRIPTEN__)
    uint32_t count = 0;
#if defined(SMG_HOST_AURORA)
    count = smg_bridge_pipeline_cache_count();
#endif
    EM_ASM(
        {
            if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
                postMessage({type : 'warmup', stop : $0, stops : $1, stage : UTF8ToString($2), shaders : $3});
            }
        },
        (uint32_t)stop, (uint32_t)stops, stage, count);
#else
    (void)stop;
    (void)stops;
    (void)stage;
#endif
}

static int svc_test_scene_frame(void* user, NebulaTestAction* action) {
    (void)user;
    sSceneFrames++;
    trail("scene frame", NULL);
    atomic_fetch_add(&sWatch.beat, 1);
    /* The run's settings, one a scene frame from the second: event flags, then the Grand Stars, then the player */
    if (sSceneFrames >= 2) {
        if (sTourFlagNext < sTourFlagCount) {
            action->kind = NEBULA_TEST_SET_EVENT_FLAG;
            snprintf(action->stage, sizeof(action->stage), "%s", sTourFlags[sTourFlagNext++]);
            host_log("[host] test: event flag %s\n", action->stage);
            return 1;
        }
        if (sTourGrandStars > 0 && !sTourGrandStarsSet) {
            sTourGrandStarsSet = 1;
            action->kind = NEBULA_TEST_SET_GRAND_STARS;
            action->scenario = sTourGrandStars;
            action->stage[0] = '\0'; /* the stage played starts again with them */
            sTourSince = 0;          /* the first stop waits for that start */
            host_log("[host] test: grand stars 1-%d\n", (int)sTourGrandStars);
            return 1;
        }
        if (sTourPlayer >= 0 && !sTourPlayerSet) {
            sTourPlayerSet = 1;
            action->kind = NEBULA_TEST_SET_PLAYER;
            action->scenario = sTourPlayer;
            host_log("[host] test: player %s from the next scene\n", sTourPlayer == 1 ? "luigi" : "mario");
            return 1;
        }
    }
    if (sTourStops == 0 || sTourDone) {
        return 0;
    }
    if (sTourStartMicros == 0) {
        sTourStartMicros = now_micros();
    }
    sTourSince++;
#if defined(SMG_HOST_AURORA)
    if (sTourCaptureFrames > 0 && sTourNext == 1 && sTourSince == sTourCaptureAfter) {
        host_log("[host] tour: GX capture of %u frames from scene frame %" PRIu64 " of stop 1\n", sTourCaptureFrames,
                 sTourSince);
        smg_bridge_gx_capture(sTourCaptureFrames);
        sTourCaptureFrames = 0;
    }
#endif
    /* The current stop's events, counted from its stage change */
    if (sTourNext > 0) {
        const size_t index = sTourNext - 1;
        for (size_t i = 0; i < sTour[index].eventCount; i++) {
            TourEvent* event = &sTour[index].events[i];
            if (event->kind == TOUR_TELEPORT) {
                if (sTourSince >= event->frame && sTourSince < (uint64_t)event->frame + 30u) {
                    action->kind = NEBULA_TEST_PLACE_PLAYER;
                    memcpy(action->position, event->position, sizeof(action->position));
                    if (sTourSince == event->frame) {
                        host_log("[host] test: %s at frame %" PRIu64 " of stop %zu\n", event->name, sTourSince, sTourNext);
                    }
                    return 1;
                }
                continue;
            }
            if (event->fired || sTourSince < event->frame) {
                continue;
            }
            event->fired = 1;
            if (event->kind == TOUR_WAIT) {
                continue;
            }
            action->kind = event->kind;
            action->scenario = event->value >= 0 ? event->value : sTour[index].scenario;
            snprintf(action->stage, sizeof(action->stage), "%s",
                     event->kind == NEBULA_TEST_KILL_ACTOR ? event->name : "");
            /* The event as written, without its frame: "star", "movie2", "defeat <model>" */
            char label[64];
            if (event->kind == NEBULA_TEST_KILL_ACTOR) {
                snprintf(label, sizeof(label), "defeat %s", event->name);
            } else {
                const char* at = strrchr(event->name, '@');
                snprintf(label, sizeof(label), "%.*s", (int)(at != NULL ? at - event->name : (long)strlen(event->name)),
                         event->name);
            }
            host_log("[host] test: %s at frame %" PRIu64 " of stop %zu (%s scenario %d)\n", label, sTourSince,
                     sTourNext, sTour[index].stage, (int)sTour[index].scenario);
            return 1;
        }
    }
    /* The first stop 2 s into the first game scene, the others when the one before has had its frames */
    if (sTourSince < (sTourNext == 0 ? 120u : sTour[sTourNext - 1].length)) {
        return 0;
    }
    sTourSince = 0;
    const double elapsed = (double)(now_micros() - sTourStartMicros) / 1e6;
    if (sTourNext == sTourStops) {
        sTourDone = 1;
        host_log("[host] tour: done, %zu stops in %.0f s\n", sTourStops, elapsed);
        if (sTourWarmup) {
            post_pipelines(1); /* the last stop's, before the page ends the engine */
            post_warmup(sTourStops + 1, sTourStops, "");
        }
        return 0;
    }
    action->kind = NEBULA_TEST_CHANGE_STAGE;
    action->scenario = sTour[sTourNext].scenario;
    snprintf(action->stage, sizeof(action->stage), "%s", sTour[sTourNext].stage);
    host_log("[host] tour: stop %zu of %zu, %s scenario %d (scene frame %" PRIu64 ", %.0f s)\n", sTourNext + 1,
             sTourStops, action->stage, (int)action->scenario, sSceneFrames, elapsed);
    sTourNext++;
    if (sTourWarmup) {
        post_warmup(sTourNext, sTourStops, action->stage);
    }
    return 1;
}

/* The game names its stage often (each scene step): logged when it changes */
#if defined(SMG_HOST_AURORA)
/* Aurora's pipelines (patch 0023): the time creating them, all of it on the render thread in the browser build (a
   frame waits for each), and how many wait in its queue (their draws are skipped until they are made). */
void aurora_pipeline_build_times(uint64_t* totalNs, uint32_t* count, uint64_t* maxNs, uint32_t* queued);

/* "N created in X ms (the slowest Y ms)" since the previous call with the same `last` */
static void pipeline_times_since(uint64_t last[2], char* out, size_t size) {
    uint64_t total = 0, slowest = 0;
    uint32_t count = 0, queued = 0;
    aurora_pipeline_build_times(&total, &count, &slowest, &queued);
    snprintf(out, size, "%" PRIu64 " created in %.0f ms; %u in the queue; slowest so far %.1f ms",
             (uint64_t)count - last[1], (double)(total - last[0]) / 1e6, queued, (double)slowest / 1e6);
    last[0] = total;
    last[1] = count;
}
#endif

/* The game names its stage before each 3D scene (each frame while it plays). A change follows the load: the time from
   the old stage's last scene to the new one's first, and of it the disc's and the pipelines' share, said in the log
   (what the rest is: the game's own work, decompressing and building the scene, and waiting for the renderer). */
static void svc_game_stage(void* user, const char* name) {
    (void)user;
    trail("stage", name);
    static uint64_t lastSceneMicros, discMicrosAtLast, discReadsAtLast;
#if defined(SMG_HOST_AURORA)
    static uint64_t pipelinesAtLast[2], pipelineCountAtLast;
#endif
    char stage[sizeof(sStage)];
    snprintf(stage, sizeof(stage), "%s", name != NULL ? name : "");
    const uint64_t now = now_micros();
    if (strcmp(stage, sStage) != 0) {
        if (sStage[0] != '\0' && lastSceneMicros != 0) {
            char pipelines[160] = "";
#if defined(SMG_HOST_AURORA)
            uint64_t total = 0, slowest = 0;
            uint32_t count = 0, queued = 0;
            aurora_pipeline_build_times(&total, &count, &slowest, &queued);
            snprintf(pipelines, sizeof(pipelines), "; pipelines %" PRIu64 " created in %.0f ms",
                     (uint64_t)count - pipelineCountAtLast, (double)(total - pipelinesAtLast[0]) / 1e6);
#endif
            host_log("[host] load '%s' -> '%s': %.1f s from the last scene to the first; disc %" PRIu64
                     " reads in %.0f ms%s\n",
                     sStage, stage, (double)(now - lastSceneMicros) / 1e6, atomic_load(&sDiscReads) - discReadsAtLast,
                     (double)(atomic_load(&sDiscMicros) - discMicrosAtLast) / 1e3, pipelines);
        }
        memcpy(sStage, stage, sizeof(sStage));
        fprintf(stderr, "[host] stage: %s\n", sStage);
    }
#if defined(SMG_HOST_AURORA) && defined(__EMSCRIPTEN__)
    /* The pipelines known now, for the page to keep: at each stage change and every ~10 s of scenes, when there are
       new ones */
    {
        static uint32_t scenes;
        static char exportedStage[sizeof(sStage)];
        if (++scenes >= 600 || strcmp(stage, exportedStage) != 0) {
            scenes = 0;
            snprintf(exportedStage, sizeof(exportedStage), "%s", stage);
            post_pipelines(0);
        }
    }
#endif
    lastSceneMicros = now;
    discMicrosAtLast = atomic_load(&sDiscMicros);
    discReadsAtLast = atomic_load(&sDiscReads);
#if defined(SMG_HOST_AURORA)
    {
        uint64_t total = 0, slowest = 0;
        uint32_t count = 0, queued = 0;
        aurora_pipeline_build_times(&total, &count, &slowest, &queued);
        pipelinesAtLast[0] = total;
        pipelineCountAtLast = count;
    }
#endif
}

/* ---- the NAND between sessions ----
   The page keeps the NAND in IndexedDB (web/shell/app.js): it hands the last copy to the engine as a file (argument 4,
   written by web/shell/boot_worker.post.js), and gets a new one on the presenter's channel after each change. */
static void restore_nand(const char* path) {
    FILE* file = fopen(path, "rb");
    if (file == NULL) {
        return;
    }
    uint8_t* blob = NULL;
    long size = 0;
    if (fseek(file, 0, SEEK_END) == 0 && (size = ftell(file)) > 0 && fseek(file, 0, SEEK_SET) == 0 &&
        (blob = malloc((size_t)size)) != NULL && fread(blob, 1, (size_t)size, file) == (size_t)size) {
        const int count = smg_console_nand_import(blob, (size_t)size);
        if (count < 0) {
            fprintf(stderr, "[host] the NAND kept by the page is unreadable: starting without it\n");
        } else {
            fprintf(stderr, "[host] NAND restored from the page: %d folders and files\n", count);
        }
    }
    free(blob);
    fclose(file);
}

static void nand_changed(const uint8_t* blob, size_t size) {
#if defined(__EMSCRIPTEN__)
    EM_ASM(
        {
            if (typeof BroadcastChannel !== 'undefined') {
                const channel = new BroadcastChannel('smg-present');
                channel.postMessage({type : 'nand', id : UTF8ToString($2), data : HEAPU8.slice($0, $0 + $1)});
                channel.close();
            }
        },
        blob, size, sPak.id);
#else
    (void)blob;
    (void)size;
#endif
}

/* ---- the console's system settings ---- */

/* The system language (SCGetLanguage: 0 Japanese, 1 English, 2 German, 3 French, 4 Spanish, 5 Italian, 6 Dutch), as
   the page asks for it. The game reads its text from the folder its release's table (Language.cpp) gives that
   language; a folder the disc does not hold stops it (FileRipper: "File isn't exist."). So the host keeps the language
   asked for only if the disc's file table has its folder; otherwise English, then Japanese, said in the log. */
static uint32_t sLanguage = 1;
static uint32_t (*sDefaultScGet)(void* user, uint32_t item);

/* The folder of each system language, per release (the rows of Language.cpp's table for RMGJ01, RMGE01, RMGP01) */
static const char* language_folder(char region, int language) {
    static const char* const japan[] = {"JpJapanese", "UsEnglish", "EuGerman", "EuFrench",
                                        "EuSpanish",  "EuItalian", "EuDutch"};
    static const char* const america[] = {"JpJapanese", "UsEnglish", "EuGerman", "UsFrench",
                                          "UsSpanish",  "EuItalian", "EuDutch"};
    static const char* const europe[] = {"JpJapanese", "EuEnglish", "EuGerman", "EuFrench",
                                         "EuSpanish",  "EuItalian", "EuDutch"};
    if (language < 0 || language > 6) {
        return NULL;
    }
    return (region == 'J' ? japan : region == 'E' ? america : europe)[language];
}

/* Whether the disc's file table has a directory named `name` */
static int disc_has_directory(const char* name) {
    if (sPak.fst_size < 12) {
        return 0;
    }
    const uint32_t entries = load_be32(sPak.fst + 8);
    if (entries == 0 || (uint64_t)entries * 12 > sPak.fst_size) {
        return 0;
    }
    const char* strings = (const char*)sPak.fst + (size_t)entries * 12;
    const size_t stringsSize = sPak.fst_size - (size_t)entries * 12;
    const size_t length = strlen(name);
    for (uint32_t i = 1; i < entries; i++) {
        const uint8_t* entry = sPak.fst + (size_t)i * 12;
        const uint32_t nameOffset = load_be32(entry) & 0xFFFFFF;
        if (entry[0] == 1 && nameOffset < stringsSize && stringsSize - nameOffset > length &&
            memcmp(strings + nameOffset, name, length + 1) == 0) {
            return 1;
        }
    }
    return 0;
}

static void choose_language(int asked) {
    static const char* const names[] = {"Japanese", "English", "German", "French", "Spanish", "Italian", "Dutch"};
    const char region = sPak.id[3];
    const int candidates[] = {asked, 1, 0};
    for (int i = 0; i < 3; i++) {
        const char* folder = language_folder(region, candidates[i]);
        if (folder != NULL && disc_has_directory(folder)) {
            if (i > 0 && asked >= 0) {
                fprintf(stderr, "[host] language %d is not on this disc (no %s folder)\n", asked,
                        language_folder(region, asked) != NULL ? language_folder(region, asked) : "such");
            }
            sLanguage = (uint32_t)candidates[i];
            fprintf(stderr, "[host] system language: %s (the disc's %s folder)\n", names[sLanguage], folder);
            return;
        }
    }
    /* No known folder (a synthetic test partition): English, and the game says what it misses */
    sLanguage = asked >= 0 && asked <= 6 ? (uint32_t)asked : 1;
    fprintf(stderr, "[host] system language: %s (no language folder found in the disc's file table)\n",
            names[sLanguage]);
}

/* The television's shape the console's settings give (SCGetAspectRatio): 4:3, or 16:9 when the page asks for it
   (argument 9, "wide"). With 16:9 the game draws for a wide television, as on the console: the same 640-pixel picture,
   which the page shows stretched to 16:9 (web/shell/app.js, the option «Pantalla»). */
static uint32_t sAspectWide;

static uint32_t svc_sc_get(void* user, uint32_t item) {
    if (item == NEBULA_SC_LANGUAGE) {
        return sLanguage;
    }
    if (item == NEBULA_SC_ASPECT_RATIO) {
        return sAspectWide;
    }
    return sDefaultScGet(user, item);
}

/* ---- clocks ---- */

static double sSeconds = 10.0;

/* ---- the threads' workers ----
   In the browser a thread runs in one of Emscripten's pooled workers (PTHREAD_POOL_SIZE). One created past the pool
   needs a new worker, which starts only when the creating thread returns to the worker's event loop: the game's thread
   never does, so that thread is created and never runs, with no error. It happened to the Wii Remote's thread, the
   last one (created when the game starts WPAD), in the diagnostic build with a pool of 4: the game never got the
   controls. The host counts the free workers before creating any thread, and stops if they are not enough. */
#if defined(__EMSCRIPTEN__)
static void check_thread_pool(void) {
    /* The host's clock, Nebula's OS clock (os_native.c), the NAND, the audio interface, the Wii Remote; and Aurora's
       render thread when drawing */
    int needed = 5;
#if defined(SMG_HOST_AURORA)
    needed++;
#endif
    const int available = EM_ASM_INT({ return typeof PThread !== 'undefined' ? PThread.unusedWorkers.length : -1; });
    if (available < 0) {
        return; /* not a pthread build */
    }
    host_log("[host] thread pool: %d workers for the host's %d threads\n", available, needed);
    if (available < needed) {
        die("the thread pool has %d workers and the host needs %d: a thread past them would never run "
            "(PTHREAD_POOL_SIZE, web/cmake/SmgGame.cmake)", available, needed);
    }
}
#endif

/* ---- writes through a null pointer ----
   WebAssembly memory below 1024 holds nothing: Emscripten's data starts there (its GLOBAL_BASE), no game address maps
   there (the arena is at 512 MB), and unlike a console or a PC, wasm does not stop a write through a null pointer.
   What it writes there is harmless, but a write that size (an array, a vector) goes on over the binary's static data:
   function pointers and vtables, which fail later, anywhere (CocoonExGalaxy's "table index is out of bounds",
   docs/PROGRESO_AUTONOMO.md). The report checks it and says so, once per change. */
#if defined(__EMSCRIPTEN__)
static volatile uintptr_t sLowBase; /* 0, opaque to the compiler, for which a null dereference would be undefined */
static uint32_t sLowSum;

static void check_low_memory(void) {
    const volatile uint8_t* const low = (const volatile uint8_t*)sLowBase;
    uint32_t sum = 0;
    int first = -1, count = 0;
    for (int i = 0; i < 1024; i++) {
        const uint8_t b = low[i];
        if (b != 0) {
            if (first < 0) {
                first = i;
            }
            count++;
        }
        sum = sum * 31u + b;
    }
    if (count > 0 && sum != sLowSum) {
        char bytes[3 * 16 + 1] = "";
        for (int i = 0; i < 16 && first + i < 1024; i++) {
            snprintf(bytes + 3 * i, sizeof(bytes) - 3 * (size_t)i, " %02x", low[first + i]);
        }
        host_log("[host] memory error: %d bytes below address 1024 have been written, the first at %d (%s): a write "
                 "through a null pointer, which wasm does not stop; a larger one goes on over the binary's data, and "
                 "the engine can fail anywhere after it\n",
                 count, first, bytes + 1);
    }
    sLowSum = sum;
}
#endif

static void report(void) {
#if defined(__EMSCRIPTEN__) && !defined(SMG_SAFE_HEAP)
    /* Not with SAFE_HEAP (web/game/CMakeLists.txt): its own checks stop a write through a null pointer as it happens,
       and reading the low addresses here would be one of them */
    check_low_memory();
#endif
    SmgConsoleCounters console;
    smg_console_counters(&console);
    host_log(
            "[host] report: retraces %" PRIu64 ", frames %" PRIu64 ", GX %" PRIu64 " bytes in %" PRIu64
            " spans, PE markers %u, disc reads %" PRIu64 " (%" PRIu64 " bytes, %" PRIu64 " ms), NAND requests %" PRIu64 " (%" PRIu64
            " failed), Wii Remote reports %" PRIu64 ", audio blocks %" PRIu64 " (the game late with %" PRIu64
            ": waited for %" PRIu64 ", %" PRIu64 " taken again, slowest latch %.1f ms), stage '%s'\n",
            atomic_load(&sRetraces), atomic_load(&sFrames), atomic_load(&sGxBytes), atomic_load(&sGxSpans),
            atomic_load(&sPeMarkers), atomic_load(&sDiscReads), atomic_load(&sDiscBytes), atomic_load(&sDiscMicros) / 1000,
            console.nand_requests,
            console.nand_failures, console.wpad_reports, console.ai_blocks, console.ai_late, console.ai_waits, console.ai_repeats,
            console.ai_latch_max_us / 1000.0, sStage);
    if (console.ai_repeats != 0) {
        char where[512];
        smg_console_ai_repeats_where(where, sizeof(where));
        host_log("[host] audio blocks taken again, by where the game's thread was: %s\n", where);
    }
#if defined(SMG_HOST_AURORA)
    char peaks[256];
    smg_bridge_buffer_peaks(peaks, sizeof(peaks));
    host_log( "[host] Aurora: %u frames drawn, %u shown on the page (%u through shared memory); frame buffers' peaks: "
              "%s\n",
            smg_bridge_frames(), smg_bridge_presented(), smg_bridge_presented_shared(), peaks);
    char stats[256];
    smg_bridge_debug_stats(stats, sizeof(stats));
    host_log( "[host] Aurora pipelines: %s\n", stats);
    char times[320];
    smg_bridge_phase_times(times, sizeof(times));
    host_log( "[host] render thread: %s\n", times);
    char pacing[768];
    smg_bridge_pacing(pacing, sizeof(pacing));
    host_log("[host] frame pacing in the last 10 s: %s\n", pacing);
    char audio[320];
    smg_audio_stats(audio, sizeof(audio));
    host_log( "[host] audio: %s\n", audio);
    static uint64_t sinceReport[2];
    char pipelines[160];
    pipeline_times_since(sinceReport, pipelines, sizeof(pipelines));
    host_log("[host] pipelines in the last 10 s: %s\n", pipelines);
#endif
#if defined(SMG_HOST_AURORA) || defined(SMG_HOST_THP)
    uint64_t movieDecoded = 0, movieRefused = 0, movieNs = 0;
    smg_thp_stats(&movieDecoded, &movieRefused, &movieNs);
    if (movieDecoded + movieRefused != 0) {
        host_log( "[host] movies: %" PRIu64 " frames decoded, %" PRIu64 " refused, %.2f ms a frame\n",
                movieDecoded, movieRefused, (double)movieNs / 1e6 / (double)(movieDecoded + movieRefused));
    }
#endif
#if defined(__EMSCRIPTEN__)
    host_log( "[host] wasm memory %zu MB\n", emscripten_get_heap_size() >> 20);
#endif
}

/* The game's own activity, from services it calls while it works: its audio thread's DSP commands, the caches it
   flushes for the GPU as it loads resources, the objects it names as it builds a scene. Counted around the default
   answers (host_services.c), for the stall report: a game loading slowly calls them, a game stuck does not. */
static NebulaHostServices sDefaults;
static _Atomic uint64_t sDspCalls, sCoherentCalls, sObjectNames;

static int svc_audio_dsp(void* user, const uint32_t* words, uint32_t count) {
    atomic_fetch_add(&sDspCalls, 1);
#if defined(SMG_HOST_AURORA)
    (void)user;
    SERVICE_ENTER("audio_dsp (the JAudio mix)");
    const int done = smg_audio_dsp(words, count); /* the game's JAudio DSP program, mixed (web/host/audio_output.cpp) */
    SERVICE_LEAVE();
    return done;
#else
    return sDefaults.audio_dsp(user, words, count);
#endif
}

static void svc_gpu_coherent(void* user, uint32_t physical, uint32_t size) {
    atomic_fetch_add(&sCoherentCalls, 1);
#if defined(SMG_HOST_AURORA)
    (void)user;
    SERVICE_ENTER("gpu_coherent (the renderer's queue)");
    smg_bridge_coherent(physical, size);
    SERVICE_LEAVE();
#else
    sDefaults.gpu_coherent(user, physical, size);
#endif
}

static void svc_object_name(void* user, uint32_t id, const char* name) {
    atomic_fetch_add(&sObjectNames, 1);
    trail("object name", name);
    sDefaults.object_name(user, id, name);
}

/* When the game's stream stops while the retrace goes on (5 s without GX): what each side is doing, in the log, and
   again every 30 s while it lasts. The game's reads of its remotes say whether its main loop still runs. */
/* What the game's thread does while it stalls, apart from host services (it calls none):
   - its threads' switches (web/platform/context_switch_wasm.c): none while one runs on, or while it sleeps for work;
   - a probe: an empty task the clock thread hands the game's thread. Waiting (Nebula's scheduler sleeping for want of
     work, or a wait that yields) it runs it; running its own code without yielding it never does. */
#if defined(__EMSCRIPTEN__)
#include <emscripten/proxying.h>
#include <emscripten/threading.h>
uint64_t nebula_web_switches(void);
uintptr_t nebula_web_running_thread(uintptr_t* arg);
static _Atomic uint32_t sProbeAnswers;
static void probe_answer(void* arg) {
    (void)arg;
    atomic_fetch_add(&sProbeAnswers, 1);
}
#endif

static void check_stall(uint64_t retrace) {
    static uint64_t lastGx, sinceRetrace, lastSamples, reported, lastDisc, lastDsp, lastCoherent, lastNames;
#if defined(__EMSCRIPTEN__)
    static uint64_t lastSwitches;
    static uint32_t probeSent, probeAnswersBefore; /* probeSent: the retrace it went out, 0 when none */
#endif
    const uint64_t gx = atomic_load(&sGxBytes);
    SmgConsoleCounters console;
    smg_console_counters(&console);
    if (gx != lastGx || gx == 0) {
        if (reported != 0) {
            host_log( "[host] the game's stream resumed after %.0f s\n", (retrace - sinceRetrace) / 60.0);
        }
        lastGx = gx;
        sinceRetrace = retrace;
        lastSamples = console.wpad_samples;
        lastDisc = atomic_load(&sDiscReads);
        lastDsp = atomic_load(&sDspCalls);
        lastCoherent = atomic_load(&sCoherentCalls);
        lastNames = atomic_load(&sObjectNames);
#if defined(__EMSCRIPTEN__)
        lastSwitches = nebula_web_switches();
        probeSent = 0;
#endif
        reported = 0;
        return;
    }
    const uint64_t stalled = retrace - sinceRetrace;
#if defined(__EMSCRIPTEN__)
    /* The probe goes out 4 s into the stall, a second before the first report reads it */
    if (stalled >= 240 && probeSent == 0) {
        probeAnswersBefore = atomic_load(&sProbeAnswers);
        probeSent = (uint32_t)retrace;
        emscripten_proxy_async(emscripten_proxy_get_system_queue(), emscripten_main_runtime_thread_id(), probe_answer,
                               NULL);
    }
#endif
    if (stalled < 300 || (reported != 0 && stalled - reported < 1800)) {
        return;
    }
    reported = stalled;
    char bridge[512] = "no renderer";
#if defined(SMG_HOST_AURORA)
    smg_bridge_describe(bridge, sizeof(bridge));
#endif
    const uint64_t disc = atomic_load(&sDiscReads) - lastDisc, dsp = atomic_load(&sDspCalls) - lastDsp;
    const uint64_t coherent = atomic_load(&sCoherentCalls) - lastCoherent, names = atomic_load(&sObjectNames) - lastNames;
    char discNow[96] = "no disc read in progress";
    const uint64_t busySince = atomic_load(&sDiscBusySinceMicros);
    if (busySince != 0) {
        snprintf(discNow, sizeof(discNow), "a disc read of %" PRIu64 " bytes in progress for %" PRIu64 " ms",
                 atomic_load(&sDiscBusySize), (now_micros() - busySince) / 1000);
    }
    char trailText[SMG_TRAIL * 160];
    describe_trail(trailText, sizeof(trailText));
    char inService[512] = "the game's thread is not inside a host service";
    const char* service = atomic_load(&sInService);
    if (service != NULL) {
        snprintf(inService, sizeof(inService), "the game's thread has been inside the host's %s for %" PRIu64 " ms",
                 service, retrace_ms() - atomic_load(&sInServiceSince));
    }
#if defined(__EMSCRIPTEN__)
    {
        uintptr_t arg = 0;
        const uintptr_t entry = nebula_web_running_thread(&arg);
        const int answered = probeSent != 0 && atomic_load(&sProbeAnswers) != probeAnswersBefore;
        const size_t used = strlen(inService);
        snprintf(inService + used, sizeof(inService) - used,
                 "; its threads switched %" PRIu64 " times meanwhile; the running one entered at function table index "
                 "%u (arg 0x%x); a probe sent %.1f s ago %s",
                 nebula_web_switches() - lastSwitches, (unsigned)entry, (unsigned)arg,
                 probeSent != 0 ? (double)(retrace - probeSent) / 60.0 : 0.0,
                 answered ? "was run: the game's thread waits (its scheduler sleeping for work, or a wait that yields)"
                          : "was not run: the game's thread runs its own code without yielding (a loop)");
    }
#endif
    host_log(
            "[host] stall: no GX from the game for %.0f s (VI frames %" PRIu64 ", stage '%s'); meanwhile the game "
            "read its remotes %" PRIu64 " times (its main loop %s), read the disc %" PRIu64 " times, sent its audio "
            "DSP %" PRIu64 " commands, flushed %" PRIu64 " ranges for the GPU and named %" PRIu64
            " objects (the game %s); %s; movie frames asked to decode %" PRIu64 "; NAND requests %" PRIu64
            "; audio blocks %" PRIu64 "; %s; %s; %s\n",
            stalled / 60.0, atomic_load(&sFrames), sStage, console.wpad_samples - lastSamples,
            console.wpad_samples != lastSamples ? "runs" : "is stopped", disc, dsp, coherent, names,
            disc + dsp + coherent + names != 0 ? "works: loading, or slow" : "does nothing the host sees: stuck?", discNow,
            atomic_load(&sThpDecodes), console.nand_requests, console.ai_blocks, inService, trailText, bridge);
}

/* The 60 Hz retrace (Nebula paces the game at 60, not the console's 59.94) and the end of the run (none when the
   run's length is 0). */
static void* clock_main(void* arg) {
    (void)arg;
    struct timespec next;
    clock_gettime(CLOCK_MONOTONIC, &next);
    const uint64_t total = sSeconds > 0.0 ? (uint64_t)(sSeconds * 60.0) : UINT64_MAX;
    for (uint64_t n = 1; n <= total; n++) {
        next.tv_nsec += 16666667;
        if (next.tv_nsec >= 1000000000) {
            next.tv_nsec -= 1000000000;
            next.tv_sec++;
        }
        clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &next, NULL);
        atomic_fetch_add(&sRetraces, 1);
        nebula_game_vi_retrace();
        if (n % 600 == 0) {
            report();
        }
        if (n % 60 == 0) {
            check_stall(n);
        }
    }
    report();
    host_exit(0);
    return NULL;
}

int main(int argc, char** argv) {
    if (argc < 2) {
        fprintf(stderr, "usage: %s <game.pak or .rvz> [seconds, 0: no end] [system language, 0-6] [NAND kept]\n",
                argv[0]);
        return 1;
    }
    if (argc > 2) {
        sSeconds = atof(argv[2]);
    }
    open_pak(argv[1]);
    choose_language(argc > 3 ? atoi(argv[3]) : -1);
    sAspectWide = argc > 9 && strcmp(argv[9], "wide") == 0 ? 1u : 0u;
    fprintf(stderr, "[host] television: %s\n", sAspectWide ? "16:9 (widescreen)" : "4:3");

    static NebulaHostServices services;
    smg_host_default_services(&services);
    services.log = svc_log;
    services.fatal = svc_fatal;
    services.gx_submit = svc_gx_submit;
    services.gx_pe_marker = svc_gx_pe_marker;
    services.disc_fst = svc_disc_fst;
    services.disc_read = svc_disc_read;
    services.disc_dol = svc_disc_dol;
    services.disc_id = svc_disc_id;
    services.vi_frame = svc_vi_frame;
#if defined(SMG_HOST_AURORA)
    services.gx_peek_efb = svc_gx_peek_efb;
#endif
    /* The console's devices, as Nebula's host without a renderer has them (web/host/console_services.c) */
    services.fs_request = smg_console_fs_request;
    services.wpad_control = smg_console_wpad_control;
    services.wpad_sample = smg_console_wpad_sample;
    services.ai_dma = smg_console_ai_dma;
    services.ai_control = smg_console_ai_control;
    services.power = svc_power;
    services.game_stage = svc_game_stage;
    services.thp_video_decode = svc_thp_video_decode;
    services.test_scene_frame = svc_test_scene_frame;
    sDefaults = services;
    services.audio_dsp = svc_audio_dsp;
    services.gpu_coherent = svc_gpu_coherent;
    services.object_name = svc_object_name;
    sDefaultScGet = services.sc_get;
    services.sc_get = svc_sc_get;
#if defined(__EMSCRIPTEN__)
    check_thread_pool();
#endif
    smg_console_start(sPak.id);
    if (argc > 4 && argv[4][0] != '\0') {
        restore_nand(argv[4]);
    }
    if (argc > 6 && argv[6][0] != '\0') {
        tour_parse(argv[6], argc > 7 ? argv[7] : NULL);
    }
    smg_console_on_nand_change(nand_changed);
#if defined(SMG_HOST_AURORA)
    if (argc > 5 && strcmp(argv[5], "debug") == 0) {
        smg_bridge_set_debug_copies(1);
        fprintf(stderr, "[host] diagnostic view: the game's largest RGBA8 copy each frame\n");
    }
#endif
#if defined(__EMSCRIPTEN__)
    /* The page's controls (web/shell/controls.js) write their words straight into the engine's shared memory */
    EM_ASM(
        {
            if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
                postMessage({type : 'input', buffer : HEAPU8.buffer, address : $0, words : $1});
            }
        },
        smg_console_input(), SMG_INPUT_WORDS);
    /* The watch log (above): from here on the host's reports reach the page through it */
    atomic_store(&sWatchReader, EM_ASM_INT(
                                    {
                                        if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
                                            postMessage({type : 'watch', buffer : HEAPU8.buffer, address : $0});
                                            return 1;
                                        }
                                        return 0;
                                    },
                                    &sWatch));
#if defined(SMG_HOST_AURORA)
    /* The game's sound: the ring of samples the page's AudioWorklet plays (web/host/audio_output.h) */
    EM_ASM(
        {
            if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
                postMessage({type : 'audio', buffer : HEAPU8.buffer, address : $0});
            }
        },
        smg_audio_ring());
    /* The renderer's diagnostic mask (Aurora patch 0017), which the page sets: smgRenderDebug in web/shell/app.js */
    EM_ASM(
        {
            if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
                postMessage({type : 'renderdebug', buffer : HEAPU8.buffer, address : $0});
            }
        },
        smg_bridge_render_debug());
    /* The frames' slots (web/host/aurora_bridge.h): the page paints from them once it marks them read */
    EM_ASM(
        {
            if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
                postMessage({type : 'present', buffer : HEAPU8.buffer, address : $0});
            }
        },
        smg_bridge_present_memory());
#endif
#endif
    if (nebula_game_attach(&services) == 0) {
        die("the game module refused the host's services (API %u)", NEBULA_GAME_API_VERSION);
    }
#if defined(SMG_HOST_AURORA)
    /* The pipelines the page kept from earlier sessions (argument 8, web/shell/boot_worker.post.js): built by the
       render thread before the game starts, their progress shown by the page's loading screen */
    if (argc > 8 && argv[8][0] != '\0') {
        FILE* file = fopen(argv[8], "rb");
        long size = 0;
        uint8_t* blob = NULL;
        if (file != NULL && fseek(file, 0, SEEK_END) == 0 && (size = ftell(file)) > 0 && fseek(file, 0, SEEK_SET) == 0 &&
            (blob = malloc((size_t)size)) != NULL && fread(blob, 1, (size_t)size, file) == (size_t)size) {
            smg_bridge_set_pipeline_cache(blob, (size_t)size);
            fprintf(stderr, "[host] pipelines kept by the page: %ld bytes\n", size);
        }
        if (file != NULL) {
            fclose(file);
        }
    }
    /* The page's «Gráficos» (argument 10, "scale=S,msaa=M"): the internal resolution and the multisampling */
    if (argc > 10 && argv[10][0] != '\0') {
        float scale = 1.0f;
        unsigned msaa = 1;
        const char* s = strstr(argv[10], "scale=");
        const char* m = strstr(argv[10], "msaa=");
        if (s != NULL) {
            scale = (float)atof(s + 6);
        }
        if (m != NULL) {
            msaa = (unsigned)atoi(m + 5);
        }
        smg_bridge_set_graphics(scale, msaa);
    }
#if defined(__EMSCRIPTEN__)
    EM_ASM(
        {
            if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
                postMessage({type : 'preload', buffer : HEAPU8.buffer, address : $0});
            }
        },
        smg_bridge_preload_progress());
#endif
    if (!smg_bridge_start(1)) {
        die("Aurora did not start on this browser's WebGPU");
    }
    fprintf(stderr, "[host] Aurora is drawing on WebGPU\n");
#endif
    pthread_t clock;
    if (pthread_create(&clock, NULL, clock_main, NULL) != 0) {
        die("the retrace clock cannot start");
    }
#if defined(__EMSCRIPTEN__)
    if (argc > 5 && strcmp(argv[5], "hangtest-nullwrite") == 0) {
        /* The page's ?hangtest=nullwrite (web/tests/browser_smoke.mjs): a write through a null pointer, as the pipeline
           export made before its fix; the game then runs as usual, and the next report must say it */
        fprintf(stderr, "[host] null write test: writing 32 bytes at address 64\n");
        volatile uint8_t* const low = (volatile uint8_t*)sLowBase;
        for (int i = 0; i < 32; i++) {
            low[64 + i] = (uint8_t)(0xA0 + i);
        }
    }
#endif
    if (argc > 5 && strcmp(argv[5], "hangtest-trap") == 0) {
        /* The page's ?hangtest=trap (web/tests/browser_smoke.mjs): a call through a function pointer that is not in the
           table, the way a corrupt object or vtable fails in WebAssembly ("table index is out of bounds"). The page
           must stop with that error and its stack in the log. */
        fprintf(stderr, "[host] trap test: calling a function that does not exist\n");
        void (*volatile missing)(void) = (void (*)(void))(uintptr_t)0x7FFFFFF0u;
        missing();
    }
    if (argc > 5 && (strcmp(argv[5], "hangtest") == 0 || strcmp(argv[5], "hangtest-yield") == 0)) {
        const int yielding = strcmp(argv[5], "hangtest-yield") == 0;
        /* The page's ?hangtest=1 (web/tests/browser_smoke.mjs): as if the game had drawn and then hung inside a host
           service, its thread spins without yielding while the clock thread goes on. The reports and the stall report
           (which names the service) reach the page only through the watch log. */
        fprintf(stderr, "[host] hang test: the game's thread stops answering now\n");
        atomic_store(&sGxBytes, 1);
        SERVICE_ENTER("hang test");
        for (;;) {
            /* hangtest-yield: a wait that yields (as Nebula's scheduler sleeping for work), which runs the probe */
            if (yielding) {
                sched_yield();
            } else {
                (void)atomic_load(&sRetraces);
            }
        }
    }
    if (sSeconds > 0.0) {
        fprintf(stderr, "[host] running the game for %.1f s\n", sSeconds);
    } else {
        fprintf(stderr, "[host] running the game\n");
    }
    nebula_game_run(); /* never returns */
    return 0;
}
