/*
 * plug.js — runs open-source effect plugins in FX 1.
 *
 * Two kinds, each a file in plugins/ that registers itself in globalThis.PLUG12 with its parameters and its
 * WebAssembly (as base64, so it also loads from a double-clicked index.html):
 * - Airwindows effects (MIT licence), compiled from their own C++ by tools/airwindows/build.py;
 * - Faust effects from the Web Audio Modules community, taken over by tools/faust-wam/build.py (only those
 *   whose licence lets them ship with 12card). Their controls have real ranges (Hz, ms, %); the knobs
 *   still run 0…1 and are mapped here.
 *
 * In the audio graph a plugin is an AudioWorkletNode: the browser's audio thread hands it 128 samples at a
 * time, and it runs the plugin's own processDoubleReplacing on them. The worklet code below is loaded from a
 * data: URL, again so that it works without a web server.
 */
(function (root) {
  'use strict';

  const WORKLET = `
  const MATH = {};
  for (const k of Object.getOwnPropertyNames(Math)) if (typeof Math[k] === 'function') MATH[k] = Math[k];
  MATH.fmod = (a, b) => a % b;
  // what Faust modules import: the C maths functions, float and double versions
  const ENV = {};
  for (const [c, f] of Object.entries({ sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
    exp: Math.exp, log: Math.log, log10: Math.log10, pow: Math.pow, sqrt: Math.sqrt, floor: Math.floor, ceil: Math.ceil, round: Math.round,
    tanh: Math.tanh, sinh: Math.sinh, cosh: Math.cosh, fabs: Math.abs, fmod: (a, b) => a % b, remainder: (a, b) => a - Math.round(a / b) * b,
    rint: Math.round, fmin: Math.min, fmax: Math.max })) { ENV['_' + c] = f; ENV['_' + c + 'f'] = f; }
  const faustValue = (q, t) => {
    t = Math.max(0, Math.min(1, t));
    let v = q.bool ? (t >= 0.5 ? 1 : 0) : q.log ? q.min * Math.pow(q.max / q.min, t) : q.min + t * (q.max - q.min);
    if (q.int) v = Math.round(v);
    return v;
  };

  /** A Faust module: one instance for a stereo effect, two (left, right) for a mono one. */
  class Faust {
    constructor(mod, o) {
      this._z = new Float32Array(128);
      this.q = o.params; this.ins = o.inputs; this.outs = o.outputs;
      this.inst = Array.from({ length: o.inputs === 1 ? 2 : 1 }, () => {
        const x = new WebAssembly.Instance(mod, { env: ENV }).exports;
        x.init(0, sampleRate);
        const base = Math.ceil((o.size + 16) / 16) * 16, need = base + 64 + 4 * 128 * 4;
        if (x.memory.buffer.byteLength < need) x.memory.grow(Math.ceil((need - x.memory.buffer.byteLength) / 65536));
        return { x, base };
      });
      this.bind();
    }
    bind() {
      for (const it of this.inst) {
        const m = it.x.memory.buffer, b = it.base, p = new Uint32Array(m, b, 8);
        for (let c = 0; c < 4; c++) p[c] = b + 64 + c * 512;   // 2 input and 2 output pointers
        it.mem = m; it.ins = b; it.outs = b + 8;
        it.buf = [0, 1, 2, 3].map((c) => new Float32Array(m, b + 64 + c * 512, 128));
      }
    }
    set(values) { for (const it of this.inst) values.forEach((t, i) => it.x.setParamValue(0, this.q[i].index, faustValue(this.q[i], t))); }
    run(l, r, n, L, R) {
      const inst = this.inst;
      if (inst[0].x.memory.buffer !== inst[0].mem || (inst.length === 2 && inst[1].x.memory.buffer !== inst[1].mem)) this.bind();
      if (inst.length === 2) {
        this.mono(inst[0], l, L, n);
        this.mono(inst[1], r, R, n);
      } else {
        const it = this.inst[0];
        it.buf[0].set(l ? l : this.zero(n)); it.buf[1].set(r ? r : this.zero(n));
        it.x.compute(0, n, it.ins, it.outs);
        L.set(it.buf[2].subarray(0, n)); R.set((this.outs > 1 ? it.buf[3] : it.buf[2]).subarray(0, n));
      }
    }
    mono(it, src, dst, n) {
      it.buf[0].set(src ? src : this.zero(n)); it.x.compute(0, n, it.ins, it.outs);
      dst.set(it.buf[2].subarray(0, n));
    }
    zero(n) { return n === 128 ? this._z : this._z.subarray(0, n); }
  }

  class Plug12 extends AudioWorkletProcessor {
    constructor(options) {
      super();
      const o = options.processorOptions;
      const mod = o.mod || new WebAssembly.Module(o.wasm); // compiled on the main thread; raw bytes only as a fallback
      if (o.faust) {
        this.f = new Faust(mod, o.faust);
        this.f.set(o.values);
      } else {
        this.x = new WebAssembly.Instance(mod, { math: MATH }).exports;
        this.x.create(sampleRate);
        o.values.forEach((v, i) => this.x.setParam(i, v));
        this.bind();
      }
      this.port.onmessage = (e) => {
        const d = e.data;
        if (this.stopped) return;
        if (d.values) { if (this.f) this.f.set(d.values); else d.values.forEach((v, i) => this.x.setParam(i, v)); }
        if (d.stop) { // let go of the plugin's memory: the browser has room for about a hundred of these
          this.stopped = true; this.x = this.f = this.mem = this.iL = this.iR = this.oL = this.oR = null;
        }
      };
    }
    bind() {
      const m = this.x.memory.buffer;
      this.mem = m;
      this.iL = new Float64Array(m, this.x.bufInL(), 128); this.iR = new Float64Array(m, this.x.bufInR(), 128);
      this.oL = new Float64Array(m, this.x.bufOutL(), 128); this.oR = new Float64Array(m, this.x.bufOutR(), 128);
    }
    process(inputs, outputs) {
      if (this.stopped) return false;
      const inp = inputs[0] || [], out = outputs[0], n = out[0].length;
      const l = inp[0], r = inp[1] || inp[0];
      if (this.f) { this.f.run(l, r, n, out[0], out[1] || out[0]); return true; }
      if (this.x.memory.buffer !== this.mem) this.bind();
      for (let i = 0; i < n; i++) { this.iL[i] = l ? l[i] : 0; this.iR[i] = r ? r[i] : 0; }
      this.x.process(n);
      const L = out[0], R = out[1] || out[0];
      for (let i = 0; i < n; i++) { L[i] = this.oL[i]; R[i] = this.oR[i]; }
      return true; // keep running: a reverb tail goes on after the input stops
    }
  }
  registerProcessor('plug12', Plug12);`;

  let workletUrl = null;
  const loaded = new WeakMap(); // AudioContext → Promise of the worklet module being added
  const bytes = {};             // plugin id → its WebAssembly as an ArrayBuffer
  const compiled = {};          // plugin id → Promise of its compiled WebAssembly.Module
  const meta = {};              // plugin id → a main-thread instance, for parameter display texts

  const list = () => Object.values(root.PLUG12 || {});
  const get = (id) => (root.PLUG12 || {})[id] || null;

  function wasmOf(id) {
    if (!bytes[id]) {
      const b64 = get(id).wasm, bin = atob(b64), a = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      bytes[id] = a.buffer;
    }
    return bytes[id];
  }

  /** The plugin's WebAssembly, compiled once on the main thread (never on the audio thread). */
  function moduleOf(id) {
    if (!compiled[id]) {
      compiled[id] = WebAssembly.compile(wasmOf(id));
      compiled[id].catch(() => { delete compiled[id]; });
    }
    return compiled[id];
  }

  function addWorklet(ctx) {
    if (!ctx.audioWorklet) return Promise.reject(new Error('This browser has no AudioWorklet, which the plugins need.'));
    if (!loaded.has(ctx)) {
      // a data: URL, not a Blob: Chrome refuses Blob worklets on a page opened as a file (blob:null/…)
      workletUrl = workletUrl || 'data:text/javascript;charset=utf-8,' + encodeURIComponent(WORKLET);
      loaded.set(ctx, ctx.audioWorklet.addModule(workletUrl));
    }
    return loaded.get(ctx);
  }

  /** The parameter values of a plugin as an array, from a saved { name: value } object (missing ones: defaults). */
  function valuesOf(id, saved) {
    const p = get(id);
    return p.params.map((q) => (saved && typeof saved[q.name] === 'number' ? Math.max(0, Math.min(1, saved[q.name])) : q.def));
  }
  const defaults = (id) => Object.fromEntries(get(id).params.map((q) => [q.name, q.def]));

  /**
   * An effect for fx.js: input → plugin → output. The node arrives a moment later (the worklet loads
   * asynchronously); until then the effect is silent. `ready` settles when it is in place.
   */
  function effect(ctx, id) {
    const p = get(id);
    const input = ctx.createGain(), output = ctx.createGain();
    let node = null, values = valuesOf(id, null), dead = false, failed = false;
    const ready = Promise.all([addWorklet(ctx), moduleOf(id)]).then(([, mod]) => {
      if (dead) return;
      node = new AudioWorkletNode(ctx, 'plug12', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
        channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers',
        processorOptions: { mod, values,
          faust: p.engine === 'faust' ? Object.assign({ params: p.params.map((q) => q.faust) }, p.faust) : null },
      });
      // the plugin couldn't start on the audio thread (e.g. no memory left): it would only give silence
      node.onprocessorerror = (e) => {
        if (dead || failed) return;
        failed = true;
        console.error('12card plugin', id, e.message || 'stopped working');
        if (fx.onfail) fx.onfail();
        if (root.Plug.onfail && !(root.OfflineAudioContext && ctx instanceof root.OfflineAudioContext)) root.Plug.onfail(p);
      };
      input.connect(node).connect(output);
    }).catch((err) => { console.error('12card plugin', id, err); throw err; });
    ready.catch(() => {});
    const fx = {
      input, output, ready, plug: id,
      get failed() { return failed; },
      setParam(v) { values = values.slice(); values[p.main || 0] = v; if (node) node.port.postMessage({ values }); },
      setValues(saved) { values = valuesOf(id, saved); if (node) node.port.postMessage({ values }); },
      dispose() {
        dead = true;
        input.disconnect(); output.disconnect();
        if (node) { node.port.postMessage({ stop: true }); node.disconnect(); }
      },
    };
    return fx;
  }

  /** Text for a parameter value, the way the plugin itself shows it (e.g. "0.500"), from a main-thread copy. */
  async function prepareDisplay(id) {
    if (get(id).engine === 'faust') return null; // shown from the control's range, see display()
    if (meta[id]) return meta[id];
    const MATH = {};
    for (const k of Object.getOwnPropertyNames(Math)) if (typeof Math[k] === 'function') MATH[k] = Math[k];
    MATH.fmod = (a, b) => a % b;
    const mod = await moduleOf(id);
    const instance = await WebAssembly.instantiate(mod, { math: MATH });
    instance.exports.create(44100);
    meta[id] = instance.exports;
    return meta[id];
  }
  /** Sends a sound (mono) through a main-thread copy of an Airwindows plugin, from a fresh start. x: what prepareDisplay() gives. */
  function run(x, values, sound, rate) {
    x.create(rate);
    values.forEach((v, i) => x.setParam(i, v));
    const out = new Float32Array(sound.length), m = x.memory.buffer;
    const [iL, iR, oL] = [x.bufInL(), x.bufInR(), x.bufOutL()].map((at) => new Float64Array(m, at, 128));
    for (let i = 0; i < sound.length; i += 128) {
      const n = Math.min(128, sound.length - i);
      for (let k = 0; k < n; k++) iL[k] = iR[k] = sound[i + k];
      x.process(n);
      for (let k = 0; k < n; k++) out[i + k] = oL[k];
    }
    return out;
  }
  /** A control's value in its own unit (Hz, ms, dB); 0…1 for controls without one. */
  function real(id, i, v) {
    const p = get(id).params[i], q = p.faust;
    if (!q) return p.label === 'dB' && get(id).id === 'ToTape6' ? (v - 0.5) * 24 : v;
    if (q.bool) return v >= 0.5 ? 1 : 0;
    const n = q.log ? q.min * Math.pow(q.max / q.min, v) : q.min + v * (q.max - q.min);
    return q.int ? Math.round(n) : n;
  }
  /** Which of its choices a control with "options" is on (the plugin divides 0…1 into equal parts), and the value for one. */
  const choice = (q, v) => Math.floor(v * (q.options.length - 0.001));
  const choiceValue = (q, k) => k / (q.options.length - 1);
  function display(id, i, v) {
    if (get(id).params[i].options) return get(id).params[i].options[choice(get(id).params[i], v)][0];
    const q = get(id).params[i].faust;
    if (q) {
      if (q.bool) return v >= 0.5 ? 'On' : 'Off';
      const n = real(id, i, v);
      const digits = q.int ? 0 : Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2;
      return n.toFixed(digits) + (q.unit ? (q.unit === '%' ? ' %' : ' ' + q.unit) : '');
    }
    const x = meta[id];
    if (!x) return v.toFixed(3);
    x.setParam(i, v);
    const m = new Uint8Array(x.memory.buffer);
    let p = x.paramDisplay(i), s = '';
    while (m[p]) s += String.fromCharCode(m[p++]);
    const label = (() => { let q = x.paramLabel(i), t = ''; while (m[q]) t += String.fromCharCode(m[q++]); return t; })();
    if (/^hz$/i.test(label)) return Math.round(parseFloat(s)) + ' Hz'; // Weight writes 64.000 hz
    return (s.trim() + (label ? ' ' + label : '')).trim();
  }

  root.Plug = { list, get, effect, valuesOf, defaults, prepareDisplay, run, display, real, choice, choiceValue };
})(self);
