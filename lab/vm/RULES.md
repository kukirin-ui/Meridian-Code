# Android VM: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only in Parallel's own storage (files/vm/).  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); review on the phone side.
3. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. A VM starts only when Probe says READY; every other state names the one fact that stops it, in words.  
   Checked by: gradle :lab:vm:test (ProbeTest theFirstFactThatStopsAVmDecides); AvfHypervisor.boot checks Probe first
2. The guest is downloaded only over https and kept only when its size and SHA-256 match the pin; a wrong file leaves nothing behind.  
   Checked by: gradle :lab:vm:test (FetchTest aWrongDigestOrSizeLeavesNothingBehind, onlyHttpsIsAsked)
3. Only an arm64 Image is booted: a zboot kernel is unpacked (gzip only) and anything else is refused, leaving nothing.  
   Checked by: gradle :lab:vm:test (KernelImageTest whatIsNoArm64KernelIsRefusedAndLeavesNothing)
4. One VM at a time; a callback from an older VM never ends the current one.  
   Checked by: gradle :lab:vm:test (MachineTest aVmRunsPrintsItsConsoleAndStopsWhenAsked, aCallbackFromAnOlderVmDoesNotEndTheNewOne)
5. Both captured streams are read for the VM's lifetime on the bounded pool lab.vm.streams; a VM without its reader is stopped.  
   Checked by: gradle :lab:vm:test (MachineTest aVmWhoseReaderIsRefusedIsStoppedNotLeftToHang)
6. The console keeps at most 4000 lines and says how many a reader missed.  
   Checked by: gradle :lab:vm:test (ConsoleTest theOldestLinesGoAndTheReaderIsToldHowManyItMissed)
7. The page reaches the VM only through VmBridge's six methods and Core only through vm.grant and vm.revoke; it names no
   file, URL or command, and each step shows only when the one before it is done.  
   Checked by: node tools/check/test_stations.js lab/vm (vmlabtest.js)
8. The AVF stubs are compile-only: nothing of them is in the APK.  
   Checked by: tools/build/android_deps.py ("dex": false skips the classes and the .so); review
