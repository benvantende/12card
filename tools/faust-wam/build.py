#!/usr/bin/env python3
"""
Turn Faust-made Web Audio Modules (from wam-community) into 12card FX 1 plugins: takes each module's
WebAssembly and its control list (the Faust JSON inside its Node.js) and writes plugins/<name>.js.
Only modules whose licence lets them ship with 12card (GPL-3.0-or-later compatible) are listed in plugins.json,
and their Faust source goes into tools/faust-wam/src/ (the GPL asks for the source next to the compiled code).

  python3 tools/faust-wam/build.py /path/to/wam-community/plugins/wimmics
"""
import base64, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(os.path.dirname(HERE))
ABOUT = json.load(open(os.path.join(HERE, "plugins.json")))

def walk(items, out):
    for x in items:
        if "items" in x: walk(x["items"], out)
        else: out.append(x)
    return out

def build(root, folder, about):
    d = os.path.join(root, folder)
    src = open(os.path.join(d, "Node.js"), encoding="utf-8").read()
    j = json.loads(re.search(r"function getJSON\w*\(\) \{\s*return '([^']*)'", src).group(1))
    params = []
    for x in walk(j["ui"], []):
        if x["type"] not in ("hslider", "vslider", "nentry", "checkbox"): continue
        if x["label"].lower().endswith("bypass"): continue
        meta = {k: v for m in x.get("meta", []) for k, v in m.items()}
        o = about.get("params", {}).get(x["label"], {})
        lo, hi = float(x.get("min", 0)), float(x.get("max", 1))
        init = float(o.get("init", x.get("init", 0)))
        log = o.get("log", meta.get("scale") == "log")
        boolean = x["type"] == "checkbox" or "boolean" in meta
        t = 0 if hi == lo else ((__import__("math").log(init / lo) / __import__("math").log(hi / lo)) if log else (init - lo) / (hi - lo))
        p = {"name": x["label"], "def": round(t, 6),
             "faust": {"index": x["index"], "min": lo, "max": hi, "step": float(x.get("step", 0) or 0),
                       "log": log, "unit": o.get("unit", meta.get("unit", "")), "bool": boolean, "int": "integer" in meta}}
        if o.get("show"): p["show"] = o["show"]
        if o.get("hint"): p["hint"] = o["hint"]
        # the module's own order: Faust [1] [2] … in the label metadata, or the OWL pedal's PARAMETER_A, B, …
        order = next((int(k) for k in meta if k.isdigit()), None)
        if order is None and "OWL" in meta: order = ord(meta["OWL"][-1]) - 64
        p["_order"] = order if order is not None else 99
        params.append(p)
    if about.get("order"): params.sort(key=lambda p: about["order"].index(p["name"]) if p["name"] in about["order"] else 99)
    else: params.sort(key=lambda p: p["_order"])
    for p in params: del p["_order"]
    wasm = open(os.path.join(d, about["file"] + ".wasm"), "rb").read()
    entry = {
        "id": about["id"], "name": about["name"], "by": "Faust / Web Audio Modules", "kind": about["kind"], "engine": "faust",
        "description": about["description"], "main": 0, "params": params,
        "licence": about["licence"], "source": about["source"],
        "faust": {"size": j["size"], "inputs": j["inputs"], "outputs": j["outputs"]},
        "wasm": base64.b64encode(wasm).decode(),
    }
    out = os.path.join(APP, "plugins", about["id"].lower() + ".js")
    with open(out, "w") as f:
        f.write(f"// {about['name']}: {about['licence']}. From {about['source']}\n// Built for 12card by tools/faust-wam/build.py. Don't edit: run the build again.\n")
        f.write("(globalThis.PLUG12 = globalThis.PLUG12 || {})[" + json.dumps(about["id"]) + "] = " + json.dumps(entry) + ";\n")
    print(f"{about['id']}: {len(params)} controls, {os.path.getsize(out) // 1024} KB → {os.path.relpath(out, APP)}")

if __name__ == "__main__":
    if len(sys.argv) < 2: sys.exit(__doc__)
    for folder, about in ABOUT.items(): build(sys.argv[1], folder, about)
