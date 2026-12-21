import json,time,threading,http.client,sys
def run(agent,q,n,res):
    c=http.client.HTTPConnection("127.0.0.1",8099,timeout=600)
    c.request("POST","/v1/chat/completions",json.dumps({"model":"default","reasoning_effort":"none","temperature":0,"max_tokens":n,"stream":True,"stream_options":{"include_usage":True},"messages":[{"role":"system","content":"You are a thorough assistant."},{"role":"user","content":q}]}).encode(),{"Content-Type":"application/json","x-gw-agent":agent})
    r=c.getresponse(); t0=time.time(); st=[];gen=0
    for line in r:
        line=line.decode().strip()
        if not line.startswith("data:") or line.endswith("[DONE]"): continue
        d=json.loads(line[5:])
        if d.get("usage"): gen=d["usage"]["completion_tokens"]
        if d.get("choices") and (d["choices"][0].get("delta") or {}).get("content"): st.append(time.time())
    gaps=sorted(b-a for a,b in zip(st,st[1:]))
    res[agent]=(time.time()-t0,gen,gaps[-1] if gaps else 0,st[0]-t0)
QS=["Explain TCP congestion control in depth.","Describe how B-trees stay balanced, step by step.","Write an essay on the history of the printing press."]
K=int(sys.argv[1]) if len(sys.argv)>1 else 2
solo={}; 
for i in range(K): run(f"duo-solo-{i}",QS[i],400,solo)
ssum=sum(v[0] for v in solo.values())
for rep in range(2):
    res={}; ts=[threading.Thread(target=run,args=(f"duo-{rep}-{i}",QS[i],400,res)) for i in range(K)]
    t0=time.time(); [t.start() for t in ts]; [t.join() for t in ts]; wall=time.time()-t0
    print(f"{K} writers x400 tokens: wall {wall:.2f}s vs one-after-another {ssum:.2f}s (overhead {100*(wall/ssum-1):+.0f}%); first words {[round(v[3],2) for v in res.values()]}; longest pause {[round(v[2],2) for v in res.values()]}",flush=True)
