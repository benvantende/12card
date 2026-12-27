# The buttons themselves: "Open SD card…" really clicked (the other tests load a test card directly), every visible
# button pressed once, the keyboard shortcuts, and no function name used twice in a script (the second would silently
# replace the first).
#   python3 tests/ui_test.py
import asyncio, collections, functools, glob, http.server, os, re, sys, threading
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from trim_e2e import BUILD, APP, CHROME, check   # the same fake card (song CUTME)

SKIP = {"openBtn", "installBtn", "busyReload"}   # opening is tested on its own; the others leave the page

async def main():
    twice = []
    for f in sorted(glob.glob(os.path.join(APP, "*.js"))):
        names = re.findall(r"^( {0,4})(?:async )?function\*? +([\w$]+)", open(f, encoding="utf-8").read(), re.M)
        twice += [f"{os.path.basename(f)}: {n}" for (pad, n), c in collections.Counter(names).items() if c > 1 and len(pad) <= 2]
    check(not twice, f"no function name used twice {twice}")

    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8776), functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url, booted = "http://127.0.0.1:8776/index.html", "!document.getElementById('lcd').classList.contains('booting')"
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--autoplay-policy=no-user-gesture-required"])
        pg = await b.new_page(viewport={"width": 1440, "height": 1000})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("dialog", lambda d: asyncio.ensure_future(d.dismiss()))
        await pg.goto(url); await pg.wait_for_function(booted, timeout=20000)
        await pg.evaluate(BUILD)
        name = await pg.evaluate("window.__card.name")

        # a fresh page, and the card opened with the button (only the browser's own folder window is replaced)
        await pg.reload(); await pg.wait_for_function(booted, timeout=20000)
        await pg.evaluate("() => { window.showDirectoryPicker = async () => { throw new DOMException('cancelled', 'AbortError'); }; }")
        await pg.click("#openBtn"); await pg.wait_for_timeout(200)
        check(await pg.evaluate("!app.state.card"), "Open SD card, then Cancel: nothing happens")
        await pg.evaluate("(n) => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(n); }", name)
        await pg.click("#openBtn")
        await pg.wait_for_selector('.song-item[data-folder="CUTME"]', timeout=10000)
        check(await pg.evaluate("app.state.card.songs.length") == 1, "Open SD card: the card opens and shows its song")

        await pg.click('#notice .nt-actions button:has-text("Later")')   # the tip after opening a card

        # every visible button once; windows that open are closed again
        close = """() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); }"""
        await pg.evaluate(close)
        await pg.click('.song-item[data-folder="CUTME"]'); await pg.wait_for_timeout(400)
        ids = await pg.evaluate("[...document.querySelectorAll('button[id]')].filter((e) => e.offsetParent && !e.disabled && !e.closest('dialog, [inert]')).map((e) => e.id)")
        pressed, stuck = 0, []
        for i in [i for i in ids if i not in SKIP]:
            before = len(errors)
            try:
                if not await pg.locator("#" + i).is_visible() or await pg.locator("#" + i).is_disabled(): continue
                await pg.locator("#" + i).click(timeout=1500); pressed += 1
            except Exception as e: stuck.append(i + ': ' + ' '.join(str(e).split())[-300:])
            await pg.wait_for_timeout(60); await pg.evaluate(close)
            for w in ("#mstStack", "#plugWin"):
                if await pg.is_visible(w): await pg.click("#msClose" if w == "#mstStack" else "#pwClose")
            if len(errors) > before: stuck.append(f"{i}: {errors[-1]}")
        check(pressed > 15 and not stuck, f"{pressed} buttons pressed, each without an error {stuck}")

        # the track overview: remembered outlines come back at once, but not when the sound is another one
        r = await pg.evaluate('''async () => {
          const make = (from, to) => { const a = new Uint8Array(3 * 441000); for (let i = from; i < to; i++) { a[3 * i + 1] = i * 7; a[3 * i + 2] = (i % 100) - 50; } return a; };
          const track = (a) => ({ file: new File([a], 'OUTLINE.wav', { lastModified: 5 }), dataOffset: 0, frames: 441000, bitsPerSample: 24, sampleRate: 44100 });
          const el = document.createElement('div'); el.style.cssText = 'width:600px;height:100px'; document.body.append(el);
          const P = { tracks: [], duration: 10, position: 0, sampleRate: 44100, mode: 'multi' };
          const T = new TrackMap(el, P, [{ id: '1', tracks: [0] }]), out = [];
          // half A, half B, then two short sounds that the first slices miss (between points 7 and 22 of 240)
          for (const a of [make(0, 220000), make(0, 220000), make(220000, 441000), make(22000, 30000), make(50000, 60000)]) {
            P.tracks = [track(a)];
            const p = T.show({}, []), atOnce = !!T.levels[0], waiting = !T.wait.hidden;
            await p; out.push([atOnce, waiting, !T.wait.hidden, T.levels[0].findIndex((v) => v > 0.3), T.levels[0].findLastIndex((v) => v > 0.3)]);
          }
          // the colour in the middle of a loud track: grey when it has just been read, green a second later
          localStorage.removeItem('tmm.outlines');
          const px = () => { const c = el.querySelector('canvas'), d = c.getContext('2d').getImageData(200, 57, 1, 1).data; return [d[0], d[1], d[2]]; };
          const a = make(0, 441000); a[9] = 1; const t = track(a); t.file = new File([a], 'NEW.wav', { lastModified: 6 });
          P.tracks = [t]; await T.show({}, []); const c0 = px(); await new Promise((r) => setTimeout(r, 1200)); window.__fade = [c0, px()];
          el.remove(); return out; }''')
        fade = await pg.evaluate("window.__fade")
        check(max(fade[0]) - min(fade[0]) < 60 < fade[1][1] - fade[1][0], f"overview: a new track comes in light grey and turns green {fade}")
        check(not r[0][0] and r[0][1] and not r[0][2], f"overview: the moving placeholder shows until there is an outline {r[0]}")
        check(r[1][0] and r[1][3:] == r[0][3:], f"overview: a known track is drawn at once {r[1]}")
        check(r[2][3] > 110 and r[3][4] < 20 and 24 < r[4][3] < 30, f"overview: same name, size and date but another sound is read again {r[2:]}")

        # shortcuts
        await pg.evaluate("app.player.stop()")
        for k in ["m", "]", "[", "Escape", " ", " ", "ArrowRight", "ArrowLeft", "Home"]:
            await pg.keyboard.press(k); await pg.wait_for_timeout(60)
        check(not errors, f"no page errors {errors}")

        # a browser without the folder window: the plain folder choice instead
        await pg.evaluate("() => { delete window.showDirectoryPicker; delete Window.prototype.showDirectoryPicker; }")
        async with pg.expect_file_chooser(timeout=5000) as fc: await pg.click("#openBtn")
        check((await fc.value) is not None, "without the folder window: Open SD card asks for a folder the plain way")
        await b.close()
    srv.shutdown()
    print("\nRESULT:", "FAILED" if check.failed else "ALL PASSED")
    sys.exit(1 if check.failed else 0)

asyncio.run(main())
