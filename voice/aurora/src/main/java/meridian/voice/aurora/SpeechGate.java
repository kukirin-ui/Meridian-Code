package meridian.voice.aurora;

import java.util.ArrayList;
import java.util.List;

import meridian.voice.aurora.Dsp.Frame;

/**
 * Auralis: where speech starts and where a turn ends (pure Java). The noise floor follows the room (it moves only while
 * nobody speaks); speech is a clear rise above it that also sounds like a voice (pitch found, or a spectrum that is not flat
 * noise), for at least onsetFrames frames. A turn ends after endSilenceMs of quiet: the learned profile sets it from how long
 * your own pauses inside a sentence are. Pauses inside a turn are measured and handed to learning. The old SpeechGate.kt.
 */
public final class SpeechGate {
    public int endSilenceMs; public float riseDb;
    private final int frameMs, onsetFrames, minTurnMs;

    /** what a frame did: Start (speech began), End (a turn), Dropped (too short to be a turn: a cough, a knock) */
    public static final class Event {
        public enum Kind { START, END, DROPPED }
        public final Kind kind; public final long atMs; public final int ms; public final Turn turn;
        Event(Kind kind, long atMs, int ms, Turn turn) { this.kind = kind; this.atMs = atMs; this.ms = ms; this.turn = turn; }
    }

    /** one turn of speech: its frames, the pauses inside it */
    public static final class Turn {
        public final long startMs, endMs; public final List<Frame> frames; public final List<Integer> pausesMs;
        public Turn(long startMs, List<Frame> frames, List<Integer> pausesMs, long endMs) { this.startMs = startMs; this.frames = frames; this.pausesMs = pausesMs; this.endMs = endMs; }
        public int ms() { return (int) (endMs - startMs); }
    }

    private float floor = 0.003f; private boolean speaking;
    private int above, quietMs; private long startMs;
    private final ArrayList<Frame> frames = new ArrayList<>(512), pending = new ArrayList<>(8);
    private final ArrayList<Integer> pauses = new ArrayList<>();

    public SpeechGate() { this(700, 10f, 20, 3, 250); }
    public SpeechGate(int endSilenceMs, float riseDb, int frameMs, int onsetFrames, int minTurnMs) {
        this.endSilenceMs = endSilenceMs; this.riseDb = riseDb; this.frameMs = frameMs; this.onsetFrames = onsetFrames; this.minTurnMs = minTurnMs;
    }
    public float floor() { return floor; }
    public boolean speaking() { return speaking; }

    private float factor() { return (float) Math.pow(10.0, riseDb / 20.0); }
    private static boolean voiceLike(Frame f) { return f.pitchHz != null || (f.flatness != null && f.flatness < 0.35f); }

    public Event feed(Frame f) {
        boolean loud = f.rms > floor * factor() && f.rms > 0.006f;
        if (!speaking) {
            /* the floor follows the room: down fast, up slowly, only while nobody speaks */
            floor = f.rms < floor ? floor * 0.9f + f.rms * 0.1f : floor * 0.995f + f.rms * 0.005f;
            floor = Math.max(0.0008f, Math.min(floor, 0.05f));
            if (loud && voiceLike(f)) { above++; pending.add(f); } else { above = 0; pending.clear(); }
            if (above >= onsetFrames) {
                speaking = true; startMs = pending.get(0).atMs; frames.clear(); frames.addAll(pending); pending.clear(); pauses.clear(); quietMs = 0;
                return new Event(Event.Kind.START, startMs, 0, null);
            }
            return null;
        }
        frames.add(f);
        if (loud) {
            if (quietMs >= 120 && quietMs < endSilenceMs) pauses.add(quietMs);   /* a pause inside the turn, not its end */
            quietMs = 0;
            return null;
        }
        quietMs += frameMs;
        if (quietMs < endSilenceMs) return null;
        speaking = false; above = 0;
        long endMs = f.atMs - quietMs + frameMs;
        List<Frame> kept = new ArrayList<>();
        for (Frame x : frames) if (x.atMs <= endMs) kept.add(x);
        int ms = (int) (endMs - startMs);
        return ms < minTurnMs ? new Event(Event.Kind.DROPPED, startMs, ms, null) : new Event(Event.Kind.END, startMs, ms, new Turn(startMs, kept, new ArrayList<>(pauses), endMs));
    }

    /** push to talk let go: the turn ends now, whatever the silence */
    public Event flush(long atMs) {
        if (!speaking) return null;
        speaking = false; above = 0;
        int ms = (int) (atMs - startMs);
        return ms < minTurnMs ? new Event(Event.Kind.DROPPED, startMs, ms, null) : new Event(Event.Kind.END, startMs, ms, new Turn(startMs, new ArrayList<>(frames), new ArrayList<>(pauses), atMs));
    }
}
