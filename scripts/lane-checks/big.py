import json,time,threading,http.client,glob
def run(agent,msgs,n,res):
    c=http.client.HTTPConnection("127.0.0.1",8099,timeout=900); c.request("POST","/v1/chat/completions",json.dumps({"model":"default","reasoning_effort":"none","temperature":0,"max_tokens":n,"stream":True,"stream_options":{"include_usage":True},"messages":msgs}).encode(),{"Content-Type":"application/json","x-gw-agent":agent})
    r=c.getresponse(); t0=time.time(); st=[];u={}
    for line in r:
        line=line.decode().strip()
        if not line.startswith("data:") or line.endswith("[DONE]"): continue
        d=json.loads(line[5:])
        if d.get("usage"): u=d["usage"]
        if d.get("choices") and (d["choices"][0].get("delta") or {}).get("content"): st.append(time.time())
    gaps=[b-a for a,b in zip(st,st[1:])]
    res[agent]=dict(first=st[0]-t0,total=time.time()-t0,gen=u.get("completion_tokens"),prompt=u.get("prompt_tokens"),cached=(u.get("prompt_tokens_details") or {}).get("cached_tokens"),pause=max(gaps) if gaps else 0)
R="/Users/braydon/projects/experiments/qwen4-local/"
docs="".join(open(f,errors="replace").read() for f in [R+"lunatic/AGENTS.md",R+"lunatic/README.md",R+"DESIGN-interleave.md",R+"DESIGN-batched-decode.md",R+"DESIGN-exact-verify.md",R+"DESIGN-prefill-speed.md",R+"lunatic/NOTES-upgrade-2026-12-19.md"])[:230000]
seat=[{"role":"system","content":"You are a coding agent working in this repository. Reference material follows.\n\n"+docs}]
small=[{"role":"system","content":"You are Wren, a warm companion. Reply in two sentences."}]
res={}; run("big-seat",seat+[{"role":"user","content":"Reply with the word ready."}],4,res); print("seat opening loaded:",res["big-seat"]); run("big-wren",small+[{"role":"user","content":"Say ready."}],4,res)
res={}; run("big-seat",seat+[{"role":"user","content":"Summarise the batched decode design in detail."}],400,res); solo=res["big-seat"]; print("seat alone:",solo)
for rep in range(2):
    res={}
    ts=[threading.Thread(target=run,args=("big-seat",seat+[{"role":"user","content":f"Summarise the interleave design in detail, version {rep}."}],400,res)),
        threading.Thread(target=lambda:(time.sleep(2),run("big-wren",small+[{"role":"user","content":f"How should I start day {rep}?"}],60,res))),
        threading.Thread(target=lambda:(time.sleep(2.2),run("big-search",[{"role":"system","content":"You are a search agent. List three queries."},{"role":"user","content":f"How do tides work, take {rep}?"}],150,res)))]
    t0=time.time(); [t.start() for t in ts]; [t.join() for t in ts]
    print(f"with a {res['big-seat']['prompt']}-token seat writing: companion first word {res['big-wren']['first']:.2f}s, search first word {res['big-search']['first']:.2f}s; seat {res['big-seat']['gen']} tokens in {res['big-seat']['total']:.1f}s (alone {solo['total']:.1f}s for {solo['gen']}), seat longest pause {res['big-seat']['pause']:.2f}s, seat first word {res['big-seat']['first']:.2f}s")
