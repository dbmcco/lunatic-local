import json,time,http.client,sys,random,hashlib
def run(agent,msgs,n):
    c=http.client.HTTPConnection("127.0.0.1",8099,timeout=900); c.request("POST","/v1/chat/completions",json.dumps({"model":"default","reasoning_effort":"none","temperature":0,"max_tokens":n,"stream":True,"stream_options":{"include_usage":True},"messages":msgs}).encode(),{"Content-Type":"application/json","x-gw-agent":agent})
    r=c.getresponse(); t0=time.time(); st=[];u={};txt=""
    for line in r:
        line=line.decode().strip()
        if not line.startswith("data:") or line.endswith("[DONE]"): continue
        d=json.loads(line[5:])
        if d.get("usage"): u=d["usage"]
        if d.get("choices"):
            x=(d["choices"][0].get("delta") or {}).get("content")
            if x: st.append(time.time()); txt+=x
    return dict(first=st[0]-t0,total=time.time()-t0,gen=u.get("completion_tokens"),prompt=u.get("prompt_tokens"),cached=(u.get("prompt_tokens_details") or {}).get("cached_tokens"),h=hashlib.sha1(txt.encode()).hexdigest()[:8])
R="/Users/braydon/projects/experiments/qwen4-local/"
doc=open(R+"lunatic/README.md",errors="replace").read()
tag=sys.argv[1]
for size in (12000,48000,120000):
    salt=f"[{tag}-{random.random()}] "
    m=[{"role":"system","content":salt+doc[:size]},{"role":"user","content":"Reply with the word ready."}]
    r=run("speed-"+tag,m,4); unc=r["prompt"]-(r["cached"] or 0)
    print(f"cold read {r['prompt']} tokens ({unc} uncached): first token {r['first']:.1f}s = {unc/r['first']:.0f} tok/s",flush=True)
qs=["Explain TCP congestion control in depth.","Describe how B-trees stay balanced, step by step.","Write a Python LRU cache class with tests."]
for q in qs:
    r=run("speed-"+tag,[{"role":"system","content":"You are a thorough assistant."},{"role":"user","content":q}],400)
    print(f"write: {r['gen']} tokens, {r['gen']/(r['total']-r['first']):.1f} tok/s, first {r['first']:.2f}s, text {r['h']}",flush=True)
