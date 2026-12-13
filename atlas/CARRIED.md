# What was carried over from Clean-Meridian

Old repository: `kukirin-ui/Clean-Meridian`, branch `300-foundation`, commit `1352366`. New: `kukirin-ui/Meridian-Code`, branch `integration-audited`.
Every old tool, Termux script, CI workflow and docs generator has one row: where it lives now, or why it is not needed.
A row says "from the source": it was checked by reading both repositories, not on a phone.

Marks in the last column:
- **carried**: the same job is done in Meridian-Code.
- **replaced**: Meridian-Code does the job another way, named in the row.
- **not needed**: the reason is in the row.
- **MISSING, needed**: live code in Meridian-Code still calls it, and it is not here.
- **owner**: not carried; whether it is still wanted is the owner's call.

## Summary

- 112 old files checked: 4 workflows, 59 files in `tools/`, 1 docs generator, 48 Termux scripts.
- Features: all 134 cards of the old manual (`docs/manual/manual.json`, one card per feature and page) are in the new manual under the same id, among its 296 cards. A card is the feature's description, not proof that the feature works.
- **MISSING, needed (3, the owner said carry all three):**
  1. Parallel's diagnosis tools (`tools/diag/analyze.py`, `monitor.py`), and the build step that put them into Parallel's page: carried as `fixer/diag-tools` and `tools/gendiag.py`.
  2. The Labs runner (`tools/labs-runner/`, `.github/workflows/labs-runner.yml`): carried as `lab/labs-runner` and the workflow.
  3. The daily learning merge (`tools/learn_daily.sh`): carried as `library/learn-merge`.
- **owner (13 groups):** each row marked owner has my recommendation; carry: `brand/make.py`, `update.sh`, `upload-models.sh`; not now: pagesweep, the Q&A and training tools, the pool; no: the other six.

## CI workflows

| Old | New place, or why not | Mark |
|---|---|---|
| `.github/workflows/build.yml` | The six workflows `check`, `chat`, `core`, `gaming`, `parallel`, `nullcloud`: each app builds alone, and `check` runs the tests. The old extra artifact signed with a throwaway key for Firebase Test Lab is not built. | replaced |
| `.github/workflows/labs-runner.yml` | `.github/workflows/labs-runner.yml`, running `lab/labs-runner/script/`. Labs now starts it on Meridian-Code by default. GitHub starts it only from the default branch, so after `integration-audited` becomes the default (K2). | carried |
| `.github/workflows/pagesweep.yml` | Not carried. It tapped every button of every page, by hand only (68 jobs). `tools/test_pages.js` and `tools/pageload.js` test the pages on every push, but they don't tap every button. | owner. **Recommend: not now.** It costs hours of Actions minutes and runs only by hand; carry it before the first public release, to tap every button once. |
| `.github/workflows/radv-xclipse.yml` | Not carried. It builds the RADV Vulkan driver for the Xclipse GPU, by hand only, and was never run without the owner's OK. | owner. **Recommend: no.** Nothing calls it and it was never run; the models use the phone's own Vulkan driver. |

## tools/

