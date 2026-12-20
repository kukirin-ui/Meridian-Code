# Task killer

Gaming's task killer: which apps may be stopped, and stopping them on the owner's tap.

- Kind: converter · state: built · after: kernel/json · web after: bus/ports, kernel/page, phone/elevation
- Written in Java from the old Gaming app's smali, behaviour kept (Y.smali; MainActivity$Deck.smali killApps,
  killTargets, killerList; X.smali's sort). The smali is in found/.
- src/main: Killer.java, the rules (tested on the JVM): targets, killAnswer, list, isProtected, systemCore.
- src/android: KillerAndroid.java, the Android calls in the same order (PackageManager, UsageStats, ActivityManager,
  AppOps, input methods, accessibility, dialer, SMS, wallpaper, device admins). Compiled with the app shell, not here.

What the smali shows (repo facts):
- Never stopped: this app, home screens, keyboards, accessibility services, the default dialer and SMS app, a live
  wallpaper, device admins, "android", Termux, Shizuku, Google Play services, phone, Bluetooth, NFC, system UI, providers,
  and system apps that were never updated.
- At most 80 packages are looked at; the list is the launcher apps, most recently used in the past 6 hours first.
- Stopping used ActivityManager.killBackgroundProcesses, and only below Android 14 (SDK 34). On the owner's S26
  (Android 16) it stopped nothing and answered asked 0.

The shared Focus action is a separate, already-built path: `hardware/task-killer/web/meridian-stop-apps.js` sends Core's validated `apps.stop` operation, and `phone/elevation` runs the fixed `am force-stop` / `am kill` script as the shell user. `front/chat/web/phone-page.js` only supplies the Phone page UI wrapper.

Next (proposed, not built): migrate this station's legacy Gaming `KillerAndroid` direct `ActivityManager.killBackgroundProcesses` path to the same Core/elevation operation, so the Gaming task-killer UI also works on Android 14+.
The rules above stay the same; only the last step changes.
