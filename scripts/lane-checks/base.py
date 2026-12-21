import json,time,threading,urllib.request,sys
URL=sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:8099/v1/chat/completions"
R="/Users/braydon/projects/experiments/qwen4-local/"
def text(path,n): return open(path,errors='replace').read()[:n]
ROLES={
 "trio-companion":("You are Wren, a warm, plain-spoken companion. Keep replies to two or three sentences.\n\nBackground notes you keep about the person follow.\n"+text(R+"COMPANION-TEST-PLAN.md",24000),
    ["I slept badly. Any thought on how to start the day gently?","What would you do first?","Thanks. One line to carry with me?"],120),
 "trio-coder":("You are a careful coding agent. Answer with working code and a short explanation.\n\nProject guide:\n"+text(R+"lunatic/AGENTS.md",60000),
    ["Write a Python function that merges overlapping intervals, with three tests.","Now make it a generator and keep the tests passing.","Add type hints and a docstring."],500),
 "trio-search":("You are a search agent. Given a question, list the three best queries to run and what each would establish.\n\nSearch notes:\n"+text(R+"DESIGN-interleave.md",12000),
    ["How do I find out which process is using the GPU on macOS?","And without root?","Which one would you try first and why?"],180),
}
out=[];lock=threading.Lock()
def call(agent,msgs,max_tokens):
    req=urllib.request.Request(URL,data=json.dumps({"model":"default","reasoning_effort":"none","temperature":0,"max_tokens":max_tokens,"stream":True,"stream_options":{"include_usage":True},"messages":msgs}).encode(),headers={"Content-Type":"application/json","x-gw-agent":agent,"User-Agent":agent})
    t0=time.time();t1=None;txt="";u={};stamps=[]
    with urllib.request.urlopen(req,timeout=900) as r:
        for line in r:
            line=line.decode().strip()
            if not line.startswith("data:") or line.endswith("[DONE]"): continue
            d=json.loads(line[5:])
            if d.get("usage"): u=d["usage"]
            if d.get("choices"):
                c=(d["choices"][0].get("delta") or {}).get("content")
                if c:
                    if t1 is None: t1=time.time()
                    txt+=c; stamps.append(time.time())
    t2=time.time()
    gaps=[b-a for a,b in zip(stamps,stamps[1:])]
    return dict(first=(t1 or t2)-t0,total=t2-t0,gen=u.get("completion_tokens",0),prompt=u.get("prompt_tokens",0),cached=(u.get("prompt_tokens_details") or {}).get("cached_tokens",0),stall=max(gaps) if gaps else 0,text=txt)
hist={a:[{"role":"system","content":v[0]}] for a,v in ROLES.items()}
def turn(agent,i,label,delay=0):
    time.sleep(delay)
    sysm,qs,mt=ROLES[agent]; hist[agent].append({"role":"user","content":qs[i]})
    r=call(agent,hist[agent],mt); hist[agent].append({"role":"assistant","content":r["text"]})
    with lock: out.append((label,agent,r)); print(f"{label:14s} {agent:15s} first={r['first']:6.2f}s total={r['total']:6.2f}s gen={r['gen']:4d} rate={r['gen']/max(r['total']-r['first'],1e-3):5.1f} tok/s longest_pause={r['stall']:.2f}s prompt={r['prompt']} cached={r['cached']}",flush=True)
print("warm: load each opening, one at a time")
for a in ROLES: 
    r=call(a,hist[a]+[{"role":"user","content":"Reply with the single word ready."}],8); print(f"  {a}: prompt={r['prompt']} cached={r['cached']} first={r['first']:.1f}s",flush=True)
print("alone: each agent's first turn with nobody else on the lane")
solo_hist={a:list(h) for a,h in hist.items()}
for a in ROLES: turn(a,0,"alone")
hist=solo_hist
for i in range(3):
    print(f"together round {i+1}: all three ask at the same moment")
    ts=[threading.Thread(target=turn,args=(a,i,f"together-{i+1}")) for a in ROLES]
    [t.start() for t in ts]; [t.join() for t in ts]
print("interrupt: coder is writing a long answer; companion asks 2 s in")
hist["trio-coder"].append({"role":"user","content":"Explain, at length, how you would test this module end to end."}); 
def longc():
    r=call("trio-coder",hist["trio-coder"],600); print(f"long coder     first={r['first']:.2f}s total={r['total']:.2f}s gen={r['gen']} longest_pause={r['stall']:.2f}s",flush=True)
t=threading.Thread(target=longc); t.start(); time.sleep(2.0)
hist["trio-companion"].append({"role":"user","content":"Quick one: is it going to be a good day?"}); r=call("trio-companion",hist["trio-companion"],80)
print(f"companion asks first={r['first']:.2f}s total={r['total']:.2f}s gen={r['gen']}",flush=True); t.join()
