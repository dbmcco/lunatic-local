import json,time,threading,urllib.request,socket,subprocess,http.client
U="http://127.0.0.1:8099/v1/chat/completions"
def body(q,n,temp=0): return json.dumps({"model":"default","reasoning_effort":"none","temperature":temp,"max_tokens":n,"stream":True,"stream_options":{"include_usage":True},"messages":[{"role":"system","content":"You are a thorough assistant."},{"role":"user","content":q}]}).encode()
def run(agent,q,n,temp=0,cancel_after=None,res=None):
    c=http.client.HTTPConnection("127.0.0.1",8099,timeout=600); c.request("POST","/v1/chat/completions",body(q,n,temp),{"Content-Type":"application/json","x-gw-agent":agent})
    r=c.getresponse(); t0=time.time(); txt="";stamps=[];gen=None
    while True:
        line=r.readline()
        if not line: break
        if cancel_after and time.time()-t0>cancel_after: c.close(); res[agent]=("cancelled",txt,0,0); return
        line=line.decode().strip()
        if not line.startswith("data:") or line.endswith("[DONE]"): continue
        d=json.loads(line[5:])
        if d.get("usage"): gen=d["usage"]["completion_tokens"]
        if d.get("choices"):
            x=(d["choices"][0].get("delta") or {}).get("content")
            if x: txt+=x; stamps.append(time.time())
    gaps=[b-a for a,b in zip(stamps,stamps[1:])]
    res[agent]=("done",txt,gen,max(gaps) if gaps else 0,(stamps[0]-t0) if stamps else None,time.time()-t0)
QS=["Explain TCP congestion control in depth.","Describe how B-trees stay balanced, step by step.","Write an essay on the history of the printing press.","Explain how garbage collection works in modern runtimes.","Describe the life cycle of a star in detail."]
solo={}
for i,q in enumerate(QS): run(f"st-solo-{i}",q,300,0,None,solo)
for rnd in range(3):
    res={}; ts=[]
    for i,q in enumerate(QS):
        ts.append(threading.Thread(target=run,args=(f"st-r{rnd}-{i}",q,300,0,(4.0 if (i==4) else None),res)))
    ts.append(threading.Thread(target=run,args=(f"st-r{rnd}-sampled","Write a poem about rain.",200,0.8,None,res)))
    t0=time.time(); [t.start() for t in ts]; [t.join() for t in ts]; el=time.time()-t0
    same=sum(1 for i in range(4) if res[f"st-r{rnd}-{i}"][1]==solo[f"st-solo-{i}"][1])
    firsts=[round(res[f"st-r{rnd}-{i}"][4],2) for i in range(4)]; pauses=[round(res[f"st-r{rnd}-{i}"][3],2) for i in range(4)]
    print(f"round {rnd}: 4 greedy writers identical to solo: {same}/4; first words {firsts}s; longest pauses {pauses}s; sampled wrote {res[f'st-r{rnd}-sampled'][2]} tokens; one caller left at 4s; wall {el:.1f}s",flush=True)
time.sleep(1.5)
print("in flight after:",subprocess.run("/Users/braydon/projects/experiments/qwen4-local/runs/lunatic/inflight.sh",shell=True,capture_output=True).stdout.decode().strip())
