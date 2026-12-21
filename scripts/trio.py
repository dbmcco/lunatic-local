#!/usr/bin/env python3
"""Three local agents with different loaded prompts, talking at once (decode slices, design/decode-slice/essence.md).

You chat with the companion while a coding agent and a search agent keep writing long answers in the background.
After each reply it says how long you waited for the first word and what the other two wrote meanwhile.

    python3 scripts/trio.py                      # stand-in prompts
    python3 scripts/trio.py --coder FILE         # load your own system prompt for a role (also --companion, --search)

Type a line to talk to the companion. Commands:
    /coder <text>    /search <text>    ask one of the other two (its answer streams here)
    /all <text>      ask all three at the same moment; prints each one's first-word time
    /quiet  /busy    stop or restart the background work, to feel the difference
    /quit
"""
import argparse
import http.client
import json
import os
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))


def stand_in(role):
    guide = open(os.path.join(HERE, "..", "AGENTS.md"), errors="replace").read()
    return {
        "companion": "You are Wren, a warm, plain-spoken companion. Reply in two or three sentences.",
        "coder": "You are a careful coding agent. Answer with working code and a short explanation.\n\nProject guide:\n" + guide[:60000],
        "search": "You are a search agent. For a question, list the three best queries to run and what each would establish.\n\nNotes:\n" + guide[60000:75000],
    }[role]


BACKGROUND = {
    "coder": ["Write a Python LRU cache class with tests.", "Write a function that parses ISO 8601 durations, with tests.",
              "Implement a trie with insert, search and prefix listing, with tests.", "Write a rate limiter (token bucket) with tests."],
    "search": ["How do I find which process is using the GPU on macOS?", "What changed in HTTP/3 compared with HTTP/2?",
               "How do tides work?", "What are the trade-offs of B-trees against LSM trees?"],
}


class Agent:
    def __init__(self, role, system, host, port):
        self.role, self.host, self.port = role, host, port
        self.messages = [{"role": "system", "content": system}]
        self.written = 0  # tokens streamed so far, all turns

    def ask(self, text, max_tokens, on_text=None, keep=True):
        """One turn. Returns (first-word seconds, total seconds, tokens, reply)."""
        msgs = self.messages + [{"role": "user", "content": text}]
        body = {"model": "default", "reasoning_effort": "none", "temperature": 0, "max_tokens": max_tokens, "stream": True,
                "stream_options": {"include_usage": True}, "messages": msgs}
        conn = http.client.HTTPConnection(self.host, self.port, timeout=900)
        conn.request("POST", "/v1/chat/completions", json.dumps(body).encode(),
                     {"Content-Type": "application/json", "x-gw-agent": "trio-" + self.role})
        t0, first, reply, tokens = time.time(), None, "", 0
        for line in conn.getresponse():
            line = line.decode().strip()
            if not line.startswith("data:") or line.endswith("[DONE]"):
                continue
            d = json.loads(line[5:])
            if d.get("usage"):
                tokens = d["usage"].get("completion_tokens", tokens)
            piece = (d["choices"][0].get("delta") or {}).get("content") if d.get("choices") else None
            if piece:
                first = first or time.time() - t0
                reply += piece
                self.written += 1  # one stream piece is about one token
                if on_text:
                    on_text(piece)
        if keep:
            self.messages = msgs + [{"role": "assistant", "content": reply}]
        return first or 0.0, time.time() - t0, tokens, reply


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8099)
    for role in ("companion", "coder", "search"):
        ap.add_argument("--" + role, metavar="FILE", help=f"system prompt file for the {role}")
    a = ap.parse_args()
    agents = {}
    for role in ("companion", "coder", "search"):
        path = getattr(a, role)
        agents[role] = Agent(role, open(path).read() if path else stand_in(role), a.host, a.port)
    print("Loading three prompts (the first load of a prompt is a full read; after that it stays loaded):")
    for role, ag in agents.items():
        first, _, _, _ = ag.ask("Reply with the single word ready.", 4, keep=False)
        print(f"  {role:9s} loaded in {first:5.1f} s")

    busy = threading.Event()
    busy.set()

    def work(role):
        i = 0
        while True:
            busy.wait()
            agents[role].ask(BACKGROUND[role][i % len(BACKGROUND[role])], 500, keep=False)
            i += 1

    for role in BACKGROUND:
        threading.Thread(target=work, args=(role,), daemon=True).start()
    print("\nThe coder and the search agent are now writing long answers, one after another, without stopping.")
    print("Talk to the companion. /all <text> asks all three at once. /quiet and /busy switch the background. /quit ends.\n")

    def say(piece):
        sys.stdout.write(piece)
        sys.stdout.flush()

    while True:
        try:
            line = input("you> ").strip()
        except EOFError:
            break
        if not line:
            continue
        if line == "/quit":
            break
        if line in ("/quiet", "/busy"):
            (busy.clear if line == "/quiet" else busy.set)()
            print("background work " + ("stops after the answers in flight" if line == "/quiet" else "running"))
            continue
        if line.startswith("/all "):
            out, lock = {}, threading.Lock()

            def one(role):
                r = agents[role].ask(line[5:], 200, keep=False)
                with lock:
                    out[role] = r
                    print(f"  {role:9s} first word {r[0]:.2f} s, {r[2]} tokens in {r[1]:.1f} s")

            ts = [threading.Thread(target=one, args=(r,)) for r in agents]
            [t.start() for t in ts]
            [t.join() for t in ts]
            for role in agents:
                print(f"\n[{role}] {out[role][3].strip()}")
            print()
            continue
        role, text = "companion", line
        for r in ("coder", "search"):
            if line.startswith(f"/{r} "):
                role, text = r, line[len(r) + 2:]
        others = [r for r in agents if r != role]
        before = {r: agents[r].written for r in others}
        sys.stdout.write(f"{role}> ")
        first, total, tokens, _ = agents[role].ask(text, 400 if role == "companion" else 600, on_text=say)
        meanwhile = ", ".join(f"{r} wrote {agents[r].written - before[r]} tokens" for r in others)
        print(f"\n   [first word {first:.2f} s · {tokens} tokens in {total:.1f} s · meanwhile {meanwhile}]\n")


if __name__ == "__main__":
    main()
