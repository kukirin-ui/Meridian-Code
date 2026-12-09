# HANDOFF — stani ovdje

Grana: `work`
Baza nakon povlačenja remotea: `a5acf2a` (FamilyDataProvider u `bus/ports`, `.gitignore` više ne guta `com.meridian.core.data`).
Handoff commit na toj bazi: `3b04d10` plus ovaj zadnji commit (Deck konstruktor je `public`; komentar u GamingPhone). Točan vrh: `git rev-parse HEAD` nakon pusha.
Remote: https://github.com/kukirin-ui/Meridian-Code
Stari kod: Clean-Meridian `5cc46d73e4b928b8972b3d9a1280089c6c50ba94` (nije diran).

## Odluka vlasnika (nije dalje rađena)

Gaming `MainActivity` ostaje `com.meridian.shell.MainActivity`. Obitelj je tako otvara. Klasa živi u Chatu. Jedna klasa, oba APK-a: zajednički host u `front/shell`, svaka app samo svoje mostove. Ne praviti drugu `MainActivity`.

Radno stablo je klasu već premjestilo iz Chata u `front/shell` (vidi dolje). To nije dokazano i nije usklađeno s tom rečenicom. Ne nastavljati dok se to ne složi.

## Što je gotovo (commit 47df7bf, CI zelen)

Paketi 1–5 handoffa. Ne dirati osim ako CI padne.

- Jedan build: `tools/build-app.sh`, `tools/build-chat.sh`, `tools/build-core.sh`, `tools/android_deps.py`, `tools/natives.json`. `tools/chat_sources.py` prima početnu stanicu. `tools/assemble_chat.py` ima `--app`.
- Core: `front/core/` (manifest `package="com.meridian.core"`, `conf/version.properties` versionCode 165, `CoreActivity` i dalje vraća `not connected`). CI: https://github.com/kukirin-ui/Meridian-Code/actions/runs/48355259933 — badging `com.meridian.core`, `libmeridian_lang.so`, `libsherpa-onnx-jni.so`, `libonnxruntime.so`, `assets/www/index.html`.
- Chat CI: https://github.com/kukirin-ui/Meridian-Code/actions/runs/48355259810 (`com.meridian.chat`, versionCode 164, u APK-u je `search-up.sh`).
- check CI: https://github.com/kukirin-ui/Meridian-Code/actions/runs/48355260045
- Obiteljske postavke jednom: `core/settings/src/main/java/meridian/core/settings/FamilyPrefsShape.java`. Zovu je `core/settings/src/android/java/com/meridian/core/settings/FamilyPrefs.java` i `bus/link/src/main/java/meridian/bus/link/FamilyPrefsRules.java`.
- `FamilyDataProvider`: `bus/ports/src/android/java/com/meridian/core/data/FamilyDataProvider.java`. `.gitignore` ima `!**/src/**/data/**` da `**/data/*` ne proguta taj paket.
- `engine/search-index/web/search-model.js` više nema `STARTER`. Pokazivač: `front/chat/web/assets.json` → `care/maintenance/src/main/resources/termux/search-up.sh`. Test: `care/maintenance/src/test/java/meridian/care/maintenance/SearchStarterTest.java`.
- Nije u APK-u: `libmeridian_spake2`. Nije u manifestu: `OpenPairing`, `InstallStatusReceiver`, stari Compose `MainActivity`, `LearnDaily`. Zapis: `front/core/CONTEXT.md`.
- Sekcija 9 (tijela `MeridianCore.call`/`start`, Termux naredbe, model serveri, elevation) nije rađena.

## Što je ostalo, nedovršeno, u ovom commitu

Očekuj da `check.yml` i `chat.yml` padnu. `ORDER`, `bus/organism` i registry nisu regenerirani. Nema testa ni APK-a za Gaming.

Premješteno iz Chata u shell (Chatova kopija obrisana):

