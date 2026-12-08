// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/data/LearnDups.java, whole file (lines 1-82)
package com.meridian.core.data;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 2026-11-16: how many pairs of learned cards look alike but are not the same card, for Core's daily notice. The same rule as
 * duplicates() in shared/web/meridian-learn.js (word cover of 0.75 or more on title, intent and keywords; different fingerprints;
 * not a pair the owner kept apart), written again in Java so the count needs no web page. tests/learndups.js runs both on the same
 * cards and compares them. Plain Java: no Android classes, so the test runs on any JVM.
 */
public final class LearnDups {
    private LearnDups() { }

    public static final class Card {
        public String id = "", fp = "", title = "", intent = "";
        public List<String> keys = new ArrayList<String>();
        public Set<String> distinct = new HashSet<String>();
        public boolean deleted;
    }

    private static final Pattern WORD = Pattern.compile("[a-z0-9čćžšđ_.+-]{3,}");
    private static final Set<String> STOP = new HashSet<String>(java.util.Arrays.asList(
        "the", "and", "for", "with", "that", "this", "from", "what", "how", "why", "when", "where", "which", "your", "you", "are", "was",
        "can", "does", "kako", "sto", "što", "koji", "koja", "koje", "zašto", "gdje", "kada", "ili", "ali"));

    static List<String> words(String s) {
        List<String> out = new ArrayList<String>();
        Matcher m = WORD.matcher(String.valueOf(s == null ? "" : s).toLowerCase(Locale.ROOT));
        while (m.find()) { String w = m.group(); if (!STOP.contains(w)) out.add(w); }
        return out;
    }

    /** share of q's words found in the card's title, intent and keywords */
    static double cover(Card c, String q) {
        Set<String> qs = new java.util.LinkedHashSet<String>(words(q));
        if (qs.isEmpty()) return 0;
        StringBuilder b = new StringBuilder(c.title).append(' ').append(c.intent);
        for (String k : c.keys) b.append(' ').append(k);
        Set<String> cb = new HashSet<String>(words(b.toString()));
        int hit = 0; for (String w : qs) if (cb.contains(w)) hit++;
        return (double) hit / qs.size();
    }

    /** the same as textFp(): "t:" + djb2 of the words of title and intent, in base 36 */
    static String textFp(String title, String intent) {
        StringBuilder s = new StringBuilder();
        List<String> a = words(title), b = words(intent == null || intent.isEmpty() ? title : intent);
        for (int i = 0; i < a.size(); i++) { if (i > 0) s.append(' '); s.append(a.get(i)); }
        s.append('|');
        for (int i = 0; i < b.size(); i++) { if (i > 0) s.append(' '); s.append(b.get(i)); }
        long h = 5381;
        for (int i = 0; i < s.length(); i++) h = ((h << 5) + h + s.charAt(i)) & 0xFFFFFFFFL;
        return "t:" + Long.toString(h, 36);
    }

    static String fpOf(Card c) { return c.fp != null && !c.fp.isEmpty() ? c.fp : textFp(c.title, c.intent); }

    /** the number of look-alike pairs among the live cards, at most 200 (the page lists at most 200 too) */
    public static int count(List<Card> all) {
        List<Card> live = new ArrayList<Card>();
        Map<String, String> fps = new HashMap<String, String>();
        for (Card c : all) if (c != null && !c.deleted && c.id != null && !c.id.isEmpty()) { live.add(c); fps.put(c.id, fpOf(c)); }
        int n = 0;
        for (int i = 0; i < live.size(); i++) for (int j = i + 1; j < live.size(); j++) {
            Card a = live.get(i), b = live.get(j);
            if (fps.get(a.id).equals(fps.get(b.id)) || a.distinct.contains(b.id) || b.distinct.contains(a.id)) continue;
            String bi = b.intent == null || b.intent.isEmpty() ? b.title : b.intent, ai = a.intent == null || a.intent.isEmpty() ? a.title : a.intent;
            double sc = Math.max(Math.max(cover(a, b.title), cover(b, a.title)), Math.max(cover(a, bi), cover(b, ai)));
            if (sc >= 0.75) { n++; if (n >= 200) return n; }
        }
        return n;
    }
}
