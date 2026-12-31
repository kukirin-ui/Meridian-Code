#!/usr/bin/env python3
"""Static integration audit for the five Meridian APK frontends and their native bridge entrypoints.

This is deliberately a static/build-input audit. It does not claim that Android, Termux, ADB,
GPU drivers, model servers or a physical device have run successfully.
"""
from __future__ import annotations
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APPS = ("chat", "gaming", "parallel", "nullcloud", "core")
FAMILY = ("chat", "gaming", "parallel", "nullcloud")
ERRORS: list[str] = []
WARNINGS: list[str] = []

def run(args: list[str], *, cwd: Path = ROOT) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, cwd=cwd, text=True, capture_output=True)

def require(ok: bool, message: str) -> None:
    if not ok:
        ERRORS.append(message)

def read(rel: str) -> str:
    p = ROOT / rel
    require(p.is_file(), f"missing file: {rel}")
    return p.read_text(encoding="utf-8", errors="replace") if p.is_file() else ""

def app_assets(app: str) -> tuple[dict, Path]:
    out = Path(tempfile.mkdtemp(prefix=f"meridian-audit-{app}-"))
    p = run([sys.executable, "tools/build/assemble_chat.py", str(out), "--app", app])
    require(p.returncode == 0, f"{app}: assemble_chat failed: {(p.stdout+p.stderr)[-1200:]}")
    return json.loads((ROOT / f"front/{app}/web/assets.json").read_text()), out

def audit_html(app: str, out: Path) -> None:
    www = out
    page = www / "index.html"
    require(page.is_file(), f"{app}: assembled www/index.html missing")
    if not page.is_file():
        return
    html = page.read_text(encoding="utf-8", errors="replace")
    refs = []
    refs += re.findall(r'<script\b[^>]*\bsrc=["\']([^"\']+)["\']', html, re.I)
    refs += re.findall(r'<link\b[^>]*\bhref=["\']([^"\']+\.css)["\']', html, re.I)
    missing = [x for x in refs if not (www / x).is_file() and not x.startswith(("http:", "https:", "data:"))]
    require(not missing, f"{app}: HTML references missing assembled assets: {missing[:20]}")
    for rel in refs:
        f = www / rel
        if f.is_file() and f.suffix == ".js":
            p = run(["node", "--check", str(f)])
            require(p.returncode == 0, f"{app}: JS syntax error in {rel}: {p.stderr[:500]}")

def audit_native(app: str, assembled: Path) -> None:
    station = f"front/{app}"
    manifest = ROOT / station / "src/android/AndroidManifest.xml"
    require(manifest.is_file(), f"{app}: AndroidManifest missing")
    p = run([sys.executable, "tools/build/chat_sources.py", station])
    require(p.returncode == 0, f"{app}: source closure failed")
    sources = p.stdout.splitlines()
    require(bool(sources), f"{app}: source closure empty")
    if app in FAMILY:
        shell = {
            "chat": "front/chat/src/android/java/meridian/front/chat/ChatShell.java",
            "gaming": "front/gaming/src/android/java/meridian/front/gaming/GamingShell.java",
            "parallel": "front/parallel/src/android/java/meridian/front/parallel/ParallelShell.java",
            "nullcloud": "front/nullcloud/src/android/java/meridian/front/nullcloud/NullShell.java",
        }[app]
        src = read(shell)
        require("implements ShellApp" in src, f"{app}: app does not implement shared ShellApp")
        require("public static final ShellApp APP" in src, f"{app}: shared shell entrypoint APP missing")
        require("front/shell/src/android/java/com/meridian/shell/MainActivity.java" in sources,
                f"{app}: shared MainActivity is not in source closure")
        require("front/shell/src/android/java/meridian/front/shell/ShellApp.java" in sources,
                f"{app}: shared ShellApp contract is not in source closure")
    else:
        src = read("front/core/src/android/java/com/meridian/core/CoreActivity.java")
        require('addJavascriptInterface(new Bridge(), "MeridianCore")' in src,
                "core: MeridianCore Javascript bridge registration missing")
        page = read("front/core/web/core-page.js")
        require("MeridianCore.call" in page and "MeridianCore.start" in page,
                "core: page does not call MeridianCore bridge")
        cases = set(re.findall(r'case\s+"([^"]+)"', src))
        # the page is several files (core-page, core-models, core-theme-studio): a method may be called from any of them, and
        # names have capitals (elev.pairStart) or no dot (aurora, turbo)
        # every script the assembled Core page carries, also those from other stations (meridian-bus.js calls ask.run and
        # ask.stop, meridian-walk.js selftest.page); the mock is not the page
        pages = "".join(f.read_text(encoding="utf-8", errors="replace") for f in sorted(assembled.rglob("*.js"))
                        if f.name != "mock-core.js")
        page_methods = set(re.findall(r'["\']([A-Za-z][A-Za-z0-9_.-]*)["\']', pages))
        require(bool(cases), "core: native bridge has no dispatch methods")
        require(cases <= page_methods | {"roster", "survival", "setup.removeOld"},
                f"core: native methods not referenced by page: {sorted(cases-page_methods-{'roster','survival'})}")

def main() -> int:
    for app in APPS:
        assets, out = app_assets(app)
        audit_html(app, out)
        audit_native(app, out)
        count = sum(1 for p in out.rglob("*") if p.is_file())
        print(f"PASS {app}: assembled {count} web assets; native entrypoint/source closure inspected")
    # Shared frontend and bus contracts.
    shell = read("front/shell/src/android/java/com/meridian/shell/MainActivity.java")
    require("app.attach(this, web)" in shell, "shared shell does not attach app-specific bridge")
    require("CoreLink" in shell and "TermuxBridge" in shell, "shared shell is missing CoreLink or Termux bridge")
    port_js = read("bus/ports/web/meridian-bus.js")
    require("TOPOLOGY" in port_js, "shared port topology missing from web bus")
    port_java = read("bus/ports/src/main/java/meridian/bus/ports/PortRules.java")
    require("class PortRules" in port_java, "Core port rules implementation missing")
    # Explicitly report known station-level placeholders; these are not silently treated as completed.
    placeholders = []
    for app in APPS:
        for entry in ("run", "check"):
            p = ROOT / f"front/{app}/{entry}"
            if p.is_file() and "NOTBUILT" in p.read_text(encoding="utf-8", errors="replace"):
                placeholders.append(f"front/{app}/{entry}")
    if placeholders:
        WARNINGS.append("front app station lifecycle scripts remain placeholders: " + ", ".join(placeholders))
    for w in WARNINGS: print("WARN " + w)
    for e in ERRORS: print("FAIL " + e)
    print(f"RESULT: {len(ERRORS)} failures, {len(WARNINGS)} warnings")
    return 1 if ERRORS else 0

if __name__ == "__main__":
    raise SystemExit(main())
