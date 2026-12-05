/*
 * wrap.cpp: the WebAssembly face of one Airwindows plugin. build.py compiles it with -DPLUG=<Name> and the
 * plugin's own .cpp files. 12card's audio worklet calls these functions, 128 samples at a time.
 */
#include PLUG_H
#define EXPORT extern "C" __attribute__((visibility("default")))
inline void* operator new(size_t, void* p) noexcept { return p; }
void operator delete(void*) noexcept {}
void operator delete(void*, size_t) noexcept {}

static const int BLOCK = 128;
static double inL[BLOCK], inR[BLOCK], outL[BLOCK], outR[BLOCK];
alignas(16) static char store[sizeof(PLUG)];
static PLUG* fx = nullptr;
static char text[64];

EXPORT void create(double sampleRate) {
  fx = new (store) PLUG(nullptr);
  fx->sampleRate = sampleRate;
}
EXPORT int numParams() { return kNumParameters; }
EXPORT float getParam(int i) { return fx->getParameter(i); }
EXPORT void setParam(int i, float v) { fx->setParameter(i, v < 0 ? 0 : v > 1 ? 1 : v); }
EXPORT const char* paramName(int i) { text[0] = 0; fx->getParameterName(i, text); return text; }
EXPORT const char* paramDisplay(int i) { text[0] = 0; fx->getParameterDisplay(i, text); return text; }
EXPORT const char* paramLabel(int i) { text[0] = 0; fx->getParameterLabel(i, text); return text; }
EXPORT double* bufInL() { return inL; }
EXPORT double* bufInR() { return inR; }
EXPORT double* bufOutL() { return outL; }
EXPORT double* bufOutR() { return outR; }
EXPORT void process(int n) {
  double* in[2] = { inL, inR };
  double* out[2] = { outL, outR };
  fx->processDoubleReplacing(in, out, n);
}
