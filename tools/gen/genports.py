#!/usr/bin/env python3
"""The family's topology -> code. Each part is declared once:
  bus/ports/conf/ports.json        the data ports (tlm, prm, cmd, evr) and the apps
  ports/PORT/conf/port.json        each model server (role, owner, keep, idle)
  engine/router/conf/jobs.json     which job goes to which server, and the processes
ports.json also says which engine asks another app may send through Core (asks), and which app has the engine.

  python3 tools/gen/genports.py          write bus/ports Ports.java (Core's rules) and the topology block in bus/ports/web/meridian-bus.js
  python3 tools/gen/genports.py --check  exit 1 when either is out of date (tools/check/check.py runs it)

A name with {app} becomes one port per family app, owned by that app (cmd.{app} -> cmd.chat, cmd.gaming, ...).
Both outputs carry the topology's fingerprint (topo: the first 12 hex digits of the SHA-256 of the expanded apps, ports and
model table, canonical JSON). An app sends it in its check-in (tlm.app.<app>); Core compares it with its own, so an app built
against another topology is STALE, not assumed compatible. Moved from Clean-Meridian's tools/gen/genports.py; the model table now
comes from the ports and the router's own files, and the organism from tools/gen/registry.py."""
import glob, hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "bus/ports/conf/ports.json")
JOBS = os.path.join(ROOT, "engine/router/conf/jobs.json")
JAVA = os.path.join(ROOT, "bus/ports/src/main/java/meridian/bus/ports/Ports.java")
BUS = os.path.join(ROOT, "bus/ports/web/meridian-bus.js")
BEGIN, END = "/*PORTS-BEGIN (tools/gen/genports.py, do not edit)*/", "/*PORTS-END*/"
TYPES = {"tlm", "prm", "cmd", "evr"}


def die(m):
    sys.exit("genports: " + m)


def load():
    with open(SRC) as f:
        t = json.load(f)
    apps = t["apps"]
    ports = {}
    for name, p in t["ports"].items():
        if p.get("type") not in TYPES:
            die("%s: type must be one of %s" % (name, sorted(TYPES)))
        if not re.match(r"^[a-z]+(\.[a-z{}]+)+$", name):
            die("bad port name %s" % name)
        for a in (apps.keys() if "{app}" in name else [None]):
            n = name.replace("{app}", a) if a else name
            owner = p["owner"].replace("{app}", a) if a else p["owner"]
            if owner != "*" and owner not in apps:
                die("%s: owner %s is not an app" % (n, owner))
            if p["type"] in ("tlm", "prm") and owner == "*":
                die("%s: a %s port has one owner" % (n, p["type"]))
            if p.get("keyed") and p["type"] not in ("tlm", "prm"):
                die("%s: only tlm and prm ports can be keyed" % n)
            mb = int(p.get("maxBytes", 65536))
            if not 0 < mb <= 900000:
                die("%s: maxBytes must be 1..900000 (Android allows about 1 MB per call)" % n)
            ports[n] = {"type": p["type"], "owner": owner, "schema": p.get("schema", {}), "desc": p.get("desc", ""), "keyed": bool(p.get("keyed")), "maxBytes": mb}
    return apps, dict(sorted(ports.items())), dict(models(apps), asks=asks(t.get("asks", {}), apps))


def asks(t, apps):
    """engine.ask -> the app that has the engine; the names are checked against kernel/page's ASKS by its test"""
    out = {}
    for name, app in t.items():
        if name == "_doc":
            continue
        if not re.match(r"^[a-z]+\.[a-z-]+$", name):
            die("bad ask name %s" % name)
        if app not in apps:
            die("ask %s: %s is not an app" % (name, app))
        out[name] = app
    return dict(sorted(out.items()))


