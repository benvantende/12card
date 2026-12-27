# End-to-end test of the mastering stack: presets fill the slots, every slot can be changed (module, on/off,
# knobs), it is saved with the mix, renders into the download, and the cards behave like the xd500 panel.
#   python3 tests/master_e2e.py
import asyncio, http.server, threading, functools, sys, os
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from trim_e2e import BUILD, APP, CHROME, check

RENDER = """() => app.player.renderMix().then((r) => { let e = 0, p = 0; for (let i = 0; i < r.left.length; i++) { e += r.left[i] ** 2; p = Math.max(p, Math.abs(r.left[i])); } return [e, p]; })"""

async def main():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP)
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8775), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--autoplay-policy=no-user-gesture-required"])
        pg = await b.new_page(viewport={"width": 1440, "height": 950})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.goto("http://127.0.0.1:8775/index.html")
        await pg.wait_for_function("!document.getElementById('lcd').classList.contains('booting')", timeout=20000)
        await pg.evaluate(BUILD)
        await pg.click('.song-item[data-folder="CUTME"]'); await pg.wait_for_timeout(400)

        fx1 = await pg.evaluate("[...document.querySelectorAll('#fxType option')].map((o) => o.value)")
        check(not any(v in fx1 for v in ["AW:Baxandall2", "AW:ADClip8", "AW:Wider"]) and "AW:Pressure5" in fx1, "mastering-only modules stay out of FX 1")
        dry = await pg.evaluate(RENDER)

        await pg.select_option("#mstPreset", "punch"); await pg.wait_for_timeout(100)
        st = await pg.evaluate("app.player._masterStack().map((s) => s.slot + ':' + s.module)")
        check(st == ["tone:Weight", "glue:ButterComp2", "limit:ADClip8"], f"Punch fills the stack {st}")
        desc = await pg.inner_text("#mstDesc")
        check("Weight" in desc and "edited" not in desc, "the box shows the preset's description")
        wet = await pg.evaluate(RENDER)
        check(abs(wet[0] - dry[0]) / dry[0] > 0.02 and wet[1] <= 1.0001, f"Punch changes the rendered mix and keeps it under 0 dBFS (energy {dry[0]:.0f} → {wet[0]:.0f}, peak {wet[1]:.3f})")

        # the cards
        box = await pg.locator("#masterPanel").bounding_box()
        await pg.screenshot(path="/tmp/mstbox.png", clip={"x": box["x"] - 4, "y": box["y"] - 4, "width": box["width"] + 8, "height": box["height"] + 8})
        await pg.click("#mstOpen")
        await pg.wait_for_selector("#mstStack:not([hidden])")
        await pg.wait_for_timeout(300)
        cards = await pg.evaluate("[...document.querySelectorAll('#msCards .ms-card')].map((c) => c.dataset.slot + (c.classList.contains('open') ? '*' : '') + (c.classList.contains('on') ? '+' : ''))")
        check(cards == ["tone*+", "space", "glue+", "colour", "width", "limit+"], f"six slot cards, Tone open, lit where on {cards}")
        fold = await pg.inner_text('#msCards .ms-card[data-slot="glue"] .ms-vert')
        check("GLUE" in fold and "ButterComp2" in fold and "Compress" in fold, f"a folded card shows slot, module and values ({fold})")
        await pg.screenshot(path="/tmp/stack1.png")
        # the chain under the title bar: which slots are on, how much they do, which card is open
        CH = "[...document.querySelectorAll('#msChain .ms-node')].map((e) => [e.dataset.slot, e.classList.contains('on'), e.classList.contains('open'), +e.style.getPropertyValue('--much')])"
        ch = await pg.evaluate(CH)
        check([c[0] for c in ch if c[1]] == ["tone", "glue", "limit"] and [c[0] for c in ch if c[2]] == ["tone"], f"the chain shows Punch: Tone, Glue and Limit on, Tone open {ch}")
        check(ch[2][3] > ch[5][3] > 0 and ch[1][3] == ch[3][3] == ch[4][3] == 0, "more Compress than Boost: Glue is brighter than Limit; slots that are off are empty")
        await pg.click('#msChain .ms-node[data-slot="width"]')
        check(await pg.evaluate("[...document.querySelectorAll('#msCards .ms-card.open')].map((c) => c.dataset.slot).join()") == "width" and [c[0] for c in await pg.evaluate(CH) if c[2]] == ["width"], "clicking a name in the chain opens its card and marks it")
        amt = await pg.evaluate("app.player.mastering.amount")
        await pg.evaluate("(() => { const a = document.getElementById('mstAmount'); a.value = 0.25; a.dispatchEvent(new Event('input', { bubbles: true })); })()")
        half = (await pg.evaluate(CH))[2][3]
        check(abs(half - ch[2][3] / 2) < 0.01, f"AMOUNT at 25%: the chain shows less too ({half} of {ch[2][3]})")
        await pg.evaluate("(v) => { const a = document.getElementById('mstAmount'); a.value = v; a.dispatchEvent(new Event('input', { bubbles: true })); }", amt)
        await pg.click('#msCards .ms-card[data-slot="glue"]')
        check(await pg.evaluate("[...document.querySelectorAll('#msCards .ms-card.open')].map((c) => c.dataset.slot).join()") == "glue", "clicking a folded card opens it and folds the others")
        await pg.click('#msCards .ms-card[data-slot="limit"]', modifiers=["Shift"])
        check(await pg.evaluate("[...document.querySelectorAll('#msCards .ms-card.open')].map((c) => c.dataset.slot).join()") == "glue,limit", "Shift-click keeps the other card open")
        # knob on ButterComp2
        await pg.hover('#msCards .ms-card[data-slot="glue"] .pk[data-i="0"]'); await pg.mouse.wheel(0, -100); await pg.mouse.wheel(0, -100)
        v = await pg.evaluate("app.player.getMix().mastering.stack.glue.values.Compress")
        check(abs(v - 0.37) < 1e-6, f"a knob changes the slot (Compress {v})")
        check("edited" in await pg.inner_text("#msPreset") and "edited" in await pg.inner_text("#mstDesc"), "the stack shows it was edited")
        # module and power
        await pg.click('#msCards .ms-card[data-slot="glue"] .ms-mod[data-mod="Pressure5"]')
        check(await pg.evaluate("app.player._masterStack().find((s) => s.slot === 'glue').module") == "Pressure5", "another module in a slot")
        pres = await pg.evaluate("app.player._masterStack().find((s) => s.slot === 'glue').values.Pressre")
        check(abs(pres - 0.3) < 1e-6, f"the slot's own starting value for that module (Pressure {pres})")
        await pg.click('#msCards .ms-card[data-slot="limit"] [data-act="power"]')
        check(await pg.evaluate("app.player._masterStack().map((s) => s.slot).join()") == "tone,glue", "a slot can be switched off")
        off = await pg.evaluate("""(() => { const c = document.querySelector('#msCards .ms-card[data-slot="limit"]');
          return [c.querySelector('.ms-knobs').inert, [...c.querySelectorAll('.ms-mod')].every((b) => b.disabled), c.querySelector('[data-act="power"]').disabled]; })()""")
        before = await pg.evaluate("JSON.stringify(app.player.getMix().mastering.stack.limit)")
        box = await pg.locator('#msCards .ms-card[data-slot="limit"] .pk').first.bounding_box()
        await pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2); await pg.mouse.wheel(0, -300); await pg.wait_for_timeout(100)
        check(off == [True, True, False] and await pg.evaluate("JSON.stringify(app.player.getMix().mastering.stack.limit)") == before, f"a slot that is off: knobs and module choice disabled, only ON/OFF works ({off})")
        await pg.click('#msCards .ms-card[data-slot="limit"] [data-act="power"]')
        # keys
        await pg.keyboard.press("]")
        check(await pg.evaluate("[...document.querySelectorAll('#msCards .ms-card.open')].map((c) => c.dataset.slot).join()") == "colour", "] steps to the next card")
        await pg.click('#msCards .ms-card[data-slot="space"]')
        await pg.click('#msCards .ms-card[data-slot="space"] [data-act="power"]')
        sp = await pg.evaluate("app.player._masterStack().find((s) => s.slot === 'space')")
        check(sp["module"] == "Chamber2" and abs(sp["values"]["Wet"] - 0.12) < 1e-6, f"Space starts mostly dry on the whole mix ({sp['values']['Wet']})")
        await pg.screenshot(path="/tmp/stack2.png")
        # saved and restored
        saved = await pg.evaluate("JSON.stringify(app.player.getMix())")
        await pg.evaluate("app.player.setMix(null)")
        check(await pg.evaluate("app.player._masterStack().length") == 0, "reset: no mastering")
        await pg.evaluate("(m) => app.player.setMix(JSON.parse(m))", saved)
        check(await pg.evaluate("JSON.stringify(app.player.getMix())") == saved, "the edited stack comes back exactly from the saved mix")
        r = await pg.evaluate(RENDER)
        check(r[1] <= 1.0001 and abs(r[0] - wet[0]) > 1, f"the edited stack renders (peak {r[1]:.3f})")
        # revert, and a mix from before the stack
        await pg.click("#msRevert")
        check(await pg.evaluate("app.player.masteringEdited()") is False, "Revert to preset")
        await pg.evaluate("app.player.setMix({ v: 1, mastering: { preset: 'tape', amount: 0.8 } })")
        st = await pg.evaluate("app.player._masterStack().map((s) => s.module).join()")
        check(st == "ButterComp2,ToTape6,ADClip8", f"an older mix with only a preset gets that preset's stack ({st})")
        # a control that is a choice (ADClip8's Mode) has buttons; every control that moves in steps must be a choice or a switch
        if await pg.locator('.ms-card.fold[data-slot="limit"]').count(): await pg.click('.ms-card.fold[data-slot="limit"]')
        mode = '.ms-card[data-slot="limit"] .pk-choice button'
        await pg.click(mode + ':has-text("Clips")')
        got = "[document.querySelector('.pk-choice .sel').textContent, app.player.mastering.stack.limit.values.Mode, document.querySelectorAll('.ms-card[data-slot=limit] .pk').length]"
        m1 = await pg.evaluate(got); await pg.keyboard.press("ArrowRight"); m2 = await pg.evaluate(got)
        check(m1[0] == "Clips" and m2[0] == "Afterburner" and m1[2] == 2 and await pg.evaluate("document.activeElement.textContent") == "Afterburner", f"Mode of ADClip8: buttons, and the arrow keys ({m1}, {m2})")
        odd = await pg.evaluate("""async () => { const bad = [];
          for (const p of Plug.list()) { const x = await Plug.prepareDisplay(p.id);
            const own = (i, v) => { x.setParam(i, v); const m = new Uint8Array(x.memory.buffer); let a = x.paramDisplay(i), s = ''; while (m[a]) s += String.fromCharCode(m[a++]); return s.trim(); };
            p.params.forEach((q, i) => {
              const texts = new Set(); for (let k = 0; k <= 400; k++) texts.add(x ? own(i, k / 400) : Plug.display(p.id, i, k / 400));
              if (texts.size <= 20 && !q.options && !(q.faust && q.faust.bool)) bad.push(p.id + ' ' + q.name);
              if (q.options) { if (texts.size !== q.options.length) bad.push(p.id + ' ' + q.name + ': other number of choices');
                const names = [...texts]; // in order, as the plugin spells them (Afterbr, Apothes)
                q.options.forEach((o, k) => { if (o[0].slice(0, 5) !== names[k].slice(0, 5)) bad.push(p.id + ' choice ' + o[0] + ' is ' + names[k]);
                  if (own(i, Plug.choiceValue(q, k)) !== names[k]) bad.push(p.id + ' value for ' + o[0]); });
                for (let k = 0; k <= 400; k++) if (Plug.choice(q, k / 400) !== names.indexOf(own(i, k / 400))) { bad.push(p.id + ' ' + q.name + ' at ' + k / 400); break; } }
            }); }
          return bad; }""")
        check(not odd, f"no control with a few fixed settings is a knob, and the choices match the plugin {odd}")
        await pg.keyboard.press("Escape")
        check(await pg.is_hidden("#mstStack"), "Esc closes the stack")
        await pg.keyboard.press("m")
        check(await pg.is_visible("#mstStack"), "M opens it")
        await pg.keyboard.press("m")
        # every preset renders without trouble (AMOUNT at 100 %: below that, part of the unlimited mix is blended back in)
        await pg.evaluate("app.player.setMastering('amount', 1)")
        for pid in await pg.evaluate("CFG12.mastering.presets.map((p) => p.id)"):
            await pg.select_option("#mstPreset", pid)
            r = await pg.evaluate(RENDER)
            check(r[1] <= 1.0001 and r[0] > 0, f"preset {pid}: renders, peak {r[1]:.3f}")
        check(not errors, f"no page errors {errors}")
        await b.close()
    srv.shutdown()
    print("\nRESULT:", "FAILED" if check.failed else "ALL PASSED")
    sys.exit(1 if check.failed else 0)

if __name__ == "__main__":
    asyncio.run(main())
