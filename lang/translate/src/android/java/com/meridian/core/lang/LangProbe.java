package com.meridian.core.lang;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;
import meridian.lang.translate.LangPack;

/**
 * The translator for the Board (lang/translate: Croatian and English on the phone, in Core's own process): whether
 * its language pack is on the phone, checked on the files themselves. Not downloaded is OFF, not a problem:
 * the pack comes when the owner switches the Translator on. It reads only.
 */
public final class LangProbe implements Probe {
    private final Context c;
    public LangProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "lang/translate"; }
    @Override public long maxAgeMs() { return 60_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        if (Lang.pack(c).ready()) out.add(Fact.ok("pack", "The translator's language pack (Croatian and English) is on the phone."));
        else if (Lang.downloading()) out.add(Fact.draft("pack", Fact.State.WORKING, "Core downloads the translator's language pack: " + Math.round(Lang.progress() * 100) + " %."));
        else if (Lang.on(c)) out.add(Fact.missing("pack", "The Translator is on, but its language pack is not on the phone yet; Core asks for it again when it starts.").evidence(Lang.failed()));
        else out.add(Fact.draft("pack", Fact.State.OFF, "The translator's language pack is not downloaded (about " + Math.round(LangPack.totalBytes() / 1e6) + " MB); it comes when you switch the Translator on.")
            .want(String.valueOf(LangPack.totalBytes())));
        return out;
    }
}
