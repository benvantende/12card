/*
 * plugview.js — the pictures in the FX 1 plugin window: each plugin draws what its settings do to the sound.
 *
 * VIEWS holds, per plugin: the layout ('wide': picture above the knobs, 'tall': picture beside them), which
 * control is the big knob, and draw(). The pictures are backlit windows with fine lines, like those in the mastering cards
 * (masterview.js): black = the sound going in, white = coming out, green = added, orange = taken off.
 *
 * draw(c) adds shapes with c.path() and words with c.text(). It gets:
 *   c.v    the controls in their own units (Hz, ms, 0…1), by parameter name
 *   c.t    seconds of playing time (stands still when nothing sounds)
 *   c.env  the level going into FX 1 now, 0…1
 *   c.keep, c.now  a place to remember things between two drawings, and the clock in seconds
 * It returns { read, lamp }: the words under the picture and the light before them ('more' green, 'less' orange, '' off);
 * busy: true asks for another drawing although nothing sounds (a needle that is still falling).
 *   c.sig  the real signal: { avg: the average level going in, hist: [[in, out], …] levels of the last seconds, inSpec, outSpec, rate }
 *
 * The pictures are simplified: they show what a control does, they don't measure the plugin.
 */
(function (root) {
  'use strict';

  const IN = '#0b0e0c', OUT = '#f7f9f4', MORE = '#8df0a0', LESS = '#ffab57';
  const TAU = 2 * Math.PI;
  const n1 = (x) => Math.round(x * 10) / 10;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const pt = (x, y) => n1(x) + ' ' + n1(y);
  const dot = (x, y) => 'M' + pt(x, y) + 'h0';   // a round dot, as wide as its line
  /** A line through f(i) = [x, y], i = 0…n. */
  const line = (n, f) => { let d = ''; for (let i = 0; i <= n; i++) d += (i ? 'L' : 'M') + pt(...f(i)); return d; };
  const oval = (x, y, a, b) => `M${pt(x - a, y)}a${pt(a, b)} 0 1 0 ${n1(2 * a)} 0a${pt(a, b)} 0 1 0 ${n1(-2 * a)} 0Z`;
  const wrap = (x, m) => ((x % m) + m) % m;

  /** Fine lines from y0 to a curve, one every 4 px: green where it is above, orange where it is below (or the other way round). */
  function between(c, n, x, from, to, up = MORE, down = LESS) {
    let a = '', b = '';
    for (let i = 0; i <= n; i++) { const p = from(i), q = to(i); if (Math.abs(q - p) > 1.2) { const l = `M${n1(x(i))} ${n1(p)}V${n1(q)}`; if (q < p) a += l; else b += l; } }
    if (a) c.path(a, { stroke: up, w: 1.1 });
    if (b) c.path(b, { stroke: down, w: 1.1 });
  }

  // ---------- the tape machine: a reel and a VU meter ----------
  const STEEL = '#c3c9c4', DARK = '#23282a', PACK = '#30241e';
  /** A piece of a ring, from angle a to b. */
  const sector = (x, y, r1, r2, a, b) => {
    const k = 10, at = (r, i) => pt(x + r * Math.cos(a + (b - a) * i / k), y + r * Math.sin(a + (b - a) * i / k));
    let d = ''; for (let i = 0; i <= k; i++) d += (i ? 'L' : 'M') + at(r2, i); for (let i = k; i >= 0; i--) d += 'L' + at(r1, i); return d + 'Z';
  };
  /** A metal tape reel: three windows show how much tape is wound on it (full: 0…1). */
  function reel(c, x, y, R, turn, full) {
    const r1 = R * 0.34, r2 = R * 0.9, pack = r1 + (r2 - r1) * full; let holes = '', tape = '', shine = '', holds = '';
    c.path(oval(x, y, R, R), { fill: STEEL, stroke: IN, w: 1.2 });
    c.path(sector(x, y, R * 0.36, R - 1.5, -2.5, -1.9) + sector(x, y, R * 0.36, R - 1.5, 0.64, 1.24), { fill: OUT, o: 0.55 }); // light on the metal stands still
    for (let i = 0; i < 3; i++) {
      const a = turn + i * TAU / 3;
      holes += sector(x, y, r1, r2, a - 0.8, a + 0.8); tape += sector(x, y, r1, pack, a - 0.8, a + 0.8);
      holds += 'M' + pt(x + R * 0.1 * Math.cos(a), y + R * 0.1 * Math.sin(a)) + 'L' + pt(x + R * 0.2 * Math.cos(a), y + R * 0.2 * Math.sin(a));
    }
    c.path(holes, { fill: '#59645e' }); c.path(tape, { fill: PACK });
    for (const r of [0.45, 0.7]) shine += sector(x, y, r1 + (pack - r1) * r, r1 + (pack - r1) * r + 0.5, 0, TAU);
    c.path(shine, { fill: '#7a6152', o: 0.35 });
    c.path(holes, { stroke: IN, w: 0.9 });
    c.path(oval(x, y, R * 0.26, R * 0.26), { fill: DARK, stroke: IN, w: 1 });
    c.path(holds, { stroke: STEEL, w: 2.2 });
    c.path(dot(x, y), { stroke: OUT, w: 3.5 });
  }
  /**
   * A VU meter as on a tape machine. The needle stands where the average level is (the scale is even in volts, so it crowds
   * at the left) and takes 0.3 s to get there, with a tiny overshoot. 0 VU is a steady tone of −18 dBFS.
   */
  const vuAt = (vu) => 0.708 * Math.pow(10, vu / 20);          // −∞ … +3 VU → 0 … 1 of the scale
  function vuMeter(c, x, y, w, h, avg) {
    const k = c.keep, now = c.now, to = Math.min(1.06, vuAt(avg > 0 ? 20 * Math.log10(avg) + 18 : -99));
    let left = Math.min(0.2, k.vuT ? now - k.vuT : 0.2); k.vuT = now; k.pos = k.pos || 0; k.vel = k.vel || 0;
    for (; left > 0; left -= 0.004) { k.vel += (182 * (to - k.pos) - 21.9 * k.vel) * 0.004; k.pos += k.vel * 0.004; if (k.pos < 0) { k.pos = 0; k.vel = 0; } }
    const px = x + w / 2, py = y + h + 14, R = h * 0.84, ang = (p) => (-134 + 88 * p) * Math.PI / 180, at = (p, r) => pt(px + r * Math.cos(ang(p)), py + r * Math.sin(ang(p)));
    const arc = (a, b, r) => line(16, (i) => [px + r * Math.cos(ang(a + (b - a) * i / 16)), py + r * Math.sin(ang(a + (b - a) * i / 16))]), zero = vuAt(0);
    c.path(`M${x} ${y}h${w}v${h}h${-w}Z`, { fill: '#efe6c8', stroke: IN, w: 3 });
    c.path(oval(px, y + h * 0.6, w * 0.4, h * 0.36), { fill: '#fff9e2', o: 0.5 });   // the lamp behind the scale
    c.path(arc(0, zero, R), { stroke: IN, w: 1.2 }); c.path(arc(zero, 1, R + 1.2), { stroke: '#cf3f28', w: 3.4 });
    let black = '', red = '';
    for (const v of [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3]) {
      const p = vuAt(v), m = 'M' + at(p, R) + 'L' + at(p, R + 6); if (v > 0) red += m; else black += m;
      if (![-2, -1, 1, 2].includes(v)) c.text(px + (R + 11) * Math.cos(ang(p)), py + (R + 11) * Math.sin(ang(p)) + 2, v > 0 ? '+' + v : String(Math.abs(v)), 'middle', v > 0 ? '#b5331f' : IN, 7.5);
    }
    c.path(black, { stroke: IN, w: 1 }); c.path(red, { stroke: '#cf3f28', w: 1 });
    c.path(`M${pt(px - 9, y + h * 0.56)}l3.5 9l3.5 -9M${pt(px + 2, y + h * 0.56)}v6q0 3 3.2 3t3.2 -3v-6`, { stroke: IN, w: 1.3 }); // VU
    const foot = 23 / -Math.sin(ang(k.pos)); // the needle comes out from behind the cover
    c.path('M' + at(k.pos, foot + 6) + 'L' + at(k.pos, R + 4), { stroke: IN, w: 3, o: 0.13 });
    c.path('M' + at(k.pos, foot) + 'L' + at(k.pos, R + 4), { stroke: '#15110d', w: 1.3 });
    c.path(`M${x + 1.5} ${y + h - 1.5}v-9h${w * 0.3}q${w * 0.2 - 1.5} -9 ${w * 0.4 - 3} 0h${w * 0.3}v9Z`, { fill: DARK });
    c.path(`M${x + 3} ${y + 3}h${w * 0.42}L${n1(x + w * 0.18)} ${y + h - 12}h${n1(-w * 0.18 + 3)}Z`, { fill: OUT, o: 0.22 });  // the glass
    if (k.pos > vuAt(0.5)) k.hot = now;
    c.path(dot(x + w - 9, y + h - 6), { stroke: now - (k.hot || -9) < 0.4 ? LESS : '#5a3a1f', w: 5 });
    return { vu: to > 0.02 ? 20 * Math.log10(to / 0.708) : -99, busy: Math.abs(k.pos - to) > 0.002 || Math.abs(k.vel) > 0.01 || now - (k.hot || -9) < 0.45 };
  }

  const VIEWS = {
    // ---------- modulation ----------
    StonePhaser: { layout: 'wide', hero: 'LFO frequency', legend: [[IN, 'sound'], [OUT, 'phaser'], [LESS, 'less']], draw(c) {
      // the notches of a four-stage phaser, over the real spectrum going in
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
        return clamp((data[i] + (data[i + 1] - data[i]) * (b - i) + 95) / 75) * 90;
      };
      const y = (x) => 56 - 19 * Math.log2(Math.max(0.15, gain(F(x))));
      if (c.sig.inSpec) c.path(line(100, (i) => [i * 4, 130 - spec(c.sig.inSpec, i * 4)]), { stroke: IN, w: 1.1 });
      between(c, 100, (i) => i * 4, () => 56, (i) => y(i * 4));
      c.path('M0 56H400', { stroke: IN, w: 1, dash: '1 4' });
      c.path(line(200, (i) => [i * 2, y(i * 2)]), { stroke: OUT, w: 1.5 });
      c.path(`M${n1(X(cut))} 8V130`, { stroke: IN, w: 1, dash: '1 4' });
      c.text(X(100), 145, '100 Hz'); c.text(X(1000), 145, '1 kHz'); c.text(X(10000), 145, '10 kHz');
      if (X(cut) > 330) c.text(X(cut) - 6, 14, 'bass cut', 'end'); else c.text(Math.max(0, X(cut)) + 6, 14, 'bass cut', 'start');
      const at = mid * 0.414; return { read: `Dips at ${at >= 1000 ? (at / 1000).toFixed(1) + ' kHz' : Math.round(at / 10) * 10 + ' Hz'}`, lamp: 'less' };
    } },

    ThruZeroFlanger: { layout: 'wide', hero: 'Rate', legend: [[IN, 'fixed tape'], [OUT, 'moving'], [LESS, 'cancelled']], draw(c) {
      // left: a fixed tape and one that runs ahead and behind (a triangle, as in the plugin); where they cross, the sound cancels
      const depth = c.v.Depth / 100, amp = 8 + 46 * depth, ph = c.phase('rate', c.v.Rate);
      const tri = (p) => 1 - 4 * Math.abs(wrap(p + 0.25, 1) - 0.5);
      const at = (x, off) => tri(ph + off + (x - 170) / 190), now = at(170, 0), near = clamp(1 - Math.abs(now) * 5);
      c.path('M0 66H230', { stroke: IN, w: 1.3 });
      if (c.v['L-ROffset'] > 0.005) c.path(line(115, (i) => [i * 2, 66 - amp * at(i * 2, c.v['L-ROffset'] / 2)]), { stroke: OUT, w: 1.1, o: 0.7, dash: '5 4' });
      c.path(line(115, (i) => [i * 2, 66 - amp * at(i * 2, 0)]), { stroke: OUT, w: 1.5 });
      c.path('M170 8V124', { stroke: IN, w: 1, dash: '1 4' });
      c.path(oval(170, 66, 9 + 8 * near, 9 + 8 * near), { stroke: LESS, w: 1.4, o: near });
      c.path(dot(170, 66), { stroke: IN, w: 6 });
      c.path(dot(170, 66 - amp * now), { stroke: OUT, w: 7 });
      c.path('M243 0V150', { stroke: IN, w: 1, o: 0.55 });
      // right: what is left of 0…1 kHz with this difference in time
      const ms = Math.abs(now) * c.v.Delay * depth, y = (i) => 124 - 108 * Math.abs(Math.sin(Math.PI * i / 140 * ms));
      between(c, 35, (i) => 258 + i * 4, () => 16, (i) => y(i * 4));
      c.path(line(140, (i) => [258 + i, y(i)]), { stroke: OUT, w: 1.5 });
      c.path('M258 16H398', { stroke: IN, w: 1.2 });
      c.text(170, 145, 'now'); c.text(258, 145, '0', 'start'); c.text(398, 145, '1 kHz', 'end');
      return near > 0.35 ? { read: 'They meet: cancel', lamp: 'less' } : { read: `${ms.toFixed(1)} ms ${now > 0 ? 'ahead' : 'behind'}`, lamp: '' };
    } },

    StereoFreqShifter: { layout: 'wide', hero: 'Shift', legend: [[IN, 'tones'], [OUT, 'shifted'], [MORE, 'up'], [LESS, 'down']], draw(c) {
      // eight tones and where they go: left above the line, right below it
      const X = (f) => 20 + f * 0.4, left = c.v.Shift * c.v.ShiftScalar, right = left + c.v['L-ROffset']; // the offset is at most 1 Hz: a slow beating
      const beat = 0.75 + 0.25 * Math.cos(TAU * c.phase('beat', c.v['L-ROffset']));
      let tones = '', up = '', down = '', move = '';
      for (let n = 1; n <= 8; n++) {
        const f = n * 110, h = (52 - n * 4.2) * (0.7 + 0.3 * c.env), x = n1(X(f)), xl = n1(X(f + left)), xr = n1(X(f + right));
        tones += `M${x} ${n1(66 - h)}V${n1(66 + h)}`; up += `M${xl} ${n1(66 - h)}V65`; down += `M${xr} 67V${n1(66 + h)}`;
        for (const y of [0.25, 0.5, 0.75, 1]) move += `M${x} ${n1(66 - h * y)}H${xl}M${x} ${n1(66 + h * y)}H${xr}`;
      }
      if (Math.abs(left) > 4) c.path(move, { stroke: left > 0 ? MORE : LESS, w: 1.1 });
      c.path(tones, { stroke: IN, w: 1.6 });
      c.path(up, { stroke: OUT, w: 2.2, o: 0.15 + 0.85 * c.v.Mix });
      c.path(down, { stroke: OUT, w: 2.2, o: (0.15 + 0.8 * c.v.Mix) * beat });
      c.path('M0 66H400', { stroke: IN, w: 1, dash: '1 4' });
      const hz = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1) + ' Hz';
      c.text(4, 14, 'L', 'start'); c.text(4, 124, 'R', 'start'); c.text(396, 14, hz(left), 'end'); c.text(396, 124, hz(right), 'end');
      for (const f of [200, 500, 800]) c.text(X(f), 145, f + ' Hz');
      return Math.abs(left) < 0.05 ? { read: 'In place', lamp: '' } : { read: `All ${left > 0 ? 'up' : 'down'} ${Math.abs(left).toFixed(1)} Hz`, lamp: left > 0 ? 'more' : 'less' };
    } },

    // ---------- reverb ----------
    Galactic: { layout: 'tall', hero: 'Replace', draw(c) {
      // the sound in the middle (black) and its reflections; green: the copies that Detune puts beside them
      const big = 0.3 + 0.7 * c.v.Bigness, bright = c.v.Brightness, shift = c.v.Detune * 13;
      const stars = ['', '', '', ''], ghosts = ['', ''];
      for (let i = 0; i < 150; i++) {
        const far = Math.sqrt((i + 0.5) / 150), a = i * 2.39996 + c.t * (0.22 - 0.15 * far) + far * 2.2;
        const x = 106 + 100 * big * far * Math.cos(a), y = 174 + 158 * big * far * Math.sin(a);
        const light = clamp(1 - far * (0.35 + 1.3 * c.v.Replace) * 0.85) * (0.75 + 0.25 * Math.sin(c.t * 2.2 + i * 1.7));
        stars[Math.min(3, Math.floor(light * 4))] += dot(x, y);
        if (i % 3 === 0 && shift > 0.4) { ghosts[0] += `M${pt(x - shift, y - shift * 0.3)}L${pt(x, y)}`; ghosts[1] += `M${pt(x + shift, y + shift * 0.3)}L${pt(x, y)}`; }
      }
      c.path(oval(106, 174, 100 * big, 158 * big), { stroke: IN, w: 1, dash: '1 4' });
      c.path(ghosts[0] + ghosts[1], { stroke: MORE, w: 1, o: 0.8 });
      stars.forEach((d, b) => c.path(d, { stroke: OUT, w: 1.5 + b * (0.4 + bright * 0.6), o: 0.25 + b * 0.25 }));
      const p = wrap(c.t * 0.5, 1);
      c.path(oval(106, 174, 100 * big * p, 158 * big * p), { stroke: IN, w: 1.3, o: (1 - p) * c.env });
      c.path(dot(106, 174), { stroke: IN, w: 7 + 6 * c.env });
      return { read: (c.v.Bigness > 0.75 ? 'Huge' : c.v.Bigness > 0.4 ? 'Large' : 'Small') + (c.v.Replace > 0.6 ? ', fades fast' : c.v.Replace > 0.3 ? ', long tail' : ', nearly endless'), lamp: 'more' };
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
      c.path(`M${pt(x0, y0)}h${n1(w)}v${n1(h)}h${n1(-w)}Z`, { stroke: IN, w: 2 });
      parts.forEach((d, b) => c.path(d, { stroke: MORE, w: 1.1, o: 0.95 - b * 0.22 }));
      c.path(heads, { stroke: OUT, w: 5, o: 1 - p * 0.8 });
      c.path(dot(x0 + sx, y0 + sy), { stroke: IN, w: 8 + 5 * c.env });
      c.text(106, 340, 'the room');
      return { read: `Bounces ${bounces} ×, ${rays} way${rays > 1 ? 's' : ''}`, lamp: 'more' };
    } },

    GreyHole: { layout: 'tall', draw(c) {
      // rings falling in: Delay sets their distance and speed, Size how wide it is
      const v = c.v, N = 15 - 9 * v.delayTime / 1.45, size = 0.45 + 0.55 * (v.size - 0.5) / 2.5, fall = c.phase('fall', 0.35 / (0.35 + v.delayTime)), sway = c.phase('sway', Math.min(v.modFreq, 1.5));
      for (let i = 0; i + wrap(fall, 1) < N; i++) {
        const p = (i + wrap(fall, 1)) / N, R = 16 + 74 * size * Math.pow(1 - p, 1.25), tall = 1.75 - 0.6 * p;
        const light = Math.pow(0.35 + 0.65 * v.feedback, p * 7) * Math.min(1, p * 6) * (1 - v.damping * p * 0.8);
        const ring = line(40, (j) => { const a = j / 40 * TAU, wob = 1 + v.modDepth * 0.16 * Math.sin(3 * a + TAU * sway + p * 7);
          return [106 + R * wob * Math.cos(a + p * 1.4), 174 + R * tall * wob * Math.sin(a + p * 1.4)]; }) + 'Z';
        c.path(ring, { stroke: MORE, w: 1 + v.diffusion * 6 * (1 - p * 0.6), o: light * (0.5 - 0.25 * v.diffusion) });
        c.path(ring, { stroke: OUT, w: 1.1, o: light });
      }
      c.path(oval(106, 174, 15 + 3 * c.env, 17 + 3 * c.env), { fill: IN });
      return { read: `An echo every ${v.delayTime.toFixed(2)} s`, lamp: 'more' };
    } },

    KBVerb: { layout: 'tall', hero: 'feedback', draw(c) {
      // a ring of eight allpass delays; each keeps glowing as long as Feedback lets it, the lines show the tail
      const fb = c.v.feedback, p = wrap(c.t * 0.55, 1) * 8, at = (i) => { const a = i / 8 * TAU - Math.PI / 2; return [106 + 78 * Math.cos(a), 112 + 78 * Math.sin(a)]; };
      c.path(oval(106, 112, 78, 78), { stroke: IN, w: 1.2 });
      for (let i = 0; i < 8; i++) {
        const [x, y] = at(i), box = `M${pt(x - 12, y - 9)}h24v18h-24Z`;
        c.path(box, { fill: '#5d6862', stroke: IN, w: 1.2 });
        c.path(box, { fill: MORE, o: Math.pow(0.12 + 0.86 * fb, wrap(p - i, 8) * 0.7) });
      }
      c.path(dot(...at(p)), { stroke: OUT, w: 6 + 4 * c.env });
      let tail = ''; const top = (i) => 318 - 2 - 68 * Math.pow(0.05 + 0.93 * fb, i * 0.225);
      for (let i = 1; i < 48; i++) tail += `M${12 + i * 4} 318V${n1(top(i))}`;
      c.path(tail, { stroke: MORE, w: 1.1 }); c.path(line(47, (i) => [12 + i * 4, top(i)]), { stroke: OUT, w: 1.4 }); c.path('M12 318V246', { stroke: IN, w: 2 }); c.path('M8 318.5H204', { stroke: IN, w: 1 });
      c.text(106, 108, 'allpass'); c.text(106, 124, 'ring'); c.text(106, 340, 'tail');
      return { read: `${Math.round(fb * 100)}% goes round again`, lamp: 'more' };
    } },

    // ---------- delay ----------
    TapeDelay2: { layout: 'wide', hero: 'Time', legend: [[IN, 'sound'], [OUT, 'echoes'], [MORE, 'added']], draw(c) {
      // a higher Time runs the tape faster, so the echoes come sooner (as in the plugin: speed = Time^4 * 25 + 1)
      const v = c.v, gap = 34 + 100 / (Math.pow(v.Time, 4) * 25 + 1), run = 28 + wrap(c.t * 0.42, 1) * 430; let n = 0;
      const tape = line(50, (i) => [i * 8, 118 + v.Flutter * 5 * Math.sin(i * 0.36 + c.t * 5)]);
      c.path(tape, { stroke: PACK, w: 7 }); c.path(tape, { stroke: OUT, w: 0.8, o: 0.35 });
      for (; n < 9 && 28 + n * gap < 385; n++) {
        const amp = 38 * (n ? Math.pow(0.15 + 0.83 * v.Regen, n) : 1);
        if (amp < 1.5) break;
        const x0 = 28 + n * gap + (n ? v.Flutter * 5 * Math.sin(c.t * 4 + n * 1.9) : 0), pitch = 0.95 / (1 + n * (1.1 - v.Freq) * 0.55);
        const lit = c.moving ? clamp(1 - Math.abs(run - x0) / 40) : 0, y = (j) => 60 - amp * Math.exp(-j * j / 110) * (Math.cos(j * pitch) + v.Reso * 0.35 * Math.sin(j * 0.55));
        if (n) between(c, 16, (i) => x0 - 24 + i * 3, () => 60, (i) => y(i * 3 - 24), MORE, MORE);
        c.path(line(44, (i) => [x0 + i - 22, y(i - 22)]), { stroke: n ? OUT : IN, w: 1.5, o: Math.max(0.6, 1 - n * 0.06) });
        c.path(dot(x0, 118), { stroke: n ? OUT : IN, w: 5 + lit * 6 }); if (!n) c.path(oval(x0, 118, 4.5, 4.5), { stroke: OUT, w: 1 });
      }
      c.text(28, 145, 'record'); c.text(28 + gap, 145, 'play'); c.text(396, 145, 'time →', 'end');
      return n > 1 ? { read: `${n - 1} echo${n > 2 ? 'es' : ''}${v.Regen > 0.9 ? ' and on' : ''}`, lamp: 'more' } : { read: 'No echo', lamp: '' };
    } },

    SmoothDelay: { layout: 'wide', hero: 'Delay', names: { Interpolation: 'Glide' }, legend: [[IN, 'sound'], [OUT, 'echoes'], [MORE, 'glide']], draw(c) {
      const v = c.v, X = (ms) => 8 + ms * 0.192, step = Math.max(18, v.Delay), run = wrap(c.t * 0.5, 1) * 2100;
      let grid = '';
      for (let m = 250; m <= 2000; m += 250) grid += `M${X(m)} 10V124`;
      c.path(grid, { stroke: IN, w: 1, dash: '1 4' });
      let last = -99;
      for (let n = 1; n * step <= 2000; n++) {
        const h = Math.min(108, Math.pow(v.Feedback / 100, n - 1) * (78 + 60 * v['Super Wet']));
        if (h < 2) break;
        const x = X(n * step), wide = v.Interpolation * 0.192, lit = c.moving ? clamp(1 - Math.abs(run - n * step) / 160) : 0; let fan = '';
        for (let k = 3; k < wide; k += 3) { const y = n1(124 - h * (1 - k / wide)); fan += `M${n1(x - k)} 124V${y}M${n1(x + k)} 124V${y}`; }
        if (fan) c.path(fan, { stroke: MORE, w: 1, o: 0.85 });
        c.path(`M${pt(x, 124)}V${n1(124 - h)}`, { stroke: OUT, w: 1.8 + lit * 2 });
        if (n < 4 && x - last > 54 && x < 345) { c.text(x + 6, Math.max(20, 128 - h), Math.round(n * v.Delay) + ' ms', 'start'); last = x; }
      }
      c.path('M8 124V16', { stroke: IN, w: 2.2 + 1.5 * c.env });
      c.path('M8 124.5H392', { stroke: IN, w: 1 });
      c.text(4, 145, 'in', 'start'); for (const m of [500, 1000, 1500]) c.text(X(m), 145, m + ' ms');
      return { read: `Every ${Math.round(v.Delay)} ms`, lamp: 'more' };
    } },

    // ---------- tape, dynamics, distortion ----------
    ToTape6: { layout: 'wide', hero: 'Input', legend: [[OUT, 'tone'], [MORE, 'more'], [LESS, 'less']], draw(c) {
      const v = c.v, wob = v.Flutter * 0.12 * Math.sin(c.t * 5.5), sag = v.Flutter * 1.6 * Math.sin(c.t * 7);
      // the tape: from the left reel over two rollers and under the meter to the right one; the fuller reel turns slower
      const tape = `M${pt(20.5, 62)}L${pt(100, 104)}Q${pt(200, 104 + sag)} ${pt(300, 104)}L${pt(375, 65)}`;
      c.path(tape, { stroke: IN, w: 3 }); c.path(tape, { stroke: '#7a6152', w: 1.4 });
      reel(c, 60, 50, 46, c.t * 1.5 + wob * 3, 0.86); reel(c, 340, 50, 46, c.t * 2.1 + wob * 3, 0.48);
      for (const x of [100, 300]) { c.path(oval(x, 100, 5, 5), { fill: STEEL, stroke: IN, w: 1 }); c.path(dot(x, 100), { stroke: IN, w: 2.5 }); }
      // the level on the tape: what goes in, plus Input
      const m = vuMeter(c, 130, 4, 140, 92, (c.sig.avg || 0) * Math.pow(10, v.Input / 20));
      // what it does to the tone: the bump in the bass, the softer treble
      const y = (i) => 126 - 14 * v['Head B'] * Math.exp(-Math.pow((i / 100 - 0.17) / 0.07, 2)) + 15 * v.Soften * Math.pow(Math.max(0, (i / 100 - 0.55) / 0.45), 2);
      between(c, 100, (i) => i * 4, () => 126, y);
      c.path('M0 126H400', { stroke: IN, w: 1, dash: '1 4' });
      c.path(line(100, (i) => [i * 4, y(i)]), { stroke: OUT, w: 1.5 });
      c.text(4, 145, 'low', 'start'); c.text(396, 145, 'high', 'end');
      const vu = Math.round(m.vu);
      return Object.assign(m, vu < -40 ? { read: 'No sound on the tape', lamp: '' } : { read: `${m.vu > 3 ? 'Over +3' : (vu > 0 ? '+' : vu < 0 ? '−' : '') + Math.abs(vu)} VU on the tape`, lamp: vu > 0 ? 'less' : 'more' });
    } },

    Pressure5: { layout: 'wide', hero: 'Pressre', legend: [[IN, 'in'], [OUT, 'out'], [LESS, 'held back']], draw(c) {
      // left: louder than the bend is pushed down; right: the real level going in and coming out
      const v = c.v, bend = 1 - 0.78 * v.Pressre, ratio = 0.12 + 0.25 * (1 - v.Pressre), knee = 0.02 + 0.14 * v.PawClaw;
      const curve = (x) => { const o = x - bend; return x - (o < -knee ? 0 : o > knee ? o : (o + knee) * (o + knee) / (4 * knee)) * (1 - ratio); };
      const X = (x) => 6 + 118 * x, Y = (y) => 124 - 110 * y;
      c.path('M6 14V124H124', { stroke: IN, w: 1 });
      between(c, 29, (i) => X(i / 29), (i) => Y(i / 29), (i) => Y(curve(i / 29)));
      c.path('M6 124L124 14', { stroke: IN, w: 1.2 });
      c.path(`M${n1(X(bend))} 14V124`, { stroke: IN, w: 1, dash: '1 4' });
      c.path(line(50, (i) => [X(i / 50), Y(curve(i / 50))]), { stroke: OUT, w: 1.6 });
      c.path(dot(X(c.env), Y(curve(c.env))), { stroke: OUT, w: 7 });
      c.path('M140 0V150', { stroke: IN, w: 1, o: 0.55 });
      const H = c.sig.hist, x = (i) => 156 + 3 * i; let out = '', cut = '';
      H.forEach(([a, b], i) => { const p = 54 * a, q = 54 * b; if (q > 0.5) out += `M${x(i)} ${n1(68 - q)}V${n1(68 + q)}`; if (p - q > 1.2) cut += `M${x(i)} ${n1(68 - p)}V${n1(68 - q)}M${x(i)} ${n1(68 + q)}V${n1(68 + p)}`; });
      if (out) c.path(out, { stroke: OUT, w: 1 }); if (cut) c.path(cut, { stroke: LESS, w: 1.2 });
      for (const s of [-1, 1]) c.path(line(H.length - 1, (i) => [x(i), 68 + s * (1 + 54 * H[i][0])]), { stroke: IN, w: 1.2 });
      c.text(65, 145, 'in → out'); c.text(156, 145, 'last seconds', 'start'); c.text(396, 145, 'now', 'end');
      return !c.env ? { read: 'No sound', lamp: '' } : c.env > bend ? { read: 'Pushes it down now', lamp: 'less' } : { read: 'Lets it through', lamp: 'more' };
    } },

    Temper: { layout: 'wide', hero: 'Drive', legend: [[IN, 'clean'], [OUT, 'bent'], [MORE, 'more'], [LESS, 'less']], draw(c) {
      const v = c.v, push = Math.pow(10, (v.Drive + 4) / 14), open = Math.log(v.Cutoff / 100) / Math.log(200), lev = clamp(Math.pow(10, v.Level / 60), 0.3, 1.2);
      const angle = (i) => i * 0.0942 - c.t * 1.3, clean = (a) => Math.sin(a) * 0.72 + 0.16 * Math.sin(3 * a + 0.6);
      const bent = (a) => {
        const z = clean(a) * push, s = (1 - v.Saturation) * clamp(z, -1, 1) + v.Saturation * Math.tanh(z * 1.4);
        const grit = (0.05 + 0.055 * v.Curve) * open * Math.sin(a * 19 + 5 * s * v.Curve) * (1 - 0.55 * Math.abs(s)) * (1 + (v.Feedback + 60) / 36);
        return s + grit + 0.02 * (v.Resonance - 1) * Math.sin(a * (5 + 9 * open));
      };
      const yi = (i) => 66 - 54 * clean(angle(i)), yo = (i) => clamp(66 - 44 * lev * bent(angle(i)), 5, 127); let more = '', less = '';
      for (let i = 0; i <= 200; i += 2) { const a = yi(i), b = yo(i); if (Math.abs(a - b) > 1.5) { const l = `M${i * 2} ${n1(a)}V${n1(b)}`; if (Math.abs(b - 66) > Math.abs(a - 66)) more += l; else less += l; } }
      c.path('M0 66H400', { stroke: IN, w: 1, dash: '1 4' });
      if (more) c.path(more, { stroke: MORE, w: 1.1 }); if (less) c.path(less, { stroke: LESS, w: 1.1 });
      c.path(line(200, (i) => [i * 2, yi(i)]), { stroke: IN, w: 1.3 });
      c.path(line(200, (i) => [i * 2, yo(i)]), { stroke: OUT, w: 1.6 });
      return { read: push > 3 ? 'Bent hard' : push > 1.6 ? 'Clearly bent' : 'Slightly bent', lamp: push > 1.6 ? 'less' : 'more' };
    } },
  };

  const FALLBACK = { layout: 'wide', draw(c) { c.text(200, 78, c.name); } };
  const view = (id) => VIEWS[id] || FALLBACK;
  const size = (id) => (view(id).layout === 'tall' ? [212, 348] : [400, 150]);

  const NS = 'http://www.w3.org/2000/svg';
  /** Draws into an <svg>, using its elements again each time (it runs many times a second). */
  function painter(svg, pick = (id) => view(id)) {
    const paths = [], words = [], phases = {}, keep = {};
    return function paint(plugin, v, s) {
      let np = 0, nw = 0;
      const next = (pool, i, tag) => { if (!pool[i]) { pool[i] = document.createElementNS(NS, tag); if (tag === 'path') svg.insertBefore(pool[i], words[0] || null); else svg.append(pool[i]); } pool[i].style.display = ''; return pool[i]; };
      const said = pick(plugin.id).draw({
        keep, now: performance.now() / 1000, ...s, v, id: plugin.id, t: s.t, env: s.env, moving: s.moving, sig: s.sig || s, name: plugin.name,
        /** Turns so far at this many per second; changing the speed doesn't make it jump. */
        phase(key, hz) { const p = phases[key] || (phases[key] = { t: s.t, n: 0.1 }); p.n += (s.t - p.t) * hz; p.t = s.t; return p.n; },
        path(d, o) {
          const el = next(paths, np++, 'path');
          el.setAttribute('d', d);
          Object.assign(el.style, { fill: o.fill || 'none', stroke: o.stroke || 'none', strokeWidth: o.w || 0, opacity: o.o === undefined ? 1 : n1(o.o * 100) / 100,
            strokeDasharray: o.dash || 'none', strokeLinecap: d.endsWith('h0') ? 'round' : 'butt', strokeLinejoin: 'round' });
        },
        text(x, y, str, anchor, col, small) { // small: a size in px, printed on something light (no edge around it)
          const el = next(words, nw++, 'text');
          el.setAttribute('x', n1(x)); el.setAttribute('y', n1(y));
          el.style.textAnchor = anchor || 'middle'; el.style.fill = col || ''; el.style.fontSize = small ? small + 'px' : ''; el.style.stroke = small ? 'none' : '';
          if (el.textContent !== str) el.textContent = str;
        },
      });
      for (let i = np; i < paths.length; i++) paths[i].style.display = 'none';
      for (let i = nw; i < words.length; i++) words[i].style.display = 'none';
      return said;
    };
  }

  /** A backlit window: the picture, and under it what the colours mean and one line of words. */
  const frame = (legend, [w, h], label, cls = '') => `<div class="mv"><div class="mv-screen"><svg class="mv-pic ${cls}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}"></svg>
      <div class="mv-row">${(legend || []).map(([col, t]) => `<span class="mv-key"><i style="background:${col}"></i>${t}</span>`).join('')}<span class="mv-read"><i></i><span></span></span></div></div></div>`;
  /** Draws in such a window: paint(plugin, values, state); true when it wants to draw again. */
  function windowOf(el, pick) {
    const paint = painter(el.querySelector('svg'), pick), read = el.querySelector('.mv-read');
    return (plugin, v, s) => {
      const r = paint(plugin, v, s) || {};
      if (read.lastChild.textContent !== (r.read || '')) read.lastChild.textContent = r.read || '';
      if (read.dataset.lamp !== (r.lamp || '')) read.dataset.lamp = r.lamp || '';
      return !!r.busy;
    };
  }

  root.PlugView = { frame, windowOf, COLOURS: { IN, OUT, MORE, LESS }, view, size, painter, VIEWS };
})(self);
