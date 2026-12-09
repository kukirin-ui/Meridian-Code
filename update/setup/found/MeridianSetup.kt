// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/setup/MeridianSetup.kt, whole file (lines 1-261)
package com.meridian.core.setup

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import com.meridian.core.auralis.AuralisModels
import com.meridian.core.data.FamilyDataProvider
import com.meridian.core.lang.LangPack
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetAddress
import java.net.ServerSocket
import java.security.SecureRandom

/*
 * Meridian's setup (3.0.00): everything the suite needs, by itself, on Core's first start, with one line for each part
 * saying why it is needed. Nothing to install by hand, nothing to type (except the one line that lets Core run Termux
 * commands, which only Termux itself can allow).
 *   1 Aurora (voice, ears, wake word)         in Core      she speaks, hears and wakes on the phone, offline
 *   2 the Croatian translator                  in Core      the English-only models understand and answer in Croatian
 *   3 Termux                                   an app       it runs the models and Parallel's sandbox
 *   4 Termux's part: packages, search tools, the 0.6B embedding model, the search index   (tools/termux/meridian-setup.sh)
 * Presets (Qwen3.5-4B with Meridian's 14 adapters, and later others) are asked about once; Settings › Presets keeps a
 * Download until one is on the phone. Installed or not is read from the phone's files (self-heal), never remembered.
 * Downloads start on Wi-Fi by themselves; on mobile data they wait for one tap. Core's internet switch is respected.
 * State for the pages: Core data setup/state.
 */
object MeridianSetup {
    private const val NS = "setup"
    @Volatile private var running = false
    private val state = JSONObject()

    private fun prefs(c: Context) = c.getSharedPreferences("setup", Context.MODE_PRIVATE)
    private fun put(c: Context, k: String, v: String) { val x = android.os.Bundle(); x.putString("k", k); x.putString("v", v); FamilyDataProvider.handle(c, "put", NS, x) }
    private fun publish(c: Context) = synchronized(state) { put(c, "state", state.put("at", System.currentTimeMillis()).toString()) }

    private val STEPS = listOf(
        Triple("aurora", "Aurora: voice, ears and wake word", "She speaks, hears you and wakes on her name, on the phone, with the internet off."),
        Triple("translator", "The Croatian translator (optional)", "The models think in English. Add this only if you want to write to them in Croatian."),
        Triple("termux", "Termux", "It runs the models and Parallel's sandbox (where code is built and tested)."),
        Triple("termuxsetup", "Termux's part", "The model server, Python, Node.js and the compiler; the 0.6B embedding model and search by meaning."))

