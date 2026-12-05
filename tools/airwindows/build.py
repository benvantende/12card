#!/usr/bin/env python3
"""
Build Airwindows effects for 12card's FX 1: compiles each plugin's own C++ to WebAssembly with plain clang
(no Emscripten, no SDK) and writes plugins/<name>.js, which holds the WebAssembly (base64, so it also loads
from a double-clicked index.html) plus the plugin's parameter names and defaults.

  python3 tools/airwindows/build.py /path/to/airwindows Galactic [MorePlugins …]

The Airwindows source: https://github.com/airwindows/airwindows (MIT licence, Chris Johnson). Only
plugins/LinuxVST/src/<Name>/ is needed. Needs clang and wasm-ld (Ubuntu: apt install clang lld) and node.
"""
import base64, json, os, re, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(APP, "plugins")

# what 12card says about each plugin (the rest comes from the plugin itself)
ABOUT = json.load(open(os.path.join(HERE, "plugins.json")))

META_JS = r"""
const fs = require('fs');
const bytes = fs.readFileSync(process.argv.at(-1));
const math = {}; for (const k of Object.getOwnPropertyNames(Math)) if (typeof Math[k] === 'function') math[k] = Math[k];
math.log10 = Math.log10; math.fmod = (a, b) => a % b;
WebAssembly.instantiate(bytes, { math }).then(({ instance }) => {
  const x = instance.exports, mem = () => new Uint8Array(x.memory.buffer);
  const str = (p) => { const m = mem(); let s = ''; while (m[p]) s += String.fromCharCode(m[p++]); return s; };
  x.create(44100);
  const params = [];
  for (let i = 0; i < x.numParams(); i++) params.push({ name: str(x.paramName(i)), def: Math.round(x.getParam(i) * 1e6) / 1e6, label: str(x.paramLabel(i)) });
  // sanity: a click through it must come out finite
  const L = new Float64Array(x.memory.buffer, x.bufInL(), 128), R = new Float64Array(x.memory.buffer, x.bufInR(), 128);
  L.fill(0); R.fill(0); L[0] = R[0] = 0.5;
  let finite = true;
  for (let b = 0; b < 400; b++) { x.process(128); const o = new Float64Array(x.memory.buffer, x.bufOutL(), 128); for (const v of o) if (!isFinite(v)) finite = false; L.fill(0); R.fill(0); }
  console.log(JSON.stringify({ params, finite }));
});
"""

def build(src_root, name):
    src = os.path.join(src_root, "plugins", "LinuxVST", "src", name)
    if not os.path.isdir(src): sys.exit(f"{name}: no {src}")
    tmp = tempfile.mkdtemp(prefix="aw-")
    files = []
    for f in os.listdir(src):
        if f.endswith((".cpp", ".h")):
            text = open(os.path.join(src, f), encoding="latin-1").read()
            # long double literals (dither constants) would need 128-bit float helpers; a double is plenty
            text = re.sub(r"(\d(?:\.\d*)?(?:e[-+]?\d+)?)l\b", r"\1", text)
            open(os.path.join(tmp, f), "w", encoding="latin-1").write(text)
            if f.endswith(".cpp"): files.append(os.path.join(tmp, f))
    wasm = os.path.join(tmp, name + ".wasm")
    cmd = ["clang++", "--target=wasm32", "-O2", "-std=c++17", "-nostdlib", "-nostdinc++", "-ffreestanding",
           "-fno-exceptions", "-fno-rtti", "-fvisibility=hidden", "-Wno-everything",
           "-I", os.path.join(HERE, "shim"), "-I", tmp, f"-DPLUG={name}", f'-DPLUG_H="{name}.h"',
           "-Wl,--no-entry", "-Wl,--export-dynamic", "-Wl,--initial-memory=8388608", "-Wl,-z,stack-size=131072",
           "-o", wasm, os.path.join(HERE, "wrap.cpp")] + files
    subprocess.run(cmd, check=True)
    meta = json.loads(subprocess.run(["node", "-e", META_JS, wasm], check=True, capture_output=True, text=True).stdout)
    if not meta["finite"]: sys.exit(f"{name}: produced NaN/Infinity on a test click")
    about = ABOUT.get(name, {})
    entry = {
        "id": name, "name": about.get("name", name), "by": "Airwindows", "kind": about.get("kind", ""), "use": about.get("use", ["fx"]),
        "description": about.get("description", ""), "main": about.get("main", 0),
        "params": [dict(p, **(about.get("params", {}).get(p["name"], {}))) for p in meta["params"]],  # def/show/hint from plugins.json
        "licence": "MIT, Copyright (c) 2018 Chris Johnson (Airwindows)",
        "source": f"https://github.com/airwindows/airwindows/tree/master/plugins/LinuxVST/src/{name}",
        "wasm": base64.b64encode(open(wasm, "rb").read()).decode(),
    }
    os.makedirs(OUT, exist_ok=True)
    out = os.path.join(OUT, name.lower() + ".js")
    with open(out, "w") as f:
        f.write(f"// {name} by Airwindows (Chris Johnson), MIT licence. Built for 12card by tools/airwindows/build.py from\n")
        f.write(f"// {entry['source']}\n// Don't edit: run the build again.\n")
        f.write("(globalThis.PLUG12 = globalThis.PLUG12 || {})[" + json.dumps(name) + "] = " + json.dumps(entry) + ";\n")
    shutil.rmtree(tmp)
    print(f"{name}: {len(meta['params'])} parameters, {os.path.getsize(out) // 1024} KB → {os.path.relpath(out, APP)}")

if __name__ == "__main__":
    if len(sys.argv) < 3: sys.exit(__doc__)
    for n in sys.argv[2:]: build(sys.argv[1], n)
