/*
 * audioeffectx.h: a stand-in for the VST 2 SDK header, just enough to compile an Airwindows plugin
 * to WebAssembly with plain clang (no SDK, no C library). Part of 12card's Airwindows build.
 */
#pragma once
#include <stdint.h>
#include <stddef.h>
#include "math.h"
#include "stdlib.h"

typedef int32_t VstInt32;
typedef void* audioMasterCallback;
typedef int VstPlugCategory;
enum { kPlugCategEffect = 1, kPlugCategRoomFx = 2, kPlugCategMastering = 3, kPlugCategSpacializer = 4, kPlugCategAnalysis = 5,
       kPlugCategGenerator = 6, kPlugCategUnknown = 0, kPlugCategRestoration = 7, kPlugCategOfflineProcess = 8, kPlugCategShell = 9, kPlugCategSynth = 10 };
enum { kVstMaxProgNameLen = 24, kVstMaxParamStrLen = 32, kVstMaxVendorStrLen = 64, kVstMaxProductStrLen = 64, kVstMaxEffectNameLen = 32 };

// Airwindows has "default: throw;" for unknown parameters; there are no exceptions here
#define throw __builtin_trap()

static inline char* vst_strncpy(char* dst, const char* src, size_t max) {
  size_t i = 0; for (; i < max && src[i]; i++) dst[i] = src[i]; dst[i] = 0; return dst;
}
static inline void int2string(int v, char* t, size_t max) {
  char b[16]; int n = 0; unsigned u = v < 0 ? -v : v; do { b[n++] = '0' + u % 10; u /= 10; } while (u && n < 15);
  size_t i = 0; if (v < 0 && i < max) t[i++] = '-'; while (n && i < max) t[i++] = b[--n]; t[i] = 0;
}
// like the SDK: fixed point with up to 3 decimals ("0.500")
static inline void float2string(float v, char* t, size_t max) {
  if (v != v) { vst_strncpy(t, "nan", max); return; }
  char b[32]; size_t i = 0; if (v < 0) { b[i++] = '-'; v = -v; }
  if (v > 1e9f) { vst_strncpy(t, v < 0 ? "-big" : "big", max); return; }
  unsigned whole = (unsigned)v; unsigned frac = (unsigned)((v - whole) * 1000.0f + 0.5f); if (frac >= 1000) { whole++; frac -= 1000; }
  char w[16]; int n = 0; do { w[n++] = '0' + whole % 10; whole /= 10; } while (whole);
  while (n) b[i++] = w[--n];
  b[i++] = '.'; b[i++] = '0' + frac / 100; b[i++] = '0' + frac / 10 % 10; b[i++] = '0' + frac % 10; b[i] = 0;
  vst_strncpy(t, b, max);
}
static inline void dB2string(float v, char* t, size_t max) {
  if (v <= 0) { vst_strncpy(t, "-oo", max); return; }
  float2string(20.0f * (float)log10((double)v), t, max);
}

class AudioEffectX {
public:
  AudioEffectX(audioMasterCallback, VstInt32, VstInt32) {}
  virtual ~AudioEffectX() {}
  double sampleRate = 44100.0;
  float getSampleRate() { return (float)sampleRate; }
  void setNumInputs(VstInt32) {}
  void setNumOutputs(VstInt32) {}
  void setUniqueID(VstInt32) {}
  void canProcessReplacing(bool = true) {}
  void canDoubleReplacing(bool = true) {}
  void programsAreChunks(bool = true) {}
  void setInitialDelay(VstInt32) {}
  void* getTimeInfo(VstInt32) { return nullptr; }
};
typedef AudioEffectX AudioEffect;
