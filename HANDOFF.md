# HANDOFF

Grana: `work`
Remote: https://github.com/kukirin-ui/Meridian-Code
Stari kod: Clean-Meridian `5cc46d73e4b928b8972b3d9a1280089c6c50ba94` (nije diran).

## Gotovo i zeleno

Paketi 1–5. Na `adf42cd` Core i Chat su opet prošli:

- core https://github.com/kukirin-ui/Meridian-Code/actions/runs/48372776136
- chat https://github.com/kukirin-ui/Meridian-Code/actions/runs/48372776039

`check` i `gaming` na tom commitu nisu: GamingRead nije bio u gitu, Gaming nije vukao Update i Net, Nayukijeva `DataTooLongException` je srušila `-Werror`.

## Paket 6, u ovom commitu

Lokalno `sh tools/build-app.sh gaming` je složio nepotpisani APK: `package: name='com.meridian.shell.gaming'`, versionCode 52, versionName 4.0.0, `assets/www/index.html`, 193 Java datoteke. U njemu su `libonnxruntime.so` i `libsherpa-onnx-jni.so`. `libmeridian_lang.so` lokalno nije, jer NDK nije namješten. To nije gaming značajka: `update/setup` vuče aurora i lang, a Port bez Update i Net ne prevede se.

- `GamingRead`: probe, status, signalBars, networkName, networkPosture, deviceFacts, installedApps. Ključevi su iz smalija. Zone su `{name,c}`. Stranica u `benchProbeSnap` čita `z.temp`, pa taj prosjek ostaje 0. Tako je i u starom paru datoteka.
- `front/gaming/TRANSLATED.md`: 55 shell klasa i 6 QR klasa.
- `@SuppressWarnings("serial")` na `DataTooLongException`. Drugog zahvata u Nayuki kodu nema.
- `python3 tools/check.py --check` lokalno: stations ok.
- `tools/dups.py` nije otvorio novu grupu. SUMMARY broji 6405 umjesto 6398.

Telefon nije pokrenut. Paket 6 nije gotov dok `gaming` i `check` na ovom commitu ne budu zeleni.

## Nije ovo

- Parallel i NullCloud nisu započeti.
- Sekcija 9 (tijela `MeridianCore.call`/`start`, Termux naredbe, model serveri, elevation) nije započeta.
- `libmeridian_spake2` i dalje nije u buildu.

Jedna `com.meridian.shell.MainActivity`, u `front/shell`. Chat i Gaming je dijele. Nema druge.
