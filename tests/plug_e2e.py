# End-to-end test of the FX 1 plugins (Airwindows, compiled to WebAssembly): the type list, the card, the
# plugin window, saving in the mix, the offline render, and loading from a double-clicked index.html (file://).
#   python3 tests/plug_e2e.py
import asyncio, http.server, threading, functools, sys, os
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from trim_e2e import BUILD, APP, CHROME, check   # the same fake card (song CUTME)

ENERGY = """(r) => { let e = 0, tail = 0; const n = r.left.length, end = Math.round(5 * r.sampleRate);
  for (let i = 0; i < n; i++) { const v = r.left[i] * r.left[i] + r.right[i] * r.right[i]; e += v; if (i > end) tail += v; } return [e, tail, n / r.sampleRate]; }"""

async def main():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP)
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8771), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--autoplay-policy=no-user-gesture-required"])
        pg = await b.new_page(viewport={"width": 1440, "height": 950})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.goto("http://127.0.0.1:8771/index.html")
        await pg.wait_for_function("!document.getElementById('lcd').classList.contains('booting')", timeout=20000)
        await pg.evaluate(BUILD)
        await pg.click('.song-item[data-folder="CUTME"]'); await pg.wait_for_timeout(400)

        groups = await pg.evaluate("[...document.querySelectorAll('#fxType optgroup')].map((g) => g.label + ':' + [...g.children].map((o) => o.textContent).join('/'))")
        check(groups == ["Reverb:Galactic/Chamber2/KBVerb/Grey Hole", "Delay:TapeDelay2/SmoothDelay", "Dynamics:Pressure5", "Tape:ToTape6", "Modulation:Stone Phaser/ThruZeroFlanger/StereoFreqShifter", "Distortion:Temper"], f"FX 1 offers only the plugins, by kind {groups}")
        fx2 = await pg.evaluate("[...document.querySelectorAll('#fx2Type option')].map((o) => o.value)")
        check(len(fx2) == 16 and not any(v.startswith("AW:") for v in fx2), "FX 2 keeps the Model 12's own 16 effects")
        check(await pg.evaluate("app.player.fxs[0].type") == "AW:Galactic", "a song starts with Galactic on FX 1")
        old = await pg.evaluate("app.player.setMix({ v: 1, fx: { type: 'HALL1', param: 0.3, ret: 0.6, mute: false } }); [app.player.fxs[0].type, app.player.fxs[0].ret]")
        check(old == ["AW:Galactic", 0.6], f"a mix saved with a Model 12 type on FX 1 opens with Galactic, keeping the return level {old}")
        await pg.evaluate("app.player.setMix(null)")

        # a dry render, then one with Galactic on FX 1 (track 1 sent fully)
        await pg.evaluate("app.player.set('1', 'fx', 1)")
        await pg.select_option("#fxType", "AW:Galactic")
        check(await pg.is_visible("#fxPlugOpen") and not await pg.is_visible("#fxParam") and not await pg.is_visible("#fxTempo"), "the FX 1 card: no slider, an 'Open plugin window…' button")
        check(await pg.inner_text("#fxParamValue") == "Reverb · Airwindows", "the card says what kind of plugin it is")
        wet = await pg.evaluate("app.player.renderMix().then(" + ENERGY + ")")
        await pg.evaluate("app.player.setFx('mute', true, 0)")
        dry = await pg.evaluate("app.player.renderMix().then(" + ENERGY + ")")
        await pg.evaluate("app.player.setFx('mute', false, 0)")
        check(wet[0] > dry[0] * 1.02 and wet[1] > 1e-3 and dry[1] < 1e-6, f"render: Galactic adds a reverb with a tail after the song (energy {wet[0]:.1f} vs dry {dry[0]:.1f}, tail {wet[1]:.4f} vs {dry[1]:.2g})")

        # the FX box keeps one height: both tabs, any effect
        hs = set()
        for t in ["AW:Galactic", "AW:KBVerb", "AW:Pressure5"]:
            await pg.select_option("#fxType", t)
            for tab in ("#fxTab0", "#fxTab1", "#fxTab0"):
                await pg.click(tab); hs.add(await pg.evaluate("Math.round(document.getElementById('fxBox').getBoundingClientRect().height)"))
        for t in ["HALL1", "DELAY1", "CHORUS"]:
            await pg.click("#fxTab1"); await pg.select_option("#fx2Type", t)
            hs.add(await pg.evaluate("Math.round(document.getElementById('fxBox').getBoundingClientRect().height)"))
        await pg.click("#fxTab0"); await pg.select_option("#fxType", "AW:Galactic")
        check(len(hs) == 1, f"the FX box stays one height on both tabs and every effect {hs}")
        # MASTERING: nothing moves between a preset and Off
        lay = set()
        for v in ["punch", "", "crystal", ""]:
            await pg.select_option("#mstPreset", v); await pg.wait_for_timeout(30)
            lay.add(await pg.evaluate("[...document.querySelectorAll('#masterPanel *')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(','); }).join(';')"))
        check(len(lay) == 1, "MASTERING: no element moves between a preset and Off")
        # the plugin window
        await pg.click("#fxPlugOpen")
        await pg.wait_for_selector("#plugWin:not([hidden])")
        await pg.wait_for_timeout(300)
        names = await pg.evaluate("[...document.querySelectorAll('#pwKnobs .pk-name')].map((e) => e.textContent)")
        check(names == ["Replace", "Brightness", "Detune", "Bigness", "Dry/Wet"], f"plugin window: all five controls {names}")
        vals = await pg.evaluate("[...document.querySelectorAll('#pwKnobs .pk-value')].map((e) => e.textContent)")
        check(vals == ["0.500", "0.500", "0.500", "1.000", "1.000"], f"values shown the plugin's own way {vals}")
        check(await pg.evaluate("document.querySelectorAll('#pwKnobs .pk').length") == 5, "it opens on the first click, with its knobs")
        # responsive: 60 wheel steps on a knob, each one through the audio engine
        ms = await pg.evaluate("""() => { const el = document.querySelector('#pwKnobs .pk[data-i="2"]'), t0 = performance.now();
          for (let k = 0; k < 60; k++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: k < 30 ? -100 : 100, bubbles: true, cancelable: true }));
          return performance.now() - t0; }""")
        check(ms < 300, f"60 knob steps take {ms:.0f} ms (under 5 ms each)")
        await pg.hover('#pwKnobs .pk[data-i="1"]'); await pg.mouse.wheel(0, 100); await pg.mouse.wheel(0, 100)
        await pg.hover('#pwKnobs .pk[data-i="0"]'); await pg.keyboard.down("Shift"); await pg.mouse.wheel(0, -100); await pg.keyboard.up("Shift")
        m = await pg.evaluate("app.player.getMix().fx")
        check(abs(m["plug"]["Brightness"] - 0.48) < 1e-6 and abs(m["plug"]["Replace"] - 0.55) < 1e-6, f"knobs change the plugin and are saved in the mix: {m}")
        arcs = await pg.evaluate("[...document.querySelectorAll('#pwKnobs .pk-arc')].map((e) => +e.getAttribute('stroke-dasharray').split(' ')[0])")
        utl = await pg.evaluate("[...document.querySelectorAll('#pwKnobs .pk')].map((k) => k.classList.contains('util') ? 'U' : 'p').join('')")
        check(utl == "ppppU", f"Dry/Wet is a general control (off-white), the rest the plugin's own ({utl})")
        check(abs(arcs[3] - arcs[4]) < 0.01 and arcs[3] > 100 and abs(arcs[0] / arcs[3] - 0.55) < 0.01, f"the rings show the values {[round(a, 1) for a in arcs]}")
        check(await pg.evaluate("document.querySelectorAll('#plugWin .pk-num, #pwKind').length") == 0, "no numbers and no type label in the window")
        font = await pg.evaluate("getComputedStyle(document.getElementById('pwTitle')).fontFamily")
        check("mono" in font.lower(), f"monospaced font in the plugin window ({font[:40]}…)")
        await pg.screenshot(path="/tmp/plugwin.png")
        # drag a knob, double-click resets it
        box = await pg.locator('#pwKnobs .pk[data-i="2"]').bounding_box()
        await pg.mouse.move(box["x"] + 20, box["y"] + 20); await pg.mouse.down(); await pg.mouse.move(box["x"] + 20, box["y"] - 20); await pg.mouse.up()
        d = await pg.evaluate("app.player.getMix().fx.plug.Detune")
        check(abs(d - 0.7) < 0.02, f"dragging up 40 px turns Detune up ({d})")
        await pg.dblclick('#pwKnobs .pk[data-i="2"]')
        check(await pg.evaluate("app.player.getMix().fx.plug.Detune") == 0.5, "double-click puts a knob back to its default")
        # the mix comes back as it was
        saved = await pg.evaluate("JSON.stringify(app.player.getMix())")
        await pg.evaluate("app.player.setMix(null)")
        check(await pg.evaluate("app.player.getMix().fx.plug") is None, "reset mix: Galactic with its default settings")
        await pg.evaluate("(m) => app.player.setMix(JSON.parse(m))", saved)
        check(await pg.evaluate("JSON.stringify(app.player.getMix())") == saved, "a saved mix with a plugin comes back exactly")
        # another plugin: the window shows its controls
        if await pg.is_hidden("#plugWin"): await pg.click("#fxPlugOpen")
        await pg.select_option("#fxType", "AW:Pressure5"); await pg.wait_for_timeout(150)
        names = await pg.evaluate("[...document.querySelectorAll('#pwKnobs .pk-name')].map((e) => e.textContent)")
        check(names == ["Pressure", "Speed", "Mewiness", "PawClaw", "Output", "Dry/Wet"] and await pg.inner_text("#pwTitle") == "Pressure5", f"switching plugin: the window follows {names}")
        await pg.screenshot(path="/tmp/plugwin2.png")
        # ‹ › step through the plugins; the window keeps its size
        sizes = set()
        for _ in range(13):
            r = await pg.evaluate("(() => { const r = document.getElementById('plugWin').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), document.getElementById('pwTitle').textContent]; })()")
            sizes.add((r[0], r[1])); await pg.click("#pwNext"); await pg.wait_for_timeout(80)
        check(len(sizes) == 1, f"the window keeps one size for every plugin {sizes}")
        check(await pg.inner_text("#pwTitle") == "ToTape6", f"› stepped through all twelve and on (now {await pg.inner_text('#pwTitle')})")
        await pg.select_option("#fxType", "AW:GreyHole"); await pg.wait_for_timeout(80)
        n7 = await pg.evaluate("[...document.querySelectorAll('#pwKnobs .pk')].filter((k) => { const r = k.getBoundingClientRect(), w = document.getElementById('pwKnobs').getBoundingClientRect(); return r.bottom <= w.bottom && r.right <= w.right; }).length")
        check(n7 == 7, f"Grey Hole's seven controls all fit in the window ({n7})")
        await pg.screenshot(path="/tmp/greyhole.png")
        await pg.select_option("#fxType", "AW:ToTape6"); await pg.wait_for_timeout(80)
        # the list under the name: grouped, current one marked, pick with the mouse or the keyboard
        await pg.click("#pwPick")
        lst = await pg.evaluate("[...document.querySelectorAll('#pwList .pl-group, #pwList .pl-item')].map((e) => (e.classList.contains('on') ? '*' : '') + (e.querySelector('span') || e).textContent.trim())")
        check(lst[:4] == ["Reverb", "Galactic", "Chamber2", "KBVerb"] and "*ToTape6" in lst and "Modulation" in lst, f"plugin list in the title bar {lst}")
        await pg.screenshot(path="/tmp/pluglist.png")
        await pg.click('#pwList .pl-item[data-type="AW:KBVerb"]')
        check(await pg.inner_text("#pwTitle") == "KBVerb" and await pg.is_hidden("#pwList") and await pg.input_value("#fxType") == "AW:KBVerb", "picking from the list switches FX 1 and closes the list")
        await pg.click("#pwPick"); await pg.keyboard.press("ArrowDown"); await pg.keyboard.press("Enter")
        check(await pg.inner_text("#pwTitle") == "Grey Hole", f"keyboard: ↓ Enter picks the next one ({await pg.inner_text('#pwTitle')})")
        await pg.click("#pwPick"); await pg.keyboard.press("Escape")
        check(await pg.is_hidden("#pwList") and await pg.is_visible("#plugWin"), "Esc closes only the list")
        await pg.select_option("#fxType", "AW:ToTape6"); await pg.wait_for_timeout(80)
        await pg.click("#pwPrev")
        check(await pg.inner_text("#pwTitle") == "Pressure5" and await pg.evaluate("app.player.fxs[0].type") == "AW:Pressure5", "‹ goes back, and FX 1 follows")
        await pg.select_option("#fxType", "AW:StonePhaser"); await pg.wait_for_timeout(100)
        vals = await pg.evaluate("[...document.querySelectorAll('#pwKnobs .pk-value')].map((e) => e.textContent)")
        check(vals == ["0.20 Hz", "On", "75 %", "500 Hz", "100 %"], f"Faust plugin: values in their own units {vals}")
        # an on/off control is a switch
        await pg.click("#pwKnobs .pk-switch"); await pg.wait_for_timeout(60)
        sw = await pg.evaluate("[document.querySelector('.pk-switch').getAttribute('aria-pressed'), app.player.getMix().fx.plug.Color]")
        check(sw == ["false", 0], f"Stone Phaser's Color is a switch {sw}")
        await pg.click("#pwKnobs .pk-switch")
        # every plugin has its own picture, that follows its first control, and a colour per kind (the sweep speeds, a Shift with
        # Scalar at 1 and ToTape6's Input on the VU meter only show while something sounds)
        pics, cols, still = set(), {}, []
        PIC = "[...document.querySelectorAll('.pv-pic path')].filter((e) => e.style.display !== 'none').map((e) => e.getAttribute('d') + e.style.cssText).join('|')"
        for t in await pg.evaluate("[...document.querySelectorAll('#fxType option')].map((o) => o.value)"):
            await pg.select_option("#fxType", t); await pg.wait_for_timeout(120)
            a = await pg.evaluate(PIC); pics.add(a)
            kind = await pg.evaluate("document.getElementById('plugWin').dataset.kind")
            cols.setdefault(kind, set()).add(await pg.evaluate("getComputedStyle(document.querySelector('.pv-meter.out')).color"))
            if "NaN" in a or "Infinity" in a: still.append(t + " broken")
            await pg.locator("#pwKnobs .pk").first.focus()
            for _ in range(3): await pg.keyboard.press("Shift+ArrowUp")
            await pg.wait_for_timeout(120)
            if t not in ("AW:StonePhaser", "AW:ThruZeroFlanger", "AW:StereoFreqShifter", "AW:ToTape6") and await pg.evaluate(PIC) == a: still.append(t)
            await pg.click("#pwReset")
        check(len(pics) == 12 and not still, f"twelve different pictures, that follow the controls ({len(pics)}, not following: {still})")
        check(len(cols) == 6 and all(len(c) == 1 for c in cols.values()) and len(set.union(*cols.values())) == 6, f"a colour per kind of plugin {cols}")
        await pg.select_option("#fxType", "AW:ToTape6"); await pg.wait_for_timeout(200)
        db = await pg.evaluate("document.querySelector('#pwKnobs .pk.hero + .pk-value').textContent")
        check("dB" in db, f"stepping to a plugin shows its own units ({db})")
        await pg.screenshot(path="/tmp/plugwin3.png")
        await pg.select_option("#fxType", "AW:Pressure5"); await pg.wait_for_timeout(100)
        # every plugin renders something and nothing breaks
        # (the test tracks are steady sine tones, so an effect can as well cancel some of them: compare the difference)
        await pg.evaluate("app.player.setFx('mute', true, 0); app.player.renderMix().then((r) => (window.__dry = r))")
        await pg.wait_for_function("window.__dry")
        await pg.evaluate("app.player.setFx('mute', false, 0)")
        for t in ["AW:Chamber2", "AW:TapeDelay2", "AW:Pressure5", "AW:ToTape6", "AW:KBVerb", "AW:SmoothDelay", "AW:StonePhaser", "AW:GreyHole", "AW:Temper", "AW:ThruZeroFlanger", "AW:StereoFreqShifter"]:
            await pg.select_option("#fxType", t)
            e = await pg.evaluate("""app.player.renderMix().then((r) => { const d = window.__dry; let diff = 0, en = 0, bad = 0;
              const n = Math.min(r.left.length, d.left.length);
              for (let i = 0; i < n; i++) { const a = r.left[i] - d.left[i]; diff += a * a; en += d.left[i] * d.left[i]; if (!isFinite(r.left[i])) bad++; }
              return [diff / en, bad, r.peak]; })""")
            check(e[0] > 0.01 and e[1] == 0 and e[2] < 8, f"{t[3:]}: changes the mix, no broken samples (difference {e[0]:.3f} of the dry energy, peak {e[2]:.2f})")
        await pg.select_option("#fxType", "AW:Galactic")
        BARS = "[...document.querySelectorAll('.pv-meter b')].map((e) => +e.style.transform.slice(7, -1))"
        await pg.wait_for_timeout(100)
        check(await pg.evaluate(BARS) == [0, 0, 0, 0], "stopped: the IN and OUT meters are empty")
        await pg.evaluate("app.player.seek(1.2); app.player.play()"); await pg.wait_for_timeout(1500)
        state = await pg.evaluate("app.player.ctx && app.player.ctx.state")
        bars = await pg.evaluate(BARS)
        check(min(bars) > 0.3, f"playing: IN and OUT show the FX 1 signal {bars}")
        # the VU meter: a steady tone 18 dB below full is 0 VU, and the needle gets there in about 0.3 s
        vu = await pg.evaluate("""() => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), paint = PlugView.painter(svg), v = { Input: 0, Soften: 0.5, 'Head B': 0.5, Flutter: 0 };
          const at = (now, avg) => paint({ id: 'ToTape6' }, v, { t: 0, env: 0.5, now, avg }); at(1, 0); let r; const busy = []; for (let i = 1; i <= 20; i++) { r = at(1 + i * 0.04, Math.pow(10, -18 / 20)); busy.push(r.busy); } return [r.read, busy[1], r.busy]; }""")
        check(vu == ["0 VU on the tape", True, False], f"ToTape6's VU meter: -18 dBFS is 0 VU, the needle settles {vu}")
        await pg.evaluate("app.player.stop && app.player.stop()")
        check(state == "running", f"plays live with the plugin ({state})")
        check(not errors, f"no page errors {errors}")
        await b.close()

        # opened as a file (double-clicked index.html): the worklet and WebAssembly load without a server
        b = await p.chromium.launch(executable_path=CHROME)
        pg = await b.new_page()
        await pg.goto("file://" + os.path.join(APP, "index.html"))
        await pg.wait_for_function("!document.getElementById('lcd').classList.contains('booting')", timeout=20000)
        r = await pg.evaluate("""async () => {
          const ctx = new OfflineAudioContext(2, 44100 * 2, 44100);
          const fx = Plug.effect(ctx, 'Galactic'); await fx.ready; fx.setValues({});
          const o = ctx.createOscillator(); const g = ctx.createGain(); g.gain.value = 0.5;
          o.connect(g).connect(fx.input); fx.output.connect(ctx.destination); o.start(0); o.stop(0.2);
          const out = await ctx.startRendering(); let tail = 0; const L = out.getChannelData(0);
          for (let i = 44100; i < L.length; i++) tail += L[i] * L[i];
          return tail; }""")
        check(r > 1e-4, f"file:// page: the plugin loads and rings on after the input stops (tail energy {r:.4f})")
        await b.close()
    srv.shutdown()
    print("\nRESULT:", "FAILED" if check.failed else "ALL PASSED")
    sys.exit(1 if check.failed else 0)

if __name__ == "__main__":
    asyncio.run(main())
