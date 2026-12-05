/* stdlib.h for the Airwindows WebAssembly build: rand() for the dither seeds, a calloc for getChunk. */
#pragma once
#include <stddef.h>
#include <stdint.h>
#ifndef UINT32_MAX
#define UINT32_MAX 0xffffffffu
#endif
#define RAND_MAX 0x7fffffff
static uint32_t aw_seed = 0x9e3779b9u;
static inline int rand() { aw_seed ^= aw_seed << 13; aw_seed ^= aw_seed >> 17; aw_seed ^= aw_seed << 5; return (int)(aw_seed & 0x7fffffff); }
static inline void srand(unsigned s) { aw_seed = s ? s : 1; }
static inline void* calloc(size_t n, size_t s) { static char chunk[1024]; for (size_t i = 0; i < n * s && i < sizeof chunk; i++) chunk[i] = 0; return chunk; }
static inline void free(void*) {}
static inline int abs(int x) { return x < 0 ? -x : x; }