- `front/chat/src/android/java/com/meridian/shell/MainActivity.java` → `front/shell/src/android/java/com/meridian/shell/MainActivity.java`
- `front/chat/src/android/java/com/meridian/shell/TermuxResult.java` → `front/shell/src/android/java/com/meridian/shell/TermuxResult.java`

Novo u `front/shell` (host, nije dokazano):

- `front/shell/src/android/java/meridian/front/shell/ShellApp.java` — sučelje: attach, resume, pause, destroy, activityResult, permissions
- `front/shell/src/android/java/meridian/front/shell/Page.java`
- `front/shell/src/android/java/meridian/front/shell/LinkGuard.java`
- `front/shell/src/android/java/com/meridian/port/PickActivity.java`
- `front/shell/src/android/java/com/meridian/port/Web.java`
- `front/shell/station.json` `after` sada: `bus/link`, `care/health`, `phone/termux-jobs`
- `front/shell/src/main/java/meridian/front/shell/Links.java` — `chatOpens` zove novi `hostListed`
- `phone/device-actions/src/android/java/meridian/phone/deviceactions/DeviceBridge.java` — dodan `showKeyboard`
- `tools/check.py` — `TRANSLATED.md` je dozvoljeno ime u stanici. Nijedan `TRANSLATED.md` nije napisan.

Mostovi (svaka app samo svoje; crtež, nije spojeno do kraja):

- `front/chat/src/android/java/meridian/front/chat/ChatShell.java` — Chatov `ShellApp` (Deck i mostovi)
- `front/gaming/src/android/java/meridian/front/gaming/GamingShell.java` — Gamingov `ShellApp`

Gaming, djelomično (nema svih smali klasa, nema `TRANSLATED.md`):

- `front/gaming/station.json` — `after`: `front/shell`, `phone/apps`, `phone/device-actions`, `hardware/task-killer`, `third/qrcodegen`
- `front/gaming/conf/version.properties` — versionCode 52, versionName 4.0.0
- `front/gaming/src/android/AndroidManifest.xml`
- `front/gaming/src/android/java/com/meridian/shell/BenchKey.java`
- `front/gaming/src/android/java/com/meridian/shell/GameBubbleService.java`
- `front/gaming/src/android/java/com/meridian/shell/GameScan.java`
- `front/gaming/src/android/java/com/meridian/shell/GamingBench.java`
- `front/gaming/src/android/java/com/meridian/shell/GamingPhone.java`
- `front/gaming/src/android/java/com/meridian/shell/GamingShellRun.java`
- `front/gaming/src/android/java/com/meridian/shell/GamingSpeed.java`
- `front/gaming/src/android/java/com/meridian/shell/ProfileWatchService.java`
- `front/gaming/src/android/res/` — launcher i xml
- `front/gaming/web/index.html`, `front/gaming/web/gaming-helper.js`, `front/gaming/web/shared.lock.json`, `front/gaming/web/img/`

QR, ubačen kao stanica, nije spojen u APK:

- `third/qrcodegen/` (Nayuki, `conf/LICENSE`, `src/main/java/io/nayuki/qrcodegen/`)

## Nije ovo

- Parallel i NullCloud: nisu započeti.
- Sekcija 9 Corea: nije započeta.
- `libmeridian_spake2`: i dalje nije u buildu.

## Ništa izvornog nije ostalo samo lokalno

U repou je sav izvor s ovog stroja, uključujući nedovršeno. Nije u gitu, i ne treba biti: `**/build/`, `.gradle/`, `tools/node_modules/`, `tools/__pycache__/`, keš u `~/.cache/meridian`, lokalni APK/dex u `/tmp` (CI ih radi iznova). `/tmp/old-log.md` je stari zapis za Meridian-Grok, ne za ovu granu. `/tmp/qr-readme.md` je uzvodni README; licenca je u `third/qrcodegen/conf/LICENSE`.
