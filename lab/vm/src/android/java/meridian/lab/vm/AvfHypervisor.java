package meridian.lab.vm;

import android.content.Context;
import android.system.virtualmachine.VirtualMachine;
import android.system.virtualmachine.VirtualMachineCallback;
import android.system.virtualmachine.VirtualMachineConfig;
import android.system.virtualmachine.VirtualMachineCustomImageConfig;
import android.system.virtualmachine.VirtualMachineException;
import android.system.virtualmachine.VirtualMachineManager;
import java.io.InputStream;
import java.util.concurrent.Executor;

/**
 * Machine's hypervisor on the phone: AVF's custom-image VM (USE_CUSTOM_VIRTUAL_MACHINE), non-protected, one vCPU, the kernel
 * and initrd from Lab, console and log captured. The config is the Terminal app's (ConfigJson.toConfigBuilder, android-16.0.0_r2):
 * setProtectedVm, setMemoryBytes, setCpuTopology, setCustomImageConfig, setDebugLevel and setVmOutputCaptured; a VM whose
 * stored config no longer fits is deleted and made again, as its Runner.create does. Permissions are checked before AVF is
 * touched: freundTech/android-avf-stubs' README says a VM started without them leaves its storage broken.
 * https://android.googlesource.com/platform/packages/modules/Virtualization/+/refs/tags/android-16.0.0_r2/android/TerminalApp/
 */
public final class AvfHypervisor implements Machine.Hypervisor {
    private final Context app;
    private final Executor callbacks;

    public AvfHypervisor(Context c, Executor callbacks) { this.app = c.getApplicationContext(); this.callbacks = callbacks; }

    @Override public Machine.Vm boot(Machine.Spec spec, Machine.Events events) throws Exception {
        Probe.State s = Probe.decide(AvfProbe.read(app));
        if (s != Probe.State.READY) throw new IllegalStateException(s.why);
        VirtualMachineManager vmm = AvfProbe.manager(app);
        VirtualMachineCustomImageConfig.Builder image = new VirtualMachineCustomImageConfig.Builder()
            .setName(spec.name).setKernelPath(spec.kernel).setInitrdPath(spec.initrd);
        for (String p : spec.params) image.addParam(p);
        VirtualMachineConfig config = new VirtualMachineConfig.Builder(app)
            .setProtectedVm(false)
            .setMemoryBytes(spec.memoryMib * 1024L * 1024L)
            .setCpuTopology(VirtualMachineConfig.CPU_TOPOLOGY_ONE_CPU)
            .setCustomImageConfig(image.build())
            .setDebugLevel(VirtualMachineConfig.DEBUG_LEVEL_FULL)
            .setVmOutputCaptured(true)
            .build();
        VirtualMachine vm = vmm.getOrCreate(spec.name, config);
        try {
            vm.setConfig(config);
        } catch (VirtualMachineException changed) {
            vmm.delete(spec.name);
            vm = vmm.create(spec.name, config);
        }
        vm.setCallback(callbacks, new VirtualMachineCallback() {
            @Override public void onPayloadStarted(VirtualMachine v) { /* Microdroid only: a custom VM has no payload (Runner.Callback) */ }
            @Override public void onPayloadReady(VirtualMachine v) { /* Microdroid only */ }
            @Override public void onPayloadFinished(VirtualMachine v, int exitCode) { /* Microdroid only */ }
            @Override public void onError(VirtualMachine v, int errorCode, String message) { events.error(errorCode, message); }
            @Override public void onStopped(VirtualMachine v, int reason) { events.stopped(reason); }
        });
        vm.run();
        final VirtualMachine running = vm;
        return new Machine.Vm() {
            public InputStream console() throws Exception { return running.getConsoleOutput(); }
            public InputStream log() throws Exception { return running.getLogOutput(); }
            public void stop() throws Exception {
                try { running.stop(); } finally { running.close(); }
            }
        };
    }
}
