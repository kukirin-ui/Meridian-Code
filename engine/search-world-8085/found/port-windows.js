// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 501-507 (embedScript)
  function embedScript(U) {
    return "R=$(curl -s -m 60 -H 'Content-Type: application/json' -d '{\"input\":\"Meridian finds cards by meaning.\"}' " + U + "/v1/embeddings)\n"
      + String.raw`[ -n "$R" ] || { echo "No answer from the server."; exit 0; }
echo "DIMS $(echo "$R" | grep -o '"embedding":\[[^]]*\]' | head -n 1 | tr ',' '
' | grep -c .)"
`;
  }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 508-508 (embedVerdict)
  function embedVerdict(o) { var n = Number((String(o || "").match(/DIMS (\d+)/) || [])[1]); return n > 1 ? "One text became " + n + " numbers: the server makes vectors." : "No vector in the answer:\n" + String(o || "").slice(-500); }
