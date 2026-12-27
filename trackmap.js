/*
 * trackmap.js — an overview of the song above the console: one lane per channel strip, showing where each
 * track has sound, the marks, and the play position. Click or drag to jump.
 *
 * The level outline is made without reading whole tracks. An SD card needs about 1 ms per read, however small and
 * in whatever order, so the number of reads is what counts:
 * - long tracks: a short slice at each of POINTS places along the track; first a few of them for every track, then
 *   more in between, so there is a rough shape at once that gets sharper;
 * - short tracks (up to WHOLE bytes) in one go, which is faster than all those slices.
 * Outlines are remembered in this browser. A remembered one is shown at once and checked against the first few
 * slices (a fingerprint of their bytes): swapping two tracks keeps name, size and date the same, but not the sound.
 */
(function (root) {
  'use strict';

  const POINTS = 240, WIN = 1024, SLICE = 2 * WIN, FLOOR_DB = -60, WHOLE = 6e6;
  const STAGES = [15, 5, 1].map((step, i, all) => Array.from({ length: POINTS }, (_, p) => p)   // 16, 48, then all 240 points
    .filter((p) => p % step === step >> 1 && !all.slice(0, i).some((s) => p % s === s >> 1)));
  const STORE = 'tmm.outlines', KEEP = 600; // tracks remembered: about 0.2 MB
  const GREY = '#c9d1d9', FADE = 900; // a track that had to be read comes in light grey and turns to its own colour (ms)
  const calm = () => !!root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** The level (0…1 on a dB scale) of n samples from byte o: the loudest of its windows of WIN samples. */
  function levelOf(b, o, n, B) {
    let top = 0;
    for (let w = 0; w < n; w += WIN) {
      const m = Math.min(WIN, n - w);
      let sum = 0;
      for (let i = 0, k = o + w * B; i < m; i++, k += B) {
        const v = B === 2 ? ((b[k] | (b[k + 1] << 8)) << 16 >> 16) / 32768 : B === 3 ? ((b[k] | (b[k + 1] << 8) | (b[k + 2] << 16)) << 8 >> 8) / 8388608 : 0;
        sum += v * v;
      }
      top = Math.max(top, sum / m);
    }
    const db = top > 0 ? 10 * Math.log10(top) : FLOOR_DB;
    return Math.max(0, Math.min(1, (db - FLOOR_DB) / -FLOOR_DB));
  }

  // remembered outlines: { key: [fingerprint, levels as text (one character per point)] }, the last used at the end
  let saved = null;
  const memory = () => {
    if (!saved) { try { saved = new Map(JSON.parse(localStorage.getItem(STORE) || '[]')); } catch (e) { saved = new Map(); } }
    return saved;
  };
  const pack = (raw) => Array.from(raw, (v) => String.fromCharCode(40 + Math.round(v * 80))).join('').replace(/\\/g, ']');
  const unpack = (str) => Float32Array.from(str, (c) => (c.charCodeAt(0) - 40) / 80);
  function remember(key, print, raw) {
    const m = memory();
    m.delete(key); m.set(key, [print, pack(raw)]);
    while (m.size > KEEP) m.delete(m.keys().next().value);
  }
  function store() { try { localStorage.setItem(STORE, JSON.stringify([...memory()])); } catch (e) { /* storage off or full: only for this session */ } }

  /** One track's outline while it is being read. raw: the level per point, -1 = not read yet. */
  class Outline {
    constructor(t) {
      this.t = t; this.B = t.bitsPerSample / 8;
      this.key = `${t.file.name}|${t.file.size}|${t.file.lastModified}`;
      this.raw = new Float32Array(POINTS).fill(-1); this.print = 0x811c9dc5; this.done = false;
      const m = memory().get(this.key);
      this.shown = m && m[1].length === POINTS ? this.shape(unpack(m[1])) : null;
    }
    start(p) { return Math.max(0, Math.min(this.t.frames - SLICE, Math.floor(((p + 0.5) / POINTS) * this.t.frames - SLICE / 2))); }

    /** Read one stage of the points, 16 reads at a time; false when another song was opened meanwhile. */
    async read(stage, cancelled) {
      const { t, B } = this, todo = STAGES[stage], first = [];
      for (let i = 0; i < todo.length; i += 16) {
        if (cancelled()) return false;
        await Promise.all(todo.slice(i, i + 16).map(async (p, j) => {
          const from = t.dataOffset + this.start(p) * B;
          const b = new Uint8Array(await t.file.slice(from, from + Math.min(SLICE, t.frames) * B).arrayBuffer());
          this.raw[p] = levelOf(b, 0, Math.floor(b.length / B), B);
          if (stage === 0) first[i + j] = b;
        }));
      }
      if (stage === 0) {
        let sound = false;
        for (const b of first) for (let i = 0; i < b.length; i++) { this.print = Math.imul(this.print ^ b[i], 0x01000193); if (b[i]) sound = true; }
        if (!sound) this.print = 0;                     // only silence in these slices: that says nothing, so read on
        const m = memory().get(this.key);
        if (this.shown && sound && m && m[0] === this.print) { this.done = true; remember(this.key, this.print, unpack(m[1])); return true; } // still the same sound
      }
      if (stage === STAGES.length - 1) this.finish(); else this.shown = this.shape(this.raw);
      return true;
    }

    /** Read a short track in one go. */
    async readWhole() {
      const { t, B } = this, b = new Uint8Array(await t.file.slice(t.dataOffset, t.dataOffset + t.frames * B).arrayBuffer());
      const n = Math.min(SLICE, Math.floor(b.length / B));
      for (let p = 0; p < POINTS; p++) this.raw[p] = levelOf(b, this.start(p) * B, n, B);
      this.finish();
    }
    get short() { return this.t.frames * this.B <= WHOLE; }
    finish() { this.done = true; this.shown = this.shape(this.raw); remember(this.key, this.print, this.raw); }

    /** The outline to draw: points not read yet lie on a line between their neighbours, then it is smoothed a little. */
    shape(raw) {
      const v = Float32Array.from(raw);
      for (let p = 0, last = -1; p <= POINTS; p++) {
        if (p < POINTS && v[p] < 0) continue;
        const a = last < 0 ? v[p] : v[last], b = p === POINTS ? a : v[p];
        for (let q = last + 1; q < p; q++) v[q] = a + (b - a) * (last < 0 ? 1 : (q - last) / (p - last));
        last = p;
      }
      return v.map((x, i) => ((v[i - 1] ?? x) + 2 * x + (v[i + 1] ?? x)) / 4);
    }
  }

  class TrackMap {
    /** el: the container; player: the Player; strips: Player.STRIPS. */
    constructor(el, player, strips) {
      this.el = el; this.player = player; this.strips = strips;
      this.el.innerHTML = '<canvas></canvas><div class="tm-head" aria-hidden="true"></div><div class="tm-wait" aria-hidden="true" hidden></div><div class="tm-hover" aria-hidden="true"></div><div class="tm-note" hidden></div>';
      this.canvas = el.querySelector('canvas');
      this.head = el.querySelector('.tm-head');
      this.hover = el.querySelector('.tm-hover');
      this.note = el.querySelector('.tm-note');
      this.wait = el.querySelector('.tm-wait');       // a light that passes over the lanes while there is nothing to see yet
      this.levels = null; this.song = null; this.marks = []; this.token = 0; this.trim = null;
      this.labelW = 40;
      new ResizeObserver(() => this.draw()).observe(el);
      const timeAt = (e) => {
        const r = this.canvas.getBoundingClientRect();
        const x = Math.max(0, Math.min(1, (e.clientX - r.left - this.labelW) / (r.width - this.labelW - 6)));
        return x * this.player.duration;
      };
      let dragging = false, handle = null;
      // in trim mode the two edges of the kept part can be dragged; anywhere else still moves the play position
      const nearHandle = (e) => {
        if (!this.trim || !this.player.duration) return null;
        const r = this.canvas.getBoundingClientRect(), px = e.clientX - r.left;
        const d = (sec) => Math.abs(px - this.xAt(sec));
        const ds = d(this.trim.start), de = d(this.trim.end);
        if (Math.min(ds, de) > 8) return null;
        return ds <= de ? 'start' : 'end';
      };
      el.addEventListener('pointerdown', (e) => {
        if (!this.player.duration) return;
        dragging = true; el.setPointerCapture(e.pointerId);
        handle = nearHandle(e);
        if (handle) { this.ontrim && this.ontrim(handle, timeAt(e)); return; }
        this.player.seek(timeAt(e)); this.onseek && this.onseek();
      });
      el.addEventListener('pointermove', (e) => {
        if (!this.player.duration) return;
        const t = timeAt(e);
        el.classList.toggle('on-handle', !!(handle || (!dragging && nearHandle(e))));
        if (dragging && handle) this.ontrim && this.ontrim(handle, t);
        else if (dragging) { this.player.seek(t); this.onseek && this.onseek(); }
        const r = this.canvas.getBoundingClientRect();
        this.hover.style.left = `${Math.max(this.labelW, Math.min(r.width - 6, e.clientX - r.left))}px`;
        this.hover.textContent = this.fmt(t);
        this.hover.hidden = false;
      });
      el.addEventListener('pointerup', () => { dragging = false; handle = null; });
      el.addEventListener('pointerleave', () => { this.hover.hidden = true; });
    }

    fmt(sec) { const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return `${m}:${String(s).padStart(2, '0')}`; }

    /** Show a song (after player.load). marks: in seconds. */
    async show(song, marks) {
      const token = ++this.token;
      this.song = song; this.marks = marks || []; this.levels = null;
      this.note.textContent = 'Reading the tracks…'; this.note.hidden = false;
      this.draw();
      const outlines = (this.player.tracks || []).map((t) => (t ? new Outline(t) : null)), all = outlines.filter(Boolean);
      const cancelled = () => token !== this.token;     // another song was opened meanwhile
      this.born = [];                                   // per track: when its first shape came in (none: it was there at once)
      const show = () => {
        outlines.forEach((o, i) => { if (this.levels && o && o.shown && !this.levels[i] && !calm()) this.born[i] = performance.now(); });
        this.levels = outlines.map((o) => o && o.shown);
        this.wait.hidden = !all.some((o) => !o.shown);
        this.draw();
      };
      show();
      const safely = async (o, f) => { try { return await f(); } catch (e) { o.done = true; return true; } }; // a file that can't be read: an empty lane
      for (let stage = 0; stage < STAGES.length; stage++) {
        for (const o of all) {
          if (cancelled()) return;
          if (o.done) continue;
          if (await safely(o, () => (stage > 0 && o.short ? o.readWhole() : o.read(stage, cancelled))) === false || cancelled()) return;
          show();
        }
      }
      this.wait.hidden = this.note.hidden = true;
      store();
    }

    /** How far a strip's colour has come: 0 = light grey, 1 = its own colour. */
    colourOf(s) {
      const born = Math.max(...s.tracks.map((t) => (this.born && this.born[t]) || -Infinity));
      return Math.min(1, (performance.now() - born) / FADE);
    }

    setMarks(marks) { this.marks = marks || []; this.draw(); }

    /** Trim mode: { start, end } in seconds (the part that stays), or null. */
    setTrim(range) { this.trim = range; this.el.classList.toggle('trimming', !!range); this.draw(); }

    /** x position (in CSS pixels) of a time in seconds. */
    xAt(sec) {
      const w = this.el.clientWidth, dur = this.player.duration || 1;
      return this.labelW + (Math.max(0, Math.min(dur, sec)) / dur) * (w - 6 - this.labelW);
    }

    /** Redraw (after resize, mute/solo or mode changes). */
    draw() {
      const c = this.canvas, dpr = window.devicePixelRatio || 1;
      const w = this.el.clientWidth, h = this.el.clientHeight;
      if (!w || !h) return;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      c.style.width = `${w}px`; c.style.height = `${h}px`;
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const css = getComputedStyle(this.el);
      const col = (n, d) => (css.getPropertyValue(n) || d).trim();
      const green = col('--ok', '#3fb950'), blue = col('--accent', '#4ea1ff'), muted = col('--muted', '#8b949e'), line = col('--line', '#2a2f36');
      const top = 14, bottom = h - 4, x0 = this.labelW, x1 = w - 6, lanes = this.strips.length;
      const laneH = (bottom - top) / lanes;
      const P = this.player, mainMode = P.mode === 'main';
      const audible = (s) => (P._audible ? P._audible(s.id) : true);
      // time grid every 30 s (or 60 s for long songs)
      const dur = P.duration || 0;
      g.font = '10px system-ui, sans-serif'; g.textBaseline = 'top';
      if (dur > 0) {
        const step = dur > 600 ? 60 : dur > 120 ? 30 : 10;
        for (let t = step; t < dur; t += step) {
          const x = x0 + (t / dur) * (x1 - x0);
          g.fillStyle = line; g.fillRect(Math.round(x), top, 1, bottom - top);
          g.fillStyle = muted; g.fillText(this.fmt(t), x + 3, 1);
        }
      }
      // marks
      g.fillStyle = col('--warn', '#d29922');
      for (const m of this.marks) {
        if (!dur || m > dur) continue;
        const x = x0 + (m / dur) * (x1 - x0);
        g.globalAlpha = 0.35; g.fillRect(Math.round(x), top, 1, bottom - top); g.globalAlpha = 1;
        g.beginPath(); g.moveTo(x - 4, 2); g.lineTo(x + 4, 2); g.lineTo(x, 9); g.closePath(); g.fill();
      }
      // lanes
      let fading = false;
      this.strips.forEach((s, i) => {
        const y = top + i * laneH, mid = y + laneH / 2;
        const lit = mainMode ? s.mixRec : (!s.mixRec || audible(s)) && audible(s);
        const colr = s.mixRec ? blue : green;
        g.font = `${Math.max(9, Math.min(11, laneH - 2))}px system-ui, sans-serif`;
        g.fillStyle = lit ? (s.mixRec ? blue : css.getPropertyValue('--text').trim() || '#e6e6e6') : muted;
        g.globalAlpha = lit ? 0.9 : 0.5;
        g.textBaseline = 'middle';
        g.fillText(s.id, 4, mid);
        g.globalAlpha = 1;
        g.fillStyle = line; g.fillRect(x0, Math.round(y + laneH) - 0.5, x1 - x0, 1);
        if (!this.levels) return;
        const lv = s.tracks.map((t) => this.levels[t]).filter(Boolean);
        if (!lv.length) {                               // nothing read yet: a quiet bar where the track will be
          const len = Math.max(0, ...s.tracks.map((t) => (P.tracks[t] ? P.tracks[t].frames / P.sampleRate : 0)));
          if (!len || !dur || this.wait.hidden) return;
          g.fillStyle = GREY; g.globalAlpha = 0.22;
          g.fillRect(x0, mid - 1.5, (len / dur) * (x1 - x0), 3);
          g.globalAlpha = 1;
          return;
        }
        const amp = laneH / 2 - 1.5;
        const own = this.colourOf(s);
        g.fillStyle = colr; g.globalAlpha = lit ? 0.85 : 0.22;
        if (own < 1) { g.fillStyle = `color-mix(in srgb, ${colr} ${Math.round(own * own * 100)}%, ${GREY})`; fading = true; }
        g.beginPath();
        const n = POINTS;
        const frames = s.tracks.map((t) => (P.tracks[t] ? P.tracks[t].frames : 0)).reduce((a, b) => Math.max(a, b), 0);
        const span = dur ? frames / P.sampleRate / dur : 1; // a track shorter than the song ends early
        const xs = (p) => x0 + ((p + 0.5) / n) * span * (x1 - x0);
        const v = (p) => Math.max(...lv.map((a) => a[p]));
        g.moveTo(xs(0), mid);
        for (let p = 0; p < n; p++) g.lineTo(xs(p), mid - v(p) * amp);
        for (let p = n - 1; p >= 0; p--) g.lineTo(xs(p), mid + v(p) * amp);
        g.closePath(); g.fill();
        g.globalAlpha = 1;
      });
      g.textBaseline = 'top';
      // trim: dim what will be cut, mark the two edges with a handle
      if (this.trim && dur) {
        const a = this.xAt(this.trim.start), b = this.xAt(this.trim.end), red = col('--bad', '#e5534b');
        g.fillStyle = 'rgba(0, 0, 0, .55)';
        g.fillRect(x0, top, a - x0, bottom - top); g.fillRect(b, top, x1 - b, bottom - top);
        g.fillStyle = red; g.globalAlpha = 0.18;
        g.fillRect(x0, top, a - x0, bottom - top); g.fillRect(b, top, x1 - b, bottom - top);
        g.globalAlpha = 1;
        for (const [x, dir] of [[a, 1], [b, -1]]) {
          g.fillRect(Math.round(x) - 1, top, 2, bottom - top);
          g.beginPath(); g.moveTo(x, top); g.lineTo(x + dir * 9, top); g.lineTo(x, top + 12); g.closePath(); g.fill();
          g.beginPath(); g.moveTo(x, bottom); g.lineTo(x + dir * 9, bottom); g.lineTo(x, bottom - 12); g.closePath(); g.fill();
        }
      }
      this.tick(true);
      if (fading && !this.fadeId) this.fadeId = requestAnimationFrame(() => { this.fadeId = 0; this.draw(); });
    }

    /** Move the play-position line (called from the app's animation loop). */
    tick(force) {
      const P = this.player, dur = P.duration;
      if (!dur || !this.song) { this.head.hidden = true; return; }
      const w = this.el.clientWidth, x = this.labelW + (Math.min(P.position, dur) / dur) * (w - 6 - this.labelW);
      if (!force && Math.abs(x - (this._x || 0)) < 0.5) return;
      this._x = x;
      this.head.hidden = false;
      this.head.style.transform = `translateX(${x}px)`;
    }
  }

  root.TrackMap = TrackMap;
})(typeof self !== 'undefined' ? self : this);
