// Test-only client. No default service, arbitrary text or production route.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { trialFetch } from './trial-fetch.ts'
import { proveIsolated } from './mixed.ts'
import { streamProvider, loadTessera, type Fetch } from './stream-provider.ts'

export const MODEL = 'Qwen4-35B-A3B-abliterated-Mix-31G'
type Register = { size:number; positions:number[]; shared:number; first:string; changed:string }
type Phase = 'prime'|'control'|'fresh'|'during'|'after'|'repeat'|'correction'
type Row = {
  owner:string; phase:Phase; sent:number; firstMs:number; gapMs:number|null; totalMs:number
  input:number; cached:number; output:number; exact:boolean; beforeFirst?:boolean
}

export function validateCase(ctx:number, size:number) {
  if (ctx===524288 && size===500000) return
  if (![131072,262144].includes(ctx) || ![120000,250000].includes(size) || size+32 > ctx)
    throw Error('unsupported context/input pair')
}

export async function trial(book:Register, ctx:number, mode:'solo'|'mixed',
    {send,step=1000,timeout=900000,report=(_r:Row)=>{}}:
    {send:Fetch;step?:number;timeout?:number;report?:(r:Row)=>void}) {
  validateCase(ctx,book.size)
  await proveIsolated(send,{expectModel:MODEL,expectCtx:ctx},5000)
  const t=await loadTessera()
  const k=t.kernel()
  const owners = Array.from({length:mode==='solo'?0:7},(_,i)=>'desk'+(i+1))
  const lanes = new Map([...owners,'reader'].map(owner=>[owner,streamProvider({owner,fetch:send})] as const))
  k.service('model',t.model({models:Object.fromEntries([...lanes].map(([owner,lane])=>
    [owner,{provider:lane.provider,id:MODEL,price:1,tokens_per_byte:1}]))}))
  const stop=new AbortController()
  const epoch=performance.now()
  const rows:Row[]=[]
  async function ask(owner:string,phase:Phase,content:string,expected:string) {
    const grant=k.grant('model',[owner],{label:owner,meter:{units:2000000}})
    const lane=lanes.get(owner)!
    const index=lane.calls.length
    const cancel=()=>k.revoke(grant)
    stop.signal.addEventListener('abort',cancel,{once:true})
    const timer=setTimeout(()=>stop.abort(Error('timeout: '+phase+' '+owner)),timeout)
    try {
      const reply=await k.send(grant,owner,{messages:[{role:'user',content}],max_tokens:32})
      const r=lane.calls[index]
      const {input,output,cached}=r.usage
      if(!input || !output || cached===undefined || cached<0 || cached>input || input+output>ctx || (owner==='reader' && input!==book.size))
        throw Error('invalid usage or prompt count drift: '+phase+' '+String(input))
      if(r.firstContentAt===null || r.doneAt===null || !r.events.length) throw Error('missing stream timing')
      const at=r.events[0].at
      const row:Row={owner,phase,sent:at-epoch,firstMs:r.firstContentAt-at,
        gapMs:r.longestGapMs,totalMs:r.doneAt-at,input,output,cached,exact:reply.text.trim()===expected}
      rows.push(row)
      return row
    } catch(err) {
      const why=stop.signal.reason ?? (lane.calls[index]?.error ? Error(phase+' '+owner+': '+lane.calls[index].error) : err)
      stop.abort(why)
      throw why
    } finally {
      clearTimeout(timer)
      stop.signal.removeEventListener('abort',cancel)
      cancel()
    }
  }
  const short=(owner:string,phase:Phase)=>{
    // Independent markers: returning one history to the wrong caller must be detectable.
    const expected='The code for this desk is '+[153,814,352,663,247,915,478][owners.indexOf(owner)]+'.'
    return ask(owner,phase,expected+'\n'+
      Array.from({length:180},(_,j)=>owner+' entry '+j+' closed.').join('\n')+
      '\nCopy only the first sentence exactly, including its period.',expected)
  }
  for(const owner of owners) report(await short(owner,'prime'))
  for(const owner of owners) report(await short(owner,'control'))
  const batch=[ask('reader','fresh',book.first,'739 641 823'), ...owners.map(async(owner,i)=>{
    await pause((i+1)*step,undefined,{signal:stop.signal})
    return short(owner,'during')
  })]
  const finished=await Promise.allSettled(batch)
  stop.signal.throwIfAborted()
  const [read,...others]=finished.map(r=>{if(r.status==='rejected')throw r.reason;return r.value})
  report(read)
  for(const row of others){
    row.beforeFirst=row.sent>=read.sent && row.sent<read.sent+read.firstMs
    report(row)
  }
  for(const owner of owners) report(await short(owner,'after'))
  report(await ask('reader','repeat',book.first,'739 641 823'))
  report(await ask('reader','correction',book.changed,'739 285 823'))
  return rows
}

// Distinguish missing experimental conditions from wrong answers. A shared
// prefix is an upper bound, not a checkpoint guaranteed at every token.
export function evidence(rows:Row[], book:Register, mode:'solo'|'mixed') {
  const overlaps=rows.filter(r=>r.phase==='during' && r.beforeFirst).length
  const repeatFull=rows.some(r=>r.phase==='repeat' && r.cached===book.size)
  const correction=rows.find(r=>r.phase==='correction')!
  const correctionUnrestored=book.shared-correction.cached
  const shortFull=rows.filter(r=>r.phase==='after' && r.cached===r.input).length
  const full=(phase:Phase)=>rows.filter(r=>r.phase===phase && r.cached===r.input).length
  const controls=full('control'), during=full('during')
  const mixedSeen=mode==='solo'||(overlaps===7 && controls===7 && during===7 && shortFull===7)
  const complete=mixedSeen && repeatFull && correctionUnrestored>=0 && correction.cached>0
  return {overlaps,controls,during,shortFull,repeatFull,correctionUnrestored,complete,
    answersExact:rows.every(r=>r.exact)}
}

async function main() {
  const [mode,c,n,gguf,...extra]=process.argv.slice(2)
  if(!gguf||extra.length||!['prepare','solo','mixed'].includes(mode))
    throw Error('usage: context.ts prepare|solo|mixed CTX SIZE GGUF')
  const ctx=Number(c),size=Number(n)
  validateCase(ctx,size)
  const builder=fileURLToPath(new URL('../../target/debug/examples/context_register',import.meta.url))
  const book:Register=JSON.parse(execFileSync(builder,[gguf,String(size)],{encoding:'utf8',maxBuffer:4000000,timeout:90000}))
  if(book.size!==size)throw Error('fixture size drift')
  console.log(JSON.stringify({mode,ctx,size,positions:book.positions,shared:book.shared}))
  if(mode==='prepare')return
  const timeout = size===500000 ? 1800000 : 900000
  const rows=await trial(book,ctx,mode==='solo'?'solo':'mixed',{send:trialFetch,timeout,report:r=>console.log(JSON.stringify(r))})
  const result=evidence(rows,book,mode==='solo'?'solo':'mixed')
  console.log(JSON.stringify(result))
  if(!result.answersExact)process.exitCode=1
  else if(!result.complete)process.exitCode=3
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))
  main().catch(e=>{console.error('context trial:',e.message);process.exitCode=2})
