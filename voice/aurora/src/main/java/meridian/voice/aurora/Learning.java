package meridian.voice.aurora;

import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import meridian.voice.aurora.Dsp.Frame;

/**
 * Learning how you speak, in layers, never from one sample: a turn (measured, then accepted, held or rejected by the quality
 * gate, with reasons), a session (the accepted turns of one sitting, medians), adaptive (what the last sessions agree on),
 * identity (promoted only after several sessions agree; changed only by promotion, with a revision you can go back to).
 * Learning is used for taking turns well with you (how long your pauses are, how loud you speak above the room); those are
 * proposals that apply when you approve them, and every change is in the ledger. Measurements only. The old Learning.kt.
 */
public final class Learning {
    private Learning() { }

    public enum Decision { ACCEPT, HOLD, REJECT }

    /** the measurements of one turn */
    public static final class TurnSummary {
        public final long atMs; public final int ms; public final float voicedRatio, levelDb, snrDb, clipped;
        public final Float pitchSt, pitchRangeSt, syllablesPerS, centroidHz; public final List<Integer> pausesMs;
        public final Decision decision; public final List<String> reasons;
        public TurnSummary(long atMs, int ms, float voicedRatio, Float pitchSt, Float pitchRangeSt, float levelDb, float snrDb, float clipped,
                           Float syllablesPerS, Float centroidHz, List<Integer> pausesMs, Decision decision, List<String> reasons) {
            this.atMs = atMs; this.ms = ms; this.voicedRatio = voicedRatio; this.pitchSt = pitchSt; this.pitchRangeSt = pitchRangeSt; this.levelDb = levelDb;
            this.snrDb = snrDb; this.clipped = clipped; this.syllablesPerS = syllablesPerS; this.centroidHz = centroidHz; this.pausesMs = pausesMs; this.decision = decision; this.reasons = reasons;
        }
    }

    public static Float quantile(List<Float> xs, float q) {
        if (xs.isEmpty()) return null;
        List<Float> s = new ArrayList<>(xs); Collections.sort(s);
        float p = q * (s.size() - 1); int lo = (int) p, hi = Math.min(lo + 1, s.size() - 1);
        return s.get(lo) + (s.get(hi) - s.get(lo)) * (p - lo);
    }
    public static Float median(List<Float> xs) { return quantile(xs, 0.5f); }
    public static Float mad(List<Float> xs) { Float m = median(xs); if (m == null) return null; List<Float> d = new ArrayList<>(); for (float x : xs) d.add(Math.abs(x - m)); return median(d); }
    static float db(float x) { return (float) (20 * Math.log10(Math.max(x, 1e-6f))); }

    /** what one turn says about how you speak; the gate decides whether it counts */
    public static TurnSummary summarise(SpeechGate.Turn t, float floor, boolean echo, boolean routeChanged) {
        List<Frame> fr = t.frames, voiced = new ArrayList<>();
        for (Frame f : fr) if (f.pitchHz != null && f.pitchConf > 0.5f) voiced.add(f);
        float vr = fr.isEmpty() ? 0f : (float) voiced.size() / fr.size();
        List<Float> st = new ArrayList<>(); for (Frame f : voiced) st.add(Dsp.semitones(f.pitchHz));
        Float p10 = quantile(st, 0.1f), p90 = quantile(st, 0.9f);
        List<Float> lv = new ArrayList<>(); for (Frame f : fr) if (f.rms > floor * 2) lv.add(db(f.rms));
        Float lm = median(lv); float level = lm != null ? lm : db(0f), snr = level - db(floor);
        int cl = 0; for (Frame f : fr) if (f.clipped > 0.002f) cl++;
        float clip = fr.isEmpty() ? 0f : (float) cl / fr.size();
        /* syllables: peaks in the loudness of voiced stretches, at least 100 ms apart */
        int peaks = 0; long last = -10_000L;
        for (int i = 1; i < fr.size() - 1; i++) {
            float a = fr.get(i - 1).rms, b = fr.get(i).rms, c = fr.get(i + 1).rms;
            if (b > a && b >= c && b > floor * 4 && fr.get(i).pitchHz != null && fr.get(i).atMs - last >= 100) { peaks++; last = fr.get(i).atMs; }
        }
        float voicedS = voiced.size() * 0.02f;
        Float rate = voicedS > 0.4f ? peaks / (t.ms() / 1000f) : null;
        List<String> reasons = new ArrayList<>();
        if (t.ms() < 600) reasons.add("TOO_SHORT");
        if (snr < 12f) reasons.add("LOW_SNR");
        if (clip > 0.01f) reasons.add("CLIPPED");
        if (vr < 0.15f) reasons.add("LOW_VOICED_RATIO");
        if (p10 != null && p90 != null && p90 - p10 > 14f) reasons.add("PITCH_UNSTABLE");
        if (echo) reasons.add("ECHO_CONTAMINATED");
        if (routeChanged) reasons.add("ROUTE_CHANGED");
        Decision d = reasons.contains("CLIPPED") || reasons.contains("ECHO_CONTAMINATED") || reasons.contains("ROUTE_CHANGED") ? Decision.REJECT   /* the sound itself is wrong */
            : !reasons.isEmpty() ? Decision.HOLD : Decision.ACCEPT;
        List<Float> cen = new ArrayList<>(); for (Frame f : fr) if (f.centroidHz != null) cen.add(f.centroidHz);
        return new TurnSummary(t.startMs, t.ms(), vr, median(st), p10 != null && p90 != null ? p90 - p10 : null, level, snr, clip, rate, median(cen), t.pausesMs, d, reasons);
    }

