package com.meridian.core.episodes;

import android.content.Context;

import com.meridian.core.mind.AndroidDb;
import meridian.library.mind.Split;
import com.meridian.core.mind.MindApi;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import meridian.kernel.trust.Trust;
import meridian.library.episodes.EpisodeStore;

/**
 * mind.episode and mind.episodes in Core (EpisodeStore on the Mind's database). A settled result moves the learner's arm
 * (an outcome "episode:SLOT" in the model's context) and, when VERIFIED, records where it was earned and a ledger record.
 */
public final class EpisodesApi {
    private EpisodesApi() { }
    private static EpisodeStore store;

    public static synchronized EpisodeStore store(final Context app) {
        if (store == null) store = new EpisodeStore(AndroidDb.get(app, Split.LEARNING), System::currentTimeMillis, () -> UUID.randomUUID().toString(),
            (id, slot, model, reward, evidence, t, caller) -> {
                if (reward >= 0) {
                    Map<String, Object> o = new LinkedHashMap<>();
                    o.put("learner", caller); o.put("action", "episode:" + slot); o.put("ctx", model.length() > 64 ? model.substring(0, 64) : model);
                    o.put("reward", reward); o.put("evidence", (evidence.isEmpty() ? "episode:" + id : evidence));
                    MindApi.mind(app).outcome(o, caller);
                }
                if (t == Trust.VERIFIED) {
                    store.env(id, MindApi.env(app));
                    String r = slot + " " + evidence;
                    MindApi.recorder().record("episode.verified", caller, "episode:" + id, t.name(), r.length() > 300 ? r.substring(0, 300) : r);
                }
            });
        return store;
    }

    public static void install(final Context app) {
        MindApi.add("mind.episode", Split.LEARNING, (c, in, who) -> { Map<String, Object> r = store(app).episode(in, who); MindApi.changed(); return r; });
        MindApi.add("mind.episodes", (c, in, who) -> store(app).episodes(in));
    }
}
