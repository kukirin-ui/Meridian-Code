// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisStore.kt, whole file (lines 1-52)
package com.meridian.core.auralis

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/*
 * Auralis: what was learned, kept in Core's own files (auralis/state.json): the profile, its earlier revisions (so you can
 * go back) and the ledger. Derived measurements only: no sound is ever stored.
 */
object AuralisStore {
    private fun file(c: Context) = File(File(c.filesDir, "auralis").apply { mkdirs() }, "state.json")

    private fun stat(s: FeatureStat) = JSONObject().put("median", s.median.toDouble()).put("mad", s.mad.toDouble()).put("n", s.n).put("conf", s.confidence.toDouble())
    private fun statOf(o: JSONObject) = FeatureStat(o.optDouble("median").toFloat(), o.optDouble("mad").toFloat(), o.optInt("n"), o.optDouble("conf").toFloat())
    private fun feats(m: Map<Feature, FeatureStat>) = JSONObject().apply { m.forEach { (k, v) -> put(k.name, stat(v)) } }
    private fun featsOf(o: JSONObject?): Map<Feature, FeatureStat> {
        val out = HashMap<Feature, FeatureStat>(); if (o == null) return out
        o.keys().forEach { k -> runCatching { out[Feature.valueOf(k)] = statOf(o.getJSONObject(k)) } }
        return out
    }

    fun profileJson(p: Profile): JSONObject = JSONObject().put("revision", p.revision).put("identity", feats(p.identity))
        .put("applied", JSONObject(p.applied as Map<*, *>))
        .put("sessions", JSONArray().apply { p.sessions.forEach { s -> put(JSONObject().put("at", s.atMs).put("turns", s.turns).put("voicedMin", s.voicedMin.toDouble()).put("features", feats(s.features))) } })

    private fun profileOf(o: JSONObject): Profile {
        val sessions = ArrayList<SessionSummary>()
        o.optJSONArray("sessions")?.let { a -> for (i in 0 until a.length()) a.getJSONObject(i).let { s -> sessions.add(SessionSummary(s.optLong("at"), s.optInt("turns"), s.optDouble("voicedMin").toFloat(), featsOf(s.optJSONObject("features")))) } }
        val applied = HashMap<String, Int>(); o.optJSONObject("applied")?.let { a -> a.keys().forEach { applied[it] = a.optInt(it) } }
        return Profile(o.optInt("revision"), featsOf(o.optJSONObject("identity")), sessions, applied)
    }

    fun ledgerJson(l: List<LedgerEvent>, last: Int = 500) = JSONArray().apply { l.takeLast(last).forEach { put(JSONObject().put("at", it.atMs).put("type", it.type).put("detail", it.detail).put("revision", it.revision)) } }

    fun save(c: Context, L: Learner) {
        val o = JSONObject().put("profile", profileJson(L.profile)).put("history", JSONArray().apply { L.history.forEach { put(profileJson(it)) } }).put("ledger", ledgerJson(L.ledger))
        val f = file(c); val tmp = File(f.path + ".part"); tmp.writeText(o.toString()); tmp.renameTo(f)
    }

    fun load(c: Context, L: Learner) {
        val f = file(c); if (!f.exists()) return
        runCatching {
            val o = JSONObject(f.readText())
            val hist = ArrayList<Profile>(); o.optJSONArray("history")?.let { a -> for (i in 0 until a.length()) hist.add(profileOf(a.getJSONObject(i))) }
            val led = ArrayList<LedgerEvent>(); o.optJSONArray("ledger")?.let { a -> for (i in 0 until a.length()) a.getJSONObject(i).let { e -> led.add(LedgerEvent(e.optLong("at"), e.optString("type"), e.optString("detail"), e.optInt("revision"))) } }
            L.restore(profileOf(o.getJSONObject("profile")), hist, led)
        }
    }
}
