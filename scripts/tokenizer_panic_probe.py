#!/usr/bin/env python3
"""Probe the live lane for the parallel-tokenizer panic (fixed 22 Dec, commit fbbb231).

A single regex span longer than 2 KB with no newline-followed-by-letter used to make the
parallel BPE splitter slice a string mid-character and panic a tokio worker:

    end byte index 2684 is not a char boundary; it is inside U+201D

This sends exactly that shape (curly quotes, no newlines) plus a short instruction, and
reports whether it answered. Exit 0 clean, 1 if the request failed, 2 if the log grew a panic.

    python3 scripts/tokenizer_panic_probe.py [--port 8099] [--log PATH]
"""
import argparse, json, re, sys, time, urllib.request

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8099)
    ap.add_argument("--log", default="/Users/braydon/projects/experiments/qwen4-local/runs/lunatic/server.log")
    a = ap.parse_args()

    def panics() -> int:
        try:
            return sum(1 for ln in open(a.log, errors="ignore") if "panicked at" in ln)
        except OSError:
            return 0

    before = panics()
    text = ("\u201d" * 1200) + "\nReply OK."
    body = {"model": "default", "temperature": 0, "max_tokens": 8,
            "messages": [{"role": "user", "content": text}]}
    req = urllib.request.Request(
        f"http://127.0.0.1:{a.port}/v1/chat/completions",
        data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    t0 = time.time()
    try:
        j = json.load(urllib.request.urlopen(req, timeout=300))
    except Exception as e:  # noqa: BLE001
        print(f"FAIL request: {type(e).__name__}: {e}")
        return 1
    dt = time.time() - t0
    after = panics()
    print(f"{len(text.encode()):,} bytes of U+201D answered in {dt:.1f}s: "
          f"{j['choices'][0]['message']['content'][:40]!r}")
    if after > before:
        print(f"FAIL log gained {after - before} panic line(s)")
        return 2
    print("clean: no new panic")
    return 0

if __name__ == "__main__":
    sys.exit(main())
