import json,time,http.client,hashlib,sys
def run(q,n=500):
    c=http.client.HTTPConnection("127.0.0.1",8099,timeout=900); c.request("POST","/v1/chat/completions",json.dumps({"model":"default","reasoning_effort":"none","temperature":0,"max_tokens":n,"stream":True,"stream_options":{"include_usage":True},"messages":[{"role":"user","content":q}]}).encode(),{"Content-Type":"application/json","x-gw-agent":"kinds"})
    r=c.getresponse(); st=[];u={};txt=""
    for line in r:
        line=line.decode().strip()
        if not line.startswith("data:") or line.endswith("[DONE]"): continue
        d=json.loads(line[5:])
        if d.get("usage"): u=d["usage"]
        if d.get("choices"):
            x=(d["choices"][0].get("delta") or {}).get("content")
            if x: st.append(time.time()); txt+=x
    g=u.get("completion_tokens"); return g,(g-1)/(st[-1]-st[0]),hashlib.sha1(txt.encode()).hexdigest()[:8]
src=open("/Users/braydon/projects/experiments/qwen4-local/lunatic/crates/serve/src/slice.rs").read()[:5000]
Q={"json":"Output a JSON array of 25 objects describing fictional servers, each with fields id, hostname, region, cpu_cores, memory_gb, tags (array of 3 strings), and status. Output only JSON.",
"code":"Write a complete Python module implementing a thread-safe LRU cache with TTL support, type hints, docstrings and a small test suite.",
"edit":"Rewrite this Rust file renaming the function steps_aside to gives_way everywhere. Output only the file.\n\n"+src,
"prose":"Write a detailed essay on the causes and consequences of the fall of the Western Roman Empire.",
"chat":"I had a rough night and I'm dreading a meeting at ten. Talk me through it, warmly, in a few paragraphs."}
for k,q in Q.items():
    g,r,h=run(q); print(f"{sys.argv[1]:7s} {k:6s} {g:4d} tokens {r:6.1f} tok/s  {h}",flush=True)
