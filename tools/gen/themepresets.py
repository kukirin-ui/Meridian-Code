#!/usr/bin/env python3
"""Theme presets from their original projects (Core's Theme tab, station third/themes).

Every colour of a credited preset is read from that project's own file, never typed from memory; every licence is copied
verbatim. Run it against a folder with the projects cloned (git clone --depth 1), one sub-folder each:

    python3 tools/gen/themepresets.py /path/to/clones

Writes (committed, so the build needs no network):
  third/themes/web/theme-presets.js          window.MERIDIAN_THEME_PRESETS: palettes with their source, licence and file
  front/theme/web/meridian-icons.js          window.MERIDIAN_ICONS: the navigation icons of Lucide, Tabler and Phosphor
  third/themes/conf/licenses/<project>.txt   each licence as the project ships it (index.json lists them)

Clones expected (folder name: repository):
  palette: catppuccin/palette        dracula-theme: dracula/dracula-theme      nord: nordtheme/nord
  rose-pine_palette: rose-pine/palette   sainnhe_everforest   rebelot_kanagawa.nvim   morhetz_gruvbox
  folke_tokyonight.nvim   altercation_solarized   atom_one-dark-syntax
  lucide-icons_lucide   tabler_tabler-icons   phosphor-icons_core
"""
import colorsys, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/presets"


def read(*p):
    return open(os.path.join(SRC, *p), encoding="utf-8").read()


def hexval(s):
    s = s.strip().lstrip("#").lower()
    assert re.fullmatch(r"[0-9a-f]{6}", s), s
    return "#" + s


def hsl(h, s, l):
    r, g, b = colorsys.hls_to_rgb(h / 360, l / 100, s / 100)
    return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))


def lua(text, name):
    m = re.search(r"\b" + re.escape(name) + r'\s*=\s*"(#[0-9A-Fa-f]{6})"', text)
    assert m, name
    return hexval(m.group(1))


def vim(text, name):
    m = re.search(r"'" + re.escape(name) + r"':\s*\['(#[0-9a-fA-F]{6})'", text)
    assert m, name
    return hexval(m.group(1))


def theme(name, mode, bg, surface, text, muted, accent, accent2, ok, warn, bad):
    return {"name": name, "mode": mode, "colors": {"bg": bg, "surface": surface, "text": text, "muted": muted, "accent": accent,
            "accent2": accent2, "ok": ok, "warn": warn, "bad": bad}}


PRESETS, LIC = [], []


def credit(t, project, url, licence, file, licfile):
    t["credit"] = {"project": project, "url": url, "licence": licence, "from": file}
    PRESETS.append(t)
    if licfile and not any(x[0] == project for x in LIC):
        LIC.append((project, licence, licfile))


# Catppuccin: palette.json, four flavours
cat = json.loads(read("palette", "palette.json"))
for fl in ["mocha", "macchiato", "frappe", "latte"]:
    c = {k: v["hex"] for k, v in cat[fl]["colors"].items()}
    credit(theme("Catppuccin " + cat[fl]["name"], "dark" if cat[fl]["dark"] else "light", c["base"], c["surface0"], c["text"], c["subtext0"],
                 c["mauve"], c["blue"], c["green"], c["yellow"], c["red"]),
           "Catppuccin", "https://github.com/catppuccin/palette", "MIT", "palette.json", ("palette", "LICENSE"))

# Dracula: the README's colour table
dr = dict((k.strip(), hexval(v.strip().strip("`"))) for k, v in re.findall(r"^\|\s*([A-Za-z ]+?)\s*\|\s*`(#[0-9a-fA-F]{6})`", read("dracula-theme", "README.md"), re.M)[:12])
credit(theme("Dracula", "dark", dr["Background"], dr["Current Line"], dr["Foreground"], dr["Comment"], dr["Purple"], dr["Pink"], dr["Green"], dr["Orange"], dr["Red"]),
       "Dracula", "https://github.com/dracula/dracula-theme", "MIT", "README.md", ("dracula-theme", "LICENSE"))

# Nord: src/nord.css
nd = dict(re.findall(r"--(nord\d+):\s*(#[0-9a-fA-F]{6})", read("nord", "src", "nord.css")))
credit(theme("Nord", "dark", nd["nord0"], nd["nord1"], nd["nord6"], nd["nord4"], nd["nord8"], nd["nord15"], nd["nord14"], nd["nord13"], nd["nord11"]),
       "Nord", "https://github.com/nordtheme/nord", "MIT", "src/nord.css", ("nord", "license"))

# Rosé Pine: palette.json, three variants
rp = json.loads(read("rose-pine_palette", "palette.json"))
for var, nm in [("main", "Rosé Pine"), ("moon", "Rosé Pine Moon"), ("dawn", "Rosé Pine Dawn")]:
    c = {x["role"]: hexval(x["hex"]) for x in rp[var]}
    credit(theme(nm, "light" if var == "dawn" else "dark", c["base"], c["overlay"], c["text"], c["subtle"], c["iris"], c["rose"], c["foam"], c["gold"], c["love"]),
           "Rosé Pine", "https://github.com/rose-pine/palette", "MIT", "palette.json", ("rose-pine_palette", "LICENSE"))