| Old | New place, or why not | Mark |
|---|---|---|
| `tools/apksign.py` | `tools/apksign.py` | carried |
| `tools/assemble.py` | `tools/assemble_chat.py` and `tools/build-app.sh` assemble each app from its stations. Its generated page files: `meridian-licenses.js` and `meridian-start.js` are in `front/shell/web`, and the generator data is read from `front/parallel/web/gen/<lang>.json`. `meridian-diag-tools.js` is written by `tools/gendiag.py` (see `tools/diag`); not carried: `meridian-codefield.js` (Core's code background, which Core no longer draws). | replaced |
| `tools/audit/crawl.js`, `tools/audit/pages.js` | `tools/manual.py` writes Aurora's manual from `docs/manual` and every station's `CONTEXT.md`. The old page crawl wrote `docs/SUITE-INVENTORY.txt` for that manual. | replaced |
| `tools/brand/make.py` | Not carried. The icons it made are committed in each app's `res/`. It is only needed to make the logos again from the owner's pictures. | owner. **Recommend: carry.** You just added the originals (`docs/brand/originals`); this makes the icons from them, and task J needs a new monochrome icon layer. |
| `tools/build-app.sh` | `tools/build-app.sh` | carried |
| `tools/build-local.sh` | Not carried: builds, signs and installs the apps on the phone without GitHub. | owner. **Recommend: no.** It needs Gradle and the Android SDK on the phone; you build on GitHub and sign with `sign-app.sh`. |
| `tools/card_fix.py`, `tools/card_review.py`, `tools/card_rewrite.py` | Not carried: they rewrote and reviewed the knowledge cards with an online model. The cards they wrote are in `library/pack`. | owner. **Recommend: no.** The cards were rewritten once and live in `library/pack`; nothing calls these, and they need an online model. |
| `tools/diag/analyze.py`, `tools/diag/monitor.py`, `tools/diag/tests/*` | `fixer/diag-tools` (script/ and test/). `tools/gendiag.py` writes Parallel's copy, `fixer/flow/web/meridian-diag-tools.js`, and `tools/check.py` checks it. | carried |
| `tools/family-cert.sha256` | Not carried on purpose. The first Meridian-Code release uses a new key and pins its certificate after the owner confirms the fingerprint. | not needed (yet) |
| `tools/gap_ingest.sh`, `tools/qa_eval.py`, `tools/qa_gap_check.py`, `tools/qa_packs.py`, `tools/qa_push.sh`, `tools/qa_review.py`, `tools/qa_review_prompt.md`, `tools/qa_to_train.py` | Not carried: the verified Q&A pipeline (reviewer packs, quote checks, training rows). | owner. **Recommend: not now.** Model training is still far off (your call); carry them when the Q&A training starts. |
| `tools/genports.py` | `tools/genports.py` (from `bus/ports/conf/ports.json` and the ports' own files) | carried |
| `tools/history.py` | `tools/site_history.py`: the history now comes from each published release's What's new. | replaced |
| `tools/impact.py` | `tools/jsdeps.py` (`docs/JS_COUPLING.md`) and `tools/check.py`: what a station reaches is in `after` and `web_after`, and there is no `shared/web` any more. | replaced |
| `tools/labs-runner/emulator.sh`, `kernel.sh`, `result.py` | `lab/labs-runner/script/`, with its test. | carried |
| `tools/learn_daily.sh` | `library/learn-merge`: Core runs `~/.meridian/engine/learn-merge/script/merge.py` (installed by setup), with no clone. The training data stays on the phone in `~/.meridian/data/library-learn-merge/train` and is no longer committed to GitHub. | carried |
| `tools/manual.py` | `tools/manual.py` | carried |
| `tools/pins.py` | Not needed: stations and their `after` lists replace the shared code and its per-app pins. | not needed |
| `tools/portcheck.py` | `tools/genports.py --check` and `tools/jsdeps.py --check` (in `tools/check.py`). Not checked here: whether these also catch an app publishing on a port it does not own, as `portcheck.py` did. | replaced (one check to confirm) |
| `tools/proven_to_train.py`, `tools/slot_data.py`, `tools/train_lora.py`, `tools/repro_training_check.py` | Not carried: training rows and LoRA training. Chat's export of proven work is in `library/learn-export`. | owner. **Recommend: not now**, for the same reason; the daily merge (`library/learn-merge`) already keeps the rows until then. |
| `tools/public-tidy.sh` | `tools/public-tidy.sh` | carried |
| `tools/release-meta.sh`, `tools/release.sh`, `tools/releases_readme.py`, `tools/site_history.py`, `tools/update-website.sh`, `tools/whatsnew.py` | the same files in `tools/` | carried |
| `tools/ship.sh` | Not needed: it pushed to `main` and released in one step. `tools/release-all.sh` is the release now. | not needed |
| `tools/sign-all.sh` | `tools/sign-app.sh <app>` signs one app; `tools/release-all.sh` signs all five for a release. There is no one-line "sign all five" outside a release. | replaced |
| `tools/sysatlas.py`, `tools/syscontext.py`, `tools/sysmap.py` | Not needed: the `system/` node manifests became stations, which `tools/genstations.py`, `tools/registry.py` and `tools/check.py` keep. | not needed |
| `tools/termux-release-all.sh` | `tools/release-all.sh` | replaced |
| `tools/termux/meridian-setup.sh`, `tools/termux/models.json` | `update/setup/src/main/resources/termux/` | carried |
| `tools/themepresets.py` | `tools/themepresets.py` | carried |
| `tools/translator/CMakeLists.txt`, `build.sh`, `meridian_lang.cpp` | `lang/translate/src/android/cpp/` | carried |
| `tools/update.sh` | Not carried: one command waited for the build, downloaded it, signed the five apps and installed them. | owner. **Recommend: carry.** You update all five apps after each build, and today that is `sign-app.sh` five times. |
| `tools/upload-models.sh` | Not carried: uploaded the models and adapters to a release of `meridian-releases`. | owner. **Recommend: carry.** Setup downloads the models from `meridian-releases` (release `14Qwen3.5_4B`); this is the only tool that puts new ones there. |

## Docs generators

| Old | New place, or why not | Mark |
|---|---|---|
| `docs/architecture/gen_bridge_contract.py` | Not carried. It wrote `docs/architecture/bridge-contract.md` (every Java bridge and its methods) from the code. Meridian-Code has no such document. | owner. **Recommend: no.** The stations' contract tests and `docs/OWNERSHIP.md` replaced that document; nothing reads it. |

## Termux scripts

| Old | New place, or why not | Mark |
|---|---|---|
| `knowledge/pack/scripts/embedding-server.sh`, `stop-embedding-server.sh` | `ports/8084/src/main/resources/termux/` | carried |
| `knowledge/pack/scripts/start-vector-search-server.sh`, `stop-vector-search-server.sh` | `ports/8086/src/main/resources/termux/` | carried |
| `knowledge/pack/scripts/install-embedding-search.sh` | `engine/search-index/src/main/resources/termux/` | carried |
| `knowledge/pack/scripts/search-up.sh` | `care/maintenance/src/main/resources/termux/search-up.sh` | carried |
| `system/legacy/legacy-search-stack/src/.meridian/bin/*.sh`, `.meridian/search-up.sh` | The same scripts, as above (these were copies of the phone's old files) | carried |
| `system/legacy/legacy-job-runner/src/.meridian/cmd.sh`, `handler.sh`, `open.sh`, `run.sh`, `sessions/*.sh` (4) | Not needed: the phone's old job runner. Core's WorkService and `phone/termux-jobs` run jobs now. The four session files were one-off jobs. | not needed |
| `system/legacy/legacy-live-loop/src/.meridian/live/go.sh`, `run.sh`, `samp.sh` | Not needed: the old live speed-test loop. Model measurement is `engine/bench-runner`. | not needed |
| `system/legacy/legacy-llama-builds/src/.meridian/build/go.sh`, `run.sh` | Not needed: the old llama.cpp build loop. Builds are `engine/build-manager`. | not needed |
| `system/legacy/legacy-model-start-8080/src/.meridian/engine/fixer.sh`, `helper.sh`, `judge.sh` | Not needed: the old start scripts per seat. `engine/start-port` with each port's `preset.env` starts the ports now. | not needed |
| `system/legacy/legacy-qa-and-eval-tools/src/**` (16 scripts: A/B benches, flash-attention sweep, `llama-max`, `minicpm-api`, `minicpm-api2`, tool tests, `bench20_v2`, `core_diag_v1`, `qa_kit`, `getmodels`, `mon`, `watch`, `tidy-termux` and others) | Not needed: one-off tests and helpers that were kept from the phone. None is called by the apps. | not needed |
| `system/legacy/legacy-sandbox/src/.meridian/sandbox/run.sh` | `fixer/sandbox` (the Sandbox's `run.sh`, installed by the app itself) | carried |
| `system/legacy/legacy-shell-setup/src/.parallel/hook.sh` | Parallel's page writes the same hook (`front/parallel/web/index.html`, "Parallel link") | carried |
| `system/bios/post-runner/src/post.sh` | Not carried: the read-only power-on self test of the `system/` design. Core's start-up check (`care/health`, `care/maintenance`) does this job in the apps now. | owner. **Recommend: no.** Core's start-up check (task L) does this job inside the apps. |
| `system/phone/termux-agent/src/agent.sh` | Not carried: a skeleton with no functions (the `system/` design). | owner. **Recommend: no.** An empty skeleton; Core's WorkService runs the Termux jobs. |
| `system/pool/pool-keeper/src/pool.sh` | Not carried: the 75 GB storage pool and its parcels, by hand only. | owner. **Recommend: not now.** By hand only and nothing calls it; carry it when you decide to build the 75 GB pool. |