    /** the features learning keeps; each has a unit and is compared in that unit */
    public enum Feature {
        PITCH_ST("semitones from 100 Hz", 2f), PITCH_RANGE_ST("semitones", 3f), LEVEL_DB("dBFS", 4f), SNR_DB("dB", 6f),
        RATE("syllables per second", 1f), PAUSE_P85_MS("ms", 120f), CENTROID_HZ("Hz", 300f);
        public final String unit; final float scale;
        Feature(String unit, float scale) { this.unit = unit; this.scale = scale; }
    }

    public static final class FeatureStat {
        public final float median, mad, confidence; public final int n;
        public FeatureStat(float median, float mad, int n, float confidence) { this.median = median; this.mad = mad; this.n = n; this.confidence = confidence; }
    }
    public static final class SessionSummary {
        public final long atMs; public final int turns; public final float voicedMin; public final Map<Feature, FeatureStat> features;
        public SessionSummary(long atMs, int turns, float voicedMin, Map<Feature, FeatureStat> features) { this.atMs = atMs; this.turns = turns; this.voicedMin = voicedMin; this.features = features; }
    }
    public static final class LedgerEvent {
        public final long atMs; public final String type, detail; public final int revision;
        public LedgerEvent(long atMs, String type, String detail, int revision) { this.atMs = atMs; this.type = type; this.detail = detail; this.revision = revision; }
    }
    public static final class Proposal {
        public final String key, why; public final int value;
        public Proposal(String key, int value, String why) { this.key = key; this.value = value; this.why = why; }
    }

    /** a snapshot of what Auralis knows; a revision is one of these, kept so you can go back */
    public static final class Profile {
        public final int revision; public final Map<Feature, FeatureStat> identity; public final List<SessionSummary> sessions; public final Map<String, Integer> applied;
        public Profile() { this(0, new EnumMap<>(Feature.class), new ArrayList<>(), new LinkedHashMap<>()); }
        public Profile(int revision, Map<Feature, FeatureStat> identity, List<SessionSummary> sessions, Map<String, Integer> applied) {
            this.revision = revision; this.identity = identity; this.sessions = sessions; this.applied = applied;
        }
        Profile with(int revision, Map<Feature, FeatureStat> identity, List<SessionSummary> sessions, Map<String, Integer> applied) { return new Profile(revision, identity, sessions, applied); }
    }

    public static final class Learner {
        private final int minTurns, minSessions, keepSessions; private final float minVoicedMin, minAgreement;
        private final List<TurnSummary> turns = new ArrayList<>();
        private Profile profile = new Profile();
        public final List<Profile> history = new ArrayList<>();   /* earlier revisions, for rollback */
        public final List<LedgerEvent> ledger = new ArrayList<>();

        public Learner() { this(4, 3, 1.5f, 0.6f, 20); }
        public Learner(int minTurns, int minSessions, float minVoicedMin, float minAgreement, int keepSessions) {
            this.minTurns = minTurns; this.minSessions = minSessions; this.minVoicedMin = minVoicedMin; this.minAgreement = minAgreement; this.keepSessions = keepSessions;
        }
        public Profile profile() { return profile; }
        public int pendingTurns() { return turns.size(); }

        public void restore(Profile p, List<Profile> h, List<LedgerEvent> l) { profile = p; history.clear(); history.addAll(h); ledger.clear(); ledger.addAll(l); }
        private void log(long at, String type, String detail) { ledger.add(new LedgerEvent(at, type, detail, profile.revision)); if (ledger.size() > 500) ledger.subList(0, ledger.size() - 500).clear(); }