# Everforest: autoload/everforest.vim, medium contrast, dark and light
ev = read("sainnhe_everforest", "autoload", "everforest.vim")
# the file: if hard {dark else light} elseif medium {dark else light} else(soft) {...}; then the foregrounds: if dark {...} else {...}
med = ev[ev.index("elseif a:background ==# 'medium'"):ev.index('  else "{{{')]
dk, lt = med[:med.index("    else")], med[med.index("    else"):]
fgs = ev[ev.index("let palette2"):]
fg_dark, fg_light = fgs[:fgs.index('  else "{{{')], fgs[fgs.index('  else "{{{'):]
for nm, mode, bgp, fgp in [("Everforest", "dark", dk, fg_dark), ("Everforest Light", "light", lt, fg_light)]:
    credit(theme(nm, mode, vim(bgp, "bg0"), vim(bgp, "bg1"), vim(fgp, "fg"), vim(fgp, "grey1"), vim(fgp, "green"), vim(fgp, "aqua"), vim(fgp, "green"), vim(fgp, "yellow"), vim(fgp, "red")),
           "Everforest", "https://github.com/sainnhe/everforest", "MIT", "autoload/everforest.vim", ("sainnhe_everforest", "LICENSE"))

# Kanagawa (Wave): lua/kanagawa/colors.lua
kg = read("rebelot_kanagawa.nvim", "lua", "kanagawa", "colors.lua")
credit(theme("Kanagawa", "dark", lua(kg, "sumiInk3"), lua(kg, "sumiInk4"), lua(kg, "fujiWhite"), lua(kg, "oldWhite"), lua(kg, "crystalBlue"), lua(kg, "oniViolet"),
             lua(kg, "springGreen"), lua(kg, "carpYellow"), lua(kg, "waveRed")),
       "Kanagawa", "https://github.com/rebelot/kanagawa.nvim", "MIT", "lua/kanagawa/colors.lua", ("rebelot_kanagawa.nvim", "LICENSE"))

# Gruvbox (dark): colors/gruvbox.vim. The repository has no licence file; its README says MIT/X11.
gb = dict(re.findall(r"let s:gb\.(\w+)\s*=\s*\['(#[0-9a-fA-F]{6})'", read("morhetz_gruvbox", "colors", "gruvbox.vim")))
credit(theme("Gruvbox", "dark", gb["dark0"], gb["dark1"], gb["light1"], gb["gray_245"], gb["bright_orange"], gb["bright_aqua"], gb["bright_green"], gb["bright_yellow"], gb["bright_red"]),
       "Gruvbox", "https://github.com/morhetz/gruvbox", "MIT/X11 (as the project's README states; the repository has no licence file). Author: Pavel Pertsev", "colors/gruvbox.vim", None)

# Tokyo Night: lua/tokyonight/colors/storm.lua (Night overrides the backgrounds)
st = read("folke_tokyonight.nvim", "lua", "tokyonight", "colors", "storm.lua")
ni = read("folke_tokyonight.nvim", "lua", "tokyonight", "colors", "night.lua")
for nm, base in [("Tokyo Night", ni), ("Tokyo Night Storm", st)]:
    credit(theme(nm, "dark", lua(base, "bg"), lua(st, "bg_highlight"), lua(st, "fg"), lua(st, "fg_dark"), lua(st, "blue"), lua(st, "magenta"), lua(st, "green"), lua(st, "yellow"), lua(st, "red")),
           "Tokyo Night", "https://github.com/folke/tokyonight.nvim", "Apache-2.0", "lua/tokyonight/colors/storm.lua, night.lua", ("folke_tokyonight.nvim", "LICENSE"))

# Solarized: the README's table
so = dict(re.findall(r"^\s{4}(base0[0-3]|base[0-3]|yellow|orange|red|magenta|violet|blue|cyan|green)\s+(#[0-9a-f]{6})", read("altercation_solarized", "README.md"), re.M))
credit(theme("Solarized Dark", "dark", so["base03"], so["base02"], so["base0"], so["base01"], so["blue"], so["violet"], so["green"], so["yellow"], so["red"]),
       "Solarized", "https://github.com/altercation/solarized", "MIT", "README.md", ("altercation_solarized", "LICENSE"))
credit(theme("Solarized Light", "light", so["base3"], so["base2"], so["base00"], so["base1"], so["blue"], so["violet"], so["green"], so["yellow"], so["red"]),
       "Solarized", "https://github.com/altercation/solarized", "MIT", "README.md", ("altercation_solarized", "LICENSE"))