def models(apps):
    servers = {}
    for f in sorted(glob.glob(os.path.join(ROOT, "ports/*/conf/port.json"))):
        with open(f) as fh:
            v = json.load(fh)
        port = str(v.get("port", ""))
        if not port.isdigit() or not 1024 < int(port) < 65536 or os.path.basename(os.path.dirname(os.path.dirname(f))) != port:
            die("%s: port must be its folder's number" % f)
        if v.get("owner") not in apps:
            die("server %s: owner %s is not an app" % (port, v.get("owner")))
        keep, idle = v.get("keep", "manual"), v.get("idle", 0)
        if keep not in ("always", "demand", "manual") or not isinstance(idle, int) or not 0 <= idle <= 720:
            die("server %s: keep must be always, demand or manual and idle 0-720 minutes" % port)
        servers[port] = {"owner": v["owner"], "role": v.get("role", ""), "name": v.get("name", ""), "what": v.get("what", ""), "keep": keep, "idle": idle}
    with open(JOBS) as fh:
        m = json.load(fh)
    jobs = {}
    for job, v in m["jobs"].items():
        if not re.match(r"^[a-z]{2,16}$", job):
            die("bad job name %s" % job)
        if v.get("kind") not in ("seat", "chain"):
            die("job %s: kind must be seat or chain" % job)
        ps = [int(x) for x in v.get("ports", [])]
        if not ps or (v["kind"] == "seat" and len(ps) != 1):
            die("job %s: a seat has one port, a chain at least one" % job)
        for x in ps:
            if str(x) not in servers:
                die("job %s: port %d is not a declared server (ports/%d/conf/port.json)" % (job, x, x))
        jobs[job] = {"kind": v["kind"], "ports": ps, "what": v.get("what", "")}
    procs = {}
    for name, v in m.get("processes", {}).items():
        if not re.match(r"^[a-z]{2,16}$", name):
            die("bad process name %s" % name)
        steps = []
        for st in v.get("steps", []):
            if ("job" in st) == ("tool" in st):
                die("process %s: a step is a job or a tool" % name)
            if "job" in st and st["job"] not in jobs:
                die("process %s: job %s is not declared" % (name, st["job"]))
            if "tool" in st and st["tool"] not in ("debugger", "search", "sandbox"):
                die("process %s: tool %s is not debugger, search or sandbox" % (name, st["tool"]))
            steps.append({k: st[k] for k in ("name", "job", "tool") if k in st})
        if not steps:
            die("process %s has no steps" % name)
        procs[name] = {"what": v.get("what", ""), "exclusive": bool(v.get("exclusive", False)), "steps": steps}
    return {"servers": dict(sorted(servers.items())), "jobs": dict(sorted(jobs.items())), "processes": procs}


def topo(apps, ports, models):
    t = {"apps": apps, "ports": {n: {"type": p["type"], "owner": p["owner"], "schema": p["schema"], "keyed": p["keyed"], "maxBytes": p["maxBytes"]} for n, p in ports.items()},
         "models": {"servers": {k: {"owner": v["owner"], "role": v["role"]} for k, v in models["servers"].items()}, "jobs": {k: {"kind": v["kind"], "ports": v["ports"]} for k, v in models["jobs"].items()}}}
    return hashlib.sha256(json.dumps(t, separators=(",", ":"), sort_keys=True).encode("utf-8")).hexdigest()[:12]