    private fun step(id: String): JSONObject {
        val a = state.optJSONArray("steps") ?: JSONArray().also { state.put("steps", it) }
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("id") == id) return a.getJSONObject(i)
        val t = STEPS.first { it.first == id }
        return JSONObject().put("id", id).put("title", t.second).put("why", t.third).put("state", "waiting").also { a.put(it) }
    }
    private fun set(c: Context, id: String, st: String, detail: String? = null, progress: Double? = null) {
        synchronized(state) { step(id).put("state", st).put("detail", detail ?: JSONObject.NULL).put("progress", progress ?: JSONObject.NULL) }; publish(c)
    }

    fun manifest(c: Context): JSONObject = runCatching { JSONObject(c.assets.open("termux/models.json").bufferedReader().readText()) }.getOrDefault(JSONObject())

    private fun metered(c: Context) = runCatching { (c.getSystemService(ConnectivityManager::class.java)).isActiveNetworkMetered }.getOrDefault(true)
    private fun netOk(c: Context) = com.meridian.core.mind.Mind.netAllowed(c, "https://github.com/")

    /** go on with what is left (Core's start, the page's Continue); mobile: the person tapped "Download now" */
    fun tick(c0: Context, mobile: Boolean = false) {
        val c = c0.applicationContext
        if (mobile) prefs(c).edit().putBoolean("mobileOk", true).apply()
        if (running) return
        running = true
        Thread({ try { run(c) } catch (t: Throwable) { synchronized(state) { state.put("error", t.message ?: t.javaClass.simpleName) }; publish(c) } finally { running = false } }, "meridian-setup").start()
    }

    private fun run(c: Context) {
        STEPS.forEach { step(it.first) }
        synchronized(state) { state.put("presets", presetsJson(c)) }
        publish(c)
        /* downloads in Core: Wi-Fi by themselves, mobile data after one tap, never with Core's internet off */
        val canDownload = { if (!netOk(c)) "Core's internet is off (Settings › Internet)" else if (metered(c) && !prefs(c).getBoolean("mobileOk", false)) "mobile" else null }
        /* 1 Aurora */
        val packs = listOf(AuralisModels.VOICE, AuralisModels.EARS, AuralisModels.WAKE)
        if (packs.all { AuralisModels.ready(c, it) }) set(c, "aurora", "done")
        else canDownload()?.let { set(c, "aurora", "needs", it) } ?: run {
            for (p in packs) {
                if (AuralisModels.ready(c, p)) continue
                set(c, "aurora", "running", p.title)
                AuralisModels.download(c, p.id)
                while (true) { Thread.sleep(700); val s = AuralisModels.state(c).optJSONObject(p.id)
                    set(c, "aurora", "running", p.title, s?.optDouble("progress", 0.0))
                    if (s?.optBoolean("busy") != true) break }
                if (!AuralisModels.ready(c, p)) { set(c, "aurora", "failed", AuralisModels.state(c).optString("last")); return }
            }
            set(c, "aurora", "done")
        }
        /* 2 the translator: optional (Meridian speaks English); only when the owner adds it in Settings */
        if (LangPack.ready(c)) set(c, "translator", "done")
        else if (!prefs(c).getBoolean("wantTranslator", false)) set(c, "translator", "optional")
        else canDownload()?.let { set(c, "translator", "needs", it) } ?: run {
            set(c, "translator", "running", null, 0.0)
            try { LangPack.download(c) { d, t -> if (d % (1 shl 20) < 65536) set(c, "translator", "running", null, d.toDouble() / t) }; set(c, "translator", "done") }
            catch (e: Exception) { set(c, "translator", "failed", e.message) }   /* optional: the rest goes on */
        }
        /* 3 Termux */
        val pm = c.packageManager
        val has = { p: String -> runCatching { pm.getPackageInfo(p, 0); true }.getOrDefault(false) }
        if (!has("com.termux")) { set(c, "termux", "needs", "termux"); return }
        if (!has("com.termux.api")) { set(c, "termux", "needs", "termuxapi"); return }
        /* allowed to run Termux commands? a tiny job tells (the one line in Termux only Termux can allow) */
        set(c, "termux", "running", "checking that Core may run Termux commands")
        if (!probe(c)) { set(c, "termux", "needs", "connect"); return }
        set(c, "termux", "done")
        /* 4 Termux's part (also tells us which presets are on the phone) */
        if (prefs(c).getInt("termuxSetupVersion", 0) == VERSION) {
            /* set up already: read again what is on the phone (self-heal: a deleted model shows as not installed) */
            set(c, "termuxsetup", "done"); look(c)
            synchronized(state) { state.put("presets", presetsJson(c)) }; publish(c); return
        }
        /* what is already in Termux (set up before, by hand or by an older Core): nothing is downloaded for what is there */
        set(c, "termuxsetup", "running", "looking at what Termux already has")
        val have = haveTermuxPart(c)
        if (have == "all") { prefs(c).edit().putInt("termuxSetupVersion", VERSION).apply(); set(c, "termuxsetup", "done"); look(c)
            synchronized(state) { state.put("presets", presetsJson(c)) }; publish(c); return }
        /* the big file (the 0.6B) is there: what is left is small, so mobile data is no reason to wait */
        if (have != "model") canDownload()?.let { set(c, "termuxsetup", "needs", it); return }
        else if (!netOk(c)) { set(c, "termuxsetup", "needs", "Core's internet is off (Settings › Internet)"); return }
        termuxSetup(c, null)
    }

    /** "all": the tools, search and the 0.6B (right size and checksum) are in Termux; "model": only the 0.6B is; "": not */
    private fun haveTermuxPart(c: Context): String {
        val emb = manifest(c).optJSONArray("embedding")?.optJSONObject(0) ?: return ""
        val id = "setup-have-" + System.currentTimeMillis()
        val script = "M=\"\$HOME/.meridian\"; f=\"\$HOME/models/${emb.optString("name")}\"\n" +
            "t=1; for x in llama-server python3 node clang curl; do command -v \$x >/dev/null 2>&1 || t=0; done\n" +
            "[ -x \"\$M/bin/meridian-embedding\" ] || t=0\n" +
            "e=0; [ -f \"\$f\" ] && [ \"\$(wc -c < \"\$f\")\" = ${emb.optLong("size")} ] && [ \"\$(sha256sum \"\$f\" | cut -c1-64)\" = ${emb.optString("sha")} ] && e=1\n" +
            "echo \"HAVE tools=\$t model=\$e\""
        c.startForegroundService(Intent("com.meridian.core.WORK").setClassName(c.packageName, "com.meridian.core.work.WorkService")
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id).putExtra("script", script).putExtra("stream", true))
        val t0 = System.currentTimeMillis()
        while (System.currentTimeMillis() - t0 < 90_000) {
            Thread.sleep(1000)
            val d = FamilyDataProvider.portData(c, "tlm.work.core", id)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: continue
            if (d.optString("state") == "running") continue
            val line = d.optString("text").lines().lastOrNull { it.startsWith("HAVE ") } ?: return ""
            return if (line.contains("tools=1") && line.contains("model=1")) "all" else if (line.contains("model=1")) "model" else ""
        }
        return ""
    }

    /** Settings › Meridian setup › Add the Croatian translator (optional) */
    fun wantTranslator(c: Context) { prefs(c).edit().putBoolean("wantTranslator", true).apply(); tick(c, false) }

    /** bump when tools/termux/meridian-setup.sh or what it installs changes: Termux's part runs again after the update */
    private const val VERSION = 1

    /** which models are on the phone, read from Termux's ~/models */
    private fun look(c: Context) {
        val id = "setup-look-" + System.currentTimeMillis()
        c.startForegroundService(Intent("com.meridian.core.WORK").setClassName(c.packageName, "com.meridian.core.work.WorkService")
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id).putExtra("stream", true)
            .putExtra("script", "for f in \"\$HOME\"/models/*.gguf; do [ -f \"\$f\" ] && echo \"HAVE \$(basename \"\$f\")\"; done; echo LOOK_DONE"))
        val t0 = System.currentTimeMillis()
        while (System.currentTimeMillis() - t0 < 45_000) {
            Thread.sleep(1000)
            val d = FamilyDataProvider.portData(c, "tlm.work.core", id)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: continue
            if (d.optString("state") == "running") continue
            val text = d.optString("text"); if (!text.contains("LOOK_DONE")) return
            prefs(c).edit().putString("have", text.lines().filter { it.startsWith("HAVE ") }.joinToString("|", "|", "|") { it.removePrefix("HAVE ").trim() }).apply(); return
        }
    }

    /** a job that only answers when Termux allows Core's commands (allow-external-apps) */
    private fun probe(c: Context): Boolean {
        val id = "setup-probe-" + System.currentTimeMillis()
        c.startForegroundService(Intent("com.meridian.core.WORK").setClassName(c.packageName, "com.meridian.core.work.WorkService")
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id).putExtra("script", "echo MERIDIAN_OK").putExtra("stream", true))
        val t0 = System.currentTimeMillis()
        while (System.currentTimeMillis() - t0 < 45_000) {
            Thread.sleep(1000)
            val d = FamilyDataProvider.portData(c, "tlm.work.core", id)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: continue
            if (d.optString("state") == "running") continue
            return d.optString("text").contains("MERIDIAN_OK")
        }
        return false
    }

    /** the presets: on the phone or not (read from Termux's files by the last setup run), and whether we asked */
    private fun presetsJson(c: Context): JSONArray {
        val out = JSONArray(); val m = manifest(c); val have = prefs(c).getString("have", "") ?: ""
        m.optJSONArray("presets")?.let { a -> for (i in 0 until a.length()) { val p = a.getJSONObject(i)
            val whole = p.optJSONObject("whole")?.optString("name") ?: ""
            val adapters = p.optJSONArray("adapters"); val base = whole.substringBefore("-Q")
            var all = whole.isNotEmpty() && have.contains("|$whole|")
            if (adapters != null) for (j in 0 until adapters.length()) if (!have.contains("|$base.${adapters.getString(j)}.lora.gguf|")) all = false
            val pinned = p.optJSONObject("whole")?.optString("sha").orEmpty().isNotEmpty()
            out.put(JSONObject().put("id", p.optString("id")).put("title", p.optString("title")).put("about", p.optString("about"))
                .put("installed", all).put("asked", prefs(c).getBoolean("asked:" + p.optString("id"), false)).put("available", pinned)
                .put("gb", Math.round((p.optJSONObject("whole")?.optLong("size", 0L) ?: 0L) / 1e8) / 10.0)
                .put("busy", prefs(c).getString("busyPreset", "") == p.optString("id"))) } }
        return out
    }

    /** the one question, answered: yes downloads now; no is never asked again (Settings › Presets keeps the Download) */
    fun answer(c: Context, preset: String, yes: Boolean) {
        prefs(c).edit().putBoolean("asked:$preset", true).apply()
        if (yes) { prefs(c).edit().putString("busyPreset", preset).apply(); Thread({ termuxSetup(c, preset) }, "meridian-setup").start() }
        else { synchronized(state) { state.put("presets", presetsJson(c)) }; publish(c) }
    }

    /** Termux's part: hands Termux Core's bundle over a one-off loopback channel, then runs the setup script as a job */
    private fun termuxSetup(c: Context, preset: String?) {
        val m = manifest(c)
        val emb = m.optJSONArray("embedding")
        if (emb == null || (0 until emb.length()).any { emb.getJSONObject(it).optString("sha").isEmpty() }) { set(c, "termuxsetup", "needs", "waiting for the models' release (the 0.6B embedding model is not published yet)"); return }
        val release = m.optString("release")
        val man = JSONObject().put("embedding", JSONArray().apply { for (i in 0 until emb.length()) emb.getJSONObject(i).let { f -> put(JSONObject().put("name", f.optString("name")).put("url", f.optString("url", release + f.optString("name"))).put("sha", f.optString("sha")).put("size", f.optLong("size"))) } })
        if (preset != null) m.optJSONArray("presets")?.let { a -> for (i in 0 until a.length()) { val p = a.getJSONObject(i); if (p.optString("id") != preset) continue
            man.put("whole", p.optJSONObject("whole"))
            man.put("big", JSONArray().apply { p.optJSONArray("files")?.let { fs -> for (j in 0 until fs.length()) fs.getJSONObject(j).let { f -> put(JSONObject(f.toString()).put("url", f.optString("url", release + f.optString("name")))) } } }) } }
        val bundle = c.assets.open("termux/meridian-termux.tgz").readBytes()
        val script = c.assets.open("termux/meridian-setup.sh").bufferedReader().readText()
        val ss = ServerSocket(0, 2, InetAddress.getByName("127.0.0.1")); ss.soTimeout = 15 * 60 * 1000
        val tok = ByteArray(16).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
        /* the bundle goes to the job's own connection only (the token), once */
        Thread({ try { repeat(3) { val so = ss.accept(); so.use { s -> val line = s.getInputStream().bufferedReader().readLine(); if (line == tok) { s.getOutputStream().write(bundle); s.getOutputStream().flush(); return@Thread } } } } catch (e: Throwable) { } finally { runCatching { ss.close() } } }, "meridian-setup-bundle").start()
        val full = "M=\"\$HOME/.meridian\"; mkdir -p \"\$M\"; B=\"\$M/bundle.tgz\"\n" +
            "exec 3<>/dev/tcp/127.0.0.1/${ss.localPort} && printf '%s\\n' $tok >&3 && cat <&3 > \"\$B\"; exec 3<&-\n" +
            "[ -s \"\$B\" ] || { echo 'FAILED Core could not hand Termux its files'; exit 1; }\n" +
            "cat > \"\$M/manifest.json\" <<'MERIDIAN_MANIFEST'\n$man\nMERIDIAN_MANIFEST\n" +
            "set -- \"\$B\" \"\$M/manifest.json\" ${if (preset != null) "big" else ""}\n" + script +
            "\n# what is on the phone (Core reads presets as installed from this)\nfor f in \"\$HOME\"/models/*.gguf; do [ -f \"\$f\" ] && echo \"HAVE \$(basename \"\$f\")\"; done\n"
        val id = "setup-" + System.currentTimeMillis()
        val target = if (preset != null) "preset" else "termuxsetup"
        if (preset == null) set(c, "termuxsetup", "running", "starting in Termux")
        c.startForegroundService(Intent("com.meridian.core.WORK").setClassName(c.packageName, "com.meridian.core.work.WorkService")
            .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", id).putExtra("script", full).putExtra("stream", true))
        /* follow it: the script's STEP / PROGRESS lines become the page's progress */
        val t0 = System.currentTimeMillis()
        while (System.currentTimeMillis() - t0 < 6 * 3600_000L) {
            Thread.sleep(1500)
            val d = FamilyDataProvider.portData(c, "tlm.work.core", id)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: continue
            val text = d.optString("text"); val lines = text.lines()
            val stepLine = lines.lastOrNull { it.startsWith("STEP ") }?.removePrefix("STEP ")
            val prog = lines.lastOrNull { it.startsWith("PROGRESS ") }?.split(" ")?.let { p -> runCatching { p[1].toDouble() / p[2].toDouble() }.getOrNull() }
            if (preset == null) set(c, "termuxsetup", "running", stepLine, prog)
            else { synchronized(state) { state.put("presetRun", JSONObject().put("id", preset).put("detail", stepLine ?: "").put("progress", prog ?: JSONObject.NULL)) }; publish(c) }
            val st = d.optString("state")
            if (st == "running") continue
            val have = lines.filter { it.startsWith("HAVE ") }.joinToString("|", "|", "|") { it.removePrefix("HAVE ").trim() }
            prefs(c).edit().putString("have", have).remove("busyPreset").apply()
            val ok = text.contains("SETUP_DONE")
            if (preset == null) {
                if (ok) { prefs(c).edit().putInt("termuxSetupVersion", VERSION).apply(); set(c, "termuxsetup", "done") }
                else set(c, "termuxsetup", "failed", lines.lastOrNull { it.startsWith("FAILED ") }?.removePrefix("FAILED ") ?: d.optString("err").ifEmpty { "Termux stopped; Continue tries again where it stopped" })
            }
            synchronized(state) { state.put("presets", presetsJson(c)); state.remove("presetRun"); if (preset != null && !ok) state.put("presetError", lines.lastOrNull { it.startsWith("FAILED ") }?.removePrefix("FAILED ") ?: "stopped") }
            publish(c); return
        }
    }

    /** Maintenance's repair "termuxagain": Termux's part runs again (reinstalls what is missing; the script skips models already checked) */
    fun redoTermux(c: Context) { prefs(c).edit().remove("termuxSetupVersion").apply(); tick(c, false) }

    /** what the page shows (Core data setup/state is the same) */
    fun stateJson(c: Context): JSONObject = synchronized(state) { STEPS.forEach { step(it.first) }; state.put("presets", presetsJson(c)); JSONObject(state.toString()) }
}
