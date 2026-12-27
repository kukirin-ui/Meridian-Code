# Fit

The one Fit: does a model, with these settings, fit this phone now? One answer for the screen and for the wake alike.

- Kind: converter · state: built · after: gguf-reader, kernel/jscompat · web after: port-preset, start-port, front/chat-kit, kernel/page, kernel/text
- Offers: Fit.evaluate(request) -> Result (status FIT, TIGHT, NO_FIT, UNKNOWN; canStart; reason; why; the parts;
  version fit-v1); Result.json() is what the screen reads. script/decide.sh: the same decision in sh, for the wake.

src/main/java/meridian/engine/memory/:
- Fit.java: the answer. Counts real RAM only (what llama.cpp allocates: GPU-copied weights, KV, recurrent state, work
  buffers, speculative); weights mapped from the file are reported, not counted. Budget: MemAvailable now, or the
  owner's cap when lower. Margin 1,024 MiB by default (llama.cpp's own --fit keeps the same free per device). With
  4 GB of virtual RAM free the margin is 256 MiB (the other apps move there); the need itself is never put there. UNKNOWN when the header, the size, a GPU MoE's shared part or the memory reading is missing.
- Memory.java: estimate(model, run) (the old Chat fitEstimate), resident(model, run, gpuShare, cpuMoe), shared() and
  expertShare(): a MoE's part outside its experts from the header's shape (layers x experts x 3 x width x expert width,
  as Chat's MoE card counted it), else from the bytes a token reads, else not known (NaN).
- Context.java: fit(messages, ctx, reply length, overhead): the old fitToContext; tokens are 3.2 characters each.

Who asks: the wake (engine/residency-manager) and the screen (Chat's MoE card and model list, through the bridge when
front is built). Neither keeps a formula of its own: moe.js's fit() and the wake's 1.2 x the file are replaced here.

What it does not know yet (open):
- The shared part is a part of parameters, not bytes: a Q4_K_M file keeps attention in more bits than its experts, so
  shared bytes are somewhat more than counted. Exact would be the tensor table (sum of *_exps tensors), which sits after
  the tokenizer in the file (several MB in), not in the 48 KB head the phone reads now.
- Not measured on the phone yet: the parts against the process's real RSS/PSS after load. llama.cpp's llama-fit-params
  prints its own projection per device; both go into the calibration.

golden/: golden.js (the old Chat estimate) and moe-golden.js (Chat's MoE card, moe.js info/fit) cut unchanged, run in
node; their records are the facts the tests compare with, not behaviour to keep (moe.js's fixed 6,144 MB budget and its
guesses where the header said nothing are not kept).