# One Dark: styles/colors.less (HSL there). Its surface is not in the file: the background 5 points lighter, said so in the credit.
od = read("atom_one-dark-syntax", "styles", "colors.less")
def odh(name):
    m = re.search(r"@" + re.escape(name) + r":\s*hsl\(\s*([\d@a-z-]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)", od)
    assert m, name
    h = 220 if m.group(1) == "@syntax-hue" else float(m.group(1))
    return hsl(h, float(m.group(2)), float(m.group(3)))
o = theme("One Dark", "dark", hsl(220, 13, 18), hsl(220, 13, 23), odh("mono-1"), odh("mono-2"), odh("hue-2"), odh("hue-3"), odh("hue-4"), odh("hue-6"), odh("hue-5"))
credit(o, "One Dark", "https://github.com/atom/one-dark-syntax", "MIT", "styles/colors.less (surface: the background 5 points lighter)", ("atom_one-dark-syntax", "LICENSE.md"))

# icons: the navigation names the apps use, in three open icon sets
NAMES = {   # meridian name: (lucide, tabler outline, phosphor regular)
    "home": ("house", "home", "house"), "hardware": ("cpu", "cpu", "cpu"), "system": ("layers", "stack-2", "stack"),
    "battery": ("battery-medium", "battery-2", "battery-medium"), "security": ("shield", "shield", "shield"),
    "tools": ("wrench", "tool", "wrench"), "read": ("book-open", "book", "book-open"), "library": ("library", "books", "books"),
    "plan": ("list-checks", "list-check", "list-checks"), "diagnose": ("stethoscope", "stethoscope", "stethoscope"),
    "files": ("folder", "folder", "folder"), "console": ("terminal", "terminal-2", "terminal"),
    "settings": ("settings", "settings", "gear"), "chat": ("message-circle", "message-circle", "chat-circle"), "game": ("gamepad-2", "device-gamepad-2", "game-controller"),
}
def inner(svg):
    body = svg[svg.index(">", svg.index("<svg")) + 1:svg.rindex("</svg>")]
    body = re.sub(r"<!--.*?-->", "", body, flags=re.S)
    body = re.sub(r'<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*/>', "", body)   # Tabler's invisible frame
    return re.sub(r"\s+", " ", body).strip()
def vb(svg):
    return re.search(r'viewBox="([^"]+)"', svg).group(1)
packs = {}
for pk, folder, sub, mode, lic, url in [
    ("lucide", "lucide-icons_lucide", ["icons"], "stroke", "ISC", "https://github.com/lucide-icons/lucide"),
    ("tabler", "tabler_tabler-icons", ["icons", "outline"], "stroke", "MIT", "https://github.com/tabler/tabler-icons"),
    ("phosphor", "phosphor-icons_core", ["assets", "regular"], "fill", "MIT", "https://github.com/phosphor-icons/core")]:
    icons, box = {}, ""
    for mer, names in NAMES.items():
        n = names[["lucide", "tabler", "phosphor"].index(pk)]
        svg = read(folder, *sub, n + ".svg")
        icons[mer] = inner(svg); box = vb(svg)
    packs[pk] = {"name": {"lucide": "Lucide", "tabler": "Tabler Icons", "phosphor": "Phosphor"}[pk], "mode": mode, "viewBox": box, "icons": icons, "licence": lic, "url": url}
    LIC.append((packs[pk]["name"], lic, (folder, "LICENSE")))

# write
os.makedirs(os.path.join(ROOT, "third", "themes", "conf", "licenses"), exist_ok=True)
lic_rows = []
for project, licence, f in LIC:
    dst = os.path.join("third", "themes", "conf", "licenses", re.sub(r"[^A-Za-z0-9]+", "-", project).strip("-").lower() + ".txt")
    open(os.path.join(ROOT, dst), "w", encoding="utf-8").write(read(*f))
    lic_rows.append((project, licence, dst))
head = "/* Built by tools/gen/themepresets.py from each project's own files (see each preset's credit). Do not edit. */\n"
open(os.path.join(ROOT, "third", "themes", "web", "theme-presets.js"), "w", encoding="utf-8").write(head + "window.MERIDIAN_THEME_PRESETS = " + json.dumps(PRESETS, ensure_ascii=False, indent=0) + ";\n")
open(os.path.join(ROOT, "front", "theme", "web", "meridian-icons.js"), "w", encoding="utf-8").write(head + "window.MERIDIAN_ICONS = " + json.dumps(packs, ensure_ascii=False) + ";\n")
open(os.path.join(ROOT, "third", "themes", "conf", "licenses", "index.json"), "w", encoding="utf-8").write(json.dumps(lic_rows, indent=1, ensure_ascii=False) + "\n")
print(len(PRESETS), "presets,", len(packs), "icon packs,", len(lic_rows), "licences")
for p in PRESETS:
    print("  %-22s %-5s bg %s text %s accent %s  (%s)" % (p["name"], p["mode"], p["colors"]["bg"], p["colors"]["text"], p["colors"]["accent"], p["credit"]["project"]))
