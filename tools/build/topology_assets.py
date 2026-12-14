#!/usr/bin/env python3
"""The port list Core's Boot tab reads, taken from the stations that own the files.

    python3 tools/build/topology_assets.py <assets/topology dir>
    python3 tools/build/topology_assets.py --check

ports/<PORT>/conf/port.json, preset.env and model.json (the last two only when that port has them) become
assets/topology/ports/PORT/. engine/router/conf/jobs.json becomes assets/topology/jobs.json, and
engine/model-catalog/conf/catalog.json (the models Boot offers for download) assets/topology/catalog.json. Nothing is copied
into a second place in the tree: the build writes these into the APK only.
"""
import os, shutil, sys, tempfile

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def sources():
    """{relative asset path: absolute source} for every port file Core loads, and the router's jobs."""
    ports = os.path.join(HERE, "ports")
    jobs = os.path.join(HERE, "engine", "router", "conf", "jobs.json")
    if not os.path.isfile(jobs):
        sys.exit("topology: missing engine/router/conf/jobs.json")
    out = {"jobs.json": jobs}
    catalog = os.path.join(HERE, "engine", "model-catalog", "conf", "catalog.json")
    if not os.path.isfile(catalog):
        sys.exit("topology: missing engine/model-catalog/conf/catalog.json")
    out["catalog.json"] = catalog
    if not os.path.isdir(ports):
        sys.exit("topology: no ports/")
    found = False
    for name in sorted(os.listdir(ports)):
        if not name.isdigit():
            continue
        conf = os.path.join(ports, name, "conf", "port.json")
        if not os.path.isfile(conf):
            continue
        found = True
        base = "ports/%s" % name
        out[base + "/port.json"] = conf
        for extra in ("preset.env", "model.json"):
            src = os.path.join(ports, name, "conf", extra)
            if os.path.isfile(src):
                out[base + "/" + extra] = src
    if not found:
        sys.exit("topology: no port.json under ports/")
    return out


def write(dest):
    spec = sources()
    os.makedirs(dest, exist_ok=True)
    for rel, src in spec.items():
        target = os.path.join(dest, rel)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copyfile(src, target)
    return spec


def main():
    if len(sys.argv) == 2 and sys.argv[1] == "--check":
        dest = tempfile.mkdtemp(prefix="topology-")
        try:
            spec = write(dest)
            for rel, src in spec.items():
                got = open(os.path.join(dest, rel), "rb").read()
                want = open(src, "rb").read()
                if got != want:
                    sys.exit("topology: %s does not match %s" % (rel, src))
            need = ("ports/8087/port.json", "ports/8087/preset.env", "ports/8087/model.json", "jobs.json", "catalog.json")
            missing = [n for n in need if n not in spec]
            if missing:
                sys.exit("topology: missing " + ", ".join(missing))
        finally:
            shutil.rmtree(dest, ignore_errors=True)
        print("topology assets ok")
        return
    if len(sys.argv) != 2:
        sys.exit("usage: topology_assets.py <assets/topology dir> | --check")
    spec = write(sys.argv[1])
    print("topology assets %s (%d files)" % (sys.argv[1], len(spec)))


if __name__ == "__main__":
    main()
