# Port 8087, LiteRT-LM

A small chat model in Google's LiteRT-LM format (.litertlm) on the NPU, the GPU or the CPU: the first that loads it.

- Kind: endpoint · role: chat · owner: core · keep: demand, idle 3 min · after: engine/port-preset, engine/start-port
- conf/port.json: what the port is for. conf/preset.env: how it runs (BUILD='litert'). conf/build.env: `litert 0.20.1`,
  the LiteRT-LM runtime update/setup installs for this port. conf/model.json: the model the preset names, pinned.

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
  it runs and the ports before it do not. Nothing starts it on its own: Core › Boot › Start (the Fit decides first).
