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

- Sekcija 9 (tijela `MeridianCore.call`/`start`, Termux naredbe, model serveri, elevation) nije započeta.

Jedna `com.meridian.shell.MainActivity`, u `front/shell`. Chat, Gaming, Parallel i NullCloud je dijele. Nema druge.

## 84c956c

`Port` zove `Update` i `Net`, `CloudGate` zove `Net.allowed`. Zato su `phone/net-switch` i `update/setup` u `bus/link` `"after"`, a `phone/net-switch` i u `cloud/complete` `"after"`. Skinuti su s `front/gaming`: Gaming ih i dalje dobije kroz `front/shell`. Nema petlje. `GamingRead` nije diran.

Zeleno na tom commitu: [check](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48379497302), [chat](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48379497140), [gaming](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48379497510), [core](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48379497265).

## Parallel

`tools/sign-app.sh` je jedini potpis na telefonu. `tools/sign-chat.sh` je jedna linija za Chat.

Parallel: stranica pokazuje na stanice koje Chat već ima. Skripte koje postoje samo ovdje su u `front/parallel/web`. `android/hardware/biometrics` stub nije u APK-u. `ParallelPhone` zove postojeće stanice. `askNet` nije vraćen: stranica ide kroz `FamilyCloud` → `MeridianCloud`. `bond` je na `TermuxBridge`, `removePath` / `renamePath` na `phone/files`. `front/parallel/TRANSLATED.md`. `parallel.yml`.

NullCloud: stranica pokazuje na stanice. Most je `NullPhone` i `NC` (`NcBridge`). `FamilyAsk` i `NcFamily` čitaju Chatov model kroz `BrainLink.shared`, ne svojim upitom. Share na već otvorenom ekranu je `ShellApp.newIntent`. `front/nullcloud/TRANSLATED.md`. `nullcloud.yml`. Nema druge `MainActivity`.

## A1, one port table

Svaki model port je jednom u `ports/<port>/conf/port.json`. Search index je u tablici i nema llama preset. Java čita `Ports.model` / `Ports.named` i `Table.byRole`, stranice `MeridianBus.model`, a `search-up.sh` dobije portove od Jave koja ga pokreće. `SelfCheck.SEARCH_PORTS` su embedding i search index; `SearchPortsTest` to provjerava. Snimljeni `golden-*.json` nije diran. Veličina jednog lexicon paketa u `LangPack` sadrži znamenke starog porta slučajno i nije port.

## A3, Core's Termux bundle

`tools/build-app.sh core` čita `update/setup/conf/termux-bundle.json` i stavlja u APK `assets/termux/meridian-termux.tgz`, `meridian-setup.sh`, `models.json` i `search-up.sh`. Svaka datoteka dolazi iz stanice koja je vodi, ne iz kopije. Arhiva zadržava putanje koje setup skripta već raspakuje (alati i knowledge pack). Portovi nisu upisani u alate: setup ih izveze, instalacija zapiše `~/.meridian/search-ports`, alati to čitaju. Reranker nema svoju skriptu; ostaje u poslužitelju pretrage.

## A2, stranica pita Core

Jedan most `engine.`: `EngineApi` u `engine/router`, `Ask` zove stanicu koja pravilo već ima. Jedina promjena u `CoreApp` je `EngineApi.install`. Stranica šalje ono što je izmjerila; ako Core ne odgovori, nema lokalne kopije formule.

Pita Core: pretraga i kartice za model (`engine.pack`), brzina (`engine.speed`), kontekst i memorija (`engine.fit`, `engine.tokens`, `engine.memory`). Ostaje na stranici, jer Java to ne odlučuje: ICM router, filter LEARN_CARD odgovora, prikaz pulsea, i `meshNeed`. Popis je u `front/chat/TRANSLATED.md`. `AskTest` drži zapisane odgovore.

## A4, pairing library

`tools/build-spake2.sh` gradi `libmeridian_spake2.so` iz pina u `tools/natives.json` (BoringSSL prefab) i `tools/build-app.sh core` ga stavlja u APK. `Spake2Context` učitava tu biblioteku. Nema druge kopije razmjene.

## A5, jedna funkcija na jednom mjestu

`atlas/dups/SUMMARY.md` je stari inventar. Nijedna od tih putanja nije u ovom stablu, pa se tu nema što spajati. `atlas/dups/KEPT.md` imenuje svaku grupu i zašto ostaje. `node tools/duplicates.js <app>` piše `atlas/DUPLICATES-<app>.txt` za svaku aplikaciju. Isto tijelo u dvije učitane skripte je signal teme da je stranica zauzeta, čitanje caretaker reda, i poziv Repro ljuske; svako ostaje, iz razloga u KEPT. `TreeLink` je bio drugi primjerak `CardKnowledge`; sada ga zove. `HfClient.fit` je oznaka preuzimanja. `Fit` je može li model raditi. Činjenice agenta nisu Mind.

## C1, provjera prije setupa

`meridian-setup.sh --check` samo gleda i ništa ne mijenja. Zadnja linija je jedan JSON inventar: paketi, modeli i njihov checksum, binarne datoteke, indeks pretrage i njegov napredak, odgovara li pretraga, inačica paketa. `Inventory` je jedini parser. Setup na kraju piše `~/.meridian/installed.json` (inačica, modeli i checksum, vrijeme). Korak čiji su predmeti već u redu se ne ponavlja; STEP linije ostaju. Stare datoteke se samo navedu, ne brišu. `VERSION` je 3 da telefon opet prođe setup i zapiše tu datoteku.

## C2, stranica pokazuje inventar

`MeridianSetup.check` pokrene `--check` kroz postojeći Termux posao i drži zadnji inventar. Stranica Setup nabraja korake običnim riječima, stare datoteke s veličinom i gumbom Remove, i Run setup. Remove briše samo putanju koju je inventar naveo, tek nakon dodira, i to zapiše u Trust Ledger. `setup.check` i `setup.removeOld` su po jedna linija u `CoreActivity.answer`. Stavka koja je missing, bad ili old je nalaz; popravak je `setup`, koji već postoji. Ako je sve već u redu, skripta se ne pokreće.

## C3, Termux nije tu ili ne pušta Core

Setup pokazuje samo prvi korak koji nedostaje, iz `SelfCheck.termuxStep`: Termux, zatim Termux:API, zatim dozvolu "Run commands in Termux", zatim jednu liniju za kopirati. `externalApps` se čita iz odgovora Termux posla (`allow-external-apps`), ne pita se vlasnika. Stranica se osvježi kad taj odgovor stigne. `?mock=1&gate=` pokazuje svaku od četiri kartice.


