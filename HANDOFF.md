# HANDOFF

Grana: `work`
Remote: https://github.com/kukirin-ui/Meridian-Code
Stari kod: Clean-Meridian `5cc46d73e4b928b8972b3d9a1280089c6c50ba94` (nije diran).

## Gotovo i zeleno

Paketi 1–5. Na `adf42cd` Core i Chat su opet prošli:

- core https://github.com/kukirin-ui/Meridian-Code/actions/runs/48372776136
- chat https://github.com/kukirin-ui/Meridian-Code/actions/runs/48372776039

`check` i `gaming` na tom commitu nisu: GamingRead nije bio u gitu, Gaming nije vukao Update i Net, Nayukijeva `DataTooLongException` je srušila `-Werror`.

## Paket 6, CI zelen na `108fb9d`

`sh tools/build-app.sh gaming` i CI su složili nepotpisani APK: `package: name='com.meridian.shell.gaming'`, versionCode 52, versionName 4.0.0, `assets/www/index.html`, 193 Java datoteke. U njemu su `libonnxruntime.so` i `libsherpa-onnx-jni.so` jer `update/setup` vuče aurora. `libmeridian_lang.so` nije uvjet ovog APK-a (NDK je samo za Core).

- gaming https://github.com/kukirin-ui/Meridian-Code/actions/runs/48377776231
- check https://github.com/kukirin-ui/Meridian-Code/actions/runs/48377775943
- chat https://github.com/kukirin-ui/Meridian-Code/actions/runs/48377775930
- core https://github.com/kukirin-ui/Meridian-Code/actions/runs/48377775957

`GamingRead`: probe, status, signalBars, networkName, networkPosture, deviceFacts, installedApps. `front/gaming/TRANSLATED.md`: 55 shell klasa i 6 QR klasa. `@SuppressWarnings("serial")` na Nayukijevoj `DataTooLongException`, ništa drugo u tom kodu.

Telefon nije pokrenut. Stranica u `benchProbeSnap` čita `z.temp`, a zone su `{name,c}`, pa taj prosjek ostaje 0. Tako je i u starom paru datoteka.

## Nije ovo

- Parallel i NullCloud nisu započeti.
- Sekcija 9 (tijela `MeridianCore.call`/`start`, Termux naredbe, model serveri, elevation) nije započeta.
- `libmeridian_spake2` i dalje nije u buildu.

Jedna `com.meridian.shell.MainActivity`, u `front/shell`. Chat i Gaming je dijele. Nema druge.
