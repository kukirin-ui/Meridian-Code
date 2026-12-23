/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* training data: every answer with its job and, for commands and files, how it ended (pass = exit 0 or check passed).
   Last 500 kept; Instructions › Export training data writes them as chat-format JSONL per job to Download/meridian-train. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("learn.trainAll", function () { return trainAll; });
const TRAIN_KEY = "meridian-train";

MeridianPage.provide("learn.train", function () { return { log: trainLog, closed: trainOutcome }; });   /* knowledge.outcome keeps an answer and how it ended through it (library/mind) */
function trainAll() { try { return JSON.parse(localStorage.getItem(TRAIN_KEY) || "[]"); } catch (e) { return []; } }
function trainLog(row) { try { const a = trainAll(); a.push(row); localStorage.setItem(TRAIN_KEY, JSON.stringify(a.slice(-500))); } catch (e) { } trainSync(); }
/* the outcome goes to the answer that holds the job (its command's first line or the file's path), newest of the last 20,
   still open (null, or "unknown" when the job was run with a tap); returns that row, or null when no answer holds it */
function trainOutcome(pass, err, hint, evidence) {
  try {
    const a = trainAll(), h = String(hint || "").trim();
    for (let i = a.length - 1; i >= 0 && i >= a.length - 20; i--) {
      const r = a[i];
      if (r.outcome != null && r.outcome !== "unknown") continue;
      if (h ? String(r.reply || "").indexOf(h) < 0 : r.outcome != null) continue;
      r.outcome = pass ? "pass" : "fail"; if (evidence) r.ev = String(evidence).slice(0, 200);
      MeridianEngines.ask("models", "outcome", { slot: r.role, pass: !!pass, by: "chat", why: err }, { from: "chat" });
      localStorage.setItem(TRAIN_KEY, JSON.stringify(a));
      trainSync();
      return r;
    }
  } catch (e) { }
  return null;
}
/* 3.0.00 the record is Core's: every row is an episode in Core's Mind (MeridianMind.episode), where every app and every model
   reads it (examples before a task, the training export). This list is only the copy kept while Core cannot take it
   (standalone, Survival Mode): rows without Core's id, or with a result Core has not had, are sent again on the next write.
   reward: pass 1 (with the run as evidence: VERIFIED in Core), fail 0, the teacher's judged answer 0.8, an answer unknown. */
function trainReward(r) { return r.outcome === "pass" ? 1 : r.outcome === "fail" ? 0 : r.outcome === "teacher" ? 0.8 : null; }
function trainSync() {
  const M = window.MeridianMind; if (!M || typeof M.episode !== "function" || !window.MeridianData) return 0;
  let a; try { a = trainAll(); } catch (e) { return 0; }
  let changed = 0;
  /* Core away, busy or older than 3.0.00 episodes (unknown Mind method): the row waits for it, it is not refused */
  const away = function (res) { return !res || /Survival Mode|did not answer|not installed|bad answer|unknown Mind method/.test(String(res.why || "")); };
  let gone = false;   /* Core away: stop at the first sign, every later row would only wait for the same answer (one call, not 500) */
  a.forEach(function (r) {
    if (r.bad || gone) return;
    const rw = trainReward(r);
    let res = null;
    if (!r.eid) {
      const e = { slot: r.role || "chat", prompt: String(r.prompt || ""), reply: String(r.reply || ""), model: r.model || "", teacher: r.teacher || "" };
      if (rw != null) { e.reward = rw; if (r.ev) e.evidence = r.ev; }
      res = M.episode(e);
      if (res && res.ok) { r.eid = res.id; r.sent = rw; changed++; }
    } else if (rw != null && r.sent !== rw) {
      res = M.episode({ id: r.eid, reward: rw, evidence: r.ev || "" });
      if (res && res.ok) { r.sent = rw; changed++; }
    }
    if (res && !res.ok && !away(res)) { r.bad = String(res.why || "refused").slice(0, 160); changed++; }   /* Core refused it for what it is: not sent again */
    else if (res && !res.ok) gone = true;
  });
  if (changed) try { localStorage.setItem(TRAIN_KEY, JSON.stringify(a)); } catch (e) { }
  return changed;
}
/* the training export: every app's episodes from Core (Chat's, the teacher's, Parallel's repairs and builds), one JSONL per
   adapter slot in Download/meridian-train; failed work is left out. Without Core, Chat's own copy. Written in parts, so any
   number of episodes fits through Termux. */
async function trainExport() {
  trainSync();
  const by = {}, M = window.MeridianMind;
  const line = function (slot, prompt, reply, extra) { (by[slot] = by[slot] || []).push(JSON.stringify(Object.assign({ messages: [{ role: "user", content: prompt }, { role: "assistant", content: reply }], role: slot }, extra))); };
  let core = false;
  if (M && typeof M.episodes === "function" && window.MeridianData) {
    let since = 0, pages = 0, res = null;
    do {
      res = M.episodes({ since: since, limit: 500 });
      if (!res || !res.ok) break;
      core = true;
      (res.rows || []).forEach(function (e) {
        if (e.reward === 0) return;
        line(e.slot, e.prompt, e.reply, { outcome: e.reward >= 0.999 ? "pass" : e.reward >= 0.5 ? "teacher" : "unknown", trust: e.trust, model: e.model || "", teacher: e.teacher || undefined, app: e.app, evidence: e.evidence || undefined, t: e.at });
      });
      since = res.next;
    } while (res.more && ++pages < 2000);
  }
  if (!core) trainAll().forEach(function (r) {
    if (r.outcome === "fail" || r.outcome == null) return;   /* only what worked teaches (commands and files: passed; answers: unknown) */
    line(r.role, r.prompt, r.reply, { outcome: r.outcome || "unknown", model: r.model || "", teacher: r.teacher || undefined, t: r.t });
  });
  const roles = Object.keys(by); if (!roles.length) { toast("No training data yet"); return; }
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, ""), CH = 120000, done = [];
  const dir = 'D="$HOME/storage/downloads/meridian-train"; [ -d "$HOME/storage/downloads" ] || D="$HOME/meridian-train"; mkdir -p "$D"; ';
  toast("Exporting " + roles.length + " slot" + (roles.length === 1 ? "" : "s") + (core ? " from Core" : " (Core not reachable: Chat's own copy)") + "…");
  for (const r of roles) {
    const b64 = btoa(unescape(encodeURIComponent(by[r].join("\n") + "\n")));   /* parts of a multiple of 4 characters decode on their own */
    for (let at = 0; at < b64.length; at += CH) {
      const w = await MeridianEngines.script(dir + "printf %s '" + b64.slice(at, at + CH) + "' | base64 -d " + (at ? ">>" : ">") + ' "$D/train_' + r + '_' + d + '.jsonl" && echo PART_OK', 30, { from: "knowledge" });
      if (!/PART_OK/.test(String(w.out || ""))) { toast("Export failed at " + r + ": " + String(w.out || "").slice(0, 120)); return; }
    }
    done.push(r + " " + by[r].length);
  }
  toast("Training data saved" + (core ? " from Core" : "") + ": " + done.join(", ") + " → Download/meridian-train");
}
