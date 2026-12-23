# Bench runner

Measures one port's preset on the phone: reading and writing speed (llama-bench), real RAM after load (the process's
RSS/PSS against the Fit's answer), the heat. Nothing is applied and nothing is stored here: the numbers go to
proven-settings, which ranks them and hands the best to Core's knowledge.

- Kind: script · state: built · after: start-port, fit, port-preset, library/mind · web after: bus/ports, stop-port, fixer/sandbox, front/chat-kit, hardware/cpu-clusters, hardware/platform, kernel/page, media/score-card, phone/termux-jobs
- script/bench.sh <preset.env>: RESULT port pp tg anon file temp, or FAIL, NOREPLY, SKIP.
- Bench.java: admit(preset, fit), command(path), parse(output), card(...) -> library/mind's BuildCard, fitError(card): the Fit's calibration.

How it is built (decided 2026-12-08, from the owner's AutoTune example and his rule that the parts are mutually exclusive
in RAM):
- One measurement at a time, never several servers at once: on a phone 4 to 8 llama-servers side by side end in Android
  ending Termux, and two runs on the same cores slow each other, so the numbers would be wrong too.
- Each candidate is asked to the Fit first; NO_FIT and UNKNOWN are not run.
- autotune.js optimize(): the page's one way to measure with llama-bench; it runs what the optimizer (native/tune) asks for.
- Each candidate carries where it came from (the port's preset, a measured source such as the S26 SoC preset, a rule, the
  sweep), so a result can say why it was tried.

## What the code really does

- Two things are measured, and they are not comparable: the kernels (llama-bench: the optimizer's runs) and the serving path
  (bench.sh: Model Lab, the fit test, drafting on and off). Each has its own card (BuildCard's method).

## Inputs

a world, a candidate configuration

## Outputs

pp and tg tokens per second, errors

## Requests

Model Lab's requests go through MeridianJobs.http (the one way to Core's work service): Stop cancels the job in Core,
streamed parts arrive through onProgress, and the longest test may run an hour.
