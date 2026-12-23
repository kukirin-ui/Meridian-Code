# Commands

Every command to run on the phone, in Termux, in one place. Made from `tools/commands/commands.json`
(`python3 tools/gen/commands.py`); `tools/check/check.py` fails when this file is stale or a command names a script
that is gone, so what is here always runs. Each is one line: copy it whole.

## Build the apps

Once on a fresh Termux: the build kit, all Termux packages (Java, Gradle, clang, Rust, d8, aapt2, aidl, Node, Python) and android.jar from Google after its licence. No Debian, no NDK.

```
cd ~/Meridian-Code && sh tools/build/phone-kit.sh
```

The quick tests: the same parts without the slow tests that cannot have changed since the long ones last passed on this phone. A release runs these by itself.

```
cd ~/Meridian-Code && git pull && sh tools/check/phone-test.sh quick
```

The long tests, everything: the repository checks, every page test and every JVM test (Gradle). Each part says ok or FAIL, with its log in ~/.meridian/tests.

```
cd ~/Meridian-Code && git pull && sh tools/check/phone-test.sh
```

Build all five apps (unsigned APKs in ~/mapk). Needs the kit.

```
cd ~/Meridian-Code && git pull && sh tools/build/phone-build.sh
```

Build Core only.

```
cd ~/Meridian-Code && git pull && sh tools/build/phone-build-core.sh
```

## Release

Build the five on the phone, sign them, publish the release (on meridian-releases and the same on Meridian-Code, the 3 newest kept in each) and the website's What's New, then install them one by one (Core first). Asks one yes and the key password.

```
cd ~/Meridian-Code && git pull && sh tools/release-all.sh phone
```

Release five APKs already built in ~/mapk.

```
cd ~/Meridian-Code && sh tools/release-all.sh ~/mapk
```

