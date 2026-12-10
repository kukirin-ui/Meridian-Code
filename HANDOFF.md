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

Vrh grane `work` je `fec7182`, ne `95a7594`. C4 i C5 su ispod njega. Poslije njih su došli start Corea, watchdog, Tweaks (NEXT3) i traka statusa. To nije ponovno rađeno ovdje.

## C4, svaki port svoj build — `207d673`

Recept je `ports/<PORT>/conf/build.env`, ne `preset.env`. `Preset.KEYS` ne prima cmake zastavice; nova datoteka da `check.sh` i dalje prolazi.

- 8080, 8081, 8083: `source -DGGML_VULKAN=ON -DGGML_OPENCL=ON`
- 8082, 8084, 8085: `package -DGGML_VULKAN=OFF -DGGML_OPENCL=OFF`
- 8086 nema recept. Search nije llama poslužitelj.

`Inventory.want` za svaki llama port piše `bin PORT <sha recepta>` i `cmake PORT <sha> <tekst>`. Sha je teksta `build.env`, ne binarne datoteke. Skripta nema broj porta ni `-D` ni `GGML_`. Ista datoteka ide u APK kao `assets/termux/build-808N.env` (`termux-bundle.json`).

Binarna ide u `~/.meridian/bin/<PORT>/llama-server`. `installed.json` dobije `bins.<port>.{recipe,file}`. `--check`: nema izvršne → missing; bajtovi se razlikuju od zapisanog file sha → old; recept se razlikuje od want sha → old. Ako `bins` zapisa nema, ostaje stara usporedba (hash datoteke = want sha), pa snimljeni gotov telefon i dalje izlazi isti.

`package` kopira Termuxov `llama-server`. `source` zove cmake s zastavicama iz want datoteke, pa kopira samo `llama-server`. Gradnja je na kraju koraka 1. STEP linije nisu dirane. `MERIDIAN_BUILD` i `--build` postoje da test ne prevodi llama.cpp. `InventoryTest`: promijenjen recept stari samo taj port; stub dobije package/OFF za 8082 i source/ON za 8083.

CI na `207d673`, sve zeleno: [check](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48508088456), [chat](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48508088548), [gaming](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48508088299), [parallel](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48508088474), [nullcloud](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48508088358), [core](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48508088284).

## C5, prvi ekran — `95a7594`

`CoreApp` ima drugu liniju, stara nije prepisana: `Refresh.after(MeridianSetup::check)`. Povrat `check` se baca. `Refresh.run` zove `after` samo kad je osvježenje inačice doista na redu. Isti `versionCode` preskače `after`, pa se `check` ne vrti na svakom hladnom startu.

Stranica: `firstPanel` — `ready === true` je Health, sve ostalo (nema odgovora, `ready` false) je Setup. Gumb u navigaciji prati to. `stateJson` kad `ready` još nije u memoriji čita `termuxSetupVersion == VERSION` (3). Ako `SelfCheck.termuxStep` vrati vrata, odgovor stranici ima `ready: false` iako je inačica zapamćena. Mock: `?mock=1` je Setup, `?mock=1&ready=1` je Health. Test je node nad `core-page.js` i `mock-core.js`, ne WebView.

CI na `95a7594`, sve zeleno: [check](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48510849001), [chat](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48510849008), [gaming](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48510848943), [parallel](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48510849023), [nullcloud](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48510849024), [core](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48510849081).

## Poslije C5, već na `work` (nije C4/C5)

- `2255993` Core se pali: `getApplicationContext()` u `attachBaseContext`, zapis padova prvi, svaki dio se spaja sam, kvar ide u `core.info`.
- `85805e6`, `f6caada` Watchdog: nema crteža 20 s, ili glavna nit zapne 15 s (tick 5 s) → stogovi u Download, jednom po zastoju.
- `fec7182` Isti zapis padova za svaku aplikaciju: `meridian-<app>-crash-<time>.txt`. Watchdog Corea zove taj pisac.
- NEXT3: `5852c63` zajednička Tweaks shema (`front/theme`). `e01e9ab` Core. `e03dc7b` Gaming. `dd7d8be` Parallel. `c9d3308` NullCloud.
- `063d0b4`–`7a4cb59` Traka statusa i navigacije jednom u ljusci. Coreov header drži ime; traka su MEM i BAT. `963c802` dok Setup nije gotov, Health ima jedan nalaz i vezu na Setup. `fc10a27` nalaz drži naslov i rečenicu odvojeno.

