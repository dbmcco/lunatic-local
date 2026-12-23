import test from 'node:test'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { trial, MODEL, validateCase } from './context.ts'
import { TEST_BASE, TEST_CHAT, type Fetch } from './stream-provider.ts'

function fixture() {
  return {size: 250000, positions: [12500,125000,237500], shared: 125003,
    first: 'Jetty = 641', changed: 'Jetty = 285'}
}

function server(o: { hits?:number[]; answer?: string; drift?: number; stale?: boolean; cap?: number; missing?: boolean; hang?: boolean; cross?:boolean; omitCached?:boolean; fast?:boolean } = {}) {
  const requests:string[] = []
  const bodies:string[]=[]
  const send:Fetch = async (url, init) => {
    assert.equal(init.redirect, 'manual')
    if (url === TEST_BASE+'/v1/models')
      return Response.json({data:[{id:MODEL, owned_by:'lunatic-local', max_model_len:o.cap ?? 262144}]})
    assert.equal(url, TEST_CHAT)
    bodies.push(String(init.body))
    const req = JSON.parse(String(init.body))
    const message = req.messages.at(-1).content
    const long = message.includes('Jetty')
    requests.push(long ? message : 'short')
    if (o.hang) return new Promise((_,reject) => init.signal!.addEventListener('abort',()=>reject(new Error('cancelled'))))
    if (long && !o.fast) await new Promise(r=>setTimeout(r,45))
    const line = message.split('\n')[0]
    const text = !long ? (o.cross ? 'The code for this desk is 153.' : line) : o.answer ?? (o.stale || message.endsWith('641') ? '739 641 823' : '739 285 823')
    const usage = {prompt_tokens:long?250000+(req.messages.length===3?52:0)+(o.drift??0):820, completion_tokens:5,
      prompt_tokens_details:o.omitCached ? {} : {cached_tokens:o.hits?.[requests.length-1] ?? (long?0:800)}}
    const lines = [{choices:[{delta:{content:text}}]}, ...(o.missing?[]:[{choices:[],usage}])]
    return new Response(lines.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}})
  }
  return {send, requests, bodies}
}
const run = (s:ReturnType<typeof server>, mode:'solo'|'mixed'='solo',timeout=3000) =>
  trial(fixture(),262144,mode,{send:s.send,step:1,timeout})

test('no 250k on the 131k process or unknown context pair',async()=>{
  assert.throws(()=>validateCase(131072,250000))
  assert.throws(()=>validateCase(524288,250000))
  validateCase(524288,500000)
  assert.throws(()=>validateCase(262144,500000))
  assert.throws(()=>validateCase(524288,500001))
  validateCase(131072,120000)
  validateCase(262144,120000)
  const s=server({cap:131072})
  await assert.rejects(run(s),/not_isolated/)
  assert.equal(s.requests.length,0)
})
test('usage mismatch and missing data stop the trial, no silent truncation',async()=>{
  for(const s of [server({drift:-1}),server({missing:true})]){
    await assert.rejects(run(s),/usage|count|missing/i)
    assert.equal(s.requests.length,1)
  }
})
test('timeout revokes the request without a retry',async()=>{
  const s=server({hang:true})
  await assert.rejects(run(s,'solo',30),/timeout|revok|abort/i)
  assert.equal(s.requests.length,1)
})
test('a stale reply is distinct from a successful request; never print text',async()=>{
  const s=server({stale:true})
  const rows=await run(s)
  assert.deepEqual(rows.map(r=>r.exact),[true,true,false])
  assert.deepEqual(s.requests,['Jetty = 641','Jetty = 641','Jetty = 285'])
  assert.doesNotMatch(JSON.stringify(rows),/Jetty|739 641/)
})
test('mixed run measures seven actual overlaps, then revisits all histories',async()=>{
  const rows=await run(server(),'mixed')
  assert.equal(rows.length,31)
  assert.equal(rows.filter(r=>r.phase==="prime").length,7)
  assert.equal(new Set(rows.map(r=>r.owner)).size,8)
  assert.equal(rows.filter(r=>r.phase==='during'&&r.beforeFirst).length,7)
  assert.equal(rows.filter(r=>r.phase==='after'&&r.cached===800).length,7)
  assert.ok(rows.every(r=>r.exact))
})
test('one desk reply cannot stand in for seven; a fast reader does not prove overlap',async()=>{
  const rows=await run(server({cross:true,fast:true}),'mixed')
  assert.equal(rows.filter(r=>r.phase==='after'&&!r.exact).length,6)
  assert.equal(rows.filter(r=>r.beforeFirst).length,0)
})
test('missing cache counts cannot be used to establish residency',async()=>{
  await assert.rejects(run(server({omitCached:true})),/cache|usage/)
})
test('a completed run without seven overlaps or exact repeats is not evidence of both',async()=>{
  const {evidence}=await import('./context.ts')
  const rows=await run(server({fast:true}),'mixed')
  const book=fixture()
  const missed=evidence(rows,book,'mixed')
  assert.equal(missed.overlaps,0)
  assert.equal(missed.repeatFull,false)
  assert.equal(missed.shortFull,0)
  assert.equal(missed.complete,false)
  for(const r of rows){
    if (r.phase==='during') r.beforeFirst=true
    if (r.phase==='repeat'||r.owner!=='reader') r.cached=r.input
    if (r.phase==='correction') r.cached=book.shared-30
  }
  const ok=evidence(rows,book,'mixed')
  assert.equal(ok.complete,true)
  const cold=rows.find(r=>r.phase==='fresh')!
  cold.cached=1
  assert.equal(evidence(rows,book,'mixed').complete,false)
  cold.cached=0
  assert.equal(ok.correctionUnrestored,30)
  rows.find(r=>r.phase==='correction')!.cached=book.shared+1
  assert.equal(evidence(rows,book,'mixed').complete,false)
})

