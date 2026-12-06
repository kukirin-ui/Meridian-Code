// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 478-485 (askScript)
  /* the answer and the server's own timings (llama-server /completion: timings.predicted_per_second, prompt_per_second) */
  function askScript(U) {
    return "R=$(curl -s -m 180 -H 'Content-Type: application/json' -d '{\"prompt\":\"Write one short sentence about the sea.\",\"n_predict\":48,\"cache_prompt\":false}' " + U + "/completion)\n"
      + String.raw`[ -n "$R" ] || { echo "No answer from the server."; exit 0; }
echo "$R" | tr ',' '\n' | grep -oE '"(predicted_per_second|prompt_per_second)":[0-9.]+' | sed -E 's/"predicted_per_second":/TG /; s/"prompt_per_second":/PP /'
printf 'TEXT %s\n' "$(echo "$R" | sed -n 's/^.*"content":"\(\([^"\\]\|\\.\)*\)".*$/\1/p' | head -c 400)"
`;
  }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 509-511 (propsScript)
  function propsScript(U) {
    return 'echo "health: $(curl -s -m 5 ' + U + '/health)"\n' + "curl -s -m 5 " + U + "/props | tr ',' '\\n' | grep -E '\"(n_ctx|model_path|build_info|total_slots)\"' | head -n 8\n";
  }
