# Setting up on your phone

<!-- One section per maker: what this maker's phones ask for that others do not. The line "maker:" names the values of
     ro.product.manufacturer and ro.product.brand it is for; tools/gen/manual.py also writes front/core/web/core-makers.js from it, which Core shows
     under Setup › Security until its helper is connected. Sources with links and dates: wave 8, A1, 29 December 2026. -->

## The same on every phone
Install Core first, then the apps you want; Termux and Termux:API come from GitHub or F-Droid, not from Google Play. Allow
notifications for Core before you pair: the six digits are typed into its notification, and the window with the code has to
stay open. Since Android 15 an app installed from a file may not show windows over other apps or read which apps are used until
you allow it: Settings, Apps, the app, the three dots at the top, Allow restricted settings. The three dots appear after the
permission was asked for once. In Developer options switch on Disable child process restrictions, otherwise Android can end
Termux programs when more than 32 run. Termux and all Meridian apps have to live in the same profile, not in a work profile.

## Samsung (One UI)
<!-- maker: samsung -->
Auto Blocker stops apps from files and can switch debugging off again: Settings, Security and privacy, Auto Blocker, off. The
build number is one level deeper: Settings, About phone, Software information, tap Build number seven times. Then Developer
options, Wireless debugging: tap the words, not only the switch, and tick Always allow on this network. In the list of recent
apps tap the icon above Core and above Termux and choose Keep open.

## Google Pixel
<!-- maker: google -->
Settings, About phone, tap Build number seven times, then System, Developer options, Wireless debugging. It switches itself off
after a restart and without Wi-Fi; Core's helper needs it only to start.

## Xiaomi, Redmi and POCO (HyperOS)
<!-- maker: xiaomi, redmi, poco -->
Tap OS version seven times, not the build number: Settings, About phone. Developer options are under Additional settings. Use
Wireless debugging: USB install and USB debugging (Security settings) ask for a SIM card and a Xiaomi account. Autostart is off
for every new app: switch it on for all Meridian apps, Termux and Termux:API (Settings, Apps, Manage apps, the app, Autostart),
and lock Core and Termux with the padlock in the list of recent apps. Allow Core floating notifications, otherwise the field for the
six digits can be missing.

## OnePlus, Oppo and Realme
<!-- maker: oneplus, oppo, realme -->
In Developer options two switches are needed: Wireless debugging, and Disable permission monitoring (newer systems call it
Disable system optimisation). Without the second one Core's helper starts but may not change anything. Settings, Apps, App management, the app,
Battery usage: Allow background activity and Allow auto launch, for Core, Chat, Termux and Termux:API. Lock Core and Termux in
the list of recent apps.

## Honor (MagicOS)
<!-- maker: honor -->
Settings, Apps, App launch: switch Manage automatically off for all Meridian apps, Termux and Termux:API and leave all three
switches on: Auto-launch, Secondary launch, Run in background. Without Secondary launch Core cannot wake Termux. Developer
options are under System and updates. Apps from files: Settings, Security, More settings, Install apps from external sources.

## Huawei (EMUI, HarmonyOS 2 to 4)
<!-- maker: huawei -->
HarmonyOS NEXT (5 and newer) runs no Android apps, so Meridian cannot be installed there. On EMUI: Settings, Apps, App launch,
Manage automatically off, and Auto-launch, Secondary launch and Run in background on, for all Meridian apps, Termux and Termux:API. Developer
options are under System and updates; without Wireless debugging there, switch on Allow ADB debugging in charge only mode and
connect a computer once.

## Vivo and iQOO
<!-- maker: vivo, iqoo -->
Tap Software version seven times, not the build number; Developer options are under System management. Three things keep the
apps alive: Settings, Battery, Background power consumption management, Allow; Settings, Apps, Autostart, on; and the lock in the
list of recent apps. Each for Core, Termux and Termux:API.

## Motorola, Nothing and Sony
<!-- maker: motorola, nothing, sony -->
Tap Build number seven times (on Nothing phones it is under Software info), then System, Developer options, Wireless debugging. Switch off
Pause app activity if unused for Core, Termux and Termux:API: Android would take their permissions away. Motorola: Settings,
Battery, Background app use, Always allow. Sony: battery use Unrestricted, or Stamina mode stops them.
