#!/usr/bin/env python3
"""Many exports in one session: every one must have sound (the plugins are released after each), and an export
whose plugins can't start must stop with a message instead of giving a silent file.
Run from the app folder: python3 tests/export_many_e2e.py"""
import asyncio, functools, http.server, os, sys, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.async_api import async_playwright
from trim_e2e import BUILD, CHROME
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPY = """{ const N = window.AudioWorkletNode; window.breakPlugins = false;
  window.AudioWorkletNode = class extends N { constructor(c, n, o) { if (window.breakPlugins) o.processorOptions.mod = 'broken'; super(c, n, o); } }; }"""
bad = []
def check(ok, text):
    print("PASS" if ok else "FAIL", text)
    if not ok: bad.append(text)

async def main():
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8779), functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--autoplay-policy=no-user-gesture-required"])
        pg = await b.new_page()
        await pg.add_init_script(SPY)
        await pg.goto("http://127.0.0.1:8779/index.html")
        await pg.wait_for_function("!document.getElementById('lcd').classList.contains('booting')", timeout=20000)
        await pg.evaluate(BUILD); await pg.click('.song-item[data-folder="CUTME"]'); await pg.wait_for_timeout(500)
        silent = await pg.evaluate("""async () => { const ids = CFG12.mastering.presets.map((p) => p.id), bad = [];
          for (let i = 0; i < 50; i++) { app.player.setMastering('preset', ids[i % ids.length]);
            try { if (!((await app.player.renderMix()).peak > 0)) bad.push(i); } catch (e) { bad.push(i + ' ' + e.message); } }
          return bad; }""")
        check(not silent, f"50 exports in a row all have sound {silent[:3]}")
        r = await pg.evaluate("""async () => { window.breakPlugins = true;
          try { await app.player.renderMix(); return 'no message'; } catch (e) { return e.message; } finally { window.breakPlugins = false; } }""")
        check("could not start" in r, f"plugins that can't start: the export stops with a message ({r})")
        # live: the sound goes around a plugin that can't start, and the app says so
        await pg.evaluate("() => { app.player.play(); }"); await pg.wait_for_timeout(300)
        await pg.evaluate("() => { app.player.setMastering('preset', null); window.breakPlugins = true; app.player.setMastering('preset', 'punch'); }")
        await pg.wait_for_timeout(1000)
        txt = await pg.evaluate("document.body.innerText")
        r = await pg.evaluate("app.player.nodes ? app.player.nodes.mastering.failed().length : -1")
        check("could not start" in txt and r == 3, f"while playing: a message, and the failed plugins are known ({r})")
        await b.close()
    srv.shutdown()
    print("\nRESULT:", "FAILED" if bad else "ALL PASSED"); sys.exit(1 if bad else 0)
asyncio.run(main())
