# Gaming

Meridian Gaming. The page is the old one (front/gaming/web/index.html), loaded through web/assets.json so shared scripts stay in the station that owns them. The screen is front/shell's MainActivity. This station adds GamingShell, the phone bridge, the bench, the profile watcher and the bubble.

- Kind: app · state: planned · after: front/shell, phone/apps, phone/device-actions, phone/net-switch, update/setup, hardware/task-killer, hardware/system, hardware/battery, third/qrcodegen

The shell's Port attaches Update and Net, so those two stations are in after. That also brings what they need (including voice/aurora and lang/translate). Gaming's own Java does not call them.

What is not copied again: FamilyPrefs (bus/link), the killer (hardware/task-killer), the QR encoder (third/qrcodegen, Nayuki's Java), window and keyboard (front/shell). The shell runner the watcher and the bubble both use is GamingShellRun, once.

Game mode in the watcher is the old text (`cmd game mode 2` / `cmd game mode 1`). hardware/profiles GamePosture.applyCmd() is a different command and is not called from here.

versionCode 52 is above the old Gaming app's 51. Package com.meridian.shell.gaming.