def jstr(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def java(apps, ports, models):
    o = ["package meridian.bus.ports;", "",
         "/** Written by tools/gen/genports.py from bus/ports/conf/ports.json, ports/PORT/conf/port.json and engine/router/conf/jobs.json.",
         " *  Do not edit; change those and run the tool. */",
         "public final class Ports {", "    private Ports() { }",
         "    /** the topology's fingerprint (tools/gen/genports.py topo()): the same string is in meridian-bus.js */",
         "    public static final String TOPO = " + jstr(topo(apps, ports, models)) + ";",
         "    public static final String[][] APPS = {"]
    o += ["        { %s, %s }," % (jstr(k), jstr(v)) for k, v in apps.items()]
    o += ["    };", "    /** name, type, owner, schema (JSON), keyed (\"1\" or \"\"), maxBytes */", "    public static final String[][] ALL = {"]
    for n, p in ports.items():
        o.append("        { %s, %s, %s, %s, %s, %s }," % (jstr(n), jstr(p["type"]), jstr(p["owner"]), jstr(json.dumps(p["schema"], separators=(",", ":"), sort_keys=True)),
                                                         jstr("1" if p["keyed"] else ""), jstr(str(p["maxBytes"]))))
    o += ["    };", "    /** port, role, owner, name, keep. One row per ports/PORT/conf/port.json. */", "    public static final String[][] MODELS = {"]
    for port, v in models["servers"].items():
        o.append("        { %s, %s, %s, %s, %s }," % (jstr(port), jstr(v["role"]), jstr(v["owner"]), jstr(v["name"]), jstr(v["keep"])))
    o += ["    };", "    /** the engines' asks another app may send through Core (AskDesk): ask, the app that has the engine (core: Core itself). */",
          "    public static final String[][] ASKS = {"]
    o += ["        { %s, %s }," % (jstr(k), jstr(v)) for k, v in models["asks"].items()]
    o += ["    };",
          "    /** the first server of this role, or -1. chat is the lowest numbered seat. */",
          "    public static int model(String role) {",
          "        if (role == null) return -1;",
          "        for (String[] m : MODELS) if (role.equals(m[1])) return Integer.parseInt(m[0]);",
          "        return -1;",
          "    }",
          "    /** the server with this name (main, helper, cpu, gpu, embedding, reranker, search), or -1. */",
          "    public static int named(String name) {",
          "        if (name == null) return -1;",
          "        for (String[] m : MODELS) if (name.equals(m[3])) return Integer.parseInt(m[0]);",
          "        return -1;",
          "    }",
          "    public static String nameOf(int port) {",
          "        String p = String.valueOf(port);",
          "        for (String[] m : MODELS) if (p.equals(m[0])) return m[3];",
          "        return \"\";",
          "    }",
          "}", ""]
    return "\n".join(o)


def block(apps, ports, models):
    t = {"apps": apps, "ports": {n: {"type": p["type"], "owner": p["owner"], "schema": p["schema"], "keyed": p["keyed"], "maxBytes": p["maxBytes"]} for n, p in ports.items()},
         "models": {k: v for k, v in models.items() if k != "asks"}, "asks": models["asks"], "topo": topo(apps, ports, models)}
    return BEGIN + "\n  var TOPOLOGY = " + json.dumps(t, separators=(",", ":"), sort_keys=True, ensure_ascii=False) + ";\n  " + END


def main():
    apps, ports, models_ = load()
    want_java = java(apps, ports, models_)
    with open(BUS, encoding="utf-8") as f:
        bus = f.read()
    a, b = bus.find(BEGIN), bus.find(END)
    if a < 0 or b < 0:
        die("%s has no %s ... %s block" % (BUS, BEGIN, END))
    want_bus = bus[:a] + block(apps, ports, models_) + bus[b + len(END):]
    have_java = open(JAVA, encoding="utf-8").read() if os.path.exists(JAVA) else ""
    if "--check" in sys.argv:
        bad = [p for p, w, h in ((JAVA, want_java, have_java), (BUS, want_bus, bus)) if w != h]
        if bad:
            die("out of date: " + ", ".join(os.path.relpath(p, ROOT) for p in bad) + " (run python3 tools/gen/genports.py)")
        return
    os.makedirs(os.path.dirname(JAVA), exist_ok=True)
    with open(JAVA, "w", encoding="utf-8") as f:
        f.write(want_java)
    with open(BUS, "w", encoding="utf-8") as f:
        f.write(want_bus)
    print("topology %s: %d ports, %d model servers, %d jobs" % (topo(apps, ports, models_), len(ports), len(models_["servers"]), len(models_["jobs"])))


if __name__ == "__main__":
    main()
