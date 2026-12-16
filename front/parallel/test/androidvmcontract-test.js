"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const manifest = read("front/parallel/src/android/AndroidManifest.xml");
const shell = read("front/parallel/src/android/java/meridian/front/parallel/ParallelShell.java");
const avfProbe = read("lab/vm/src/android/java/meridian/lab/vm/AvfProbe.java");
const probe = read("lab/vm/src/main/java/meridian/lab/vm/Probe.java");
const bridge = read("lab/vm/src/android/java/meridian/lab/vm/VmBridge.java");
const hypervisor = read("lab/vm/src/android/java/meridian/lab/vm/AvfHypervisor.java");
const lab = read("lab/vm/src/main/java/meridian/lab/vm/Lab.java");
const page = read("lab/vm/web/meridian-vm-lab.js");
const ops = read("phone/elevation/src/main/java/meridian/phone/elevation/Ops.java");
const opsTest = read("phone/elevation/src/test/java/meridian/phone/elevation/OpsTest.java");

let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks++;
}

check(manifest.includes('android:name="android.permission.MANAGE_VIRTUAL_MACHINE"'), "Parallel requests MANAGE_VIRTUAL_MACHINE");
check(manifest.includes('android:name="android.permission.USE_CUSTOM_VIRTUAL_MACHINE"'), "Parallel requests USE_CUSTOM_VIRTUAL_MACHINE");
check(/addJavascriptInterface\(new VmBridge\(act\), "MeridianVm"\)/.test(shell), "Parallel registers the shared MeridianVm bridge");
check(avfProbe.includes("Build.VERSION.SDK_INT") && avfProbe.includes("pm.hasSystemFeature(Probe.FEATURE)"), "AVF probe checks Android API level and the system feature");
check(avfProbe.includes("getSystemService(VirtualMachineManager.class)") && avfProbe.includes("vmm.getCapabilities()"), "AVF probe checks manager availability and VM capabilities");
check(avfProbe.includes("checkSelfPermission(Probe.MANAGE)") && avfProbe.includes("checkSelfPermission(Probe.CUSTOM)"), "AVF probe checks both permission grants");
check(probe.includes("if (f.sdk < MIN_SDK)") && probe.includes("if (!f.feature)") && probe.includes("if (!f.manager)"), "Probe rejects unsupported Android/API/manager states");
check(probe.includes("(f.capabilities & CAPABILITY_NON_PROTECTED_VM) == 0") && probe.includes("if (!f.manage || !f.custom)"), "Probe requires non-protected capability and both grants");
const start = bridge.indexOf("public String start()");
const gate = bridge.indexOf("lab.whyNot(Probe.decide(AvfProbe.read(app)))", start);
const launch = bridge.indexOf("startForegroundService", start);
check(start >= 0 && gate > start && launch > gate, "VM start re-probes AVF and Lab readiness before starting the service");
check(hypervisor.includes("Probe.decide(AvfProbe.read(app))") && hypervisor.includes(".setProtectedVm(false)") && hypervisor.includes(".setCustomImageConfig(image.build())"), "hypervisor rechecks AVF and starts the intended non-protected custom-image VM");
check(lab.includes("if (avf != Probe.State.READY)") && lab.includes("machine.busy()") && lab.includes("if (!ready())"), "Lab blocks start unless AVF, lifecycle and guest preparation are ready");
check(page.includes('data-vml="allow"') && page.includes('data-vml="grant"') && page.includes('MeridianExec.op(what === "grant" ? "vm.grant" : "vm.revoke"'), "page requires explicit confirmation and asks Core for typed grant/revoke");
check(ops.includes('case "vm.grant":') && ops.includes('case "vm.revoke":') && ops.includes('if (!PARALLEL.equals(caller))'), "Core restricts VM permission operations to the Parallel caller");
check(ops.includes("android.permission.MANAGE_VIRTUAL_MACHINE") && ops.includes("android.permission.USE_CUSTOM_VIRTUAL_MACHINE"), "Core's fixed grant command names only the two AVF permissions");
check(opsTest.includes("onlyParallelIsGivenItsTwoVmPermissions"), "Core has a regression test for the Parallel-only VM permission grant");

console.log(checks + " Parallel Android VM dependency checks passed");
