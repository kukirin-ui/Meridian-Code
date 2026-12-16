# Gaming

Meridian Gaming owns the mobile game-performance experience: dashboard, hardware/system/battery/security views, game profiles, tuning UI, Isolate UI, Smart Gaming, benchmark UI, documentation and settings.

The Android app shell is front/shell's MainActivity. Gaming's Android bridge is GamingPhone and its app-specific shell is GamingShell. The benchmark engine, game profile watcher/posture, overlay bubble, network reader, net-speed test, task killer and phone/hardware readers are consumed from their owning stations; Gaming must not create second copies.

- Kind: app · state: built
- Java dependencies (after): front/shell, phone/apps, phone/device-actions, hardware/task-killer, hardware/system, hardware/battery, third/qrcodegen, hardware/bench, hardware/net-speed, hardware/game-bubble, hardware/network, hardware/profiles
- Web dependencies (web_after): theme, kernel/page, phone/elevation

These dependencies match front/gaming/station.json. The page and Gaming-owned helper/background scripts are packaged through front/gaming/web/assets.json; shared scripts remain pointers to the stations that own them.

What is not copied into Gaming: FamilyPrefs and messaging (bus/link), task-killer policy (hardware/task-killer), QR encoding (third/qrcodegen), window/keyboard/shell (front/shell), profile posture/watch (hardware/profiles), benchmark engine (hardware/bench), overlay bubble (hardware/game-bubble), network and speed readers (hardware/network, hardware/net-speed), and system/battery readers (hardware/system, hardware/battery).

Game mode in the profile watcher uses its documented Android game-mode command. hardware/profiles owns the profile posture and restores the owner's settings when the game leaves.

versionCode 52 is above the old Gaming app's 51. Package: com.meridian.shell.gaming.
