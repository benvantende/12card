/*
 * masterview.js — the backlit windows in the mastering cards: what each slot does to the sound.
 *
 * The lines mean the same in every window: black = the sound going in, white = coming out,
 * green = what the slot adds, orange = what it takes off.
 *
 * Limit, Glue and Width show the song itself, measured before and after the slot (Mastering.signal in master.js).
 * Tone, Space and Colour show the plugin: a test sound goes through a copy of it with the same settings (measure()).
 *
 * VIEWS holds per slot: legend, and draw(c), which draws with c.path() and c.text() (see painter() in plugview.js) and
 * returns { read, lamp }: the words at the bottom right and the light before them ('more' green, 'less' orange, '' off).
 */
(function (root) {
  'use strict';

  const { IN, OUT, MORE, LESS } = root.PlugView.COLOURS;
  const W = 476, H = 190, COLS = 120, COL_S = 0.034; // a window shows 120 columns of 34 ms: the last 4 seconds
  const RATE = 44100;
  const n1 = (x) => Math.round(x * 10) / 10;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const dB = (x) => 20 * Math.log10(Math.max(x, 1e-7));
  const signed = (x) => (x > 0 ? '+' : '−') + Math.abs(x).toFixed(1);
  const poly = (pts) => 'M' + pts.map(([x, y]) => n1(x) + ' ' + n1(y)).join('L');
  const idle = (c) => ({ read: c.on === false ? 'Switch it on to see it' : 'Play the song to see it', lamp: '' });

  // ---------- the song: peaks and levels of the last seconds, before and after a slot ----------
  class History {
    constructor() { this.cols = []; this.last = 0; this.part = null; }
    /** sig: { in: [L, R], out: [L, R], at, rate }: the latest samples, and the time they end. */
    push(sig) {
      const gap = sig.at - this.last;
      if (this.last && (gap < 0 || gap > 0.5)) { this.cols = []; this.last = 0; this.part = null; } // the card was folded or the stack closed: don't join old sound to new
      const len = sig.in[0].length, fresh = this.last ? Math.min(len, Math.round((sig.at - this.last) * sig.rate)) : len;
      this.last = sig.at;
      const size = Math.round(COL_S * sig.rate);
      for (let i = len - Math.max(0, fresh); i < len; i++) {
        const p = this.part || (this.part = { n: 0, inPeak: 0, outPeak: 0, inPow: 0, outPow: 0 });
        const a = sig.in[0][i], b = sig.in[1][i], c = sig.out[0][i], d = sig.out[1][i];
        p.inPeak = Math.max(p.inPeak, Math.abs(a), Math.abs(b)); p.outPeak = Math.max(p.outPeak, Math.abs(c), Math.abs(d));
        p.inPow += a * a + b * b; p.outPow += c * c + d * d;
        if (++p.n >= size) { p.inPow /= 2 * p.n; p.outPow /= 2 * p.n; this.cols.push(p); this.part = null; if (this.cols.length > COLS) this.cols.shift(); }
      }
    }
    get heard() { return this.cols.some((c) => c.inPeak > 1e-4); }
    get peak() { return this.cols.reduce((m, c) => Math.max(m, c.inPeak), 0); }
  }

  // ---------- the plugin: a test sound through a copy of it ----------
  /** Fourier transform in place (the length is a power of two). */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len / 2, cos = Math.cos(-2 * Math.PI / len), sin = Math.sin(-2 * Math.PI / len);
      for (let i = 0; i < n; i += len) {
        for (let k = 0, wr = 1, wi = 0; k < half; k++) {
          const a = i + k, b = a + half, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = wr * cos - wi * sin; wi = wr * sin + wi * cos; wr = t;
        }
      }
    }
  }
  /** The same noise every time. */
  function noise(n, amp) { const d = new Float32Array(n); let s = 22222; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; d[i] = amp * (s / 1073741823.5 - 1); } return d; }
  const FREQS = Array.from({ length: W / 4 + 1 }, (_, i) => 20 * Math.pow(1000, i * 4 / W)); // 20 Hz … 20 kHz, one per 4 px

  const MEASURE = {
    /** The change in dB at every frequency of FREQS: noise that repeats, so its spectrum is exact once the plugin has settled. */
    tone(run) {
      const n = 16384, one = noise(n, 0.17), x = new Float32Array(3 * n);
      for (let k = 0; k < 3; k++) x.set(one, k * n);
      const y = run(x).subarray(2 * n), power = (d) => { const re = Float64Array.from(d), im = new Float64Array(n); fft(re, im); return re.map((r, i) => r * r + im[i] * im[i]); };
      const a = power(one), b = power(y);
      return FREQS.map((f) => {
        const from = Math.max(1, Math.floor(f / 1.09 * n / RATE)), to = Math.min(n / 2 - 1, Math.max(from + 1, Math.ceil(f * 1.09 * n / RATE)));
        let p = 0, q = 0; for (let i = from; i <= to; i++) { p += a[i]; q += b[i]; }
        return 10 * Math.log10(Math.max(q, 1e-12) / Math.max(p, 1e-12));
      });
    },
    /** One short hit: the level of what follows, in dB below the hit, one value per 4 px (113 px a second). */
    space(run) {
      const step = Math.round(RATE * 4 / 113), x = new Float32Array(step * 114), hit = noise(Math.round(RATE * 0.03), 0.5);
      x.set(hit);
      const y = run(x), level = (d, i) => { let p = 0; for (let k = i * step; k < (i + 1) * step; k++) p += d[k] * d[k]; return Math.sqrt(p / step); };
      const ref = level(x, 0);
      return Array.from({ length: 114 }, (_, i) => dB(level(y, i) / ref));
    },
    /** Two turns of a steady low note, at the loudness of the song: [in, out] around 1, and how much lower its tops are. */
    colour(run, level) {
      const turn = 400, turns = 80, x = Float32Array.from({ length: turn * turns }, (_, i) => level * Math.sin(2 * Math.PI * i / turn));
      const y = run(x), from = turn * (turns - 14);
      let s = 0, c = 0, mean = 0;
      for (let i = 0; i < turn * 10; i++) { const a = 2 * Math.PI * i / turn; s += y[from + i] * Math.sin(a); c += y[from + i] * Math.cos(a); mean += y[from + i]; }
      s /= turn * 5; c /= turn * 5; mean /= turn * 10;
      const late = ((Math.round(-Math.atan2(c, s) / (2 * Math.PI) * turn) % turn) + turn) % turn, base = Math.hypot(s, c); // where a turn starts in the output
      const out = Array.from({ length: 239 }, (_, i) => (y[from + late + Math.round(i * 2 * turn / 238)] - mean) / level);
      return { out, flat: base > 1e-6 ? 1 - Math.max(...out.map(Math.abs)) * level / base : 0 };
    },
  };

  const measured = {}; // slot → { key, data }
  let busy = false;
  /** The measurement for these settings; while a new one is made, the last one. */
  function measure(slot, id, v, level) {
    const m = measured[slot] || (measured[slot] = {}), key = JSON.stringify([id, v, level]);
    if (m.key !== key && !busy) {
      busy = true;
      root.Plug.prepareDisplay(id).then((x) => {
        const p = root.Plug.get(id), run = (sound) => root.Plug.run(x, p.params.map((q) => v[q.name]), sound, RATE);
        m.data = MEASURE[slot](run, level); m.id = id; m.key = key;
      }).catch((e) => { console.error('12card mastering window', id, e); m.key = key; }).finally(() => { busy = false; });
    }
    return m.id === id ? m.data : null;
  }

  // ---------- the windows ----------
  const VIEWS = {
    tone: { legend: [[IN, 'sound'], [OUT, 'curve'], [MORE, 'more'], [LESS, 'less']], draw(c) {
      const g = measure('tone', c.id, c.v), X = (f) => W * Math.log(f / 20) / Math.log(1000);
      let far = 0, at = 1000, up = '', down = '';
      if (c.spec) c.path(poly(FREQS.map((f, i) => {
        const b = f / c.rate * 2 * c.spec.length, k = Math.min(c.spec.length - 2, Math.floor(b)), lo = Math.max(-200, c.spec[k]), hi = Math.max(-200, c.spec[k + 1]); // silence is minus infinity
        return [i * 4, 170 - 96 * clamp((lo + (hi - lo) * (b - k) + 100) / 80 - (1 - c.live))];
      })), { stroke: IN, w: 1.1, o: Math.min(1, c.live * 3) });
      if (g) {
        const pts = g.map((d, i) => { if (Math.abs(d) > Math.abs(far)) { far = d; at = FREQS[i]; } const y = clamp(72 - d * 4.6, 5, 165); if (y < 71) up += `M${i * 4} 72V${n1(y)}`; if (y > 73) down += `M${i * 4} 72V${n1(y)}`; return [i * 4, y]; });
        if (up) c.path(up, { stroke: MORE, w: 1.1 });
        if (down) c.path(down, { stroke: LESS, w: 1.1 });
        c.path('M0 72H476', { stroke: IN, w: 1, dash: '1 4' });
        c.path(poly(pts), { stroke: OUT, w: 1.5 });
      }
      c.text(X(100), 185, '100 Hz'); c.text(X(1000), 185, '1 kHz'); c.text(X(10000), 185, '10 kHz');
      if (!g) return { read: '', lamp: '' };
      if (Math.abs(far) < 0.3) return { read: 'Flat: nothing changes', lamp: '' };
      return { read: `${signed(far)} dB at ${at >= 1000 ? Math.round(at / 1000) + ' kHz' : Math.round(at) + ' Hz'}`, lamp: far > 0 ? 'more' : 'less' };
    } },

    space: { legend: [[IN, 'the sound'], [MORE, 'added room'], [OUT, 'how it fades']], draw(c) {
      const d = measure('space', c.id, c.v), y = (l) => 170 - 156 * clamp((l + 66) / 66); // from the hit down to 66 dB below it
      c.path('M0 170.5H476', { stroke: IN, w: 1 });
      c.path('M12 170V' + n1(d ? y(Math.min(0, d[0])) : 14), { stroke: IN, w: 2.2 });
      c.text(12, 185, '0 s', 'start'); c.text(238, 185, '2 s'); c.text(464, 185, '4 s', 'end');
      if (!d) return { read: '', lamp: '' };
      let bars = '', top = -200, last = 0; const fade = [];
      for (let i = d.length - 1; i > 0; i--) { if (d[i] > top) { top = d[i]; if (top > -66) fade.unshift([12 + i * 4, y(top)]); } if (d[i] > -60 && !last) last = i; if (d[i] > -66) bars += `M${12 + i * 4} 170V${n1(y(d[i]))}`; }
      if (bars) c.path(bars, { stroke: MORE, w: 1.2 });
      if (fade.length > 1) c.path(poly(fade), { stroke: OUT, w: 1.3 });
      if (!last) return { read: 'No room added', lamp: '' };
      return { read: last > d.length - 4 ? 'Rings for more than 4 s' : `Gone in about ${(last * 4 / 113).toFixed(1)} s`, lamp: 'more' };
    } },

    glue: { legend: [[IN, 'in'], [OUT, 'out'], [LESS, 'held back']], draw(c) {
      const cols = c.hist.cols, x0 = W - (cols.length - 1) * 4;
      if (!c.hist.heard) { c.path('M0 189.5H476', { stroke: IN, w: 1 }); return idle(c); }
      const o = c.live;
      // held back = how much less gain than where it lets the sound through best, in the last seconds
      const gain = cols.map((p) => (p.inPow > 1e-5 ? 10 * Math.log10(Math.max(p.outPow, 1e-12) / p.inPow) : null));
      const known = gain.filter((g) => g !== null).sort((a, b) => a - b), ref = known.length ? known[Math.floor((known.length - 1) * 0.95)] : 0;
      const y = (pow) => 188 - 138 * clamp((10 * Math.log10(Math.max(pow, 1e-9)) + 42) / 42, 0, 1.15);
      let held = 0, bars = '', hang = ''; const a = [], b = [], h = [];
      cols.forEach((p, i) => {
        const x = x0 + i * 4, yo = y(p.outPow); held += ((gain[i] === null ? 0 : Math.max(0, ref - gain[i])) - held) * 0.6;
        const down = 3 + Math.min(80, held * 12);
        a.push([x, y(p.inPow)]); b.push([x, yo]); h.push([x, down]); bars += `M${x} 190V${n1(yo)}`; hang += `M${x} 0V${n1(down)}`;
      });
      c.path(bars, { stroke: OUT, w: 1, o: 0.55 * o });
      c.path(poly(a), { stroke: IN, w: 1.2, o }); c.path(poly(b), { stroke: OUT, w: 1.4, o });
      c.path(hang, { stroke: LESS, w: 1.1, o }); c.path(poly(h), { stroke: LESS, w: 1.3, o });
      if (o < 1) return idle(c);
      return held < 0.2 ? { read: 'Holds nothing back now', lamp: '' } : { read: `Holds back ${held.toFixed(1)} dB`, lamp: 'less' };
    } },

    colour: { legend: [[IN, 'in'], [OUT, 'out'], [MORE, 'fuller'], [LESS, 'flatter']], draw(c) {
      const peak = c.hist.peak; if (peak > 0.01) c.keep.level = Math.pow(10, Math.round(clamp(dB(peak), -30, 0) / 2) / 10); // as loud as the song, in steps of 2 dB; stays when paused
      const level = c.keep.level || 0.5;
      const m = measure('colour', c.id, c.v, level), a = [], b = []; let more = '', less = '';
      for (let i = 0; i <= 238; i++) {
        const ya = 95 - 70 * Math.sin(i / 238 * 4 * Math.PI); a.push([i * 2, ya]);
        if (!m) continue;
        const yb = clamp(95 - 70 * m.out[i], 4, 186); b.push([i * 2, yb]);
        if (i % 2 === 0 && Math.abs(ya - yb) > 1.5) { const l = `M${i * 2} ${n1(ya)}V${n1(yb)}`; if (Math.abs(yb - 95) > Math.abs(ya - 95)) more += l; else less += l; }
      }
      c.path('M0 95H476', { stroke: IN, w: 1, dash: '1 4' });
      if (more) c.path(more, { stroke: MORE, w: 1.1 });
      if (less) c.path(less, { stroke: LESS, w: 1.1 });
      c.path(poly(a), { stroke: IN, w: 1.3 });
      if (!m) return { read: '', lamp: '' };
      c.path(poly(b), { stroke: OUT, w: 1.6 });
      return m.flat < -0.015 ? { read: 'Opens up the tops', lamp: 'more' } : m.flat < 0.015 ? { read: 'Barely rounded', lamp: '' } : m.flat < 0.08 ? { read: 'Gently rounded', lamp: 'more' } : { read: 'Clearly flattened', lamp: 'less' };
    } },

    width: { legend: [[IN, 'in'], [OUT, 'out'], [MORE, 'wider'], [LESS, 'narrower']], draw(c) {
      const P = (t, r) => [238 + 172 * r * Math.sin(t), 176 - 156 * r * Math.cos(t)];
      c.path('M60 176H416M238 176V8M238 176L94 32M238 176L382 32', { stroke: IN, w: 1, dash: '1 4' });
      c.text(48, 185, 'Left', 'end'); c.text(428, 185, 'Right', 'start');
      if (!c.sig || !c.hist.heard) return idle(c);
      const o = c.live;
      // how much sound comes from each direction, smoothed over the last moments
      const n = 41, s = c.keep, look = ([l, r]) => { const d = new Float64Array(n); for (let i = 0; i < l.length; i += 2) { const m = l[i] + r[i], e = r[i] - l[i], t = Math.atan2(m < 0 ? -e : e, Math.abs(m)); d[Math.round((t / Math.PI + 0.5) * (n - 1))] += m * m + e * e; } return d; };
      const mix = (key, sound) => { const d = look(sound), k = s[key] || (s[key] = d); for (let i = 0; i < n; i++) k[i] += (d[i] - k[i]) * 0.12; return k; };
      const all = (d) => d.reduce((q, x) => q + x, 0) || 1; // each compared with its own loudness: louder isn't wider
      const soft = (d) => Array.from(d, (_, i) => Math.pow([-2, -1, 0, 1, 2].reduce((q, k) => q + (d[clamp(i + k, 0, n - 1)] || 0) * (3 - Math.abs(k)), 0) / 9 / all(d), 0.3));
      const a = soft(mix('in', c.sig.in)), b = soft(mix('out', c.sig.out)), top = Math.max(...a, ...b, 1e-9), pa = [], pb = []; let more = '', less = '';
      for (let i = 0; i < n; i++) { const t = (i / (n - 1) - 0.5) * Math.PI; pa.push(P(t, a[i] / top)); pb.push(P(t, b[i] / top)); }
      for (let i = 0; i < n - 1; i++) for (const f of [0, 0.5]) {
        const mid = (p) => [p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f], q = mid(pa), z = mid(pb), d = Math.hypot(z[0] - 238, z[1] - 176) - Math.hypot(q[0] - 238, q[1] - 176);
        if (Math.abs(d) > 1.5) { if (d > 0) more += poly([q, z]); else less += poly([q, z]); }
      }
      if (more) c.path(more, { stroke: MORE, w: 1.1, o });
      if (less) c.path(less, { stroke: LESS, w: 1.1, o });
      c.path(poly(pa), { stroke: IN, w: 1.3, o }); c.path(poly(pb), { stroke: OUT, w: 1.5, o });
      if (o < 1) return idle(c);
      const side = ([l, r]) => { let m = 0, e = 0; for (let i = 0; i < l.length; i++) { m += (l[i] + r[i]) ** 2; e += (l[i] - r[i]) ** 2; } return [m, e]; };
      const x = side(c.sig.in), y = side(c.sig.out), now = x[0] > 1e-6 && x[1] > 1e-6 && y[0] > 1e-9 ? 10 * Math.log10(Math.max(y[1] / y[0], 1e-9) / (x[1] / x[0])) : 0;
      s.wide = (s.wide || 0) + (now - (s.wide || 0)) * 0.12;
      return Math.abs(s.wide) < 0.3 ? { read: 'As wide as it came in', lamp: '' } : s.wide > 0 ? { read: `Wider: sides ${signed(s.wide)} dB`, lamp: 'more' } : { read: `Narrower: sides ${signed(s.wide)} dB`, lamp: 'less' };
    } },

    limit: { legend: [[IN, 'in'], [OUT, 'out'], [LESS, 'cut off']], draw(c) {
      const K = 56, cols = c.hist.cols, x0 = W - (cols.length - 1) * 4, adc = c.id === 'ADClip8', mode = adc ? root.Plug.choice(root.Plug.get(c.id).params[2], c.v.Mode) : 0;
      // ADClip8 boosts first (in more steps from Afterburner on) and cuts at 0 dB; ClipOnly2 cuts just below it
      const full = adc ? Math.pow(10, c.v.Boost * 18 / 20) : 1, steps = Math.max(1, mode - 1), step = (full - 1) / steps + 1, gain = Math.pow(step, steps), edge = adc ? 1 : 0.955;
      const only = mode === 2, top = (adc ? 0.809 * (1 + c.v.Ceiling * 0.23594733) : 0.955) / (mode === 1 ? step : 1), L = n1(top * K), low = dB(top);
      c.path(`M0 ${n1(95 - L)}H476M0 ${n1(95 + L)}H476`, { stroke: IN, w: 1, dash: '1 4' });
      let bars = '', cut = '', most = 0; const up = [], down = [];
      cols.forEach((p, i) => {
        const x = x0 + i * 4, a = p.inPeak * gain / edge, q = Math.min(p.inPeak, 1.6) * K, o = n1(Math.min(p.outPeak, 1.6) * K);
        up.push([x, 95 - q]); down.push([x, 95 + q]); bars += `M${x} ${95 - o}V${95 + o}`;
        if (a > 1.0001) { const h = Math.min(30, 3 + (a - 1) * K); cut += `M${x} ${n1(92 - K)}v${n1(-h)}M${x} ${n1(98 + K)}v${n1(h)}`; if (i > cols.length - 30) most = Math.max(most, dB(a)); }
      });
      if (only) c.path('M0 95H476', { stroke: IN, w: 1 }); else if (bars) c.path(bars, { stroke: OUT, w: 1.1, o: c.live });
      if (cut) c.path(cut, { stroke: LESS, w: 1.6, o: c.live });
      if (up.length > 1) { c.path(poly(up), { stroke: IN, w: 1.2, o: c.live }); c.path(poly(down), { stroke: IN, w: 1.2, o: c.live }); }
      c.text(8, 95 - L - 6, (low > -0.05 ? '0' : signed(low)) + ' dB', 'start');
      if (!c.hist.heard || c.live < 1) return idle(c);
      if (only) return most ? { read: 'You hear only the orange', lamp: 'less' } : { read: 'Nothing cut off: Clips is silent', lamp: '' };
      return most ? { read: `Cuts up to ${most.toFixed(1)} dB`, lamp: 'less' } : { read: 'Nothing is cut off', lamp: 'more' };
    } },
  };

  const html = (slot, name) => root.PlugView.frame(VIEWS[slot].legend, [W, H], `What ${name} does to the sound`).replace('class="mv"', `class="mv" data-slot="${slot}"`);
  /** Draws in the window of a slot; paint(state) with { id, v, sig, spec, rate, hist, keep, on, live }; live: 1 while the song plays, sinking to 0 when it is paused. */
  function windowOf(el) {
    const paint = root.PlugView.windowOf(el, () => VIEWS[el.dataset.slot]);
    return (state) => paint({ id: state.id, name: state.id }, state.v, state);
  }

  root.MasterView = { VIEWS, MEASURE, FREQS, RATE, History, html, windowOf, fft };
})(typeof self !== 'undefined' ? self : globalThis);
