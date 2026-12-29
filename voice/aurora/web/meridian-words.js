/* MERIDIAN_WORDS  meridian-words.js (voice/aurora): what a sentence orders, in the owner's own words: English, Croatian, German,
   short ("RAM?"), with typing faults ("opne developr setings"), and several orders in one sentence. No model and no network.
   A word is first taken for the nearest one Aurora knows, then every word becomes what it means (CONCEPTS), and few rules read
   the meanings (one). A sentence is cut in two only where each side is an order by itself. What it does not know is nothing:
   null, and the plan goes the old way (the front door, the model).
     MeridianWords.steps(text) -> [{ ask, input }] | null         the inputs carry the owner's own text where one is needed
     MeridianWords.meaning(text)  the meanings, in order (tests) */
(function (W) {
  "use strict";
  if (W.MeridianWords) return;
  function L(s) { return s.split(" "); }
  /* meaning -> the words for it, as they are typed: small letters, no accents. A star stands for any ending */
  var CONCEPTS = {
    ON: "allow dopusti erlaube on enable activate upali ukljuci ein an einschalten anmachen anschalten aktiviere aktivieren aktivier gore paljenje ukljucit ukljuciti upaliti aktiviraj restore aufdrehen osposobi knips anknipsen schalt_ein ukljucite upalite turn_on flip_on",
    OFF: "off disable deactivate iskljuci aus ausschalten ausmachen deaktiviere deaktivier cut trenne trenn dolje iskljuciti ausknipsen iskopcaj iskljucite kapp kappe abdrehen",
    ONOFF: "ugasi stop stoppe stopp shut zaustavi unload beende beend halt halte herunter herunterfahren down kill drop makni raus schmeiss spusti runterfahren runterfahre dicht prekini izbaci zumachen",
    RESTART: "restart reset reboot cycle resetiraj restartaj neu neustart neustarten ponovno opet again wieder reconnect zuruck zurueck setzen bouncing bounce neustarts restarta restarting osvjezi osvjeziti obnovi prodrmaj prespoji erneuere erneuern auffrischen frisch refresh relink rejoin toggle_off_on",
    START: "start run launch pokreni starte load ucitaj fahr boot starten spin serve host posluzuj posluzi digni podigni hochfahren hochfahre bediene kick fire boote pusti pustite pokrenite podici pokrenut pokrenuti anwerfen wirf anschmeissen fahre bring_up deploy lansiraj lansirati",
    OPEN: "open otvori show offne oeffne offnen oeffnen auf aufmachen otvaranja otvaranje launching pokretanja aufmachen lansiraj foreground udi prebaci_se wechsle wechsel ruf hol hop jump summon pull",
    LOOK: "inspect ispitaj untersuch untersuche gesamtstatus check read see tell look show give list how what which is are am status state usage busy load left available current currently level right now provjeri pogledaj pokazi reci daj izlistaj koliko kolko koliki kolika koji koja koje kakav kakva kakvo jesam trenutno trenutna trenutni sad sada stanje procitaj pregled overview prozent prozenta percent posto preostalo ostalo pruf prufe pruef pruefe schau zeig zeige sag gib wie wieviel viel welche welcher welchem welches aktuell aktuelle aktueller aktuellen gerade moment stand zustand uberblick noch bin habe lauft laufen radi rade imam grije zauzet opterecen opterecenje auslastung ausgelastet beschaftigt last voll puna pun full spojen verbunden connected installed instalirane installiert installierte any doing going pise steht einstweilen chk vidi vidim ocitaj ocitati lesen lies prufen pruefen checken checke ablesen anzeigen zeigen popis gimme dump holen gledaj pogledati schauen nachschauen reading checking hol kaj modellstatus netzstatus ocitaj ocitati prikazi prikazite ermittle auslesen lies_aus miss measure inspect provjeriti procitaj_stanje kolika koliki",
    FREE: "free clear clean oslobodi ocisti leeren leere frei freimachen release close zatvori schliess schliessen schliesse purge empty isprazni flush clearing freeing freigeben freigib ciscenje ciscenja oslobadanje oslobadanja leer purging rastereti rasteretiti pometi pomesti pocisti procisti isprazniti reclaim sweep declutter entlaste entlasten freirau raume raum aufraumen flush",
    TEST: "test check verify testiraj provjeri teste testen prove",
    FIX: "fix repair popravi ispravi repariere reparier korrigiere korrigier beheb behebe correct patch zakrpaj fixe rijesi sredi",
    SWITCH: "turn switch schalte schalt set prebaci",
    CHANGE: "update edit change work add refactor modify dodaj uredi promijeni ispravi azuriraj bearbeite bearbeit andere aendere aktualisiere raum raeum erganze ergaenze erweitere einbauen fixen ausgeben hinzufugen fug fuge ugradi einbau fix nadogradi rijesi sredi",
    MAKE: "make create build write generate draw napravi izradi napisi slozi nacrtaj pretvori erstelle erstell schreib schreibe bau baue entwickle zeichne zeichnen mach mache generiere generate sketch code design dizajniraj programmier programmiere osmisli gestalte gen",
    WHY: "why cause caused wrong diagnose analyze analyse explain mean means figure objasni dijagnosticiraj analiziraj znaci zasto uzrok javlja erklar erklare bedeutet diagnostiziere diagnostizier analysiere warum ursache help hilf pomozi dobivam getting bekomme krieg",
    AIRPLANE: "airplane flight aeroplane avion zrakoplovni avionski flugmodus flugzeugmodus",
    SAVER: "saver saving stednja stednju stednje energiesparmodus sparmodus stromsparmodus energiesparen akkusparmodus akkusparen",
    BATTERY: "aku battery charge baterija bateriju baterije baterijom akku akkuladung akkustand batterie akkusparmodus baterijom batt bat bater",
    WIFI: "wifi wlan", DATA: "data podatke podataka podaci daten", MOBILE: "mobile mobilne mobilnu mobilni mobilen cellular mobil cell mobilfunk mobilnet mobilnog",
    NET: "internet internetzugang internetu interneta net neta netu", SIGNAL: "netzwerksignal netzsignal network signal mreza mrezu mreze reception empfang netzwerk netz verbindung connection veza vezu signalstatus netzwerkstatus netzwerkverbindung online netzstatus mrezi mreze",
    MEMORY: "speicherauslastung ram-auslastung ram memory memoriju memorija memorije arbeitsspeicher rama", SPEICHER: "speicher speicherplatz", STORAGE: "storage disk pohrana pohrani pohrane prostor prostora space interna interne interner internal platz plac",
    TEMP: "hto temperature temp temperatura temperaturu temperatur hot warm heiss overheating overheat vruc vruce topao toplina pregrijava grije heat heating burning gluht gluht kocht",
    CPU: "cpu processor procesor procesora prozessor prozessorauslastung cpu-auslastung", GPU: "gpu graphics graficki grafikeinheit grafikchip",
    APPS: "apps applications aplikacije aplikacija anwendungen programme appove", APP: "app aplikaciju application anwendung", INSTALLED: "installed instalirane installiert installierte drauf",
    BACKGROUND: "background bg pozadinske pozadini hintergrund", PHONE: "phone device mobitel mobitela mobitelu mob mobu telefon telefonu telefona uredaj uredaja uredaju handy handys gerat gerats handywerte systemwerte geratewerte geraetewerte aufm",
    ALL: "gesamtstatus insgesamt full whole overall everything overview general kompletan cijeli cijelog opce sve uberblick insgesamt vollstandigen complete all alle svi svega sav grun",
    MODEL: "model models modell modelle modeli modela sprachmodell modellserver ki-modell ki-modelle server modellstatus llm inferenz inferenzserver posluzitelj posluzitelja weights gewichte tezina tezine daemon listener", AI: "ai ki local lokalni lokale lokales",
    CORE: "core", CHAT: "chat", GAMING: "gaming", PARALLEL: "parallel", NULLCLOUD: "nullcloud",
    SETTINGS: "entwickleroptionen settings options postavke opcije einstellungen optionen", DEV: "developer dev developers razvojne razvojni programere developere entwickleroptionen entwickler", ANDROID: "android androidu androida",
    HEALTH: "health healthcheck zdravlje zdravlja gesundheit gesundheitszustand systemcheck zdravo gesund systemzustand systemgesundheit", MERIDIAN: "meridian meridiana meridianu",
    BROKEN: "broken failing failed late behind ispravno steka kvar ne-radi storungen verzogerungen ausgefallen kasni pada u-redu ok okay fine working",
    SELFTEST: "selftest self-test samotest samotesta selbsttest kurztest volltest selfcheck samoprovjera samoprovjeru dijagnostika dijagnostiku diagnostic diagnostics selbstdiagnose", FULL: "full complete potpuni potpun puni cijeli vollstandigen volltest thorough thoroughly kompletni kompletna kompletnu kompletan kompletten komplett vollen voller volle tiefen tiefe deep entire whole dubinski temeljit temeljiti temeljitu temeljita detaljni detaljnu opsezni opseznu cjeloviti cjelovitu dubinski dubinsku thorough comprehensive exhaustive indepth grundlich grundliche grundlichen ausfuhrlich ausfuhrliche umfassend umfassende", QUICK: "quick fast brzi brz schnellen schneller kurztest kurz kratki kratku kratka brzu brzinu short kurzen kurze kurzer schnell brzog brzi brzu brza kratki kratku kratka brzinski brzinsku ekspresni ekspresnu blic express rapid kurzen kurze schnelle schneller flotten flotte flott",
    LIBRARY: "librry libary library knjiznici knjiznica knjiznicu knjiznice cards card kartice karticu bibliothek wissensbibliothek knowledge karten",
    LAB: "lab labu laboratoriju labor", INSIDE: "wakelock wakelocks wake-locks logcat selinux governor governors dmesg binder hal hals sensors senzore senzori kernel adb daemon services servisi hintergrunddienste services dozvole surfaceflinger surfaceflingeru surfaceflingera thermal thermische wakelockove",
    DIAGRAM: "diagram dijagram diagramm flowchart flussdiagramm mindmap mindmap-diagramm umnu chart shema shemu schaubild flowchart", PICTURE: "bld picture image photo wallpaper icon logo animation banner slika sliku pozadinu ikonu animaciju bild hintergrundbild symbol app-symbol animation endlos-animation poster badge znacku znacka abzeichen emblem pic header wallpaperi",
    PROGRAM: "python-programm node-projekt cli-projekt python-skript bash-skript script program app website page webpage calculator tool game project skriptu skripta program aplikaciju stranicu stranica kalkulator igru projekt skript programm webseite html-seite seite web-app offline-web-app stopuhr rechner cli",
    PYTHON: "python py", JS: "javascript js node", CLANG: "c", CPP: "c++ cpp", CODE: "code snippet one-liner function kod kodu izraz funkciju code python-code javascript-code funktion python-funktion python-snippet javascript-snippet einzeiler python-einzeiler ausdruck javascript-ausdruck loop skriptu",
    ERROR: "error errors traceback exception message output greska gresku greske poruku ispisa ispis fehler fehlermeldung fehlermeldungen meldung linker-meldung crash", CLIPBOARD: "clipboard meduspremnik zwischenablage", COPY: "copy kopiraj kopiere kopier prekopirati prekopiraj ubernimm ubernehme abgreif yank",
    EXECUTE: "execute izvrsi fuhr fuhre fuehr fuehre lass run pokreni test testiraj teste ausfuhren starte exec izvrsiti run",
    FIND: "find search lookup trazi potrazi nadi pretrazi such suche finde durchsuche schlag nachschlagen",
    /* things of the world outside the phone: never an order for Aurora */
    OUTSIDE: "buy order purchase pay send email mail e-mail sms whatsapp delete erase remove sign transfer amazon kupi naruci plati posalji javi obrisi izbrisi pobrisi potpisi uplati bestell bestelle kauf kaufe bezahl schick schicke sende losch losche entferne unterschreib uberweis uberweise"
  };
  var MEANS = {}, KNOWN = {}, STAY = {};
  Object.keys(CONCEPTS).forEach(function (k) { L(CONCEPTS[k]).forEach(function (w) { (MEANS[w] = MEANS[w] || []).push(k); (KNOWN[w.length] = KNOWN[w.length] || []).push(w); }); });
  /* everyday words that are near one of ours and are not it */
  /* words of every day that change nothing about an order (a negation is not among them) */
  L("abend aber about across actually afraid after again ahead ajd ajde ajmo ako aktuell aktuelle aktuellen ali all alle allen alles already als also and another anschliessend any anything arbeit are around asap auch auf augenblick aus available avion avionu away back bahnhof bald barem bas basically because bed been before bei being belegt belegung besprechung better between big bih bila bili bilo bin bio bis bismo bist bit biti bitte bleiben bleibt board boarding bok both bottom brauche brauchen brauchst bring bringen brzinski brzo bude budem budu bus can car cause cell cellphone cetiri charger charging check checks cijela cijeli cijelo cijelog come comes could currently dabei daj daje dajte dali damit dan dana danach danas danke dann daran darauf das dass dazu dein deine deinem deinen dem den denn der derzeit des detaljan detaljno device dich did die diese diesem diesen dieser dieses dir dobro doch does doing dok dolje done dort dosta down dran drauf drin durch during dva dvije each eben eigentlich eight ein eine einem einen einer eines einfach einige else eno enough erneut erst erstens eto etwa etwas even evening every everything evo fast feel feeling feels few fine first five flight flug flugzeug for forward four free frei freie freien freier freies from full fur ganz ganze ganzen gdje geben gegen geh gehen geht gemacht genommen genug gepruft gerade gerat geraten gerats gern gerne gesamte gesamten gesehen gestern get gets getting geworden gib gibt gimme give gives gleich goes going gone gonna good gore got gotta great guck gucken gut hab habe haben had hajd hajde hajmo halt handset handy handys hangen hangt has hast hat hatte hause have having hej hello her here heute hey hier him hin hinter his hitno hoce hocemo hoces hoch hocu home hour how htio htjela hvala ich ici ide idem idemo ides idi ihm ihn ihr ihre ihren ili ima imaju imam imamo imas imate immediately immer inace inside instantly into ispod ist isto its izmedu iznad jako jedan jede jeder jedes jedino jedna jedno jel jemand jener jer jesam jesi jest jesu jetzt jos jucer just jutro jutros kabel kabelu kad kada kaj kakav kako kakva kakve kakvo kamo kann kannst kasni kasnije keep keeps kein kind kindly know kod koja koje kojem koji kojih kojim kojima koju koliko kolko kolodvor komm kommen kommt konnen konnte konntest krecem kreni krenuti kroz kuca kuci kurz ladegerat ladekabel landed langsam lass lasse lassen last lasts later laufen laufend laufenden lauft leave leaves left leg legen let lets letu liegt lijepo like literally little loaded loading long look looking looks los lot mach mache machen macht make mal malko malo man manje many may maybe meeting mehr mein meine meinem meinen meiner meines mene meni mich might mind mine minute minuten minutu mir mit mnom mob mobile mobiltelefon mobitel mobitela mobitelu mobu mochte mochtest moci mogao mogla mogu moj moja moje mojeg mojem mojih mojim mojoj moju molim molimte moment momentan more morgen morning most movie mozda moze mozemo mozes mozete much muss musst must myself nach nachher nacht nah nakon nam nama napravi napraviti naprijed naravno nas natrag naturlich nazad neben need needs nego nehmen neka neke neki neku nema nemam nesto netko new next nice nichts niemand night nimm nine nisam nista njega njemu njih njima njoj nju noc nocas noch nochmal nor nothing now nur oder odlicno odmah off office okay okej oko old ona onaj onda one onih only ono onog onom onto onu oops opet ostaje ostalo ostane other otprilike our ours out outside ova ovaj ovdje ove over ovih ovo ovog ovoj ovom ovu own paar perhaps pet phone phones plane please pliz pls plugged pogledaj pogledajmo pogledam pokazi polako ponovno ponovo posao poslije poslu potom potpuni potpuno preko prema premalo preostalo presently previse prije protiv provjerimo prufen prva prvo punjac punjacu puno put puts putu quick quickly rade radi radis raditi really reci remaining remains restliche right run runs runter sad sada sag sage sagen said sam same samo sastanak sastanku sat sati save saves saving say says schau schaue schauen schnell schnellen schon second seconds see seem seems sehen sehr sein seit sekundu set sets setz setzen seven shall she short should show sich side sie sieh sigurno simply since sind six skoro skroz sleep slobodan slobodna slobodne slobodni slobodno slobodnog slow slowly small smartphone smije smijem smo sofort soll sollst sollte some someone something sondern soon sorry sort spater sta stark station stavi stavljaj stay stays ste stehen steht stell stellen still sto stretch stuck stuff stunde stunden such super sure sutra sva svaka svaki svako sve svi svog svoj svoje svojeg svoju taj take takes taking takoder takodjer tamo tebe tebi tek telefon telefona telefonu tell ten termin than thank thanks that the their them then there these they thing things think this those three through tih till tim time today toga toj toll tom tome tomorrow tonight too top train treba trebala trebalo trebam trebao trenutak trenutna trenutne trenutni trenutno tri tries trotz try trying tun tvoj tvoja tvoje two uber ubrig ucini ucitan ucitani ucitano uhr und under ungefahr uns unser unsere unter until unutra uredaj uredaja uredaju uredu use used uses using ustvari uzmi vam vama van vani vas vec vecer veceras verfugbar verfugbare very vidi vidim vidimo vidis viel viele vielen vielleicht vise vlak vlaku voll vom von vor vorher wahrend wann wanna want wants war waren warum was week weg wegen weil weiss weisst wem wen wenig weniger wenn wer werden were what whats when where whether which while who whom whose wie wieder wieso will willst wir wird wissen with woher wohin wohl worden work working works would wurde wurdest yeah yep yesterday you your yours zanima zapinje zapravo zasto zatim zato zauzece zauzet zauzeto zauzima zbog zeig zeige zeigen zeit zelim zelio zelis znam znati zuerst zug zum zunachst zur zwischen").forEach(function (w) { STAY[w] = 1; });
  /* near one of ours, and something else */
  L("modul modula module modulu modules modulen volllast last belastung auslastung verbrauch opterecenje opterecenja procese procesi procesa process processes prozess prozesse tasks task idle aktivnih aktivne active aktiv svih svim jednu jednog drei neun acht sechs sieben zehn elf zwolf devet osam sedam sest deset jedanaest dvanaest direkt direktno upravo spojio spojen standard osnovne osnovni osnovna glavnu glavna glavni hauptsachlich link links carrier sim drive drives hard percentage percent posto postotak prozent snapshot radni radna radno mobilni_modul kucni private privatni privatnu foreground workspace hub app-u konacno endlich ruhe miru citam lese knjigu buch ladekabel steckt drin utaknut iskopcanog kabelu inventar bestand prikaz ansicht view screen wellness reply answer").forEach(function (w) { STAY[w] = 1; });
  L("gelandet landed sletio sletjela sletjeli izdrzi izdrzati veceri langer longer duze radnu radnoj radnom ucitani podignut podignuti podignuta uberhaupt anything plugged cable gut besser radije donnerstag ponedjeljak today").forEach(function (w) { STAY[w] = 1; });
  L("port ports porta portu portova portovima prot prtu sustav sustava sustavu system systems running nacin mode mod rada modus access pristup zugang dio werten werte wert").forEach(function (w) { STAY[w] = 1; });
  L("neku neki neke neka nekom nekome nekog neko vuce vuci tren trenu vlak vlaka train plane flieger boarding bars stats stat statistike values werte vrijednosti lagging bad ruckelt sekunde sekundu everything now rn pls plz bitte jetzt mal kannste kaj jel odjednom vom daten change state rate late date data-set tips art part start-up line offline local lokal note notes text message rest house home web the and then that this there them than with from form into onto over ever even need seed feed mode made more most some same come home when where while who whom does done here hear near year your yours our ours out one once only other after before because about also always just make take want went will would could should can may might must been being has had have was were not new now know news no nor for of or so to too two at as be by do go he her his him if in it its me my us we you use used uses time file files line lines long last list world work works word words water best better first next every each day days week month red blue green dark light white black sun son see sea set get got let put say said says way ways why buy bye pet cat dog car bus ali kao kad dok gdje ovo ono taj ova oni nam vam mene tebe meni tebi biti bio bila bilo budem nije nisu smo ste bez kroz preko prije poslije nakon zbog iako ako jer dan dana noc voda grad kuca auto pas der die das den dem des ein eine einen einem einer und oder aber nicht mit fur von zu zum zur im ins am ist sind war wird werden kann soll muss auch nur schon mal da dort hier man mich mir dir dich uns euch sein ihr ihre haus baum hund gut gute einen uber den meines meiner geht dem lies aus prif ganz bitte leben umrechnet meilen kilometer kleines kleine kleinen mali mala malo male ordner mapa mapi mapu eingabe ergebnis berechnen").forEach(function (w) { if (!MEANS[w]) STAY[w] = 1; });

  /* other ways to say the same thing (A2, wave 7): what stands behind is read as what stands in front. Several words together say more
     than each alone, so the longest one counts; a single word we have a meaning for already keeps it */
  var SAYS = [
    ["health", "zdravstveni pregled;zdravstveni karton;vitalni znakovi;vitalni parametri;puls sustava;sistematski pregled;opce stanje;opceg stanja;opcem stanju;kardio pregled mobitela;dijagnosticki pregled;tehnicki pregled;gesundheitscheck;vitalwerte;systempuls;rundumcheck;zustandscheck;betriebszustand;gesamtzustand;funktionsprufung;wartungscheck;tuv furs handy;vital signs;vitals check;wellness check;system pulse;overall condition;diagnostic sweep;fitness check;sanity check;housekeeping check;readiness check"],
    ["selftest", "samoprovjera;samoprovjere;samoprovjeru;samoprovjerom;samotestiranje;samodijagnostika;unutarnji test;interna provjera;kontrolni niz;probni niz;verifikacijski paket;selbstprufung;eigendiagnose;eigentest;pruflauf;kontrolllauf;verifizierungslauf;testdurchlauf;systemprufung;abnahmetest;self diagnostic;self verification;built in check;diagnostic suite;verification sweep;integrity run;smoke suite;post check;internal audit"],
    ["model server", "posluzitelj modela;posluzitelja;posluzitelju;lokalni endpoint;api tocka;izlozi model;podigni posluzitelj;ugasi posluzitelj;mrezna usluga modela;http posluzitelj;endpunkt;modell dienst;schnittstelle hochfahren;schnittstelle abschalten;lokalserver;inferenzserver;api dienst;inference endpoint;model daemon;local api host;serving daemon;expose endpoint;spin up endpoint;halt daemon;http listener"],
    ["model state", "inventar modela;aktivni modeli;status posluzitelja;stanje tezina;koji je model ziv;dostupni modeli;pregled modela;modellbestand;modellubersicht;geladene gewichte;aktive instanzen;serverstatus;modellverzeichnis;was gerade lauft;instanzstatus;model inventory;loaded weights;active instances;serving status;runtime roster;model catalog;daemon status;weight status"],
    ["quick", "kratak;brzinski;leteci;blic;ekspresni;oberflachlich;stichprobe;lightweight;cursory;spot check;abbreviated;short form"],
    ["full", "temeljit;temeljiti;detaljni;sveobuhvatni;opsezni;cjeloviti;dubinski;od glave do pete;do kraja;grundlich;umfassend;ausfuhrlich;luckenlos;tiefgehend;thorough;exhaustive;comprehensive;end to end;in depth;rigorous;deep dive"],
    ["start", "podigni;otvori slusanje;pusti u pogon;zavrti;osposobi;stavi u rad;anschieben;in betrieb nehmen;aufschalten;anwerfen;bereitstellen;boot up;activate listener;put online;launch listener"],
    ["stop", "obori;obustavi;utihni;iskopcaj;skini s mreze;zaustavi slusanje;herunterfahren;abwurgen;stilllegen;abschalten;kappen;vom netz nehmen;tear down;halt listener;wind down;kill daemon;quiesce"],
    ["chat", "dopisivanje;brbljaonica;caskanje;cet;ceta;cetu;gesprachsfenster;plauderei;nachrichtenfenster;dialogmodul;schreibfenster;messenger pane;conversation tab;dialogue window;assistant pane;talk module;messaging view"],
    ["core", "glavna aplikacija;glavni modul;sredisnjica;jezgra sustava;maticna aplikacija;osnovni paket;hauptmodul;kernanwendung;basismodul;hauptprogramm;stammanwendung;main hub;primary suite;central module;base console;flagship module"],
    ["gaming", "igrice;igrica;igricu;igranje;gejming;gejminga;igraonica;igracki mod;gejmerski dio;spielemodus;zocken;spielbereich;zocker app;spielezentrale;daddeln;game hub;play deck;arcade launcher;gamer suite;game booster"],
    ["nullcloud", "nulklaud;nula oblak;prazni oblak;privatni oblak;lokalni oblak;offline oblak;sef u oblaku;nullwolke;privatwolke;lokalwolke;offline wolke;datentresor;heimwolke;zero cloud;private vault;offline sync;local cloud;airgapped vault;zero sync"],
    ["parallel", "paralela;paralele;paralelu;usporedna radna zona;klonirani prostor;podijeljeni prostor;parallelraum;doppelinstanz;zweitraum;klonbereich;nebenraum;gleichlauf;dual space;side by side workspace;cloned sandbox;twin instance;multi pane;split sandbox"],
    ["battery saver", "stednja energije;stedni rezim;ekonomicni mod;eko rezim;cuvanje baterije;sparanje baterije;sparni mod;niska potrosnja;energiesparmodus;akkuschoner;sparbetrieb;okomodus;verbrauchsreduktion;eco mode;low power mode;juice saver;power throttle;endurance mode;battery preservation;frugal mode"],
    ["mobile data", "mobilni promet;mobilna veza;cetiri ge;pet ge;podatkovni promet;sim mreza;vanjski net;handydaten;funknetz;datenverbindung;mobilnetz;lte einschalten;funkdaten;mobile carrier data;cell radio;sim data;carrier connection;4g radio;5g radio"],
    ["restart mobile data", "osvjezi mobilne podatke;resetiraj mobilnu vezu;ponovo spoji sim;prespoji 5g;prodrmaj mobilni net;obnovi podatkovnu vezu;mobilfunk neu verbinden;funkverbindung zurucksetzen;datenleitung erneuern;mobilnetz auffrischen;lte neu anstossen;bounce cellular;cycle mobile radio;re register sim;refresh carrier link;re establish cellular"],
    ["free memory", "isprazni radnu memoriju;pometi ram;procisti pozadinu;pogasi pozadinske;oslobodi radni prostor;rastereti memoriju;pobrisi kes;arbeitsspeicher leeren;hintergrund aufraumen;speicher entlasten;ballast abwerfen;zwischenspeicher raumen;ram freiraumen;reclaim memory;purge background;sweep idle apps;trim working set;declutter memory;release buffers"],
    ["internet", "mrezna veza;svjetska mreza;spoj na mrezu;online veza;konekcija;konekcije;konekciju;internetska veza;netzzugang;onlineverbindung;netzanschluss;webzugang;datennetz;connectivity;outside link;uplink"],
    ["open", "lansiraj;izbaci na ekran;udi u aplikaciju;otkljucaj modul;pozovi aplikaciju;prebaci se na;aufrufen;hochholen;einblenden;anwendung starten;hineinwechseln;summon app;hop into;foreground app"],
    ["settings", "izbornik podesavanja;upravljacka ploca;konfiguracija;konfiguraciju;zupcanik;sistemski izbornik;podesi opcije;systemmenu;konfigurationsmenu;zahnradmenu;voreinstellungen;steuerzentrale;gerateeinstellungen;preferences pane;control panel;gear menu;configuration screen;system preferences;opce postavke;glavni izbornik;osnovna podesavanja;podesavanja sustava;sistemske opcije;grundeinstellungen;hauptmenu;allgemeine optionen;systemoptionen;standardeinstellungen;general preferences;standard settings;system menu;device preferences"],
    ["wifi", "bezicna mreza;bezicnu mrezu;bezicni net;vajfaj;vajfaja;kucna mreza;ruter veza;lokalna bezicna;funknetzwerk;drahtlosnetz;heimnetz;kabelloses netz;routerverbindung;drahtlosverbindung;wireless lan;wireless radio;home wireless;wlan radio;wireless link"],
    ["restart wifi", "osvjezi bezicnu;prespoji vajfaj;resetiraj ruter vezu;ponovno zakaci bezicnu;prodrmaj bezicnu mrezu;obnovi bezicni spoj;funknetz auffrischen;drahtlosverbindung erneuern;heimnetz neu einwahlen;drahtlosmodul zurucksetzen;routerlink neu aufbauen;bounce wireless;cycle wlan;rejoin wireless;re handshake wireless;refresh wireless radio;relink wlan"],
    ["turn on", "ukopcaj;prikopcaj;zakaci;otvori ventil;stavi na ukljuceno;upogoniti;zuschalten;anknipsen;freischalten;scharfschalten;engage;energize;aktiviere;ukljuci;upali"],
    ["turn off", "otkopcaj;prekini dovod;zavrnes;utrni;skini s pogona;stavi na ugaseno;ausknipsen;ausmachen;abtrennen;abklemmen;stillextern;wegtrennen;totlegen;disengage;deaktiviere;trenn;kapp"],
    ["developer settings", "razvojni izbornik;programerske postavke;programerski izbornik;napredni alati za razvoj;otklanjanje pogresaka;entwicklermenu;programmierer optionen;profi einstellungen;debug menu;entwicklereinstellungen;engineering menu;debugger settings;sdk options;usb debug menu;builder options"],
    ["overall status", "cjelokupno stanje;kompletan presjek;sveukupno ocitanje;puni izvjestaj;svi pokazatelji;kompletna slika;gesamtubersicht;vollbericht;alle kennwerte;komplettstatus;rundum auslesung;gesamtbild;full rundown;complete snapshot;every metric;whole picture;top to bottom readout"],
    ["installed apps", "instalirani programi;aktivni programi;koje aplikacije rade;paketi na uredaju;softver na mobitelu;installierte programme;programmliste;laufende anwendungen;app verzeichnis;anwendungsliste;installed software;active packages;program roster;loaded applications;software inventory"],
    ["battery level", "akumulator;akumulatora;napunjenost;postotak punjenja;stanje struje;kolko ima struje;baterijica;celija napajanja;ladestand;energiereserve;restladung;stromreserve;ladezustand;charge level;power reserve;remaining juice;cell percentage;energy level;battery gauge"],
    ["cpu", "procesor;procesora;procesoru;sredisnja jedinica;jezgre procesora;takt procesora;opterecenje jezgri;prozessor;rechenkern;rechenwerk;prozessorlast;taktfrequenz;kerne;processor load;compute cores;clock frequency;silicon cores;main chip;core utilization"],
    ["gpu", "graficka;graficke;grafickoj;graficki cip;graficki procesor;akcelerator slike;vulkan cip;grafika uredaja;grafikkarte;grafikchip;grafikeinheit;bildprozessor;grafiklast;beschleuniger;graphics chip;shader cores;graphics engine;video accelerator;render chip;graphics load"],
    ["memory usage", "radna memorija;radne memorije;radnoj memoriji;zauzece memorije;slobodna memorija;operativna memorija;ramovina;speicherbelegung;hauptspeicher;speicherauslastung;speicherstand;working memory;ram footprint;memory headroom;free pages;heap pressure;memory utilization"],
    ["network signal", "stanje veze;jacina signala;signalu;mrezni status;propusnost;kasnjenje veze;leitungsstatus;durchsatz;funkstarke;reception bars;link quality;network throughput;connection stats;radio reception"],
    ["storage", "pohrana;pohrane;slobodni gigabajti;unutarnja memorija;popunjenost diska;festplattenplatz;restkapazitat;geratespeicher;fullstand;disk capacity;available gigabytes;internal drive;free room"],
    ["temperature", "vrucina;toplina;topline;grijanje uredaja;termo senzori;koliko je vruc;pregrijavanje;warmeentwicklung;hitze;gradzahl;geratetemperatur;uberhitzung;warmefuhler;thermal reading;heat level;degrees celsius;thermals;overheating check;chassis warmth"],
    ["quick selftest", "kurztest;blitztest;eiltest;basischeck;schnelltest"],
    ["full selftest", "vollprufung;komplettdurchlauf;complete sweep;volltest;tiefenprufung"],
    ["airplane mode", "zrakoplovni nacin;avionskog moda;avionskom modu;letni rezim;rezim leta;aero mode;plane mode;flugbetrieb;avioncic"],
    ["airplane mode off", "izlaz iz leta;iskljuci avion;makni avioncic;flugmodus beenden;flugbetrieb aus;flugzeugsymbol weg;funk wieder freigeben;exit flight mode;drop aero mode;clear plane mode;unblock radios;come out of flight"],
    ["copy", "prekopiraj;spremi u memoriju kopiranja;zabiljezi za lijepljenje;uzmi u meduspremnik;in den speicher legen;zum einfugen merken;yank to clipboard;stash in clipboard;grab string;put on pasteboard;clip text;hold for pasting"]
  ], SAID = {}, SAID_RX = null;
  SAYS.forEach(function (x) { x[1].split(";").forEach(function (w) { if (w && !(MEANS[w] && w.indexOf(" ") < 0)) SAID[w] = x[0]; }); });
  SAID_RX = new RegExp("(?<![a-z0-9])(?:" + Object.keys(SAID).sort(function (a, b) { return b.length - a.length; }).join("|").replace(/ /g, "[ -]") + ")(?![a-z0-9])", "g");

  /* "auf Port acht null neun vier": a port said digit by digit (a speech recogniser writes it so) */
  var DIGIT = {}; ["zero null nula nul oh", "one eins ein jedan jedna", "two zwei zwo dva dvije", "three drei tri", "four vier cetiri", "five funf pet", "six sechs sest", "seven sieben sedam", "eight acht osam", "nine neun devet"].forEach(function (l, n) { l.split(" ").forEach(function (w) { DIGIT[w] = n; }); });
  var DIGITS_RX = new RegExp("(?<![a-z])(?:" + Object.keys(DIGIT).join("|") + ")(?:[ -]+(?:" + Object.keys(DIGIT).join("|") + ")){3}(?![a-z])", "g"), EIGHTY = /\b(?:eighty|achtzig|osamdeset)[ -]+(ninety|neunzig|devedeset|eighty|achtzig|osamdeset)(?:[ -]+(?:und |i )?([a-z]+))?/g;
  function plain(t) { return plain0(t).replace(DIGITS_RX, function (x) { return x.split(/[ -]+/).map(function (w) { return DIGIT[w]; }).join(""); }).replace(EIGHTY, function (x, ten, one) { var d = DIGIT[one]; return "80" + (/^(?:n|dev)/.test(ten) ? "9" : "8") + (d == null ? "0" + (one ? " " + one : "") : d); }); }
  function plain0(t) { return String(t == null ? "" : t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/ß/g, "ss").replace(/\bwi[- ]?fi\b|\bwfi\b/g, "wifi").replace(/\bself[- ](?:test|check)/g, "selftest").replace(/\bwake[- ]?locks?\b/g, "wakelock").replace(/\bmind[- ]?map/g, "mindmap").replace(/\bclip board\b/g, "clipboard").replace(/\blook(ing)? up\b/g, "lookup").replace(/\bon (?=(?:the|my|this|your|our|port|a|an|which|what|phone|80\d\d)\b)/g, " ").replace(/\b(?:ein|an|aus|auf)\b(?!\s*(?:$|[,.;:!?]|(?:und|bitte|damit|jetzt|wieder|weil|sofort|ich|bin|hab|pls)\b))/g, " "); }
  /* how far two words are apart: a letter changed, missing, too many, or two that changed places */
  function far(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var p2 = null, p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) { var c = [i], low = i; for (j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1); if (c[j] < low) low = c[j]; } if (low > max) return max + 1; p2 = p; p = c; }
    return p[b.length];
  }
  var memo = {}, SURE = { ON: 1, OFF: 1, OUTSIDE: 1 };
  function near(w) {
    if (MEANS[w]) return w; if (STAY[w] || w.length < 4 || /\d/.test(w)) return "";
    if (memo[w] !== undefined) return memo[w];
    var max = w.length < 8 ? 1 : 2, best = "", at = max + 1;
    for (var n = w.length - max; n <= w.length + max; n++) (KNOWN[n] || []).forEach(function (k) { if (k.length < 4 || k[0] !== w[0] && k[1] !== w[0] && k[0] !== w[1]) return; var d = far(w, k, max); d = d > max ? 9 : d + (k.length === w.length ? 0 : 0.2) + (k[0] === w[0] ? 0 : 0.2); if (d < at) { at = d; best = k; } });
    if (best && w.length < 6 && MEANS[best].some(function (m) { return SURE[m]; })) best = "";
    return memo[w] = best;
  }
  function read(text) {
    var t = plain(text).replace(/https?:\/\/\S+/g, " ").replace(/(?:~|\/[a-z])[\w.\-]*(?:\/[\w.\-]+)+/g, " ").replace(SAID_RX, function (x) { return SAID[x.replace(/-/g, " ")] || x; }), has = {}, order = [], strange = 0, words = t.match(/[a-z0-9+]+(?:-[a-z0-9]+)*/g) || [];
    words.forEach(function (w) {
      var list = near(w) ? [near(w)] : w.indexOf("-") > 0 ? w.split("-").map(near).filter(Boolean) : [];
      if (!list.length) { order.push(""); if (!STAY[w] && !/\d/.test(w) && w.length > 2) strange++; } list.forEach(function (k) { MEANS[k].forEach(function (m) { has[m] = (has[m] || 0) + 1; }); order.push(MEANS[k].join("/")); });
    });
    return { t: t, has: has, n: words.length, order: order, words: words, strange: strange };
  }

  function step(k, i) { return { ask: k, input: i || {} }; }
  var LINK = /https?:\/\/[^\s<>"')]+/, PATH = /(?:~|\/(?:sdcard|storage))(?:\/[\w.\-]+)+/, PORT = /\b80\d\d\b/, FAULT = /\b\w*(?:Error|Exception)\b\s*[:'"(]|\bE[A-Z]{4,}\b|\bSIG[A-Z]{3,}\b|\bcannot borrow\b|\bborrowed here\b|\b50\d (?:Bad Gateway|Gateway Timeout|Internal Server|Service Unavailable)|\bCORS policy\b|segmentation fault|undefined reference|Traceback|\berror:/;
  var TALK = /^(?:why|(?:ich hab(?:e)?|jucer sam|procitao sam|procitala sam|gledao sam|i (?:read|saw|watched)|yesterday i|gestern) .*|weshalb|what is .{3,60} (?:good )?for\b|what(?:'s| is) an? |how (?:do|does|did|can|could|should|would|to|come)|what (?:about|if|helps|makes|happens|does|do)|sto radi (?!mob|sad)|answer|should|tell me about|zasto|kako (?:da|se|mogu|moze|radi|\w+ti\b)|sto ako|sto (?:je|znaci)|warum|wieso|wie (?:kann|macht|funktioniert|geht das)|was (?:ist|wenn|bedeutet))\b/;
  var FORM = /\b(?:difference|compare|versus|vs|better|best|recommend|explain|razlika|usporedi|preporuc\w*|unterschied|vergleich\w*|empfiehl\w*|answer (?:only|with)|odgovori (?:samo|s)|antworte)\b/;

  function code(text) {   /* the code of a sentence: in a fence, else what stands behind the first colon or the first line */
    var m = /```(\w*)[^\n]*\n([\s\S]*?)```/.exec(text); if (m) return m[2];
    m = /:\s+([\s\S]+)$/.exec(text) || /\b(?:python|js|javascript|node(?:\.?js)?)(?:\s+(?:snippet|code|kod))?\s+([\w.$]+\([\s\S]*\)|\[[\s\S]*\]|'[^']*'\.[\s\S]*\))(?:\s+(?:aus|now|please|bitte|sad))?\s*$/i.exec(text); var c = m ? m[1] : ""; c = c.replace(/\s+[—–]\s+.*$/, "").trim();
    return /[(){};=]/.test(c) ? c : "";
  }
  function lang(R, c) { var h = R.has; if (h.CPP || /std::|<iostream>/.test(c)) return "cpp"; if (/#include\s*</.test(c) || h.CLANG && /\bint main\s*\(/.test(c)) return "c"; if (h.PYTHON || /^\s*(?:def |import |print\()/.test(c)) return "python"; if (h.JS || /console\.log|=>|\bconst |\bfunction\b/.test(c)) return "javascript"; return ""; }

  var BACK = /(?<![\p{L}])(?:it|that|this|them|the (?:result|answer|text|page)|ga|ih|je|to|toga|nje(?:ga)?|rezultat\p{L}*|es|sie|davon|daraus|das ergebnis)(?![\p{L}])/iu, GOESON = { "media.diagram": 1, "media.make": 1, "build.program": 1, "knowledge.find": 1 };
  /* one order, or null. later: another order stands before it, so "it" may be what that one gave */
  function one(text, later) {
    var R = read(text), h = R.has, n = R.n, m, on = h.OFF ? false : h.ON ? true : h.ONOFF ? false : null, ask = /\?\s*$/.test(text) || h.LOOK, short = n <= 3, port = (R.t.match(PORT) || [])[0], c;
    if (!n || n > 60 || /```/.test(text)) return null;
    /* ---- with something in the sentence that says it all ---- */
    if (/^\s*(?:please |molim te )?(?:c+op+y|kop\w{1,4}j|kopiere?)\b/i.test(plain(text))) {
      var x = text.replace(/^\s*(?:please\s+)?\S+\s+/i, "").replace(/^(?:the text|this text|text|tekst|den text)\s+/i, "");
      x = x.replace(/^(?:this|it|ovo|das|den text)?\s*(?:to|in|into|u)?\s*(?:my |the |die |moj )?(?:cl\w*p\w*|me[dđ]\w*nik|zwi\w*ablage)\s*:\s*/i, "").replace(/^(?:this|ovo|das)\s*:\s*/i, "").replace(/\s+(?:to|into|in|u)\s+(?:my |the |die |moj )?(?:clipboard|me[dđ]uspremnik|zwischenablage)[.!]?\s*$/i, "").replace(/^(['"])([\s\S]*)\1$/, "$2").trim();
      if (later && BACK.test(x) && x.split(/\s+/).length < 5) return [Object.assign(step("phone.do", { "do": "copy" }), { back: true })];
      if (x && !/^(?:it|that|this|them|ovo|to|ga|das|es)$/i.test(x)) return [step("phone.do", { "do": "copy", text: x })];
      return null;
    }
    m = /^(\S+)\s+(?:kopieren|kopirati)[.!]?$/i.exec(text.trim()); if (m) return [step("phone.do", { "do": "copy", text: m[1] })];
    if (LINK.test(text)) { m = LINK.exec(text)[0].replace(/[.,;:!?]+$/, ""); return [step("research.read", { url: m, question: text.replace(LINK, " ").replace(/\s+/g, " ").trim().slice(0, 600) })]; }
    if (FORM.test(R.t) && !/\n/.test(text) || /\banswer only\b|\bodgovori samo\b/.test(R.t)) return null;
    if ((m = PATH.exec(text)) && !h.OUTSIDE && (h.CHANGE || h.FIX || h.MAKE || h.TEST) && !/\?/.test(text) && n <= 40) return [step("build.project", { folder: m[0].replace(/[.,;:!?]+$/, ""), task: text })];
    c = code(text);
    if (c && !FAULT.test(c.split(/[({]/)[0]) && (h.CODE || h.PYTHON || h.JS || h.CPP || h.CLANG || h.PROGRAM)) { var l = lang(R, c); if (l && h.FIX) return [step("repair.fix", { lang: l, code: c })]; if ((l === "python" || l === "javascript") && (h.EXECUTE || h.QUICK || /^\s*(?:node|js|python)\b/i.test(text)) && !/\?/.test(text.split(c)[0])) return [step("run.code", { lang: l, code: c })]; }
    if (/^\s*(?:please |pls |molim te |bitte )?(?:look up|search for|potrazi|pretrazi|such(?:e)?(?: raus)?|schlag nach)\b/i.test(plain(text).replace("lookup", "look up")) && n > 3 && !/\n/.test(text) && !/\b(?:web|internet|online|google|netz|file|files|datotek\w*|datei\w*)\b/.test(R.t)) return [step("knowledge.find", { question: text })];
    if (FAULT.test(text) && (h.WHY || h.ERROR || h.LOOK) && !h.FIX) return [step("repair.diagnose", { error: text })];
    if (h.DIAGRAM && (h.MAKE || h.SWITCH || /\S:\s+\S/.test(text)) && (!h.PROGRAM || R.t.search(/diagr|flowch|mindmap|flussd/) < R.t.search(/\b(?:script|program|app|skript\w*|programm)\b/) || !/\b(?:script|program|app|skript\w*|programm)\b/.test(R.t))) return [step("media.diagram", { task: text })];
    if (h.MAKE && /\b(?:flow|tok|ablauf)\s*:/.test(R.t)) return [step("media.diagram", { task: text })];
    if (h.OUTSIDE && !h.LIBRARY && !port) return null;
    if (h.LIBRARY && !/\n/.test(text) && (h.FIND || h.LOOK || h.OPEN) && n > 3) return [step("knowledge.find", { question: text })];
    if (h.LAB && (h.LOOK || h.TEST || n > 3) || h.INSIDE && (h.ANDROID || h.INSIDE > 1) && (h.LOOK || h.TEST) && !TALK.test(R.t) && !/\?/.test(text) && n <= 24) return [step("lab.case", { task: text })];
    if (h.MAKE && h.PICTURE && !/\b(?:html|script|python)\b/.test(R.t) && n > 2) return [step("media.make", { task: text })];
    if (h.MAKE && h.PROGRAM && !h.OPEN && n > 3 && on === null && !TALK.test(R.t)) return [step("build.program", { task: text })];
    if (n > 18 || FORM.test(R.t)) return null;
    /* ---- Meridian and its models ---- */
    if (h.SELFTEST) return [step("assurance.selftest", { size: h.FULL && !h.QUICK ? "full" : "quick" })];
    if (port && (h.START || h.ON || h.ONOFF || h.OFF) && !(h.LOOK && ask && !h.ONOFF && !h.START)) return [step("models.serve", { port: Number(port), on: !(h.ONOFF || h.OFF) })];
    if (h.MODEL && !port && n <= 9 && (short || h.LOOK) && !TALK.test(R.t) && !h.MAKE) return [step("models.state")];
    if (h.HEALTH && !h.PHONE || h.MERIDIAN && h.BROKEN) return [step("assurance.health")];
    if (TALK.test(R.t)) return null;
    /* ---- the phone: what is switched, opened, freed ---- */
    var app = ["CORE", "CHAT", "GAMING", "PARALLEL", "NULLCLOUD"].filter(function (a) { return h[a]; }), cycle = h.RESTART && !(on === true && /\b(?:wieder|again|ponovno|opet|back|zuruck)\b/.test(R.t)) || h.ON && (h.OFF || h.ONOFF), asked = /^(?:is|are|am|do|does|did|can(?! u\b| you\b)|which|what|how|jesam|jesu|je|ima|imam|koliko|koji|koja|kakv\w*|bin|ist|sind|habe|wie|welche\w*|gibt)\b/.test(R.t);
    if (!asked) {
      if (h.AIRPLANE) return on === false && !h.ON ? [step("phone.do", { "do": "airplane-off" })] : null;
      if (h.SAVER) return on !== null || n <= 3 ? [step("phone.do", { "do": "battery-saver", on: on !== false })] : null;
      if (h.MOBILE && h.NET && on) return [step("phone.do", { "do": "data-on" })];
      if (h.DATA && (h.MOBILE || n <= 3) || h.MOBILE && h.SIGNAL && cycle || h.MOBILE && cycle && !h.WIFI) return cycle ? [step("phone.do", { "do": "data-restart" })] : on ? [step("phone.do", { "do": "data-on" })] : null;
      if (h.WIFI && (cycle || on !== null)) return cycle ? [step("phone.do", { "do": "wifi-restart" })] : on ? [step("phone.do", { "do": "wifi-on" })] : null;
      if ((h.NET || /\bnetz\b/.test(R.t)) && on !== null) return [step("phone.do", { "do": "internet", on: on })];
      if (h.SETTINGS && (h.OPEN || h.ANDROID || h.DEV || n === 1)) return [step("phone.do", { "do": "open-settings", which: h.DEV ? "developer" : "settings" })];
      if (app.length === 1 && (h.OPEN || h.START || h.MAKE && h.OPEN) && n <= 9 && !h.MODEL && !h.WIFI) return [step("phone.do", { "do": "open-app", app: app[0].toLowerCase() })];
      if ((h.MEMORY || h.SPEICHER || h.APPS && h.BACKGROUND) && h.FREE && !/\?\s*$/.test(text) && !(h.LOOK && /\b(?:how|koliko|kolko|wie|show|check|see|provjeri|pokazi|prif|pruf)\b/.test(R.t))) return [step("phone.do", { "do": "free-memory" })];
    }
    /* ---- the phone: what is read ---- */
    if (!(ask || short && !R.strange) || h.MAKE && !h.LOOK) return null;
    if (/\b(?:just|only|samo|nur)\s+(\w+)/.test(R.t) && (m = /\b(?:just|only|samo|nur)\s+(\w+)/.exec(R.t)) && MEANS[near(m[1])]) { var k1 = MEANS[near(m[1])][0]; if ({ GPU: 1, CPU: 1, BATTERY: 1, MEMORY: 1 }[k1]) return [step("phone.read", { what: k1.toLowerCase() })]; }
    if (!short && !/\?\s*$/.test(text) && !R.order.slice(0, 4).some(function (o) { return /\bLOOK\b/.test(o); })) return null;   /* a sentence that tells something, not one that asks */
    var out = [];
    if (h.BATTERY && !h.SAVER) out.push("battery"); if (h.TEMP) out.push("temperature");
    if (h.STORAGE || h.SPEICHER && !/arbeitsspeicher/.test(R.t)) out.push("storage"); else if (h.MEMORY) out.push("memory");
    if (h.CPU) out.push("cpu"); if (h.GPU) out.push("gpu"); if (h.SIGNAL || h.WIFI || h.NET) out.push("network"); if (h.APPS && (h.INSTALLED || n <= 2)) out.push("apps");
    if (!out.length && h.PHONE && (h.ALL || h.LOOK && /\b(?:how|status|state|condition|kako|stanje|stanja|wie|zustand)\b/.test(R.t)) && !R.strange && n <= 12 && !h.APP && !h.APPS) out.push("all");
    if (!out.length || out.length > 4) return null;
    if ((h.FREE && /\b(?:freeing|clearing|freigeben|leeren|ciscenj\w*|oslobad\w*|flush)\b/.test(R.t))) return null;   /* it asks to free something too: not a reading alone */
    var AT = { battery: "BATTERY", temperature: "TEMP", storage: "STORAGE|SPEICHER", memory: "MEMORY", cpu: "CPU", gpu: "GPU", network: "SIGNAL|WIFI|NET", apps: "APPS", all: "ALL" };
    var spot = function (w) { var i = R.order.findIndex(function (o) { return o.split("/").some(function (x) { return AT[w].split("|").indexOf(x) >= 0; }); }); return i < 0 ? 99 : i; };
    out.sort(function (a, b) { return spot(a) - spot(b); });
    if (n > 5 && !h.PHONE && !h.LOOK) return null;
    return out.map(function (w) { return step("phone.read", { what: w }); });
  }

  /* where a sentence may be cut: a joining word, and behind it something that gives an order */
  var JOIN = /(?:\s*[,;.]\s*|\s+)(?:(?:[Aa]nd|n|also|i|a (?=onda|zatim|potom)|pa|te|und|then|zatim|onda|potom|dann|danach|after that|nakon toga)\s+)+(?:(?:then|zatim|onda|potom|dann|danach|please|bitte|zuerst)\s+)*|\s*;\s*|\s*,\s+/g;
  var VERB = /\s(?=(?:upali|uklju[cč]i|isklju[cč]i|ugasi|otvori|oslobodi|o[cč]isti|pokreni|zaustavi|provjeri|kopiraj|open|check|chk|enable|disable|free up|stop|[oö]ffne|zeig|pr[uü]f|starte|stopp)\s)/gi;
  function key(s) { return s.ask + JSON.stringify(s.input); }
  /* orders whose own text goes with them: they may hold any word, so nothing is taken out of them */
  var CONTENT = { "build.project": 1, "build.program": 1, "media.make": 1, "media.diagram": 1, "research.read": 1, "knowledge.find": 1, "lab.case": 1, "repair.diagnose": 1, "repair.fix": 1, "run.code": 1 };
  /* how many different things a sentence is about: "close background apps and free some memory" is one thing said twice */
  var THINGS = [["WIFI", "NET", "DATA", "MOBILE", "SIGNAL"], ["AIRPLANE"], ["SAVER", "BATTERY"], ["MEMORY", "SPEICHER", "BACKGROUND"], ["STORAGE"], ["SELFTEST"], ["HEALTH"], ["MODEL"], ["TEMP"], ["CPU"], ["GPU"], ["CORE"], ["CHAT"], ["GAMING"], ["PARALLEL"], ["NULLCLOUD"], ["SETTINGS"], ["COPY"], ["DIAGRAM"], ["PICTURE"]];
  function things(h) { return THINGS.filter(function (g) { return g.some(function (k) { return h[k]; }); }).length; }
  function holds(r) { return !!r && r.some(function (s) { return CONTENT[s.ask] || s.input["do"] === "copy"; }); }
  function cover(t) { return t.replace(/```[\s\S]*?```|'[^'\n]{3,}'|"[^"\n]{3,}"/g, function (x) { return "x".repeat(x.length); }).replace(/\([^\n]*\)/g, function (x) { for (var was = ""; was !== x;) { was = x; x = x.replace(/\([^()\n]*\)/g, function (y) { return "x".repeat(y.length); }); } return x; }); }
  /* someone who corrects himself means what comes after: "stop the server on 8082, no, just show the models" */
  var TURNED = /[\s,.;-]+(?:(?:oh|no|nah|nope|ne|ma|joj|nee|nein|ach|ups|oops|uh|hm+|eh)[\s,]+)*(?:(?:ups|oops|uh|ah)[\s,]+(?:krivo|krivi|wrong|falsch)|wait(?:[\s,]+no)?|hang on|hold on|cekaj|čekaj|stani|halt(?=[\s,]+(?:stopp|nein|nee|lieber|doch))|stopp(?=[\s,]+(?:nein|nee|lieber|doch|geh|mach))|(?:actually[\s,]+)?(?:forget|vergiss|zaboravi)(?: (?:it|that|das|es|to|sve)| [\w-]+)?|(?:krivo|pogresno|pogrešno) sam (?:rekao|rekla)|(?:oops|ups)(?:[\s,]+(?:no|ne|nein))?|actually(?:[\s,]+no)?|scratch that|never ?mind|nvm|sorry|sori|i mean|i meant|meant|nah|nope|no,|zapravo(?:[\s,]+ne)?|ma ne|ipak|mislio sam(?: na)?|mislila sam(?: na)?|nego|ne(?=[\s,]+(?:daj|samo|vidi|na)\b)|ach nee|nee|eigentlich(?:[\s,]+nee)?|warte|meinte|doch lieber)(?=[\s,.;:-]|$)[\s,.;:-]*/gi;
  var LEAD = /^(?:(?:no|nah|ne|nee|nein|just|only|samo|nur|lieber|rather|radije|please|i|ich|sam|na|meant|meinte|sorry|sori|ipak|wait|warte|zapravo|actually|eigentlich|stopp|halt|i wanted|wanted|htio sam|htjela sam|zanimala? me|zanimao me|ich wollte|wollte|odvedi me u)[\s,]+)+/i;
  function turned(t) {
    var hide = cover(t), m, last = null; TURNED.lastIndex = 0; while ((m = TURNED.exec(hide))) { if (m.index > 3) last = [m.index, m.index + m[0].length]; if (!m[0].length) TURNED.lastIndex++; }
    if (!last) return undefined;
    var before = t.slice(0, last[0]).trim(), after = t.slice(last[1]).trim().replace(LEAD, "").trim();
    if (!after) return core(before);
    var p = (before.match(PORT) || [])[0], q = (after.match(PORT) || [])[0], r = core(after);
    if (r) return r;
    var b = core(before), h = read(after).has, off = h.OFF || h.ONOFF;
    if (b && b.length === 1 && typeof b[0].input.on === "boolean" && (h.ON || off) && !(h.ON && off)) return [step(b[0].ask, Object.assign({}, b[0].input, { on: !off }))];
    if (b && b.length === 1 && b[0].input.size && (h.QUICK || h.FULL)) return [step(b[0].ask, { size: h.QUICK ? "quick" : "full" })];
    return p && q ? core(before.replace(PORT, q)) : null;   /* "... on 8080, no, make it 8095" */
  }
  /* "A before B" is A, B; "A after B" is B, A. Behind them stands a thing that is done, not a time */
  var ORDER = [[/[\s,;]+(?:but|ali|aber|a)\s+(?:first|prvo|najprije|zuerst|erst|vorher|prije toga)\s+/i, 1], [/\s+(?:before|prije)\s+/i, 0], [/\s+(?:after(?! that| this| which)|poslije(?! toga)|nakon(?! toga| sto))\s+/i, 1], [/\s+vor\s+(?:dem|der|den)\s+/i, 0], [/\s+nach\s+(?:dem|der|den)\s+/i, 1]];
  function ordered(t) {
    var hide = cover(t);
    for (var i = 0; i < ORDER.length; i++) {
      var m = ORDER[i][0].exec(hide); if (!m || m.index < 3) continue;
      var a = core(t.slice(0, m.index)), tail = t.slice(m.index + m[0].length), b = core(tail) || core("do " + tail);
      if (a && b) return ORDER[i][1] ? b.concat(a) : a.concat(b);
      var has = read(tail).has; if (a && !Object.keys(has).some(function (k) { return k !== "LOOK" && k !== "ALL"; })) return a;   /* "before boarding" */
      return null;
    }
    return undefined;
  }
  /* "... but not the GPU": what is left out is not read */
  var LESS = /[\s,]+(?:skip|without|except(?: for)?|but not|osim|bez|ohne|ausser|außer|minus)\s+[^,;]*$/i;
  /* what a sentence names has to be in what is done: "enable cellular, then bounce wireless" is not only the one of the two she understood */
  var NAMES = { WIFI: /wifi|internet/, DATA: /data-|internet/, AIRPLANE: /airplane/, SAVER: /battery/, STORAGE: /storage|all$/, SELFTEST: /selftest/, HEALTH: /health/, TEMP: /temperature|all$/, CPU: /cpu|all$|temperature/, GPU: /gpu|all$|temperature/, CORE: /core/, CHAT: /chat/, GAMING: /gaming/, PARALLEL: /parallel/, NULLCLOUD: /nullcloud/, SETTINGS: /settings/, COPY: /copy/, MEMORY: /memory|all$/ };
  function complete(r, text) {
    if (!r) return r;
    var did = r.map(function (s) { return s.ask + ":" + [s.input["do"], s.input.what, s.input.app].filter(Boolean).join(":"); }), h = read(text.replace(/"[^"\n]*"|'[^'\n]*'/g, " ")).has;
    if (!holds(r)) return Object.keys(NAMES).some(function (k) { return h[k] && !did.some(function (d) { return NAMES[k].test(d); }); }) ? null : r;
    if (r.length > 1 || /^(?:knowledge|research|repair\.diag)/.test(r[0].ask) || r[0].input["do"] === "copy") return r;
    /* a drawing, a program or a repair, and behind the last joint an order of its own that is not in it */
    var hide = cover(text), m, last = null; if (/:\s/.test(hide)) return r; JOIN.lastIndex = 0; while ((m = JOIN.exec(hide))) last = m.index + m[0].length;
    var rest = last ? sure(text.slice(last), true) : null; return rest && !holds(rest) ? null : r;
  }
  function steps(text) { var t = String(text == null ? "" : text).trim(), r = steps0(t); return r && t.length < 300 && !turnedIn(t) ? complete(r, t) : r; }
  function turnedIn(t) { TURNED.lastIndex = 0; var x = TURNED.exec(cover(t)); return !!(x && x.index > 3) || LESS.test(t); }
  function steps0(text) {
    text = String(text == null ? "" : text).trim(); if (!text || text.length > 4000) return null;
    if (text.length < 300 && !/\n/.test(text)) {
      var copies = /^\s*(?:copy|kopiraj|kopier)/i, r = copies.test(plain(text)) && !copies.test(plain(text.replace(TURNED, "\n").split("\n").pop())) ? undefined : turned(text); if (r !== undefined) return r;
      if (!holds(one(text))) { r = ordered(text); if (r !== undefined) return r; var x = LESS.exec(cover(text)); if (x && x.index > 3) return core(text.slice(0, x.index)); }
    }
    return core(text);
  }
  /* an order for the phone is only taken when every word of it is known: what an unknown word would have changed nobody can tell,
     and the model behind her can still read it. A text, a question or code may hold any word */
  function sure(t, later) { var r = one(t, later); return r && !holds(r) && read(t.replace(/"[^"\n]*"|'[^'\n]*'/g, " ")).strange ? null : r; }
  function core(text) {
    text = String(text == null ? "" : text).trim(); if (!text || text.length > 4000) return null;
    var t = text.replace(/^(?:please|first|prvo|molim te|bitte|zuerst|hey|can you|could you|mozes li|možeš li|kannst du)[\s,]+/i, ""), whole = sure(t), cuts = [], m, hide = cover(t), colon = hide.search(/:\s/);
    if (t.length > 600 || /\n/.test(t) && !/(?:zatim|then|dann|pa )/i.test(t)) return whole;
    JOIN.lastIndex = 0;
    while ((m = JOIN.exec(hide))) { var word = m[0].toLowerCase(); if (colon >= 0 && m.index > colon && !/then|zatim|onda|dann|danach|\bpa\b/.test(word) && !/[)'"`]\s*$/.test(t.slice(0, m.index)) && !(/^\s*[.,]?\s*(?:and|und|i)\s+$/.test(word) && (function (o) { return o && !holds(o) || o && /copy|knowledge/.test(o[0].ask + (o[0].input["do"] || "")); })(one(t.slice(m.index + m[0].length))))) continue; cuts.push([m.index, m.index + m[0].length]); }
    var hard = cuts.length; VERB.lastIndex = 0;
    while ((m = VERB.exec(hide)) && cuts.length < 12) { var at = m.index + 1; if (colon >= 0 && at > colon) break; if (!cuts.some(function (c) { return at >= c[0] - 1 && at <= c[1]; })) cuts.push([m.index, at]); }
    cuts.sort(function (a, b) { return a[0] - b[0]; });
    if (!cuts.length) return whole;
    /* "... and then <something she does not know>", or a part for the world outside: not done in part (the old way asks) */
    if (read(hide).has.OUTSIDE && !(whole && /^(?:build|repair|run|media)/.test(whole[0].ask))) return null;
    /* the most orders that together cover the whole sentence */
    var ends = cuts.map(function (c) { return c[0]; }).concat(t.length), starts = [0].concat(cuts.map(function (c) { return c[1]; })), best = [];
    for (var j = 0; j < ends.length; j++) { best[j] = null; for (var i = j; i >= 0; i--) { var before = i ? best[i - 1] : []; if (i && !before) continue; var piece = t.slice(starts[i], ends[j]).trim(), part = sure(piece, i > 0); if (!part) continue; if (i && part.length === 1 && GOESON[part[0].ask] && BACK.test(piece.split(/:\s/)[0])) part[0].back = true; var all = before.concat(part).filter(function (s, n, A) { return !n || key(A[n - 1]) !== key(s); }); if (!best[j] || all.length > best[j].length) best[j] = all; } }
    var many = best[ends.length - 1];
    if (whole && whole[0].ask === "research.read" && (!many || many.length < 2) && cuts.some(function (c) { var o = read(t.slice(c[1])).has; return o.NET || o.WIFI || o.DATA || o.SAVER || o.AIRPLANE || o.MODEL; })) return null;
    if ((!many || many.length < 2 && !/^(?:build|media|repair|run)|copy/.test(many[0].ask + (many[0].input["do"] || ""))) && cuts.some(function (c) { return /\b(?:then|zatim|onda|potom|dann|danach|after that|nakon toga)\b|;/i.test(t.slice(c[0], c[1])); })) return null;
    if (many) many = many.map(function (s, n) { var o = step(s.ask, s.input); if (s.back && n) o.uses = n - 1; return o; });
    if (whole && whole[0].ask === "research.read" && many && many.length > 1 && many.slice(1).every(function (x) { return x.ask === "knowledge.find"; })) return whole;   /* what to look for in that page */
    if (many && many.length > 1 && many.length <= 6 && !(whole && whole.length > many.length)) return many;
    /* not every part was understood: what is switched, opened or measured is then not done in part. Readings alone may stand together */
    if ((!many || many.length < 2) && hard && whole && !holds(whole)) { var DOES = ["ON", "OFF", "ONOFF", "FREE", "START", "RESTART", "SELFTEST", "HEALTH", "MODEL", "OPEN", "SETTINGS", "APPS", "COPY", "MAKE", "FIX", "FIND"], hw = read(hide).has; if (things(hw) > 1 && (whole.some(function (w) { return w.ask !== "phone.read"; }) || DOES.some(function (k) { return hw[k]; }))) return null; }
    return whole || (many && many.length ? many : null);
  }
  W.MeridianWords = { steps: steps, meaning: function (t) { return read(t).order; }, near: near, unknown: function (t) { var w = read(t); return w.words.filter(function (x, i) { return !w.order[i] && !STAY[x] && !/\d/.test(x) && x.length > 2; }); } };
  if (typeof module !== "undefined" && module.exports) module.exports = W.MeridianWords;
})(typeof window !== "undefined" ? window : globalThis);
