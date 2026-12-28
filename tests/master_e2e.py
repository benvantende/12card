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
        check(all(c[3] == (1 if c[1] else 0) for c in ch), "without Dry/Wet and with AMOUNT at 100% the slots that are on are at full brightness")
        # the rings show the dials: the arc from the dial's zero, a tiny line at zero, a dot that grows away from it
        DIAL = """([slot, k]) => { const g = document.querySelector(`.ms-node[data-slot=${slot}] .mc-d${k}`), o = (c) => +getComputedStyle(g.querySelector(c)).opacity;
          return [+g.querySelector('.mc-arc').getAttribute('stroke-dasharray').split(' ')[0], g.querySelector('.mc-arc').getAttribute('transform').includes('scale'), +g.querySelector('.mc-dot').getAttribute('r'), o('.mc-dot'), o('.mc-zero')]; }"""
        put = "([slot, module, values]) => { app.player.setMasterSlot(slot, { on: true, module }); app.player.setMasterSlot(slot, { values }); document.getElementById('mstAmount').dispatchEvent(new Event('input')); }"
        keep = await pg.evaluate("JSON.stringify(app.player.getMix())")
        await pg.evaluate(put, ["tone", "Baxandall2", {"Treble": 0.75, "Bass": 0.4}]); await pg.wait_for_timeout(1100)
        o1, i1 = await pg.evaluate(DIAL, ["tone", 0]), await pg.evaluate(DIAL, ["tone", 1])
        txt = await pg.inner_text('.ms-node[data-slot="tone"] > span')
        dials = await pg.evaluate("[...document.querySelectorAll('.ms-card[data-slot=tone] .pk')].map((k) => [k.classList.contains('inner'), Math.round(+k.querySelector('.pk-arc').getAttribute('stroke-dasharray').split(' ')[0] / (0.75 * 2 * Math.PI * 22) * 270), k.querySelector('.pk-arc').getAttribute('transform').includes('scale')])")
        await pg.evaluate(put, ["tone", "Baxandall2", {"Treble": 0.5, "Bass": 0.5}]); z = await pg.evaluate(DIAL, ["tone", 0])
        check(o1[0] == 67.5 and not o1[1] and i1[0] == 27 and i1[1] and o1[2] > i1[2] and o1[3] > i1[3] > 0 and z[0] == 0 and z[3] == 0 and z[4] == 1 and o1[4] < i1[4] < 1,
              f"Treble and Bass have a ring each, right for more and left for less, only the tiny line at zero ({o1}, {i1}, {z})")
        check(txt == "Treble 12 Bass -4.8" and dials in ([[False, 67, False], [True, 27, True]], [[False, 68, False], [True, 27, True]]), f"the dials in the card fill like the rings ({txt}, {dials})")
        await pg.evaluate(put, ["tone", "Baxandall2", {"Treble": 0, "Bass": 0}]); await pg.evaluate(put, ["width", "Wider", {"Width": 0, "Center": 0}]); await pg.evaluate(put, ["colour", "ToTape6", {"Output": 0}])
        cut = await pg.evaluate("[...document.querySelectorAll('.ms-node.two.on > span')].map((s) => [s.innerText, s.scrollWidth <= s.clientWidth])")
        check(len(cut) == 4 and all(c[1] for c in cut), f"two dials with their longest values fit under the ring ({cut})")
        await pg.evaluate("() => { app.player.setMasterSlot('width', { on: false }); app.player.setMasterSlot('colour', { on: false, values: { Output: 0.5 } }); }"); await pg.evaluate(put, ["tone", "Baxandall2", {"Treble": 0.5, "Bass": 0.5}])
        # the level change: measured while playing, per slot and in all (with AMOUNT)
        lev = "[document.querySelector('.ms-node[data-slot=colour] .ms-db').textContent, document.getElementById('msAll').textContent, document.querySelector('.ms-node[data-slot=space] .ms-db').textContent.trim()]"
        num = lambda t: float(t.replace("\u2212", "-").replace(" dB", "")) if "dB" in t else None
        mixkeep = await pg.evaluate("JSON.stringify(app.player.getMix())")
        await pg.evaluate("() => { for (const s of ['tone', 'space', 'glue', 'width', 'limit']) app.player.setMasterSlot(s, { on: false }); }"); await pg.evaluate(put, ["colour", "Console7Buss", {"Master": 0.5}]); await pg.wait_for_timeout(500)
        quiet = await pg.evaluate(lev)
        await pg.evaluate("() => { app.player.seek(1); app.player.play(); }"); await pg.wait_for_timeout(1800); l1 = await pg.evaluate(lev)
        await pg.evaluate("() => { app.player.seek(1); const a = document.getElementById('mstAmount'); a.value = 0; a.dispatchEvent(new Event('input', { bubbles: true })); }"); await pg.wait_for_timeout(2400); l2 = await pg.evaluate(lev)
        am = await pg.evaluate("[app.player.mastering.amount, document.getElementById('mstAmount').value, document.querySelectorAll('.ms-bar input[type=range]').length]")
        await pg.screenshot(path="/tmp/levels.png")
        size = "[...document.querySelectorAll('.ms-bar, .ms-bar > *, #msChain, .ms-node, .ms-node > *, #msCards, .ms-card')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(' '); }).join('|')"
        z1 = await pg.evaluate(size); await pg.click("#msLevels"); await pg.wait_for_timeout(150); z2 = await pg.evaluate(size); hid = await pg.evaluate("[getComputedStyle(document.querySelector('.ms-db')).visibility, app.player.nodes.mastering.measuring ? 1 : 0, document.activeElement.id]"); await pg.click("#msLevels")
        await pg.evaluate("(m) => { app.player.pause && app.player.pause(); app.player.setMix(JSON.parse(m)); const a = document.getElementById('mstAmount'); a.value = app.player.mastering.amount; a.dispatchEvent(new Event('input')); }", mixkeep); await pg.wait_for_timeout(1100)
        check([q.strip() for q in quiet] == ["", "", ""] and num(l1[0]) is not None and -8 < num(l1[0]) < -4 and abs(num(l1[0]) - num(l1[1])) <= 0.2 and l1[2] == "" and abs(num(l2[1])) <= 0.3 and -8 < num(l2[0]) < -4 and am == [0, "0", 0],
              f"level change: Console7Buss at 0.5 makes it softer, and with Amount at 0 all of it is 0 dB ({quiet}, {l1}, {l2}, {am})")
        check(z1 == z2 and len(z1) > 200, "nothing in the stack moves or changes size when Level change is switched off")
        check(hid == ["hidden", 0, "mstStack"], f"the box switches the numbers and the measuring off ({hid})")
        # a folded card: the height is the dial, AMOUNT only changes the brightness
        fill = "(() => { const c = getComputedStyle(document.querySelector('.ms-card.fold[data-slot=glue] .ms-level')); return [Math.round(parseFloat(c.height)), c.backgroundColor]; })()"
        full = await pg.evaluate("document.querySelector('.ms-card.fold[data-slot=glue]').clientHeight"); amt = "(v) => { const a = document.getElementById('mstAmount'); a.value = v; a.dispatchEvent(new Event('input')); }"
        await pg.evaluate(put, ["glue", "ButterComp2", {"Compress": 0.5, "Dry/Wet": 1}]); f1 = await pg.evaluate(fill)
        await pg.evaluate(amt, 0.3); f2 = await pg.evaluate(fill); await pg.evaluate(amt, 1)
        check(abs(f1[0] - full / 2) <= 1 and f1[0] == f2[0] and f1[1] != f2[1], f"a folded card fills like its ring; AMOUNT changes only the brightness ({full}, {f1}, {f2})")
        # a double click in the chain switches the slot, and its card is open; a single click only opens
        slot = "['space', 'width'].map((s) => app.player.mastering.stack[s].on).concat([...document.querySelectorAll('.ms-card.open')].map((c) => c.dataset.slot).join())"
        d0 = await pg.evaluate(slot); await pg.dblclick('.ms-node[data-slot="space"] svg'); d1 = await pg.evaluate(slot)
        await pg.wait_for_timeout(600); await pg.dblclick('.ms-node[data-slot="space"] b'); d2 = await pg.evaluate(slot)
        await pg.wait_for_timeout(600); await pg.click('.ms-node[data-slot="width"] svg'); d3 = await pg.evaluate(slot)
        check(not d0[0] and d1 == [True, d0[1], "space"] and d2 == [False, d0[1], "space"] and d3 == [False, d0[1], "width"], f"double click in the chain: on and off ({d1}, {d2}, {d3})")
        # the mouse wheel on the rings: outer = Treble, inner = Bass; next to the ring and on a slot that is off nothing changes
        n = await pg.locator('.ms-node[data-slot="tone"] svg').bounding_box(); cx, cy = n["x"] + n["width"] / 2, n["y"] + n["height"] / 2
        stack = "(s) => JSON.stringify(app.player.mastering.stack[s])"; tone = "[app.player.mastering.stack.tone.values.Treble, app.player.mastering.stack.tone.values.Bass].map((v) => +v.toFixed(3))"
        aim = "[...document.querySelectorAll('.mc-dial.aim')].map((g) => g.closest('.ms-node').dataset.slot + g.classList[1]).join()"
        await pg.mouse.move(cx + 21, cy); await pg.mouse.wheel(0, -100); await pg.mouse.wheel(0, -100); await pg.wait_for_timeout(80); w1, a1 = await pg.evaluate(tone), await pg.evaluate(aim)
        await pg.mouse.move(cx + 13, cy); await pg.keyboard.down("Shift"); await pg.mouse.wheel(0, 100); await pg.keyboard.up("Shift"); await pg.wait_for_timeout(80); w2, a2 = await pg.evaluate(tone), await pg.evaluate(aim)
        await pg.mouse.move(cx + 45, cy); await pg.mouse.wheel(0, -100); await pg.wait_for_timeout(80); w3, a3 = await pg.evaluate(tone), await pg.evaluate(aim)
        n = await pg.locator('.ms-node[data-slot="space"] svg').bounding_box(); s0 = await pg.evaluate(stack, "space")
        await pg.mouse.move(n["x"] + n["width"] / 2, cy); await pg.mouse.wheel(0, -100); await pg.wait_for_timeout(80)
        check(w1 == [0.52, 0.5] and w2 == [0.52, 0.45] and w3 == w2 and [a1, a2, a3] == ["tonemc-d0", "tonemc-d1", ""] and await pg.evaluate(stack, "space") == s0, f"the mouse wheel turns the ring under the pointer ({w1}, {w2}, {w3}, {a1}, {a2})")
        await pg.evaluate(put, ["glue", "ButterComp2", {"Compress": 0.4, "Dry/Wet": 0.5}]); g, gw = await pg.evaluate(DIAL, ["glue", 0]), await pg.evaluate(DIAL, ["glue", 1]); br = (await pg.evaluate(CH))[2][3]
        await pg.evaluate(put, ["colour", "Console7Buss", {"Master": 0.9}]); cb = await pg.evaluate(DIAL, ["colour", 0])
        check(g[0] == 0 and gw[0] == 135 and not gw[1] and br == 0.5 and cb[0] == 27 and cb[1], f"Glue's rings are Output and Dry/Wet, Dry/Wet sets the brightness, Console7Buss counts from full ({g}, {gw}, {br}, {cb})")
        await pg.hover('.ms-node[data-slot="glue"] svg'); await pg.wait_for_timeout(1200)
        tips = await pg.evaluate("[document.querySelectorAll('#msChain[title], #msChain [title]').length, document.querySelector('.tip').classList.contains('show')]")
        check(tips == [0, False], f"no tooltip over the chain ({tips})")
        hz = await pg.evaluate("Plug.prepareDisplay('Weight').then(() => [0, 0.44, 0.5, 1].map((v) => Plug.display('Weight', 0, v)))")
        check(all(h.endswith(' Hz') and '.' not in h for h in hz) and hz[1] == '64 Hz', f"Weight's frequency is in whole Hz ({hz})")
        # short values, and texts about mastering instead of an FX send
        await pg.evaluate(put, ["colour", "ToTape6", {"Input": 0.64, "Output": 0.5, "Soften": 0.7}]); await pg.click('.ms-node[data-slot="colour"] b'); await pg.wait_for_timeout(200)
        short = await pg.evaluate("[[...document.querySelectorAll('.ms-card[data-slot=colour] .pk-value')].map((e) => e.textContent), document.querySelector('.ms-card[data-slot=colour] .ms-desc').textContent, [...document.querySelectorAll('.ms-card.open [title]')].map((e) => e.title).join(' ')]")
        check(short[0][:2] == ["3.4 dB", "0.70"] and short[0][4] == "0 dB" and not any(w in short[1] + short[2] for w in ("FX send", "return fader")), f"short values, and no FX send in the mastering texts ({short[0]})")
        await pg.click('.ms-node[data-slot="tone"] b')
        # which dials the rings show, and no ring for a module without controls
        names = "(s) => [...document.querySelectorAll(`.ms-node[data-slot=${s}] > span i`)].map((i) => i.textContent.trim())"; got = []
        for s_, mod in (("glue", "ButterComp2"), ("glue", "Pressure5"), ("colour", "ToTape6"), ("width", "Wider")):
            await pg.evaluate(put, [s_, mod, {}]); got.append(await pg.evaluate(names, s_))
        check(got == [["Output", "Wet"]] * 3 + [["Width", "Wet"]], f"the rings of Glue, Colour and Width ({got})")
        ringop = "[...document.querySelectorAll('.ms-node[data-slot=limit] .mc-ring')].map((c) => getComputedStyle(c).opacity).join()"
        drop = "[...document.querySelectorAll('.mc-drop')].map((c) => c.closest('.ms-node').dataset.slot + getComputedStyle(c).opacity + getComputedStyle(c).d).filter((t) => !/^[a-z]+0/.test(t)).join()"
        await pg.evaluate(put, ["limit", "ADClip8", {}]); await pg.wait_for_timeout(1100)
        await pg.evaluate(put, ["limit", "ClipOnly2", {}]); swap = await pg.evaluate("document.querySelector('.ms-node[data-slot=limit]').classList.contains('swap')"); await pg.wait_for_timeout(1100); dr = await pg.evaluate(drop); bare = await pg.evaluate(ringop)
        await pg.locator("#msChain").screenshot(path="/tmp/mstrings.png")
        await pg.evaluate(put, ["limit", "ADClip8", {}]); await pg.wait_for_timeout(1000); dr2 = await pg.evaluate(drop); full_ = await pg.evaluate(ringop)
        check(bare == "0,0" and full_.startswith("1"), f"ClipOnly2 has no ring, ADClip8 has one ({bare} / {full_})")
        check(swap and dr.startswith("limit1path") and "28" in dr and "," not in dr and dr2 == "", f"ClipOnly2 is a clipped wave, only in its own slot, and it moves there ({swap}, {dr!r}, {dr2!r})")
        await pg.evaluate("(m) => { app.player.setMix(JSON.parse(m)); document.getElementById('mstAmount').dispatchEvent(new Event('input')); }", keep); await pg.wait_for_timeout(1100)
        # switching a slot on or off: the line in the chain moves into the ring and back, and settles
        look = """() => { const n = document.querySelector('.ms-node[data-slot=space]'), g = (c, p) => getComputedStyle(n.querySelector(c))[p];
          return [n.classList.contains('on'), g('.mc-ring', 'r'), g('.mc-arc', 'opacity'), g('.mc-zero', 'opacity'), n.classList.contains('flip')]; }"""
        flips = []
        for on in ("true", "false"):
            await pg.evaluate("(on) => { app.player.setMasterSlot('space', { on }); document.getElementById('mstAmount').dispatchEvent(new Event('input')); }", on == "true")
            await pg.wait_for_timeout(120); mid = await pg.evaluate(look); await pg.wait_for_timeout(1000); flips.append([mid[4], await pg.evaluate(look)])
        check(flips == [[True, [True, "21px", "1", "0.82", False]], [True, [False, "4px", "0", "0", False]]], f"the chain's line runs into the ring of a slot that is on ({flips})")
        await pg.click('#msChain .ms-node[data-slot="width"]')
        check(await pg.evaluate("[...document.querySelectorAll('#msCards .ms-card.open')].map((c) => c.dataset.slot).join()") == "width" and [c[0] for c in await pg.evaluate(CH) if c[2]] == ["width"], "clicking a name in the chain opens its card and marks it")
        amt = await pg.evaluate("app.player.mastering.amount")
        await pg.evaluate("(() => { const a = document.getElementById('mstAmount'); a.value = 0.25; a.dispatchEvent(new Event('input', { bubbles: true })); })()")
        half = (await pg.evaluate(CH))[2][3]
        check(abs(half - ch[2][3] / 4) < 0.01, f"AMOUNT at 25%: the chain is dimmer too ({half} of {ch[2][3]})")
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
        rv = "(() => { const b = document.getElementById('msRevert'); return [b.classList.contains('edited'), b.getAttribute('aria-disabled'), !!b.querySelector('svg'), getComputedStyle(b).color, b.textContent.trim(), b.title.split(':')[0]]; })()"
        await pg.mouse.move(2, 2); r1 = await pg.evaluate(rv)
        await pg.click("#msRevert"); await pg.mouse.move(2, 2); r2 = await pg.evaluate(rv)
        check(r1[:3] == [True, "false", True] and r2[:3] == [False, "true", True] and r1[3] != r2[3] and r1[4] == "" and r1[5] == r2[5] == "Revert to preset", f"Revert is an icon that lights up when the preset is edited ({r1}, {r2})")
        check(await pg.evaluate("app.player.masteringEdited()") is False, "Revert to preset")
        await pg.evaluate("app.player.setMix({ v: 1, mastering: { preset: 'tape', amount: 0.8 } })")
        st = await pg.evaluate("app.player._masterStack().map((s) => s.module).join()")
        check(st == "ButterComp2,ToTape6,ADClip8", f"an older mix with only a preset gets that preset's stack ({st})")
        # the arrow keys: left and right go through the cards, up and down switch the open one on and off
        await pg.click('#msChain .ms-node[data-slot="tone"]')
        now = "[[...document.querySelectorAll('.ms-card.open')].map((c) => c.dataset.slot).join(), app.player.mastering.stack[document.querySelector('.ms-card.open').dataset.slot].on]"
        seen = []
        for k in ["ArrowUp", "ArrowDown", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "ArrowRight", "ArrowDown", "ArrowUp"]:
            await pg.keyboard.press(k); seen.append(await pg.evaluate(now))
        check([s[0] for s in seen] == ["tone"] * 4 + ["limit", "tone"] + ["space"] * 3 and [seen[i][1] for i in (0, 1, 2, 3, 7, 8)] == [True, False, False, True, False, True], f"arrow keys in the stack ({seen})")
        await pg.click('.ms-card[data-slot="space"] .pk >> nth=0')
        v0 = await pg.evaluate("JSON.stringify(app.player.mastering.stack.space)"); await pg.keyboard.press("ArrowDown"); s = await pg.evaluate(now)
        check(s == ["space", True] and await pg.evaluate("JSON.stringify(app.player.mastering.stack.space)") != v0, "on a knob, the arrows turn the knob")
        await pg.click('#msChain .ms-node[data-slot="space"]'); await pg.keyboard.press("ArrowDown"); s = await pg.evaluate(now)
        p0 = await pg.evaluate("app.player.playing"); await pg.keyboard.press("Space"); await pg.wait_for_timeout(300); p1 = await pg.evaluate("app.player.playing"); await pg.keyboard.press("Space")
        check(s == ["space", False] and bool(p0) != bool(p1), f"after a click on the chain: the arrows switch again, and Space plays ({s}, {p0} {p1})")
        await pg.click('.ms-card[data-slot="space"] [data-act="power"]'); await pg.keyboard.press("ArrowDown"); s1 = await pg.evaluate(now)
        await pg.click('#msChain .ms-node[data-slot="width"]', modifiers=["Shift"]); await pg.keyboard.press("ArrowUp")
        both = "['space', 'width'].map((x) => app.player.mastering.stack[x].on)"
        s2 = await pg.evaluate(both); await pg.keyboard.press("ArrowDown")
        check(s1 == ["space", False] and s2 == [True, True] and await pg.evaluate(both) == [False, False], f"arrows right after the ON button, and with two cards open ({s1}, {s2})")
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
        # the names on the bars show the keys in their tooltip, one per line
        tips = []
        for sel in [".ms-bar .bar-name", ".ip-bar .bar-name"]:
            await pg.locator(sel).scroll_into_view_if_needed(); await pg.wait_for_timeout(200) # scrolling hides a tooltip
            await pg.hover(sel); await pg.wait_for_timeout(500)
            tips.append(await pg.evaluate("(() => { const t = document.querySelector('.tip'); return [t.classList.contains('show'), t.innerText, t.offsetHeight]; })()"))
            await pg.screenshot(path=f"/tmp/keys{len(tips)}.png")
        check(all(t[0] and t[2] > 17 * t[1].count("\n") for t in tips) and "Esc: close" in tips[0][1] and "Ctrl+S" in tips[1][1]
              and await pg.locator(".ms-bar .bar-name svg").count() == 1, f"MASTERING has an icon; the tooltips list the keys ({[t[1].count(chr(10)) + 1 for t in tips]} lines)")
        # moving inside a name with a tooltip (icon to text), out to the bar around it and back, a click: never the browser's own tooltip
        native = "(() => { let x = document.querySelector('.bar-name:hover, .ip-bar:hover'); const t = []; for (; x; x = x.parentElement) if (x.title) t.push(x.title.slice(0, 20)); return [t, document.querySelector('.tip').classList.contains('show'), document.querySelector('.tip').innerText.slice(0, 17)]; })()"
        steps = []
        for sel, act in [(".ip-bar .bar-name svg", ""), (".ip-bar .bar-name b", ""), (".ip-bar .ip-sum", ""), (".ip-bar .bar-name b", ""), (".ip-bar .bar-name svg", "click"), (".ip-bar .bar-name b", "click")]:
            await pg.hover(sel)
            if act: await pg.mouse.down(); await pg.mouse.up()
            await pg.wait_for_timeout(450); steps.append(await pg.evaluate(native))
        await pg.mouse.move(2, 2); await pg.wait_for_timeout(100)
        back = await pg.evaluate("[document.querySelector('.ip-bar').title, document.querySelector('.ip-bar .bar-name').title.slice(0, 17), document.querySelector('.tip').classList.contains('show')]")
        check(all(not s[0] for s in steps) and [s[2] for s in steps[:4]] == ["Keys for the song"] * 2 + ["Show all details "] + ["Keys for the song"] and all(s[1] for s in steps[:4]) and back == ["Show all details and edit the song info", "Keys for the song", False],
              f"a tooltip inside another: ours, never the browser's own ({steps}, {back})")
        # the song info folds out over the stack; Esc closes the one on top first
        await pg.click(".ip-bar"); await pg.wait_for_timeout(350)
        top = await pg.evaluate("""() => { const a = document.querySelector('.ip-body').getBoundingClientRect(), s = document.getElementById('mstStack').getBoundingClientRect();
          const y = (Math.max(a.top, s.top) + Math.min(a.bottom, s.bottom)) / 2;
          return [a.bottom > s.top, !!document.elementFromPoint(a.left + a.width / 2, y).closest('.ip-body')]; }""")
        await pg.screenshot(path="/tmp/stack_info.png")
        await pg.keyboard.press("Escape")
        check(top == [True, True] and await pg.is_visible("#mstStack") and await pg.is_hidden(".ip-body"), f"the song info lies over the stack, and Esc closes it first ({top})")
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
        # the backlit windows: one per open card, drawn from the song or a test sound, and the MASTERING panel is lit
        if await pg.evaluate("document.getElementById('mstStack').hidden"): await pg.click("#mstOpen")
        await pg.evaluate("() => { for (const s of ['tone', 'space', 'glue', 'colour', 'width', 'limit']) app.player.setMasterSlot(s, { on: false }); }")
        says = {}
        for slot, mod, vals in [("tone", "Baxandall2", {"Treble": 0.6}), ("tone", "Weight", {"Freq": 0.44, "Weight": 0}), ("space", "Chamber2", {"Wet": 0.24}), ("colour", "ToTape6", {"Input": 0.7}),
                                ("glue", "ButterComp2", {"Compress": 0.6}), ("width", "Wider", {"Width": 0.8}), ("limit", "ADClip8", {"Boost": 0, "Mode": 2 / 7}), ("limit", "ADClip8", {"Boost": 1, "Mode": 0})]:
            await pg.evaluate(put, [slot, mod, vals]); await pg.evaluate("(s) => document.querySelector(`.ms-node[data-slot=${s}]`).click()", slot)
            await pg.evaluate("() => { app.player.seek(1); app.player.playing || app.player.play(); }"); await pg.wait_for_timeout(1300)
            says[f"{slot} {mod} {len(says)}"] = await pg.evaluate("""(s) => { const w = document.querySelector(`.mv[data-slot=${s}]`), d = [...w.querySelectorAll('path')].filter((e) => e.style.display !== 'none').map((e) => e.getAttribute('d')).join('');
              return [w.querySelector('.mv-read').textContent, d.length > 300 && !/NaN|Infinity/.test(d)]; }""", slot)
            await pg.evaluate("(s) => app.player.setMasterSlot(s, { on: false })", slot)
        said = [v[0] for v in says.values()]
        check(all(v[1] for v in says.values()) and said[0].startswith("+") and said[1].startswith("Flat") and said[2].startswith("Gone in") and "flattened" in said[3] and "olds" in said[4]
              and said[5].startswith("Wider") and ("orange" in said[6] or "silent" in said[6]) and said[7].startswith("Cuts up to"), f"the windows show what each slot does {says}")
        # paused: the song sinks out of the windows, the measured curve stays
        look = """(s) => { const w = document.querySelector(`.mv[data-slot=${s}]`); return [w.querySelector('.mv-read').textContent, [...w.querySelectorAll('path')].filter((e) => e.style.display !== 'none' && +e.style.opacity > 0 && e.getAttribute('d').length > 300).length]; }"""
        sunk = {}
        for slot in ("tone", "glue", "width", "limit"):
            await pg.evaluate("(s) => { app.player.setMasterSlot(s, { on: true }); if (!document.querySelector(`.mv[data-slot=${s}]`)) document.querySelector(`.ms-node[data-slot=${s}]`).click(); app.player.seek(1); app.player.play(); }", slot)
            await pg.wait_for_timeout(1300); a = await pg.evaluate(look, slot)
            await pg.evaluate("app.player.pause()"); await pg.wait_for_timeout(1000); sunk[slot] = [a, await pg.evaluate(look, slot)]
        t = sunk.pop("tone")
        check(t[1][1] == t[0][1] - 1 and t[1][1] > 0 and all(a[1] > 0 and z == ["Play the song to see it", 0] for a, z in sunk.values()), f"paused, the song sinks out of the windows {t} {sunk}")
        gap = await pg.evaluate("""() => { const h = new MasterView.History(), sig = (at, a) => { const d = new Float32Array(4096).fill(a); return { in: [d, d], out: [d, d], at, rate: 44100 }; };
          for (let i = 0; i < 50; i++) h.push(sig(1 + i * 0.04, 0.5)); const before = h.cols.length; h.push(sig(63, 0.1)); return [before, h.cols.length, h.peak]; }""")
        check(gap[0] > 50 and gap[1] < 5 and gap[2] < 0.11, f"a window that was closed for a while starts afresh, without the old sound {gap}")
        same = []
        for vals in ({"Treble": 0.5, "Bass": 0.499}, {"Treble": 0.75, "Bass": 0.4}):
            await pg.evaluate(put, ["tone", "Baxandall2", vals]); await pg.wait_for_timeout(100)
            await pg.evaluate("() => { if (!document.querySelector('.mv[data-slot=tone]')) document.querySelector('.ms-node[data-slot=tone]').click(); }")
            same.append(await pg.evaluate("[document.querySelector('.ms-node[data-slot=tone] > span').innerText.replace(/\\s+/g, ' ').trim(), [...document.querySelectorAll('.ms-card[data-slot=tone] .pk-value')].map((e) => e.textContent)]"))
        check(all(c.split()[1::2] == [v.replace(" dB", "") for v in k] for c, k in same) and "-0" not in same[0][0].split(), f"the chain writes a value as its card does {same}")
        flat = await pg.evaluate("MasterView.MEASURE.tone((x) => x.map((v) => v * 2)).every((d) => Math.abs(d - 6.02) < 0.05)")
        check(flat, "the tone window measures right: twice as loud is +6 dB at every frequency")
        lit = "[document.getElementById('masterPanel').classList.contains('lit'), document.getElementById('fxBox').classList.contains('back'), !!app.player.nodes.mastering.listening]"
        a = await pg.evaluate(lit); await pg.click("#msClose"); await pg.wait_for_timeout(200); z = await pg.evaluate(lit)
        check(a == [True] * 3 and z == [False] * 3, f"MASTERING is lit and FX dimmed while the stack is open; closed, nothing is measured {a} {z}")
        check(not errors, f"no page errors {errors}")
        await b.close()
    srv.shutdown()
    print("\nRESULT:", "FAILED" if check.failed else "ALL PASSED")
    sys.exit(1 if check.failed else 0)

if __name__ == "__main__":
    asyncio.run(main())
