#!/usr/bin/env python3
"""Tiny fake LSP server used by test_analyze.py.

Usage: fake_lsp_server.py MODE [LOGFILE]

Modes:
  normal   answer initialize, ask the client for workspace/configuration and
           wait for the answer, then publish one error diagnostic for every
           opened file whose text contains "BROKEN" (empty list otherwise).
  noisy    like normal, but writes garbage lines and an extra header before
           real messages, and splits frames into small chunks.
  silent   read everything, never answer anything.
  crash    exit right after reading the initialize request.
  noclose  like normal, but ignores shutdown/exit (client must kill it).
"""

import json
import sys
import time

MODE = sys.argv[1] if len(sys.argv) > 1 else "normal"
LOG = sys.argv[2] if len(sys.argv) > 2 else None

stdin = sys.stdin.buffer
stdout = sys.stdout.buffer


def log(entry):
    if LOG:
        with open(LOG, "a") as fh:
            fh.write(json.dumps(entry) + "\n")


def read_msg():
    length = None
    while True:
        line = stdin.readline()
        if not line:
            return None
        line = line.strip()
        if not line:
            if length is not None:
                break
            continue
        k, _, v = line.partition(b":")
        if k.lower() == b"content-length":
            length = int(v)
    body = stdin.read(length)
    return json.loads(body)


def write_msg(msg):
    body = json.dumps(msg).encode()
    if MODE == "noisy":
        stdout.write(b"this is not a header\r\n")
        stdout.flush()
        data = (b"Content-Type: application/vscode-jsonrpc; charset=utf-8\r\n"
                b"Content-Length: %d\r\n\r\n" % len(body)) + body
        for i in range(0, len(data), 7):
            stdout.write(data[i:i + 7])
            stdout.flush()
        return
    stdout.write(b"Content-Length: %d\r\n\r\n" % len(body) + body)
    stdout.flush()


PENDING = []


def wait_response(rid):
    """Read until the response to rid arrives; queue anything else."""
    while True:
        msg = read_msg()
        if msg is None:
            sys.exit(0)
        if msg.get("id") == rid and "method" not in msg:
            log(msg)
            return msg
        PENDING.append(msg)


def next_msg():
    if PENDING:
        return PENDING.pop(0)
    return read_msg()


def main():
    next_id = 1000
    while True:
        msg = next_msg()
        if msg is None:
            return
        log(msg)
        method = msg.get("method")
        if MODE == "silent":
            continue
        if MODE == "crash" and method == "initialize":
            sys.exit(3)
        if method == "initialize":
            write_msg({"jsonrpc": "2.0", "id": msg["id"],
                       "result": {"capabilities": {"textDocumentSync": 1}}})
        elif method == "textDocument/didOpen":
            next_id += 1
            write_msg({"jsonrpc": "2.0", "id": next_id,
                       "method": "workspace/configuration",
                       "params": {"items": [{"section": "fake"}]}})
            resp = wait_response(next_id)
            if not isinstance(resp.get("result"), list):
                sys.exit(4)
            doc = msg["params"]["textDocument"]
            diags = []
            for n, line in enumerate(doc["text"].splitlines()):
                if "BROKEN" in line:
                    diags.append({
                        "range": {"start": {"line": n, "character": line.index("BROKEN")},
                                  "end": {"line": n, "character": line.index("BROKEN") + 6}},
                        "severity": 1, "code": "fake-001", "source": "fake",
                        "message": "use of undeclared identifier 'BROKEN'"})
                if "nosuchheader.h" in line:
                    diags.append({
                        "range": {"start": {"line": n, "character": 0},
                                  "end": {"line": n, "character": 5}},
                        "severity": 1, "code": {"value": "pp_file_not_found"},
                        "message": "'nosuchheader.h' file not found"})
            write_msg({"jsonrpc": "2.0", "method": "window/logMessage",
                       "params": {"type": 3, "message": "checked"}})
            write_msg({"jsonrpc": "2.0", "method": "textDocument/publishDiagnostics",
                       "params": {"uri": doc["uri"], "diagnostics": diags}})
        elif method == "shutdown":
            if MODE == "noclose":
                time.sleep(30)
            write_msg({"jsonrpc": "2.0", "id": msg["id"], "result": None})
        elif method == "exit":
            if MODE == "noclose":
                time.sleep(30)
            return


if __name__ == "__main__":
    main()
