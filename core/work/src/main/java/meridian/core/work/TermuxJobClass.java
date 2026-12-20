package meridian.core.work;

import java.util.Locale;

/**
 * Classifies a Termux script dispatched through WorkService so heavy Termux jobs (builds, benchmarks, model/package
 * downloads, search-index rebuilds) ask the Governor with the right Rank and resource share, while lightweight control
 * or probe scripts (stop-port, preset reads, health checks) never get blocked by the Governor.
 */
public final class TermuxJobClass {
    private TermuxJobClass() { }

    public enum Kind {
        BUILD("build", 512, 2, false, false, false),
        DOWNLOAD("download", 128, 0, true, true, true),
        INDEX("index", 256, 1, false, false, true),
        LIGHT("light", 0, 0, false, false, true);

        public final String govKind;
        public final long ramMb;
        public final int bigCores;
        public final boolean net;
        public final boolean mobileDataOk;
        public final boolean pausable;

        Kind(String govKind, long ramMb, int bigCores, boolean net, boolean mobileDataOk, boolean pausable) {
            this.govKind = govKind;
            this.ramMb = ramMb;
            this.bigCores = bigCores;
            this.net = net;
            this.mobileDataOk = mobileDataOk;
            this.pausable = pausable;
        }
    }

    public static Kind classify(String script) {
        if (script == null) return Kind.LIGHT;
        String s = script.trim();
        if (s.isEmpty()) return Kind.LIGHT;
        String low = s.toLowerCase(Locale.ROOT);

        /* Control / stop / quick-inspection scripts must never be held back by the Governor */
        if (low.contains("stop-port/script/stop.sh") || low.contains("stop.sh")) {
            if (!containsAny(low, "cmake", "ninja", "gradle", "cargo ", "build_vectors")) return Kind.LIGHT;
        }

        /* Heavy builds, native compiles, APK builds, and benchmarks (never paused half-way) */
        if (containsAny(low,
                "cmake", "ninja", "cargo ", "gradlew", "gradle ", "build-llama", "build-engine",
                "llama-bench", "bench.sh", "ndk-build", "apksign", "clang++", "g++ ", "gcc ",
                "make -j", "make all", "make install")) {
            return Kind.BUILD;
        }

        /* Vector search / embedding indexing */
        if (containsAny(low, "build_vectors", "vector-search-server", "search-up.sh", "/rebuild")) {
            return Kind.INDEX;
        }

        /* Model / package / archive downloads */
        if (containsAny(low,
                "hf-dl", "fetch-model", "curl ", "wget ", "pkg install", "apt install",
                "apt-get install", "pip install", "pip3 install", "meridian-setup.sh")) {
            return Kind.DOWNLOAD;
        }

        return Kind.LIGHT;
    }

    private static boolean containsAny(String haystack, String... needles) {
        for (String n : needles) {
            if (haystack.contains(n)) return true;
        }
        return false;
    }
}