        public Decision observe(TurnSummary t) {
            String what = String.format(Locale.ROOT, "%.1f s, voiced %d%%, %.0f dB above the room", t.ms / 1000f, (int) (t.voicedRatio * 100), t.snrDb);
            switch (t.decision) {
                case ACCEPT: turns.add(t); log(t.atMs, "SAMPLE_ACCEPTED", what); break;
                case HOLD: log(t.atMs, "SAMPLE_HELD", what + "; " + String.join(", ", t.reasons)); break;
                default: log(t.atMs, "SAMPLE_REJECTED", what + "; " + String.join(", ", t.reasons));
            }
            return t.decision;
        }

        private static FeatureStat stat(List<Float> xs, float scale) {
            if (xs.isEmpty()) return null;
            float m = median(xs), d = mad(xs);
            float conf = Math.max(0f, Math.min(1f, Math.min(1f, xs.size() / 12f) * (1f / (1f + d / scale))));
            return new FeatureStat(m, d, xs.size(), conf);
        }
        private static void put(Map<Feature, FeatureStat> f, Feature k, FeatureStat s) { if (s != null) f.put(k, s); }

        /** the sitting is over: summarise it; promote to identity only when enough sessions agree */
        public SessionSummary finishSession(long atMs) {
            if (turns.size() < minTurns) { log(atMs, "SESSION_FINISHED", turns.size() + " usable turns: too few to learn from"); turns.clear(); return null; }
            Map<Feature, FeatureStat> f = new EnumMap<>(Feature.class);
            List<Float> pitch = new ArrayList<>(), range = new ArrayList<>(), level = new ArrayList<>(), snr = new ArrayList<>(), rate = new ArrayList<>(), pauses = new ArrayList<>(), cen = new ArrayList<>();
            double voicedMs = 0;
            for (TurnSummary t : turns) {
                if (t.pitchSt != null) pitch.add(t.pitchSt); if (t.pitchRangeSt != null) range.add(t.pitchRangeSt);
                level.add(t.levelDb); snr.add(t.snrDb); if (t.syllablesPerS != null) rate.add(t.syllablesPerS); if (t.centroidHz != null) cen.add(t.centroidHz);
                for (int p : t.pausesMs) pauses.add((float) p);
                voicedMs += t.ms * (double) t.voicedRatio;
            }
            put(f, Feature.PITCH_ST, stat(pitch, 2f)); put(f, Feature.PITCH_RANGE_ST, stat(range, 3f)); put(f, Feature.LEVEL_DB, stat(level, 4f));
            put(f, Feature.SNR_DB, stat(snr, 6f)); put(f, Feature.RATE, stat(rate, 1f));
            Float p85 = quantile(pauses, 0.85f);
            if (p85 != null) { Float md = mad(pauses); f.put(Feature.PAUSE_P85_MS, new FeatureStat(p85, md == null ? 0f : md, pauses.size(), Math.min(1f, pauses.size() / 10f))); }
            put(f, Feature.CENTROID_HZ, stat(cen, 300f));
            SessionSummary s = new SessionSummary(atMs, turns.size(), (float) voicedMs / 60000f, f);
            turns.clear();
            List<SessionSummary> sessions = new ArrayList<>(profile.sessions); sessions.add(s);
            if (sessions.size() > keepSessions) sessions = new ArrayList<>(sessions.subList(sessions.size() - keepSessions, sessions.size()));
            profile = profile.with(profile.revision, profile.identity, sessions, profile.applied);
            log(atMs, "SESSION_FINISHED", s.turns + String.format(Locale.ROOT, " turns, %.1f voiced minutes", s.voicedMin));
            drift(s, atMs);
            promote(atMs);
            return s;
        }

        /** how much the sessions agree on a feature: the share within two spreads of their median */
        private static float agreement(Feature k, List<SessionSummary> ss) {
            List<Float> xs = new ArrayList<>(); for (SessionSummary s : ss) if (s.features.get(k) != null) xs.add(s.features.get(k).median);
            if (xs.size() < 2) return 0f;
            float m = median(xs), spread = Math.max(mad(xs), k.scale * 0.25f);
            int c = 0; for (float x : xs) if (Math.abs(x - m) <= 2 * spread) c++;
            return (float) c / xs.size();
        }

