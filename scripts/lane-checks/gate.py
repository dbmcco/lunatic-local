import json,time,threading,urllib.request,sys,subprocess,re
U="http://127.0.0.1:8099/v1/chat/completions"; LOG="/Users/braydon/projects/experiments/qwen4-local/runs/lunatic/server.log"
def call(agent,msgs,n,extra=None,stream=False):
    body={"model":"default","reasoning_effort":"none","temperature":0,"max_tokens":n,"messages":msgs}
    if extra: body.update(extra)
    req=urllib.request.Request(U,data=json.dumps(body).encode(),headers={"Content-Type":"application/json","x-gw-agent":agent})
    d=json.load(urllib.request.urlopen(req,timeout=900)); m=d["choices"][0]
    return (m["message"].get("content") or ""),(m["message"].get("reasoning_content") or ""),m.get("finish_reason"),d.get("usage",{})
SYS="You are a careful assistant. "+("Keep answers well organised. "*150)
CASES=[("Explain how a hash map handles collisions, in about 250 words.",330,None),
       ("Write a Python function that merges overlapping intervals, with three tests.",400,None),
       ("Tell a story about a lighthouse keeper and a storm.",300,None),
       ("List twelve practical tips for writing clear technical documentation, one sentence each.",350,None),
       ("Count from 1 to 120, separated by commas.",64,None),           # ends exactly on a slice boundary by max_tokens
       ("Write a limerick about a cat, then stop.",200,None),            # natural stop before/around a boundary
       ("Why is the sky blue? Think it through, then answer in 150 words.",500,{"reasoning_effort":"low"}),
       ("Describe the water cycle in detail.",260,{"stop":["evaporation"]})]
stopflag=False
def chatter(name):
    i=0
    while not stopflag:
        i+=1
        try: call(name,[{"role":"system","content":"Reply in one short sentence."},{"role":"user","content":f"Give me fact number {i} about rivers."}],40)
        except Exception as e: print("chatter err",e)
def slices_for(agent):
    out=subprocess.run(f"grep -a 'lunatic: sliced' {LOG} | grep 'agent={agent} '",shell=True,capture_output=True).stdout.decode()
    return sum(int(x) for x in re.findall(r'slices=(\d+)',out))
solo=[]
for i,(q,n,ex) in enumerate(CASES):
    solo.append(call(f"gate-solo-{i}",[{"role":"system","content":SYS},{"role":"user","content":q}],n,ex))
ts=[threading.Thread(target=chatter,args=(f"gate-chat-{k}",)) for k in range(2)]; [t.start() for t in ts]; time.sleep(1)
ok=True
for i,(q,n,ex) in enumerate(CASES):
    ag=f"gate-sliced-{i}-{int(time.time())}"
    t=time.time(); r=call(ag,[{"role":"system","content":SYS},{"role":"user","content":q}],n,ex); dt=time.time()-t
    time.sleep(0.3); s=slices_for(ag); a=solo[i]
    same=(r[0]==a[0] and r[1]==a[1] and r[2]==a[2] and r[3].get("completion_tokens")==a[3].get("completion_tokens") and r[3].get("prompt_tokens")==a[3].get("prompt_tokens"))
    ok&=same
    print(f"case {i}: {'IDENTICAL' if same else 'DIFFERS'}  slices={s} tokens={r[3].get('completion_tokens')} (solo {a[3].get('completion_tokens')}) finish={r[2]}/{a[2]} prompt={r[3].get('prompt_tokens')}/{a[3].get('prompt_tokens')} cached={(r[3].get('prompt_tokens_details') or {}).get('cached_tokens')} {dt:.1f}s",flush=True)
    if not same:
        j=next((k for k,(x,y) in enumerate(zip(r[0],a[0])) if x!=y),min(len(r[0]),len(a[0]))); print("   first difference at char",j,"| sliced:",repr(r[0][max(0,j-40):j+60]),"| solo:",repr(a[0][max(0,j-40):j+60]))
stopflag=True; [t.join() for t in ts]
print("GATE", "PASS" if ok else "FAIL")
