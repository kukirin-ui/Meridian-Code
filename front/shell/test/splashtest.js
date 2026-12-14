/* J9 the start screen: every app uses Android's own SplashScreen (Android 12+) with its own icon on Meridian's dark ground,
   and the same dark ground before that, so no white flash. node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };
for (const app of ["chat", "parallel", "gaming", "nullcloud", "core"]) {
  const res = "front/" + app + "/src/android/res/";
  const v31 = read(res + "values-v31/themes.xml"), v = read(res + "values/themes.xml"), mf = read("front/" + app + "/src/android/AndroidManifest.xml");
  ok(/windowSplashScreenBackground">@color\/meridian_bg/.test(v31) && /windowSplashScreenAnimatedIcon">@drawable\/ic_launcher</.test(v31), app + ": Android 12+'s start screen, its own icon on Meridian's ground");
  ok(/<color name="meridian_bg">#04060B<\/color>/.test(v) && /windowBackground">@color\/meridian_bg/.test(v), app + ": the dark ground from the first frame on older Android too");
  ok(/android:theme="@style\/Meridian"/.test(mf) && !/Theme\.DeviceDefault\.NoActionBar/.test(mf), app + ": its screens use that theme");
}
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
