"""An APK is what its manifest says, not what its file is called; and there is one kind of release.   python3 tools/check/test_apkid.py"""
import json, os, struct, subprocess, sys, tempfile, unittest, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
import apkid, site_history


def axml(package, code, name, debug=False, utf8=False):
    """Android's binary XML the way aapt2 writes it: the string pool, the resource ids, <manifest><application/></manifest>"""
    pool = ["versionCode", "versionName", "debuggable", "package", "manifest", "application", package, name]
    data, offs = b"", []
    for s in pool:
        offs.append(len(data))
        data += bytes([len(s), len(s.encode())]) + s.encode() + b"\0" if utf8 else struct.pack("<H", len(s)) + s.encode("utf-16le") + b"\0\0"
    data += b"\0" * (-len(data) % 4); start = 28 + 4 * len(pool)
    strings = struct.pack("<HHIIIIII", 1, 28, start + len(data), len(pool), 0, 0x100 if utf8 else 0, start, 0) + b"".join(struct.pack("<I", o) for o in offs) + data
    ids = struct.pack("<HHIIII", 0x180, 8, 20, apkid.VERSION_CODE, apkid.VERSION_NAME, apkid.DEBUGGABLE)
    def tag(n, attrs):
        return struct.pack("<HHIIIiiHHHHHH", 0x102, 16, 36 + 20 * len(attrs), 1, 0xFFFFFFFF, -1, n, 20, 20, len(attrs), 0, 0, 0) + b"".join(struct.pack("<iiiHBBI", -1, k, raw, 8, 0, t, v) for k, raw, t, v in attrs)
    body = strings + ids + tag(4, [(0, -1, 0x10, code), (1, 7, 3, 7), (3, 6, 3, 6)]) + tag(5, [(2, -1, 0x12, 0xFFFFFFFF)] if debug else [])
    return struct.pack("<HHI", 3, 8, 8 + len(body)) + body


class Identity(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(); self.want = apkid.wanted("gaming")

    def why(self, **k):
        w = dict(package=self.want["package"], code=self.want["code"], name=self.want["name"]); w.update(k)
        path = os.path.join(self.dir, "a.apk")
        with zipfile.ZipFile(path, "w") as z: z.writestr("AndroidManifest.xml", axml(**w))
        return apkid.wrong("gaming", path)

    def test_the_right_app_and_version(self):
        self.assertEqual(self.want["package"], "com.meridian.shell.gaming")
        self.assertEqual((self.why(), self.why(utf8=True)), ("", ""))

    def test_another_app_under_this_name(self): self.assertIn("it is com.meridian.core, not com.meridian.shell.gaming", self.why(package="com.meridian.core"))
    def test_the_last_version(self): self.assertIn("this commit is", self.why(code=self.want["code"] - 1))
    def test_the_right_number_with_another_name(self): self.assertIn("it is version 0.0.1", self.why(name="0.0.1"))
    def test_a_debug_build(self): self.assertEqual(self.why(debug=True), "it is a debug build")

    def test_what_is_no_apk(self):
        path = os.path.join(self.dir, "b.apk"); open(path, "w").write("half a download")
        self.assertIn("cannot be read", apkid.wrong("core", path)); self.assertIn("cannot be read", apkid.wrong("core", path + "x"))
        with zipfile.ZipFile(path, "w") as z: z.writestr("AndroidManifest.xml", b"<manifest/>")
        self.assertIn("cannot be read", apkid.wrong("core", path))
        self.assertEqual(apkid.main(["core=" + path]), 1)

    def test_release_asks_before_it_signs_and_before_it_publishes(self):
        read = lambda f: open(os.path.join(apkid.ROOT, "tools", f), encoding="utf-8").read()
        a, r = read("release-all.sh"), read("release.sh")
        self.assertLess(a.index("apkid.py"), a.index("Type yes to release")); self.assertLess(r.index('python3 "$ROOT/tools/check/apkid.py"'), r.index("gh release create"))


class OneKindOfRelease(unittest.TestCase):
    def test_the_name_is_the_version_whatever_the_environment_says(self):
        out = subprocess.run(["sh", "-c", '. tools/release-meta.sh; mf_tag 1.2.3; mf_title 1.2.3; mf_headline 1.2.3'], cwd=apkid.ROOT, env=dict(os.environ, MF_CHANNEL="beta"), capture_output=True, text=True).stdout
        self.assertEqual(out, "v1.2.3\nMeridian 1.2.3\nMeridian Family 1.2.3. Android 11 or newer.\n")

    def test_the_website_lists_only_versions(self):
        d = tempfile.mkdtemp(); src = os.path.join(d, "r.json"); body = "## What's new\n\n- **A.** b\n"
        json.dump([{"tag_name": t, "body": body, "published_at": "2026-12-0%dT00:00:00Z" % (i + 1)} for i, t in enumerate(["v4.1.2", "v3.0.1.4", "v2.6.58-beta", "own-models", "vulkan-build"])], open(src, "w"))
        site_history.main(src, d); got = json.load(open(os.path.join(d, "history", "index.json")))["versions"]
        self.assertEqual([x["version"] for x in got], ["3.0.1.4", "4.1.2"])

    def test_the_history_keeps_versions_whose_release_is_gone(self):
        """GitHub keeps three releases, the website every version: publishing adds and never removes"""
        import base64
        d = tempfile.mkdtemp(); src = os.path.join(d, "r.json"); calls = []
        json.dump([{"tag_name": "v4.1.4", "body": "## What's new\n\n- **New.** x\n", "published_at": "2026-12-25T00:00:00Z"}], open(src, "w"))
        site_history.main(src, d)
        old = base64.b64encode(json.dumps({"versions": [{"id": "v413", "version": "4.1.3"}, {"id": "v255", "version": "2.5.5"}]}).encode()).decode()
        def gh(*a):
            calls.append(a)
            if "git/trees" in a[0]: return {"tree": [{"path": "history/" + f, "sha": f, "type": "blob"} for f in ("index.json", "v413.json", "v255.json")]}
            return {"content": old} if "git/blobs" in a[0] else None
        real, site_history.gh = site_history.gh, gh
        try: site_history.publish(d, "o/r", "main", "m")
        finally: site_history.gh = real
        got = json.load(open(os.path.join(d, "history", "index.json")))["versions"]
        self.assertEqual([x["version"] for x in got], ["4.1.4", "4.1.3", "2.5.5"])
        self.assertFalse([c for c in calls if "DELETE" in c])
        self.assertEqual([c[2] for c in calls if "PUT" in c], ["repos/o/r/contents/history/v414.json", "repos/o/r/contents/history/index.json"])


unittest.main()
