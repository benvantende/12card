/* math.h for the Airwindows WebAssembly build: sqrt/fabs/floor… are WebAssembly instructions, the rest comes from JavaScript's Math. */
#pragma once
#include <stdint.h>
#define M_PI 3.14159265358979323846
#define IMPORT(name) __attribute__((import_module("math"), import_name(#name)))
extern "C" {
IMPORT(pow) double pow(double, double);
IMPORT(sin) double sin(double);
IMPORT(cos) double cos(double);
IMPORT(tan) double tan(double);
IMPORT(asin) double asin(double);
IMPORT(acos) double acos(double);
IMPORT(atan) double atan(double);
IMPORT(atan2) double atan2(double, double);
IMPORT(sinh) double sinh(double);
IMPORT(cosh) double cosh(double);
IMPORT(tanh) double tanh(double);
IMPORT(exp) double exp(double);
IMPORT(log) double log(double);
IMPORT(log10) double log10(double);
IMPORT(log2) double log2(double);
IMPORT(fmod) double fmod(double, double);
}
static inline double sqrt(double x) { return __builtin_sqrt(x); }
static inline float sqrtf(float x) { return __builtin_sqrtf(x); }
static inline double fabs(double x) { return __builtin_fabs(x); }
static inline float fabsf(float x) { return __builtin_fabsf(x); }
static inline double floor(double x) { return __builtin_floor(x); }
static inline double ceil(double x) { return __builtin_ceil(x); }
static inline double round(double x) { return x < 0 ? -__builtin_floor(-x + 0.5) : __builtin_floor(x + 0.5); }
static inline double fmin(double a, double b) { return __builtin_fmin(a, b); }
static inline double fmax(double a, double b) { return __builtin_fmax(a, b); }
static inline double copysign(double a, double b) { return __builtin_copysign(a, b); }
static inline float powf(float a, float b) { return (float)pow(a, b); }
static inline float sinf(float a) { return (float)sin(a); }
static inline float cosf(float a) { return (float)cos(a); }
static inline float expf(float a) { return (float)exp(a); }
static inline float logf(float a) { return (float)log(a); }
static inline float log10f(float a) { return (float)log10(a); }
static inline float tanhf(float a) { return (float)tanh(a); }
/* frexp: split into mantissa (0.5…1) and power of two, from the bits */
static inline double frexp(double x, int* e) {
  union { double d; uint64_t u; } v = { x };
  int ex = (int)((v.u >> 52) & 0x7ff);
  if (ex == 0) { if (x == 0) { *e = 0; return x; } x *= 18446744073709551616.0; double m = frexp(x, e); *e -= 64; return m; }
  if (ex == 0x7ff) { *e = 0; return x; }
  *e = ex - 1022; v.u = (v.u & 0x800fffffffffffffull) | 0x3fe0000000000000ull; return v.d;
}
static inline float frexpf(float x, int* e) { return (float)frexp((double)x, e); }
static inline double ldexp(double x, int e) { return x * pow(2.0, e); }