test('the length ladder allows measured steps and matched controls only',()=>{
  for(const [ctx,n] of [[262144,121000],[262144,160000],[262144,225000],
    [393216,250000],[393216,275000],[393216,375000],[524288,375000],[524288,450000]])
    validateCase(ctx,n)
  for(const [ctx,n] of [[262144,119000],[262144,160001],[131072,160000],
    [262144,251000],[393216,376000],[524288,501000],[262144,NaN],[300000,250000]])
    assert.throws(()=>validateCase(ctx,n))
})
test('diagnostics report digit order without accepting or saving a nonliteral answer',async()=>{
  for(const [answer,runs,matches] of [
    ['note: 739, 641, 823.',3,[true,true,true]],
    ['739 285 823',3,[true,false,true]],
    ['739 0641 823',3,[true,false,true]],
    ['739 641',2,null],
    ['739 641 823 123',4,null],
    ['no digits',0,null],
  ] as const){
    const rows=await run(server({fast:true,answer}))
    assert.equal(rows[0].exact,false)
    assert.deepEqual(rows[0].digits,{runs,matches})
    assert.ok(!JSON.stringify(rows[0].digits).includes(answer))
  }
})
test('reverse order tests the very same correction cold, with its own expected answer',async()=>{
  const s=server({fast:true})
  const rows=await trial(fixture(),262144,'solo',{send:s.send,order:'reverse'})
  assert.deepEqual(s.requests,['Jetty = 285','Jetty = 285','Jetty = 641'])
  assert.ok(rows.every(r=>r.exact))
  assert.ok(rows.every(r=>r.digits?.matches?.every(Boolean)))
})

test('same follow-up cold and warm, in both directions, with a changed answer',async()=>{
  const {appendEvidence}=await import('./context.ts')
  for(const order of ['original','reverse'] as const){
    const f=fixture(), reverse=order==='reverse'
    const follow={assistant:reverse?'739 285 823':'739 641 823',user:reverse?f.first:f.changed,
      size:250052,shared:249998,assistantEnd:250010}
    const b={...f,follow}
    const cold=server({fast:true}), warm=server({fast:true,hits:[0,250000,249998]})
    const one=await trial(b,262144,'append-cold',{send:cold.send,order})
    const three=await trial(b,262144,'append',{send:warm.send,order})
    assert.deepEqual(three.map(r=>r.phase),['fresh','repeat','append'])
    assert.equal(cold.bodies.length,1)
    assert.equal(cold.bodies[0],warm.bodies[2])
    const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
    assert.equal(one[0].requestSha256,digest(cold.bodies[0]))
    assert.equal(three[2].requestSha256,one[0].requestSha256)
    assert.notEqual(three[2].requestSha256,digest(warm.bodies[1]))
    assert.equal(three[1].requestSha256,undefined)
    assert.deepEqual(JSON.parse(cold.bodies[0]).messages,[
      {role:'user',content:reverse?f.changed:f.first},
      {role:'assistant',content:follow.assistant},{role:'user',content:follow.user}])
    for(const [rows,mode] of [[one,'append-cold'],[three,'append']] as const){
      const result=appendEvidence(rows,b,mode)
      assert.ok(result.complete && result.answersExact)
      assert.equal(result.uncached,mode==='append'?54:250052)
      assert.doesNotMatch(JSON.stringify({rows,result}),/Jetty|739 641|739 285/)
    }
    for(const n of [249997,249999,250010,0]){
      three[2].cached=n
      const observed=appendEvidence(three,b,'append')
      assert.equal(observed.complete,false)
      assert.equal(observed.cachedMinusShared,n-follow.shared)
      assert.equal(observed.cachedMinusAssistantEnd,n-follow.assistantEnd)
    }
    one[0].cached=1
    assert.equal(appendEvidence(one,b,'append-cold').complete,false)
  }
})
test('reject stale follow-ups, bad counts and missing transcript metadata',async()=>{
  const {appendEvidence}=await import('./context.ts')
  const b={...fixture(),follow:{assistant:'739 641 823',user:'Jetty = 285',size:250052,shared:250000,assistantEnd:250010}}
  const s=server({fast:true,stale:true})
  const rows=await trial(b,262144,'append-cold',{send:s.send})
  assert.equal(appendEvidence(rows,b,'append-cold').answersExact,false)
  await assert.rejects(trial(b,262144,'append-cold',{send:server({fast:true,drift:-1}).send}),/usage/)
  const none=server({fast:true})
  await assert.rejects(trial(fixture(),262144,'append',{send:none.send}),/follow/)
  for (const assistantEnd of [0,250000,250052,NaN]) {
    const invalid={...b,follow:{...b.follow,assistantEnd}}
    await assert.rejects(trial(invalid,262144,'append',{send:none.send}),/follow/)
  }
  await assert.rejects(trial(b,262144,'append',{send:none.send,order:'reverse'}),/follow/)
  assert.equal(none.requests.length,0)
})
