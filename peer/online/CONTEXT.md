# Online

Meridian's tools for an agent outside this phone: an MCP server in Core that only this phone reaches, a tunnel the owner switches on and off, sign-in with the owner's yes, and his Allow before anything runs or changes.

- Kind: service · state: built · after: kernel/rust, kernel/json, bus/ports, core/settings, core/work, care/pulse, phone/elevation, core/secrets · web after: kernel/model-tools, kernel/page

## How it works

- `OnlineApi` (Core, Android) is the switch: Core › Assistants › Online access calls online.on, online.off, online.allow, online.refuse,
  online.revoke and online.status through Core's own page bridge (front/shell NativeConfirm confirms opening and allowing).
- `GateServer` reads HTTP on 127.0.0.1 only and asks native/gate (Rust) who may come in: OAuth 2.1 with a number the owner compares,
  and MCP in both of its forms. The state lives in memory and ends with the gate.
- `TunnelScript` runs cloudflared in Termux as a job of Core and tells the gate its address and that it lives.
- The phone itself is Core's own part, so it also works while Parallel stands still: `PhoneTools` (Java, no Android) says which tools
  there are, what is never done and what the owner is asked; `PhoneWork` does it through Core's helper (phone/elevation `far.*`: look,
  touch, film, open, stop, install, remove) and Termux (`run_command`, the project's fixed jobs), and masks keys in what goes out.
- The other tools are Parallel's engines: Core's desk carries `aurora.tools` and `aurora.tool` (web/meridian-outside.js) to Parallel, which
  starts its engine page without a screen when it is closed. A call that takes longer than an agent waits gives a ticket (wait_for).
- Self-Test: `GateCheck` knocks on a gate of its own (core.gate); the two asks have a question each.