        private void promote(long atMs) {
            List<SessionSummary> ss = profile.sessions.subList(Math.max(0, profile.sessions.size() - 8), profile.sessions.size());
            double voiced = 0; for (SessionSummary s : ss) voiced += s.voicedMin;
            List<String> why = new ArrayList<>();
            if (ss.size() < minSessions) why.add(ss.size() + " of " + minSessions + " sessions");
            if (voiced < minVoicedMin) why.add(String.format(Locale.ROOT, "%.1f of %.1f voiced minutes", voiced, minVoicedMin));
            List<Feature> keys = new ArrayList<>();
            for (Feature k : Feature.values()) { int n = 0; for (SessionSummary s : ss) if (s.features.containsKey(k)) n++; if (n >= minSessions && agreement(k, ss) >= minAgreement) keys.add(k); }
            if (keys.isEmpty() && why.isEmpty()) why.add("the sessions do not agree yet");
            if (!why.isEmpty()) { log(atMs, "PROMOTION_CANDIDATE", "not yet: " + String.join(", ", why)); return; }
            Map<Feature, FeatureStat> id = new EnumMap<>(Feature.class); id.putAll(profile.identity);
            List<String> names = new ArrayList<>();
            for (Feature k : keys) {
                List<Float> xs = new ArrayList<>(); for (SessionSummary s : ss) if (s.features.get(k) != null) xs.add(s.features.get(k).median);
                id.put(k, new FeatureStat(median(xs), mad(xs), xs.size(), Math.max(0f, Math.min(1f, agreement(k, ss) * Math.min(1f, xs.size() / 6f)))));
                names.add(k.name().toLowerCase(Locale.ROOT));
            }
            history.add(profile); if (history.size() > 30) history.remove(0);
            profile = profile.with(profile.revision + 1, id, profile.sessions, profile.applied);
            log(atMs, "IDENTITY_PROMOTED", "revision " + profile.revision + ": " + String.join(", ", names));
        }

        /** a session far from identity is noted, never written over it */
        private void drift(SessionSummary s, long atMs) {
            List<String> off = new ArrayList<>();
            for (Map.Entry<Feature, FeatureStat> e : profile.identity.entrySet()) {
                FeatureStat now = s.features.get(e.getKey()), v = e.getValue();
                if (now != null && Math.abs(now.median - v.median) > 3 * Math.max(v.mad, e.getKey().scale * 0.5f)) off.add(e.getKey().name().toLowerCase(Locale.ROOT));
            }
            if (!off.isEmpty()) log(atMs, "DRIFT_DETECTED", String.join(", ", off) + " differ from what was learned (a new room, a cold, another microphone?)");
        }

        /** what learning suggests for taking turns with you; nothing applies until you approve it */
        public List<Proposal> proposals() {
            List<Proposal> out = new ArrayList<>();
            FeatureStat p = profile.identity.get(Feature.PAUSE_P85_MS);
            if (p != null && p.confidence >= 0.5f) {
                int v = Math.max(450, Math.min(1400, (int) (p.median + 250))) / 10 * 10;
                if (!Integer.valueOf(v).equals(profile.applied.get("endSilenceMs")))
                    out.add(new Proposal("endSilenceMs", v, "Your pauses inside a sentence are up to about " + (int) p.median + " ms: she waits " + v + " ms before she answers, so she does not cut you off"));
            }
            FeatureStat s = profile.identity.get(Feature.SNR_DB);
            if (s != null && s.confidence >= 0.5f) {
                int v = Math.max(6, Math.min(18, (int) (s.median * 0.5f)));
                if (!Integer.valueOf(v).equals(profile.applied.get("riseDb")))
                    out.add(new Proposal("riseDb", v, "You speak about " + (int) s.median + " dB above your room: she hears you start at " + v + " dB"));
            }
            return out;
        }

        public void approve(String key, int value, long atMs) {
            history.add(profile); if (history.size() > 30) history.remove(0);
            Map<String, Integer> a = new LinkedHashMap<>(profile.applied); a.put(key, value);
            profile = profile.with(profile.revision + 1, profile.identity, profile.sessions, a);
            log(atMs, "PARAMETER_APPLIED", key + " = " + value + " (approved)");
        }

        public boolean rollback(int toRevision, long atMs) {
            int i = -1; for (int k = history.size() - 1; k >= 0; k--) if (history.get(k).revision == toRevision) { i = k; break; }
            if (i < 0) return false;
            int from = profile.revision; Profile h = history.get(i);
            profile = h.with(from + 1, h.identity, h.sessions, h.applied);
            while (history.size() > i) history.remove(history.size() - 1);
            log(atMs, "ROLLBACK", "back to what revision " + toRevision + " knew (now revision " + profile.revision + ")");
            return true;
        }

        public void reset(long atMs) { history.clear(); turns.clear(); profile = new Profile(profile.revision + 1, new EnumMap<>(Feature.class), new ArrayList<>(), new LinkedHashMap<>()); log(atMs, "RESET", "everything learned was removed"); }
    }
}