Put the version, sizes, checksums, counts and descriptions right everywhere in public (the README here and on meridian-releases, the website, the three repositories' descriptions). A release does it by itself; this is for doing it again. Safe to repeat.

```
cd ~/Meridian-Code && git pull && sh tools/public-update.sh
```

## Model servers

Which ports answer now (UP, or NOTSTARTED: Core starts a port when it is needed, after its RAM check).

```
cd ~/Meridian-Code && for p in 8080 8081 8082 8083 8084 8085; do sh ports/$p/run; done
```

## Models: keep them when Termux is wiped

Move every model and adapter (.gguf) out of Termux into Download/Meridian-models, keeping their folders. Android asks once to allow Termux to use storage.

```
termux-setup-storage; sleep 4; cd ~ && find . -path ./storage -prune -o -name '*.gguf' -print | while read -r f; do mkdir -p "$HOME/storage/downloads/Meridian-models/$(dirname "$f")" && mv -n "$f" "$HOME/storage/downloads/Meridian-models/$f" && echo "moved $f"; done
```

After the new Termux is set up: move them back to the same places.

```
termux-setup-storage; sleep 4; cd ~/storage/downloads/Meridian-models && find . -name '*.gguf' | while read -r f; do mkdir -p "$HOME/$(dirname "$f")" && mv -n "$f" "$HOME/$f" && echo "back $f"; done
```

Put the 14 Qwen3.5-4B adapters back on the models' release (14Qwen3.5_4B), from any copies on the phone: each is checked by its SHA-256 and only the exact pinned ones are uploaded. It says which are still missing.

```
cd ~/Meridian-Code && git pull && sh tools/restore-adapters.sh
```

Pack the models into two zips in Download (copies; the originals stay): Qwen3.5-4B Q8_0 with its 14 adapters, and MiniCPM5-15B-A2.5B with Qwen3.5-0.8B. Needs about 15 GB free.

```
command -v zip >/dev/null || pkg install -y zip; cd ~/Meridian-Code/models && zip -0 -j ~/storage/downloads/Qwen3.5-4B-Q8-14-adapters.zip Qwen3.5-4B-Q8_0.gguf Qwen3.5-4B.*.lora.gguf && zip -0 -j ~/storage/downloads/MiniCPM5-15B-and-Qwen3.5-0.8B.zip MiniCPM5-15B-A2.5B-Q4_K_M.gguf Qwen3.5-0.8B-Q4_K_M.gguf && ls -la ~/storage/downloads/*.zip; echo GOTOVO
```

## Measure Aurora's front door

Where the door sends 120 requests it has never seen, using Core's embedding model on 8084, and the best threshold and margin for it. 8084 must be up: if it says NOTSTARTED, ask Aurora for something to make once, so Core starts it.

```
cd ~/Meridian-Code && git pull && sh ports/8084/run && node tools/bench/router/score.js --embed-url http://127.0.0.1:8084 --sweep
```

The same without any model (the door's offline guess from shared words).

```
cd ~/Meridian-Code && node tools/bench/router/score.js
```

## Measure Career Library impact

Career A/B: snapshot the current Career Library, run the same Coder cases/model with Career context OFF and ON, then print the comparison. Results and snapshot stay under ~/.meridian/state/. Optional environment overrides: M_CODER_URL, M_CODER_JUDGE_URL, M_CODER_MODEL, M_CODER_CASE_MINUTES.

```
cd ~/Meridian-Code && STATE="$HOME/.meridian/state/career-ab-$(date +%Y%m%d-%H%M%S)" && mkdir -p "$STATE" && node -e 'const fs=require("fs"),c=require("./library/career/data/professions/index.json");require("./library/career/web/meridian-career.js");const r=globalThis.MeridianCareer.snapshot(c.packages);if(!r.ok)throw Error(r.errors.join("; "));fs.writeFileSync(process.argv[1],r.content+"\n","utf8");' "$STATE/career-context.md" && node tools/bench/coder/run.js --url "${M_CODER_URL:-http://127.0.0.1:8080}" --judge-url "${M_CODER_JUDGE_URL:-http://127.0.0.1:8082}" --model "${M_CODER_MODEL:-}" --case-minutes "${M_CODER_CASE_MINUTES:-20}" --career-context off --out "$STATE/off.json" && node tools/bench/coder/run.js --url "${M_CODER_URL:-http://127.0.0.1:8080}" --judge-url "${M_CODER_JUDGE_URL:-http://127.0.0.1:8082}" --model "${M_CODER_MODEL:-}" --case-minutes "${M_CODER_CASE_MINUTES:-20}" --career-context on --career-context-file "$STATE/career-context.md" --out "$STATE/on.json" && node tools/bench/coder/run.js --compare "$STATE/off.json" "$STATE/on.json"
```

## Measure the coding agent

The Coder on all 30 broken projects, with the model on 8080 and its judge on 8082. The last line is the score.

```
cd ~/Meridian-Code && git pull && node tools/bench/coder/run.js --judge-url http://127.0.0.1:8082
```

The same with whatever model answers on 8081.

```
cd ~/Meridian-Code && node tools/bench/coder/run.js --url http://127.0.0.1:8081 --judge-url http://127.0.0.1:8081
```

Why the last bench run's first case ended as it did.

```
node -e "const d=process.env.HOME+'/.meridian/state/bench-coder/',f=require('fs').readdirSync(d).sort().pop();console.log(JSON.parse(require('fs').readFileSync(d+f)).results[0].note)"
```

## Self-Test

Quick Self-Test (about 5 minutes): every area's most important check. Opens Core's question (tap Run Quick); then Core checks itself, its ports, Chat, Parallel (Fixer, Coder, Labs, Media, Aurora), NullCloud, Gaming, a force-stop and setup by itself. Pair Core's helper once first, keep the phone unlocked. The report goes to Download/Meridian/selftest-<time>.txt.

```
am start -n com.meridian.core/com.meridian.core.CoreActivity -a com.meridian.core.SELFTEST --es size quick
```

Full Self-Test (about 50 minutes): every check, every button of the five apps tapped once in practice, every model port 8080-8085 one at a time (each started and stopped again the normal way). Tap Run Full; keep the phone unlocked and charged above 20 %.

```
am start -n com.meridian.core/com.meridian.core.CoreActivity -a com.meridian.core.SELFTEST --es size full
```

## Check the code

Every station, the generated files and the licences (what the agents run before each push).

```
cd ~/Meridian-Code && python3 tools/check/check.py --check
```

One station's tests (here the Coder).

```
cd ~/Meridian-Code && node tools/check/test_stations.js agent/coder
```

## Measure Chat

Measure Chat on the phone with the model it has: time to first token, tokens per second, peak RAM, and a 20-turn conversation. Writes JSON under reports/ and prints one summary line. (Requires a running model on 8080; otherwise reports that it could not run.)

```
cd ~/Meridian-Code && node tools/bench/chat/measure.js
```
