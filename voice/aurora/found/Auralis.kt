// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/Auralis.kt, whole file (lines 1-107)
package com.meridian.core.auralis

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import com.meridian.core.data.FamilyDataProvider
import org.json.JSONArray
import org.json.JSONObject

/*
 * Auralis's one door: Core's page (HubNative.auralis) and the four apps (the provider's "auralis.*" methods) ask here.
 * Answers are JSON. Android lets the microphone start only while Core is in front, so "start" from an app is refused with
 * a reason (open Core and start it there); everything else works from anywhere.
 *
 * ops: state · preview {text, blend, speed} · learn {word} · learnstop · learnplay {id} · keep {word, ipa} · soundsof {how} · wake {on, high} · say {text} · hush · bargein {on} · voicechanged · start · stop · models · download {id} · unmodel {id} · learning {on} · ptt {down} · profile · proposals · approve {key,value} · rollback {revision}
 *      · reset · ledger {last}
 */
object Auralis {
    private const val NS = "auralis"

    fun put(c: Context, k: String, v: String) { val x = Bundle(); x.putString("k", k); x.putString("v", v); FamilyDataProvider.handle(c, "put", NS, x) }

    private fun ok() = JSONObject().put("ok", true)
    private fun no(why: String) = JSONObject().put("ok", false).put("why", why)

    /** the learner to read: the running service's, or one loaded from the files when the microphone is off */
    private fun learner(c: Context): Learner = AuralisService.self?.learner ?: Learner().also { AuralisStore.load(c, it) }
    private fun saved(c: Context, L: Learner) { AuralisStore.save(c, L); AuralisService.self?.applyLearned(); AuralisService.self?.publish(true) }

