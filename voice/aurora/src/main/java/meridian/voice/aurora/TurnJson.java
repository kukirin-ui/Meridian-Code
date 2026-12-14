package meridian.voice.aurora;

/**
 * A turn as the Learning Kernel's "summarise" takes it (kernel/rust): its frames' measurements and pauses. Floats are written
 * as the double they widen to, so the Rust side narrows them back to the very same float.
 */
public final class TurnJson {
    private TurnJson() { }

    public static String summariseArgs(SpeechGate.Turn t, float floor, boolean echo, boolean routeChanged) {
        StringBuilder b = new StringBuilder(64 + t.frames.size() * 96);
        b.append("{\"startMs\":").append(t.startMs).append(",\"endMs\":").append(t.endMs).append(",\"floor\":");
        num(b, floor).append(",\"echo\":").append(echo).append(",\"routeChanged\":").append(routeChanged).append(",\"pausesMs\":[");
        for (int i = 0; i < t.pausesMs.size(); i++) { if (i > 0) b.append(','); b.append(t.pausesMs.get(i).intValue()); }
        b.append("],\"frames\":[");
        for (int i = 0; i < t.frames.size(); i++) {
            Dsp.Frame f = t.frames.get(i);
            if (i > 0) b.append(',');
            b.append("{\"atMs\":").append(f.atMs).append(",\"rms\":"); num(b, f.rms);
            b.append(",\"clipped\":"); num(b, f.clipped);
            b.append(",\"pitchHz\":"); num(b, f.pitchHz);
            b.append(",\"pitchConf\":"); num(b, f.pitchConf);
            b.append(",\"centroidHz\":"); num(b, f.centroidHz);
            b.append('}');
        }
        return b.append("]}").toString();
    }

    /** a float as JSON: the exact double it widens to, or null when there is none (JSON has no NaN or infinity) */
    private static StringBuilder num(StringBuilder b, Float v) {
        return v == null || v.isNaN() || v.isInfinite() ? b.append("null") : b.append(Double.toString(v.doubleValue()));
    }
}
