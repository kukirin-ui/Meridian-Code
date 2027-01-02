# Port 8087, LiteRT-LM

A small chat model in Google's LiteRT-LM format (.litertlm) on the NPU, the GPU or the CPU: the first that loads it.

- Kind: endpoint · state: built · after: engine/port-preset, engine/start-port
- conf/port.json: what the port is for. conf/preset.env: how it runs (BUILD='litert'). conf/build.env: `litert 0.20.1`,
  the LiteRT-LM runtime update/setup installs for this port. conf/model.json: the model the preset names, pinned. Qwen3 0.6B
  stays that model. Gemma 4 E2B is in the catalog (engine/model-catalog), not the shipped preset.

## How it runs

- engine/start-port starts `~/.meridian/ports/8087/bin/litert-server`, a launcher setup writes: Termux's python3 with the
  port's own runtime (`lib/python/litert_lm`, LiteRT-LM's Android arm64 wheel, `litert-lm-api`) running
  engine/start-port/script/litert-server.py. That server answers like the other ports (/health, /props, /v1/models,
  /v1/chat/completions streamed or whole), so the router, the wake job, port health and Stop treat it as any chat port.
- Why not `litert-lm serve` (LiteRT-LM's own CLI server): its NPU path opens only Intel OpenVINO on Windows, it picks a
  model by name from its own registry, and it needs the CLI's other packages. The port's server uses the runtime's public
  Python API only (Engine, Conversation, Backend, SamplerConfig) and runs the one model of the preset.
- The runtime wheel is built for Android (bionic, `android_23_arm64_v8a`); Termux is bionic, so setup installs it with pip
  under a neutral tag (pip in Termux reports `linux_aarch64` and would refuse it otherwise). Its library needs only
  Android's own libraries (libandroid, libEGL, libGLESv2/3, liblog).

## Backends

- `--backends auto` (the preset): the NPU when `~/.meridian/ports/8087/dispatch` holds a dispatch library
  (`libLiteRtDispatch_Qualcomm.so` with Qualcomm's QAIRT libraries, or MediaTek's) and the model file was compiled for
  this SoC; else the GPU (OpenCL); else the CPU. The start's output says `BACKEND npu|gpu|cpu`; each backend that did not
  load is in server.log as `NOBACKEND <name> <why>`.
- The NPU needs both: the vendor's dispatch libraries (not in LiteRT-LM's wheel) and a model compiled for the SoC. The
  pinned Qwen3-0.6B is the CPU/GPU file. For NPU files, Hugging Face's litert-community ships per-SoC builds (for example
  Qwen3-0.6B for MediaTek mt6993; Gemma 3 270M and 1B for Qualcomm SM8550/8650/8750/8850 and MediaTek, under Gemma's
  licence). None is pinned here yet.

## Routing

- It is the last port of the long-writing, reading, Aurora and media chains (engine/router/conf/jobs.json): it answers only when
  it runs and the ports before it do not. Nothing starts it on its own: Core › Models › Start (the Fit decides first).

## Gemma 4 E2B, and what a request may carry (2027-01-02)

- The catalog offers `gemma-4-E2B-it.litertlm` (litert-community, HEAD of the file that day). Size 2481831936 and SHA-256
  `3bbd6af6e175fec302cf1a0ebbbf13a0dd15a446215e20abec980042d9f27415` are Hugging Face's X-Linked-Size and X-Linked-ETag,
  the same values the Hub API gives as the LFS oid and size. The CDN path id is not the checksum.
- The runtime stays `litert 0.20.1`. The file's own LlmMetadata (protobuf field 14, `min_runtime_version`) says `0.20.0`,
  read from the first 512 KiB of the file, not from a load. Field 12 (`supports_function_calling`) is set. The header
  names vision and audio sections (`tf_lite_vision_encoder`, `tf_lite_audio_encoder_hw`). 0.20.1 is newer than 0.20.0,
  so the build was not changed. The model was not measured on the phone.
- The same day the pinned file ran in this server with the real litert 0.20.1, on an x86 computer's two CPU cores: it loaded
  in under 4 s, used 1.6 GB, read a picture's shapes, colours and text, wrote down a spoken sentence without a mistake, and
  called one tool and two tools, whole and streamed. Two things only the real model showed: after a tool that only did
  something it ended with no word (the server now asks it for one sentence), and this build of the runtime cannot force a
  call, so `tool_choice` `required` or one named function is a 400.
- A chat request may carry an `image_url` data URL, an `input_audio` wav, and `tools` / `tool_choice`. An http address
  is a 400: the server does not open a connection out. A picture the loaded model cannot see, a sound it cannot hear,
  or tools it cannot call, is a 400 with the reason. One inline file, after base64, may be 4 MiB; the whole request 8 MiB.

