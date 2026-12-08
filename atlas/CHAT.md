# Chat, end to end

Every native bridge method of the old Chat app (79, smali MainActivity$Deck), every web file, and the station
that owns each with its state. Written by tools/chat_plan.py; do not edit by hand.

## Native bridge methods by station

- [built] **engine/port-health** (1): localEngineStatus
- [built] **engine/router** (1): localUseCore
- [proposed] **engine/model-catalog** (6): localDeleteDownloaded, localPickModel, localProbeModel, localSetConfig, localUseDownloaded, meshConfig
- [planned] **engine/model-store** (12): hfCancel, hfDelete, hfDownload, hfDownloaded, hfFiles, hfInfo, hfOpen, hfSearch, hfSetToken, hfUse, localDownloadCancel, localDownloadModel
- [planned] **core/secrets** (4): hasApiKey, hasProviderKey, saveApiKey, saveProviderKey
- [planned] **cloud/platforms** (3): loadPlatforms, openRouterModels, savePlatforms
- [planned] **cloud/complete** (1): chatComplete
- [planned] **agent/turn** (3): agentCancel, agentRun, agentStart
- [planned] **bus/link** (5): appId, bond, firstConnect, markLinked, version
- [planned] **bus/ports** (2): probe, status
- [built] **phone/termux-jobs** (8): askTermuxPermission, cancelJob, jobStatus, openInTermux, openTermux, startJob, termuxCheck, termuxLinked
- [planned] **phone/files** (8): entries, makeDir, pickAttach, readFile, removePath, renamePath, savePdf, writeFile
- [planned] **phone/apps** (4): appInstalled, open, openApp, openDeviceSettings
- [planned] **phone/device-actions** (6): clip, haptic, hideKeyboard, keepAwake, requestBiometricSignature, showKeyboard
- [planned] **phone/net-switch** (4): askNet, askNetStart, netOnline, vpnActive
- [built] **hardware/system** (1): sysRead
- [planned] **hardware/battery** (2): batteryTemp, termuxBattery
- [planned] **hardware/network** (2): networkName, signalBars
- [planned] **fetch/fetch-page** (2): meshReadPage, webGet
- [planned] **voice/ears** (2): startMeshListen, stopMeshListen
- [planned] **voice/speak** (2): meshSpeak, meshVoiceList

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

