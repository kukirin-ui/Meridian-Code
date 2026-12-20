# Stop port

Stops what runs on one port, and nothing else.

- Kind: script · state: built · after: - · web after: port-preset, front/chat-kit, kernel/clock, phone/termux-jobs
- script/stop.sh PORT: every llama-server whose command line has "--port PORT " gets TERM, up to 10 s, then KILL.
  STOPPED PORT or NONE PORT; a port that is not a number in 1025-65535 is refused (BADPORT).

From the old Chat: killPort (chat.js) and the port windows' Stop (port-windows.js), and start-port's own stop step.
Tested with port-health's tests (PortHealthTest.stopEndsOnlyItsOwnPort).