Na `fec7182` u trenutku ovog zapisa `check` je zelen ([48584782170](https://github.com/kukirin-ui/Meridian-Code/actions/runs/48584782170)). chat, gaming, parallel, nullcloud i core su još išli. Prije telefona pogledaj ih. Ne pretpostavljaj da su zeleni.

## Nije napravljeno

Telefon. Nijedan APK nije potpisan ovim ključem i ništa nije instalirano. NEXT.md dio B i NEXT2 "prije brisanja Termuxa" i dalje stoje. Ključ je u Termuxu. Prije brisanja:

```
termux-setup-storage; sleep 5; cp -r ~/meridian-keys /sdcard/Download/meridian-keys-backup && ls /sdcard/Download/meridian-keys-backup
```

Zatim vrati ključ u `~/meridian-keys` i potpiši pet aplikacija jednom linijom iz NEXT.md (`tools/sign-app.sh`, `MF_KEY=~/meridian-keys/meridian-family-243.p12`). Core prvi. Ključ, keystore i `.env` ne idu u git.

Tri puta do `llama-server` se ne poklapaju. Setup (C4) piše `~/.meridian/bin/<PORT>/llama-server`. `engine/start-port/script/start.sh` za `BUILD` cpu ili gpu traži `~/.meridian/ports/<PORT>/bin/llama-server`, a Termuxov paket samo kad je `BUILD=package`. Preseti 8080–8085 su `cpu` ili `gpu`, ne `package`, pa start nakon ovog setupa i dalje kaže `NOBUILD`. `ports/8084/.../embedding-server.sh` prvo uzme `command -v llama-server`, pa tek `~/.meridian/bin/llama-server` bez broja porta. C4 tu datoteku ne dira.

`source` kopira samo `llama-server`, ne `libllama.so` ni Vulkan biblioteke pokraj nje. `start.sh` arhitekturu traži i u tim bibliotekama. GPU build na telefonu može pasti i kad checksum recepta bude ok.

`package` ne prevodi s `-DGGML_*=OFF`. Te zastavice su samo identitet recepta. 8082, 8084 i 8085 imaju isti `build.env`, dakle isti sha i istu kopiju Termuxovog binarca. Promjena `preset.env` (CTX, MODEL, BUILD) ne stari port. Stari ga samo promjena `build.env`.

`Refresh.after` ne gleda telefon na svakom paljenju. Stranica bira Setup ili Health iz `termuxSetupVersion` prije nego što novi inventar stigne. Obrisan binarni poslije "gotovo" ostaje Health dok netko ne stisne Look again ili se ne promijeni `versionCode`.

NEXT3 je u gitu. Usporedba slika i "jedan ekran po odjeljku" na telefonu nisu rađeni. `node tools/duplicates.js` za svaku aplikaciju ovdje nije ponovno pušten.

Lokalno, nije na `origin/work`: izmjene `core/CONTEXT.md`, `engine/CONTEXT.md`, `fixer/CONTEXT.md` i nepraćeni `README.md` (151 stanica, stanja, razlika inventar / built / spojeno). Ne tretiraj ih kao izvor. `front/core/station.json` i dalje zna biti `planned` iako se aplikacija slaže. `found/` se ne prepisuje.

## Što sljedeći radi

1. Pričekaj šest CI na `fec7182`. Ako nešto padne, to je taj commit, ne C4/C5.
2. Na telefonu spoji putanju. Jedan binarni po portu, tamo gdje `start.sh` stvarno gleda, ili `start.sh` neka čita `~/.meridian/bin/<PORT>/llama-server`. Isto za embedding poslužitelj. GPU build neka ponese i `.so` koje taj binarni traži. Ne upisuj portove ni zastavice u `meridian-setup.sh`.
3. Tek onda dio B: backup ključa, potpis, Core pa ostale četiri, Health / Setup / Chat / pretraga / tri aplikacije u Apps in step. Što ne radi, tekst s Healtha ili slika.
4. CONTEXT i README committaj samo ako brojke još drže `station.json`. `python3 tools/check.py --check` prije pusha. Push samo na `work`.


