/* MERIDIAN_ENGINE_HOST  meridian-engine-host.js: Parallel's engines without its screen (engine.html).

   When another app asks for Repair or Build and Parallel is closed, Core has Parallel start this page (front/shell
   EngineService): the same engine files, the same storage, the same Termux jobs through Core, and no screen. It takes the
   asks from cmd.ask.parallel exactly as Parallel's own page does (bus/ports meridian-bus.js) and ends when Core lets go.

   Its Termux jobs go through Core by themselves (phone/termux-jobs MeridianJobs.script). What Parallel's screen hands its
   engines and this page has to give them:
     the owner's word on a change   a notification with Allow and Don't allow (owner.ask); without it nothing is changed
   Nothing starts by itself here: no overnight feed, no readings, no drawing. */
(function (W) {
  "use strict";
  var H = W.MeridianEngineHost || null, seq = 0, open = {};
  function drop() { open = {}; try { if (H) H.drop(); } catch (e) { } }
  var owner = {
    can: function () { try { return !!H && String(H.can()) === "1"; } catch (e) { return false; } },
    ask: function (q, cb) { drop(); var id = String(++seq); open[id] = cb; if (H) H.ask(id, q.kind === "answer" ? "answer" : "allow", String(q.title || "").slice(0, 200), String(q.text || "")); },
    drop: drop
  };
  MeridianPage.provide("owner.ask", function () { return owner; });
  /* from Java: the owner tapped or wrote; an answer to a question that is no longer open is nothing */
  W.__meridianOwner = function (id, yes, text) { var cb = open[id]; if (!cb) return; open = {}; cb({ yes: yes === true, text: String(text || "") }); };
})(window);
