# Chat, end to end

Every native bridge method of the old Chat app (79, smali MainActivity$Deck), every web file, and the station
that owns each with its state. Written by tools/chat_plan.py; do not edit by hand.

## Native bridge methods by station
Live: 36 of 79.

- [built] **engine/port-health** (0 live of 1): ~~localEngineStatus~~
- [built] **engine/router** (0 live of 1): ~~localUseCore~~
- [proposed] **engine/model-catalog** (0 live of 6): ~~localDeleteDownloaded~~, ~~localPickModel~~, ~~localProbeModel~~, ~~localSetConfig~~, ~~localUseDownloaded~~, ~~meshConfig~~
- [planned] **engine/model-store** (2 live of 12): ~~hfCancel~~, ~~hfDelete~~, ~~hfDownload~~, ~~hfDownloaded~~, hfFiles, ~~hfInfo~~, ~~hfOpen~~, hfSearch, ~~hfSetToken~~, ~~hfUse~~, ~~localDownloadCancel~~, ~~localDownloadModel~~
- [planned] **core/secrets** (4 live of 4): hasApiKey, hasProviderKey, saveApiKey, saveProviderKey
- [planned] **cloud/platforms** (1 live of 3): ~~loadPlatforms~~, openRouterModels, ~~savePlatforms~~
- [planned] **cloud/complete** (0 live of 1): ~~chatComplete~~
- [planned] **agent/turn** (2 live of 3): agentCancel, ~~agentRun~~, agentStart
- [planned] **bus/link** (2 live of 5): appId, ~~bond~~, firstConnect, ~~markLinked~~, ~~version~~
- [planned] **bus/ports** (0 live of 2): ~~probe~~, ~~status~~
- [built] **phone/termux-jobs** (6 live of 8): askTermuxPermission, cancelJob, jobStatus, ~~openInTermux~~, openTermux, startJob, ~~termuxCheck~~, termuxLinked
- [planned] **phone/files** (5 live of 8): entries, makeDir, pickAttach, readFile, ~~removePath~~, ~~renamePath~~, ~~savePdf~~, writeFile
- [planned] **phone/apps** (4 live of 4): appInstalled, open, openApp, openDeviceSettings
- [planned] **phone/device-actions** (3 live of 6): clip, haptic, hideKeyboard, ~~keepAwake~~, ~~requestBiometricSignature~~, ~~showKeyboard~~
- [planned] **phone/net-switch** (1 live of 4): ~~askNet~~, ~~askNetStart~~, ~~netOnline~~, vpnActive
- [built] **hardware/system** (1 live of 1): sysRead
- [planned] **hardware/battery** (1 live of 2): batteryTemp, ~~termuxBattery~~
- [planned] **hardware/network** (0 live of 2): ~~networkName~~, ~~signalBars~~
- [planned] **fetch/fetch-page** (2 live of 2): meshReadPage, webGet
- [planned] **voice/ears** (2 live of 2): startMeshListen, stopMeshListen
- [planned] **voice/speak** (0 live of 2): ~~meshSpeak~~, ~~meshVoiceList~~

## Web files by station

- chat/web/adapters-page.js: engine/adapter-manager [found]
- chat/web/autotune.js: engine/bench-runner [built]
- chat/web/chat.css: (not placed) [?]
- chat/web/chat.js: front/chat [planned]
- chat/web/cluster-switch.js: peer/mesh [planned]
- chat/web/cognitive.js: agent/turn [planned]
- chat/web/connectors.js: cloud/platforms [planned]
- chat/web/embedding-search.js: engine/search-index [found]
- chat/web/img: (not placed) [?]
- chat/web/index.html: front/core-page [planned]
- chat/web/live-gadget.js: front/chat [planned]
- chat/web/meridian-family.js: front/shell [planned]
- chat/web/model-cards.js: engine/model-catalog [proposed]
- chat/web/model-lab.js: engine/bench-runner [built]
- chat/web/moe.js: engine/model-catalog [proposed], engine/fit [built]
- chat/web/phone-page.js: front/chat [planned]
- chat/web/port-windows.js: front/chat [planned]
- chat/web/ports-page.js: engine/port-preset [built]
- chat/web/sandbox-sets: (not placed) [?]
- chat/web/search-model.js: engine/search-index [found]
- chat/web/shared.lock.json: (not placed) [?]
- chat/web/skills-workspace: (not placed) [?]
- chat/web/soc-presets.js: engine/proven-settings [built]
- chat/web/speed-predict.js: engine/speed-predictor [built]
- chat/web/storage-page.js: engine/model-catalog [proposed]
- chat/web/tweaks-llama.js: engine/build-manager [found]
- chat/web/tweaks-pro.js: engine/build-manager [found]

## Also

- apps/chat/build-java/com/meridian/chat/CloudGate.java: cloud/platforms + core/secrets
- apps/chat/android: the app shell (apktool smali + build.yml): to Java in front/chat with its build workflow

