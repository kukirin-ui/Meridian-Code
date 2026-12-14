package meridian.lab.vm;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * The guest the go/no-go VM boots: Alpine Linux 3.25.0's "virt" kernel and its initramfs for aarch64, downloaded from
 * Alpine's own release folder when the owner asks, never shipped in the APK. Pinned by size and SHA-256.
 * <ul>
 * <li>Where: https://dl-cdn.alpinelinux.org/alpine/v3.25/releases/aarch64/netboot-3.25.0/ (Alpine's netboot release).</li>
 * <li>The pins: the release's latest-releases.yaml gives alpine-netboot-3.25.0-aarch64.tar.gz sha256
 *     2ecb7511d85cbd3ac9f65f3e59b59526cc8585f6f6b41e48824e7045510f105d; boot/vmlinuz-virt and boot/initramfs-virt in that
 *     archive have exactly the SHA-256 below, the same as the single files in netboot-3.25.0/ (checked 2026-12-14).</li>
 * <li>Licence: the kernel is GPL-2.0, the initramfs is Alpine's mkinitfs with BusyBox (GPL-2.0). Parallel downloads them
 *     from Alpine and runs them; it does not redistribute them.</li>
 * <li>The kernel is built with CONFIG_EFI_ZBOOT (config-7.3.7-1-virt): KernelImage unpacks the plain arm64 Image that the
 *     VM loads. It has CONFIG_SERIAL_8250_CONSOLE, CONFIG_SERIAL_OF_PLATFORM and CONFIG_VIRTIO_CONSOLE built in.</li>
 * <li>The console: AVF's custom VMs put their console on ttyS0 (the Terminal app's build/debian/vm_config.json:
 *     "console_input_device": "ttyS0"). Without boot media Alpine's init says so and opens its emergency shell on it, which
 *     is the proof that the guest's userspace ran.</li>
 * </ul>
 */
public final class Guest {
    private Guest() { }

    /** One file to download. */
    public static final class File {
        public final String name, url, sha256;
        public final long bytes;
        File(String name, String url, String sha256, long bytes) { this.name = name; this.url = url; this.sha256 = sha256; this.bytes = bytes; }
    }

    public static final String NAME = "alpine-3.25.0-virt";
    static final String BASE = "https://dl-cdn.alpinelinux.org/alpine/v3.25/releases/aarch64/netboot-3.25.0/";
    public static final File KERNEL = new File("vmlinuz-virt", BASE + "vmlinuz-virt",
        "fac19d8a244a8bf921081ff993c299220f9eafe2410343cc9c217a745eeeaa43", 11067904L);
    public static final File INITRD = new File("initramfs-virt", BASE + "initramfs-virt",
        "65ae5fdda5e87a355b0f7636aca3d0ca386e43947a64c8dd37230ac28e16f819", 9343180L);
    public static final List<File> FILES = Collections.unmodifiableList(Arrays.asList(KERNEL, INITRD));
    /** The arm64 Image KernelImage writes from KERNEL, the file the VM boots. */
    public static final String IMAGE = "Image";
    /** The kernel command line: the console on the first serial port, and no wait for a boot medium that is not there. */
    public static final List<String> PARAMS = Collections.unmodifiableList(Arrays.asList("console=ttyS0", "earlycon", "panic=-1"));
    /** Enough for the kernel and the 25 MB unpacked initramfs, small next to the phone's memory. */
    public static final long MEMORY_MIB = 256;
}