    fun state(c: Context): JSONObject {
        val s = AuralisService.self
        if (s != null) return s.stateJson().put("models", AuralisModels.state(c)).put("voice", AuralisVoice.state(c)).put("permission", true)
            .put("why", EarsKeep.why(true, true, true, s.wake?.status == "ready", s.ears?.status == "ready") ?: JSONObject.NULL)
        val L = learner(c)
        return JSONObject().put("on", false).put("learning", c.getSharedPreferences("auralis", Context.MODE_PRIVATE).getBoolean("learning", true))
            .put("revision", L.profile.revision).put("models", AuralisModels.state(c)).put("voice", AuralisVoice.state(c))
            .put("wake", JSONObject().put("status", "off").put("on", AuralisWake.on(c)).put("high", AuralisWake.high(c))).put("permission", c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
            .put("wanted", AuralisKeep.wanted(c))
            .put("why", EarsKeep.why(AuralisKeep.wanted(c), false, AuralisKeep.permission(c), false, false) ?: JSONObject.NULL)
    }

    fun handle(c: Context, op: String, json: String?, app: String?): JSONObject {
        val a = runCatching { JSONObject(json ?: "{}") }.getOrDefault(JSONObject())
        val now = System.currentTimeMillis()
        val L = learner(c)
        return synchronized(L) { when (op) {
            "state" -> state(c).put("ok", true)
            "start" -> {
                if (c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) no("permission").put("need", "microphone")
                else if (app != "core") no("Android starts the microphone only from the app in front: open Core and start listening there")
                else runCatching { c.startForegroundService(Intent(c, AuralisService::class.java)); ok() }.getOrElse { no("Android refused: ${it.javaClass.simpleName}") }
            }
            "stop" -> { AuralisService.self?.stopAll() ?: AuralisKeep.setWanted(c, false); ok() }
            /* 3.0.15: the ears back on when you wanted them (Core in front: at once; an app asks through the provider) */
            "resume" -> if (app != "core") no("only in Core (apps send Core's PendingIntent)") else ok().put("act", AuralisKeep.resume(c, true, "page").name)
            "models" -> ok().put("models", AuralisModels.state(c))
            "say" -> { val t = a.optString("text").trim().take(4000); if (t.isEmpty()) no("nothing to say") else AuralisVoice.say(c, t)?.let { no(it) } ?: ok() }
            "hush" -> { AuralisVoice.hush(); ok() }
            /* the Voice studio (one engine: Core's) */
            "preview" -> { val b = a.optJSONObject("blend"); val m = HashMap<String, Float>(); b?.keys()?.forEach { k -> m[k] = b.optDouble(k).toFloat() }
                AuralisVoice.preview(c, a.optString("text").take(600), if (m.isEmpty()) null else m, a.optDouble("speed", 1.0).toFloat().coerceIn(0.5f, 2f))?.let { no(it) } ?: ok() }
            "learn" -> { if (AuralisService.self == null && app == "core") runCatching { c.startForegroundService(Intent(c, AuralisService::class.java)) }
                AuralisVoice.learnArm(c, a.optString("word"))?.let { no(it) } ?: ok() }
            "learnstop" -> { AuralisVoice.learnStop(); ok() }   /* 3.0.10: Stop while she waits for the word */
            "learnplay" -> if (AuralisVoice.playHeard(a.optString("id"))) ok() else no("that sound is gone: learn the word again")
            "keep" -> AuralisVoice.keep(c, a.optString("word"), a.optString("ipa"))?.let { no(it) } ?: ok()
            "soundsof" -> AuralisVoice.soundsOf(c, a.optString("how"))?.let { ok().put("ipa", it) } ?: no("no sounds found for that")
            "wake" -> { AuralisWake.set(c, if (a.has("on")) a.optBoolean("on") else null, if (a.has("high")) a.optBoolean("high") else null); ok() }
            "bargein" -> { AuralisVoice.setInterrupts(c, a.optBoolean("on", true)); ok() }
            "voicechanged" -> { AuralisVoice.changed(); ok() }
            "download" -> { if (app != "core") no("only in Core") else AuralisModels.download(c, a.optString("id", "ears"))?.let { no(it) } ?: ok() }
            "unmodel" -> { if (app != "core") no("only in Core") else if (AuralisModels.delete(c, a.optString("id", "ears"))) ok() else no("not now (it is downloading)") }
            "learning" -> { val on = a.optBoolean("on", true); AuralisService.self?.turnLearning(on) ?: c.getSharedPreferences("auralis", Context.MODE_PRIVATE).edit().putBoolean("learning", on).apply(); ok() }
            "ptt" -> { val s = AuralisService.self ?: return no("not listening"); if (a.optBoolean("down")) s.ptt = true else s.releasePtt(); ok() }
            "profile" -> ok().put("profile", AuralisStore.profileJson(L.profile)).put("revisions", JSONArray().apply { L.history.forEach { put(it.revision) } })
            "proposals" -> ok().put("proposals", JSONArray().apply { L.proposals().forEach { p -> put(JSONObject().put("key", p.key).put("value", p.value).put("current", L.profile.applied[p.key] ?: JSONObject.NULL).put("why", p.why)) } })
            "approve" -> {
                val key = a.optString("key"); val p = L.proposals().firstOrNull { it.key == key } ?: return no("no such proposal")
                if (a.has("value") && a.optInt("value") != p.value) return no("the proposal changed: look again")
                L.approve(key, p.value, now); saved(c, L); ok()
            }
            "rollback" -> { if (!L.rollback(a.optInt("revision", -1), now)) no("no such revision") else { saved(c, L); ok() } }
            "reset" -> { L.reset(now); saved(c, L); ok() }
            "ledger" -> ok().put("ledger", AuralisStore.ledgerJson(L.ledger, a.optInt("last", 100).coerceIn(1, 500)))
            else -> no("unknown Auralis method")
        } }
    }

    /** the provider's way in (apps): method "auralis.<op>", argument v */
    @JvmStatic fun provider(c: Context, method: String, x: Bundle?, app: String?): Bundle {
        val op = method.removePrefix("auralis.")
        /* changing what was learned is yours to do in Core; apps may read, start push-to-talk, stop, and read the state */
        val out = Bundle()
        /* 3.0.15: a family app in front asks for Core's PendingIntent and sends it itself while it is visible (Android's
           exemption for a while-in-use foreground service); only when you wanted listening and it is off */
        if (op == "resume") {
            val act = EarsKeep.decide(AuralisKeep.wanted(c), AuralisService.running(), AuralisKeep.permission(c), true)
            if (act == EarsKeep.Act.START) out.putParcelable("pi", AuralisKeep.pending(c))
            out.putString("v", ok().put("act", act.name).toString()); return out
        }
        if (app != "core" && op in setOf("approve", "rollback", "reset", "learning", "download", "unmodel", "bargein", "wake")) { out.putString("v", no("only in Core").toString()); return out }
        out.putString("v", handle(c, op, x?.getString("v"), app).toString()); return out
    }
}
