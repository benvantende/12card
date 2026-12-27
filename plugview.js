/*
 * plugview.js — the pictures in the FX 1 plugin window: each plugin draws what its settings do to the sound.
 *
 * VIEWS holds, per plugin: the layout ('wide': picture above the knobs, 'tall': picture beside them), which
 * control is the big knob, and draw(). In every picture the incoming sound is off-white (DRY) and the outgoing
 * sound has the colour of the plugin's kind (INK, from style.css).
 *
 * draw(c) adds shapes with c.path() and words with c.text(). It gets:
 *   c.v    the controls in their own units (Hz, ms, 0…1), by parameter name
 *   c.t    seconds of playing time (stands still when nothing sounds)
 *   c.env  the level going into FX 1 now, 0…1
 *   c.sig  the real signal: { hist: [[in, out], …] levels of the last seconds, inSpec, outSpec, rate }
 *
 * The pictures are simplified: they show what a control does, they don't measure the plugin.
 */
(function (root) {
  'use strict';

  const INK = 'var(--pv-ink)', DRY = 'var(--pv-dry)', LINE = 'var(--pv-line)', PANEL = 'var(--panel)', HOT = 'var(--pv-hot)', WHITE = '#fff';
  const TAU = 2 * Math.PI;
  const n1 = (x) => Math.round(x * 10) / 10;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const pt = (x, y) => n1(x) + ' ' + n1(y);
  const dot = (x, y) => 'M' + pt(x, y) + 'h0';   // a round dot, as wide as its line
  /** A line through f(i) = [x, y], i = 0…n. */
  const line = (n, f) => { let d = ''; for (let i = 0; i <= n; i++) d += (i ? 'L' : 'M') + pt(...f(i)); return d; };
  const oval = (x, y, a, b) => `M${pt(x - a, y)}a${pt(a, b)} 0 1 0 ${n1(2 * a)} 0a${pt(a, b)} 0 1 0 ${n1(-2 * a)} 0Z`;
  const wrap = (x, m) => ((x % m) + m) % m;

  const VIEWS = {
    // ---------- modulation ----------
    StonePhaser: { layout: 'wide', hero: 'LFO frequency', draw(c) {
      // the notches of a four-stage phaser, over the real spectrum going in (bars) and coming out (filled)
      const lfo = c.v['LFO frequency'], cut = c.v['Feedback bass cut'], wet = c.v['Dry/wet mix'] / 100;
      const X = (f) => 400 * Math.log(f / 20) / Math.log(1000), F = (x) => 20 * Math.pow(1000, x / 400);
      const mid = 180 * Math.pow(2, 0.6 + 3.2 * (0.5 + 0.5 * Math.sin(TAU * c.phase('lfo', lfo))));
      const fb = c.v['Feedback depth'] / 100 * (c.v.Color ? 0.86 : 0.5);
      const gain = (f) => {
        const a = -8 * Math.atan(f / mid), q = f / cut, k = fb * q / Math.sqrt(1 + q * q);
        const re = Math.cos(a), im = Math.sin(a), u = 1 - k * re, w = -k * im, n = u * u + w * w;
        const wr = (re * u + im * w) / n, wi = (im * u - re * w) / n;
        return Math.hypot(1 - wet / 2 + wet / 2 * wr, wet / 2 * wi);
      };
      const spec = (data, x) => {
        if (!data) return 0;
        const b = F(x) / c.sig.rate * 2 * data.length, i = Math.min(data.length - 2, Math.floor(b));
        return clamp((data[i] + (data[i + 1] - data[i]) * (b - i) + 95) / 75) * 112;
      };
      let bars = '';
      for (let x = 4; x < 400; x += 8) bars += `M${x} 128V${n1(128 - spec(c.sig.inSpec, x))}`;
      c.path(bars, { stroke: DRY, w: 4, o: 0.25 });
      c.path('M0 128' + line(100, (i) => [i * 4, 128 - spec(c.sig.outSpec, i * 4)]).replace('M', 'L') + 'L400 128Z', { fill: INK, o: 0.35 });
      c.path(line(200, (i) => [i * 2, 76 - 21 * Math.log2(Math.max(0.15, gain(F(i * 2))))]), { stroke: INK, w: 2.2 });
      c.path(`M${n1(X(cut))} 8V128`, { stroke: DRY, w: 1, o: 0.5, dash: '3 4' });
      c.path('M0 128H400', { stroke: LINE, w: 1 });
      for (const k of [0.414, 2.414]) if (X(mid * k) < 398) c.path(`M${n1(X(mid * k))} 128v6`, { stroke: INK, w: 3 });
      c.text(X(100), 145, '100 Hz'); c.text(X(1000), 145, '1 kHz'); c.text(X(10000), 145, '10 kHz');
      if (X(cut) > 330) c.text(X(cut) - 6, 17, 'bass cut', 'end'); else c.text(Math.max(0, X(cut)) + 6, 17, 'bass cut', 'start');
    } },

    ThruZeroFlanger: { layout: 'wide', hero: 'Rate', draw(c) {
      // left: a fixed tape and one that runs ahead and behind (a triangle, as in the plugin); where they cross, the sound cancels
      const depth = c.v.Depth / 100, amp = 8 + 46 * depth, ph = c.phase('rate', c.v.Rate);
      const tri = (p) => 1 - 4 * Math.abs(wrap(p + 0.25, 1) - 0.5);
      const at = (x, off) => tri(ph + off + (x - 170) / 190), now = at(170, 0), near = clamp(1 - Math.abs(now) * 5);
      c.path('M0 66H230', { stroke: DRY, w: 2, o: 0.75 });
      if (c.v['L-ROffset'] > 0.005) c.path(line(115, (i) => [i * 2, 66 - amp * at(i * 2, c.v['L-ROffset'] / 2)]), { stroke: INK, w: 1.6, o: 0.55, dash: '5 4' });
      c.path(line(115, (i) => [i * 2, 66 - amp * at(i * 2, 0)]), { stroke: INK, w: 2.4 });
      c.path('M170 8V124', { stroke: LINE, w: 1 });
      c.path(dot(170, 66), { stroke: INK, w: 20 + 18 * near, o: 0.45 * near });
      c.path(dot(170, 66), { stroke: DRY, w: 9 });
      c.path(dot(170, 66 - amp * now), { stroke: INK, w: 11 });
      c.path('M243 0V150', { stroke: LINE, w: 1 });
      // right: what is left of 0…1 kHz with this difference in time
      const ms = Math.abs(now) * c.v.Delay * depth, comb = line(140, (i) => [258 + i, 124 - 104 * Math.abs(Math.sin(Math.PI * i / 140 * ms))]);
      c.path(comb + 'L398 124L258 124Z', { fill: INK, o: 0.28 });
      c.path(comb, { stroke: INK, w: 2 });
      c.path('M258 124H398', { stroke: LINE, w: 1 });
      c.text(4, 145, 'two tapes', 'start'); c.text(170, 145, near > 0.35 ? 'cancel' : 'now');
      c.text(258, 145, '0', 'start'); c.text(398, 145, '1 kHz', 'end');
    } },

    StereoFreqShifter: { layout: 'wide', hero: 'Shift', draw(c) {
      // eight tones (thin) and where they go (thick): left above the line, right below it
      const X = (f) => 20 + f * 0.4, left = c.v.Shift * c.v.ShiftScalar, right = left + c.v['L-ROffset']; // the offset is at most 1 Hz: a slow beating
      const beat = 0.75 + 0.25 * Math.cos(TAU * c.phase('beat', c.v['L-ROffset']));
      let tones = '', up = '', down = '', move = '';
      for (let n = 1; n <= 8; n++) {
        const f = n * 110, h = (52 - n * 4.2) * (0.7 + 0.3 * c.env), x = n1(X(f)), xl = n1(X(f + left)), xr = n1(X(f + right));
        tones += `M${x} ${n1(66 - h)}V${n1(66 + h)}`; up += `M${xl} ${n1(66 - h)}V64`; down += `M${xr} 68V${n1(66 + h)}`;
        if (Math.abs(left) > 8) move += `M${x} ${n1(66 - h)}H${xl}M${x} ${n1(66 + h)}H${xr}`;
      }
      c.path(tones, { stroke: DRY, w: 2, o: 0.45 });
      c.path(move, { stroke: INK, w: 1, o: 0.6 });
      c.path(up, { stroke: INK, w: 5, o: 0.1 + 0.9 * c.v.Mix });
      c.path(down, { stroke: INK, w: 5, o: (0.1 + 0.8 * c.v.Mix) * beat });
      c.path('M0 66H400', { stroke: LINE, w: 1 });
      const hz = (x) => (x > 0 ? '+' : '') + x.toFixed(1) + ' Hz';
      c.text(4, 14, 'L', 'start'); c.text(4, 124, 'R', 'start'); c.text(396, 14, hz(left), 'end'); c.text(396, 124, hz(right), 'end');
      for (const f of [200, 500, 800]) c.text(X(f), 145, f + ' Hz');
    } },

    // ---------- reverb ----------
    Galactic: { layout: 'tall', hero: 'Replace', draw(c) {
      const big = 0.3 + 0.7 * c.v.Bigness, bright = c.v.Brightness, shift = c.v.Detune * 13;
      const stars = ['', '', '', ''], ghosts = ['', ''];
      for (let i = 0; i < 150; i++) {
        const far = Math.sqrt((i + 0.5) / 150), a = i * 2.39996 + c.t * (0.22 - 0.15 * far) + far * 2.2;
        const x = 106 + 100 * big * far * Math.cos(a), y = 174 + 158 * big * far * Math.sin(a);
        const light = clamp(1 - far * (0.35 + 1.3 * c.v.Replace) * 0.85) * (0.75 + 0.25 * Math.sin(c.t * 2.2 + i * 1.7));
        stars[Math.min(3, Math.floor(light * 4))] += dot(x, y);
        if (i % 3 === 0 && shift > 0.4) { ghosts[0] += dot(x - shift, y - shift * 0.3); ghosts[1] += dot(x + shift, y + shift * 0.3); }
      }
      c.path(ghosts[0], { stroke: '#7fc4ee', w: 2.2, o: 0.45 }); c.path(ghosts[1], { stroke: '#e59ad0', w: 2.2, o: 0.45 });
      stars.forEach((d, b) => c.path(d, { stroke: b > 1 && bright > 0.4 ? '#e6e5ff' : INK, w: 1.6 + b * (0.5 + bright * 0.7), o: 0.22 + b * 0.24 }));
      const p = wrap(c.t * 0.5, 1);
      c.path(oval(106, 174, 100 * big * p, 158 * big * p), { stroke: INK, w: 1.5, o: (1 - p) * 0.8 * c.env });
      c.path(dot(106, 174), { stroke: WHITE, w: 6 + 7 * c.env });
    } },

    Chamber2: { layout: 'tall', hero: 'Regen', draw(c) {
      // a room from above: Delay its size, Regen how often the sound bounces, Thick how many ways it goes
      const w = 70 + 124 * c.v.Delay, h = 100 + 200 * c.v.Delay, x0 = 106 - w / 2, y0 = 172 - h / 2;
      const fold = (u, m) => { u = wrap(u, 2 * m); return u > m ? 2 * m - u : u; };
      const sx = w * 0.28, sy = h * 0.74, bounces = 3 + Math.round(c.v.Regen * 20), rays = 1 + Math.round(c.v.Thick * 4);
      const parts = ['', '', '', ''], p = wrap(c.t * 0.45, 1);
      let heads = '';
      for (let r = 0; r < rays; r++) {
        const dx = Math.cos(-1.05 + r * 0.47), dy = Math.sin(-1.05 + r * 0.47), at = (s) => pt(x0 + fold(sx + dx * s, w), y0 + fold(sy + dy * s, h));
        const next = (pos, d, m) => ((d > 0 ? Math.floor(pos / m + 1e-6) + 1 : Math.ceil(pos / m - 1e-6) - 1) * m - pos) / d;
        let s = 0;
        for (let n = 0; n < bounces; n++) {
          const e = s + Math.min(next(sx + dx * s, dx, w), next(sy + dy * s, dy, h));
          parts[Math.floor(n / bounces * 4)] += 'M' + at(s) + 'L' + at(e);
          s = e;
        }
        heads += 'M' + at(p * s) + 'h0';
      }
      c.path(`M${pt(x0, y0)}h${n1(w)}v${n1(h)}h${n1(-w)}Z`, { stroke: DRY, w: 2.5 });
      parts.forEach((d, b) => c.path(d, { stroke: INK, w: 1.6, o: 0.85 - b * 0.21 }));
      c.path(heads, { stroke: WHITE, w: 6, o: 1 - p * 0.8 });
      c.path(dot(x0 + sx, y0 + sy), { stroke: DRY, w: 10 + 5 * c.env });
      c.text(106, 340, 'the room');
    } },

    GreyHole: { layout: 'tall', draw(c) {
      // rings falling in: Delay sets their distance and speed, Size how wide it is
      const v = c.v, N = 15 - 9 * v.delayTime / 1.45, size = 0.45 + 0.55 * (v.size - 0.5) / 2.5, fall = c.phase('fall', 0.35 / (0.35 + v.delayTime)), sway = c.phase('sway', Math.min(v.modFreq, 1.5));
      for (let i = 0; i + wrap(fall, 1) < N; i++) {
        const p = (i + wrap(fall, 1)) / N, R = 16 + 74 * size * Math.pow(1 - p, 1.25), tall = 1.75 - 0.6 * p;
        const light = Math.pow(0.35 + 0.65 * v.feedback, p * 7) * Math.min(1, p * 6) * (1 - v.damping * p * 0.8);
        const ring = line(40, (j) => { const a = j / 40 * TAU, wob = 1 + v.modDepth * 0.16 * Math.sin(3 * a + TAU * sway + p * 7);
          return [106 + R * wob * Math.cos(a + p * 1.4), 174 + R * tall * wob * Math.sin(a + p * 1.4)]; }) + 'Z';
        c.path(ring, { stroke: INK, w: 1.4 + v.diffusion * 7 * (1 - p * 0.6), o: light * (0.85 - 0.5 * v.diffusion) });
        c.path(ring, { stroke: '#dcdbff', w: 1.1, o: light * 0.8 });
      }
      c.path(oval(106, 174, 15, 17), { fill: '#08090b', stroke: INK, w: 1.2 + 2 * c.env });
    } },

    KBVerb: { layout: 'tall', hero: 'feedback', draw(c) {
      // a ring of eight allpass delays; each keeps glowing as long as Feedback lets it, the bars show the tail
      const fb = c.v.feedback, p = wrap(c.t * 0.55, 1) * 8, at = (i) => { const a = i / 8 * TAU - Math.PI / 2; return [106 + 78 * Math.cos(a), 112 + 78 * Math.sin(a)]; };
      c.path(oval(106, 112, 78, 78), { stroke: LINE, w: 2 });
      for (let i = 0; i < 8; i++) {
        const [x, y] = at(i), box = `M${pt(x - 12, y - 9)}h24v18h-24Z`;
        c.path(box, { fill: PANEL, stroke: INK, w: 1.5 });
        c.path(box, { fill: INK, o: Math.pow(0.12 + 0.86 * fb, wrap(p - i, 8) * 0.7) });
      }
      c.path(dot(...at(p)), { stroke: WHITE, w: 6 + 5 * c.env });
      let tail = '';
      for (let i = 0; i < 24; i++) tail += `M${14 + i * 8} 318v${n1(-2 - 68 * Math.pow(0.05 + 0.93 * fb, i * 0.45))}`;
      c.path(tail, { stroke: INK, w: 4, o: 0.85 }); c.path('M8 320H204', { stroke: LINE, w: 1 });
      c.text(106, 108, 'allpass'); c.text(106, 124, 'ring'); c.text(106, 340, 'tail');
    } },

    // ---------- delay ----------
    TapeDelay2: { layout: 'wide', hero: 'Time', draw(c) {
      // a higher Time runs the tape faster, so the echoes come sooner (as in the plugin: speed = Time^4 * 25 + 1)
      const v = c.v, gap = 34 + 100 / (Math.pow(v.Time, 4) * 25 + 1), run = 28 + wrap(c.t * 0.42, 1) * 430;
      c.path(line(50, (i) => [i * 8, 118 + v.Flutter * 5 * Math.sin(i * 0.36 + c.t * 5)]), { stroke: 'var(--pv-tape)', w: 9 });
      for (let n = 0; n < 9 && 28 + n * gap < 385; n++) {
        const amp = 38 * (n ? Math.pow(0.15 + 0.83 * v.Regen, n) : 1);
        if (amp < 1.5) break;
        const x0 = 28 + n * gap + (n ? v.Flutter * 5 * Math.sin(c.t * 4 + n * 1.9) : 0), pitch = 0.95 / (1 + n * (1.1 - v.Freq) * 0.55);
        const lit = c.moving ? clamp(1 - Math.abs(run - x0) / 40) : 0, col = n ? INK : DRY;
        c.path(line(44, (i) => { const j = i - 22; return [x0 + j, 60 - amp * Math.exp(-j * j / 110) * (Math.cos(j * pitch) + v.Reso * 0.35 * Math.sin(j * 0.55))]; }), { stroke: col, w: 2.2, o: Math.max(0.4, 0.95 - n * 0.1) });
        c.path(dot(x0, 118), { stroke: col, w: 7 + lit * 8, o: 0.55 + 0.45 * lit });
      }
      c.text(28, 145, 'record'); c.text(28 + gap, 145, 'play'); c.text(396, 145, 'time →', 'end');
    } },

    SmoothDelay: { layout: 'wide', hero: 'Delay', names: { Interpolation: 'Glide' }, draw(c) {
      const v = c.v, X = (ms) => 8 + ms * 0.192, step = Math.max(18, v.Delay), run = wrap(c.t * 0.5, 1) * 2100;
      let grid = '';
      for (let m = 250; m <= 2000; m += 250) grid += `M${X(m)} 10V124`;
      c.path(grid, { stroke: LINE, w: 1 });
      c.path('M8 124V16', { stroke: DRY, w: 5, o: 0.7 + 0.3 * c.env });
      let last = -99;
      for (let n = 1; n * step <= 2000; n++) {
        const h = Math.min(108, Math.pow(v.Feedback / 100, n - 1) * (78 + 60 * v['Super Wet']));
        if (h < 2) break;
        const x = X(n * step), wide = v.Interpolation * 0.192, lit = c.moving ? clamp(1 - Math.abs(run - n * step) / 160) : 0;
        c.path(`M${pt(x - wide, 124)}L${pt(x, 124 - h)}L${pt(x + wide, 124)}Z`, { fill: INK, o: 0.28 });
        c.path(`M${pt(x, 124)}V${n1(124 - h)}`, { stroke: INK, w: 3.5 + lit * 2.5, o: 0.75 + 0.25 * lit });
        if (n < 4 && x - last > 54 && x < 345) { c.text(x + 6, Math.max(20, 128 - h), Math.round(n * v.Delay) + ' ms', 'start', INK); last = x; }
      }
      c.path('M8 124H392', { stroke: LINE, w: 1 });
      c.text(4, 145, 'in', 'start'); for (const m of [500, 1000, 1500]) c.text(X(m), 145, m + ' ms');
    } },

    // ---------- tape, dynamics, distortion ----------
    ToTape6: { layout: 'wide', hero: 'Input', draw(c) {
      const v = c.v, wob = v.Flutter * 0.12 * Math.sin(c.t * 5.5);
      c.path('M60 90' + line(35, (i) => [60 + i * 8, 97 + v.Flutter * 3 * Math.sin(i * 0.4 + c.t * 7)]).replace('M', 'L'), { stroke: 'var(--pv-tape)', w: 3 });
      for (const [x, R, speed] of [[60, 42, 1.6], [340, 34, 2]]) {
        let spokes = '';
        for (let i = 0; i < 3; i++) { const a = c.t * speed + wob * 3 + i * TAU / 3; spokes += `M${pt(x + 15 * Math.cos(a), 48 + 15 * Math.sin(a))}L${pt(x + R * Math.cos(a), 48 + R * Math.sin(a))}`; }
        c.path(oval(x, 48, R, R), { fill: 'var(--pv-tape)', stroke: INK, w: 1.5 });
        c.path(spokes, { stroke: PANEL, w: 5 });
        c.path(oval(x, 48, 13, 13), { fill: PANEL, stroke: INK, w: 2 });
      }
      // the VU meter: the level on the tape, so the signal plus Input
      const at = (deg, R) => [200 + R * Math.cos(deg * Math.PI / 180), 80 + R * Math.sin(deg * Math.PI / 180)];
      const vu = c.env > 0.01 ? clamp(c.env * 0.85 + v.Input / 48) : 0, arc = (a, b) => line(12, (i) => at(a + (b - a) * i / 12, 58));
      c.path('M134 8h132v76h-132Z', { fill: 'var(--panel-2)', stroke: LINE, w: 1 });
      c.path(arc(-140, -72), { stroke: DRY, w: 2.5 }); c.path(arc(-72, -40), { stroke: HOT, w: 4 });
      c.path(`M200 80L${pt(...at(-140 + 100 * vu, 52))}`, { stroke: WHITE, w: 2 }); c.path(dot(200, 80), { stroke: DRY, w: 7 });
      // what it does to the tone: the bump in the bass, the softer treble
      const tone = line(80, (i) => [i * 5, 122 - 18 * v['Head B'] * Math.exp(-Math.pow((i / 80 - 0.17) / 0.07, 2)) + 12 * v.Soften * Math.pow(Math.max(0, (i / 80 - 0.55) / 0.45), 2)]);
      c.path('M0 122H400', { stroke: DRY, w: 1, o: 0.45, dash: '3 4' });
      c.path(tone + 'L400 150L0 150Z', { fill: INK, o: 0.18 }); c.path(tone, { stroke: INK, w: 2.2 });
      c.text(142, 78, 'VU', 'start'); c.text(4, 146, 'low', 'start'); c.text(396, 146, 'high', 'end');
    } },

    Pressure5: { layout: 'wide', hero: 'Pressre', draw(c) {
      // left: louder than the bend is pushed down; right: the real level going in (behind) and coming out (in front)
      const v = c.v, bend = 1 - 0.78 * v.Pressre, ratio = 0.12 + 0.25 * (1 - v.Pressre), knee = 0.02 + 0.14 * v.PawClaw;
      const curve = (x) => { const o = x - bend; return x - (o < -knee ? 0 : o > knee ? o : (o + knee) * (o + knee) / (4 * knee)) * (1 - ratio); };
      const X = (x) => 6 + 118 * x, Y = (y) => 124 - 110 * y;
      c.path('M6 14V124H124', { stroke: LINE, w: 1 }); c.path('M6 124L124 14', { stroke: DRY, w: 1.2, o: 0.5, dash: '3 4' });
      c.path(`M${n1(X(bend))} 14V124`, { stroke: DRY, w: 1, o: 0.35 });
      c.path(line(50, (i) => [X(i / 50), Y(curve(i / 50))]), { stroke: INK, w: 2.6 });
      c.path(dot(X(c.env), Y(curve(c.env))), { stroke: WHITE, w: 9 });
      c.path('M140 0V150', { stroke: LINE, w: 1 });
      const H = c.sig.hist, band = (k) => { const x = (i) => 156 + 240 * i / (H.length - 1), h = (i) => 1 + 54 * H[i][k];
        return line(H.length - 1, (i) => [x(i), 68 - h(i)]) + line(H.length - 1, (i) => [x(H.length - 1 - i), 68 + h(H.length - 1 - i)]).replace('M', 'L') + 'Z'; };
      c.path(band(0), { fill: DRY, o: 0.35 }); c.path(band(1), { fill: INK, o: 0.7 });
      c.text(65, 145, 'in → out'); c.text(156, 145, 'last seconds', 'start'); c.text(396, 145, 'now', 'end');
    } },

    Temper: { layout: 'wide', hero: 'Drive', draw(c) {
      const v = c.v, push = Math.pow(10, (v.Drive + 4) / 14), open = Math.log(v.Cutoff / 100) / Math.log(200), lev = clamp(Math.pow(10, v.Level / 60), 0.3, 1.2);
      const angle = (i) => i * 0.0942 - c.t * 1.3, clean = (a) => Math.sin(a) * 0.72 + 0.16 * Math.sin(3 * a + 0.6);
      const bent = (a) => {
        const z = clean(a) * push, s = (1 - v.Saturation) * clamp(z, -1, 1) + v.Saturation * Math.tanh(z * 1.4);
        const grit = (0.05 + 0.055 * v.Curve) * open * Math.sin(a * 19 + 5 * s * v.Curve) * (1 - 0.55 * Math.abs(s)) * (1 + (v.Feedback + 60) / 36);
        return s + grit + 0.02 * (v.Resonance - 1) * Math.sin(a * (5 + 9 * open));
      };
      const out = line(200, (i) => [i * 2, clamp(66 - 44 * lev * bent(angle(i)), 5, 127)]);
      c.path('M0 66H400', { stroke: LINE, w: 1 });
      c.path(`M0 ${n1(66 - 44 * lev)}H400M0 ${n1(66 + 44 * lev)}H400`, { stroke: INK, w: 1, o: 0.45, dash: '3 4' });
      c.path(out + 'L400 66L0 66Z', { fill: INK, o: 0.12 + 0.15 * c.env });
      c.path(line(200, (i) => [i * 2, 66 - 54 * clean(angle(i))]), { stroke: DRY, w: 2, o: 0.65 });
      c.path(out, { stroke: INK, w: 2.2 });
      c.text(4, 145, 'clean in', 'start'); c.text(396, 145, 'bent out', 'end');
    } },
  };

  const FALLBACK = { layout: 'wide', draw(c) { c.text(200, 78, c.name); } };
  const view = (id) => VIEWS[id] || FALLBACK;
  const size = (id) => (view(id).layout === 'tall' ? [212, 348] : [400, 150]);

  const NS = 'http://www.w3.org/2000/svg';
  /** Draws into an <svg>, using its elements again each time (it runs many times a second). */
  function painter(svg) {
    const paths = [], words = [], phases = {};
    return function paint(plugin, v, s) {
      let np = 0, nw = 0;
      const next = (pool, i, tag) => { if (!pool[i]) { pool[i] = document.createElementNS(NS, tag); if (tag === 'path') svg.insertBefore(pool[i], words[0] || null); else svg.append(pool[i]); } pool[i].style.display = ''; return pool[i]; };
      view(plugin.id).draw({
        v, t: s.t, env: s.env, moving: s.moving, sig: s, name: plugin.name,
        /** Turns so far at this many per second; changing the speed doesn't make it jump. */
        phase(key, hz) { const p = phases[key] || (phases[key] = { t: s.t, n: 0.1 }); p.n += (s.t - p.t) * hz; p.t = s.t; return p.n; },
        path(d, o) {
          const el = next(paths, np++, 'path');
          el.setAttribute('d', d);
          Object.assign(el.style, { fill: o.fill || 'none', stroke: o.stroke || 'none', strokeWidth: o.w || 0, opacity: o.o === undefined ? 1 : n1(o.o * 100) / 100,
            strokeDasharray: o.dash || 'none', strokeLinecap: d.endsWith('h0') ? 'round' : 'butt', strokeLinejoin: 'round' });
        },
        text(x, y, str, anchor, col) {
          const el = next(words, nw++, 'text');
          el.setAttribute('x', n1(x)); el.setAttribute('y', n1(y));
          el.style.textAnchor = anchor || 'middle'; el.style.fill = col || '';
          if (el.textContent !== str) el.textContent = str;
        },
      });
      for (let i = np; i < paths.length; i++) paths[i].style.display = 'none';
      for (let i = nw; i < words.length; i++) words[i].style.display = 'none';
    };
  }

  root.PlugView = { view, size, painter, VIEWS };
})(self);
