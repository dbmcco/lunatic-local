import json,time,threading,http.client,subprocess,re
LOG="/Users/braydon/projects/experiments/qwen4-local/runs/lunatic/server.log"
def run(agent,msgs,n,res,cancel_after=None,extra=None):
    body={"model":"default","reasoning_effort":"none","temperature":0,"max_tokens":n,"stream":True,"stream_options":{"include_usage":True},"messages":msgs}
    if extra: body.update(extra)
    c=http.client.HTTPConnection("127.0.0.1",8099,timeout=900); c.request("POST","/v1/chat/completions",json.dumps(body).encode(),{"Content-Type":"application/json","x-gw-agent":agent})
    r=c.getresponse(); t0=time.time(); st=[];txt="";gen=0
    while True:
        line=r.readline()
        if not line: break
        if cancel_after and st and time.time()-t0>cancel_after: c.close(); res[agent]=dict(state="left",first=st[0]-t0); return
        line=line.decode().strip()
        if not line.startswith("data:") or line.endswith("[DONE]"): continue
        d=json.loads(line[5:])
        if d.get("usage"): gen=d["usage"]["completion_tokens"]
        if d.get("choices"):
            x=(d["choices"][0].get("delta") or {}).get("content")
            if x: txt+=x; st.append(time.time())
    gaps=[b-a for a,b in zip(st,st[1:])]
    res[agent]=dict(state="done",text=txt,gen=gen,first=(st[0]-t0) if st else None,total=time.time()-t0,pause=max(gaps) if gaps else 0)
def M(q,sys="You are a thorough assistant."): return [{"role":"system","content":sys},{"role":"user","content":q}]
def sliced(agent):
    out=subprocess.run(f"grep -a 'lunatic: sliced' {LOG} | grep 'agent={agent} '",shell=True,capture_output=True).stdout.decode()
    return sum(int(x) for x in re.findall(r'slices=(\d+)',out))
def together(jobs):
    res={}; ts=[]
    for delay,args in jobs:
        t=threading.Thread(target=lambda d=delay,a=args:(time.sleep(d),run(*a[:3],res,*a[3:]))); ts.append(t); t.start()
    [t.join() for t in ts]; return res
tag=str(int(time.time()))
# A. callers leave while paused, 12 times; then slicing must still work and every request must have a terminal line
for k in range(12):
    together([(0,(f"ck{tag}-leave-{k}",M(f"Write a long essay about river number {k}."),300,1.2)),(0.1,(f"ck{tag}-stay-{k}",M(f"Write a long essay about mountain number {k}."),120))])
r=together([(0,(f"ck{tag}-a",M("Explain TCP congestion control in depth."),200)),(0.1,(f"ck{tag}-b",M("Describe how B-trees stay balanced."),200))])
time.sleep(1)
log=subprocess.run(f"grep -a 'ck{tag}-' {LOG}",shell=True,capture_output=True).stdout.decode()
req=len(re.findall(r'lunatic: request',log)); term=len(re.findall(r'lunatic: (done|dropped)',log))
print(f"A. 12 callers left mid-answer: requests={req} terminal lines={term}; afterwards two writers still slice: a={sliced(f'ck{tag}-a')} b={sliced(f'ck{tag}-b')} slices, longest pause {r[f'ck{tag}-a']['pause']:.2f}s")
# B. classes
r=together([(0,(f"curl/gate-slice{tag}",M("Write an essay on the history of the printing press."),400)),(1.5,(f"ck{tag}-chat",M("Say hello in one sentence."),30))])
print(f"B1. batch writer, interactive asks 1.5 s in: interactive first word {r[f'ck{tag}-chat']['first']:.2f}s; batch finished in {r[f'curl/gate-slice{tag}']['total']:.1f}s")
r=together([(0,(f"ck{tag}-chat2",M("Write an essay on the history of the telescope."),300)),(1.0,(f"curl/gate-slice2{tag}",M("Say hello in one sentence."),30))])
print(f"B2. interactive writer, batch asks 1 s in: batch first word {r[f'curl/gate-slice2{tag}']['first']:.2f}s (interactive took {r[f'ck{tag}-chat2']['total']:.1f}s, longest pause {r[f'ck{tag}-chat2']['pause']:.2f}s)")
# C. predicted output
code="def add(a, b):\n    return a + b\n\n\ndef sub(a, b):\n    return a - b\n\n\ndef mul(a, b):\n    return a * b\n\n\ndef div(a, b):\n    return a / b\n"*3
pm=M("Rewrite this file adding a one-line docstring to every function. Output only the file.\n\n"+code); ex={"prediction":{"type":"content","content":code}}
solo={}; run(f"ck{tag}-pred-solo",pm,400,solo,None,ex)
r=together([(0,(f"ck{tag}-pred",pm,400,None,ex)),(0.05,(f"ck{tag}-other",M("Describe the life cycle of a star in detail."),300))])
print(f"C. predicted-output edit: sliced {sliced(f'ck{tag}-pred')} times, identical to solo: {r[f'ck{tag}-pred']['text']==solo[f'ck{tag}-pred-solo']['text']} ({r[f'ck{tag}-pred']['gen']} tokens)")
