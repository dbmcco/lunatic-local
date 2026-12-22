import test from 'node:test'
import assert from 'node:assert/strict'
import { trial, MODEL, validateCase } from './context.ts'
import { TEST_BASE, TEST_CHAT, type Fetch } from './stream-provider.ts'

function fixture() {
  return {size: 250000, positions: [12500,125000,237500], shared: 125003,
    first: 'Jetty = 641', changed: 'Jetty = 285'}
}

function server(o: { drift?: number; stale?: boolean; cap?: number; missing?: boolean; hang?: boolean } = {}) {
  const requests:string[] = []
  const send:Fetch = async (url, init) => {
    assert.equal(init.redirect, 'manual')
    if (url === TEST_BASE+'/v1/models')
      return Response.json({data:[{id:MODEL, owned_by:'lunatic-local', max_model_len:o.cap ?? 262144}]})
    assert.equal(url, TEST_CHAT)
    const req = JSON.parse(String(init.body))
    const message = req.messages.at(-1).content
    const long = message.includes('Jetty')
    requests.push(long ? message : 'short')
    if (o.hang) return new Promise((_,reject) => init.signal!.addEventListener('abort',()=>reject(new Error('cancelled'))))
    if (long) await new Promise(r=>setTimeout(r,45))
    const text = !long ? 'The capital of Japan is Tokyo.' : (o.stale || message.endsWith('641') ? '739 641 823' : '739 285 823')
    const usage = {prompt_tokens:long?250000+(o.drift??0):820, completion_tokens:5,
      prompt_tokens_details:{cached_tokens:long?0:800}}
    const lines = [{choices:[{delta:{content:text}}]}, ...(o.missing?[]:[{choices:[],usage}])]
    return new Response(lines.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}})
  }
  return {send, requests}
}
const run = (s:ReturnType<typeof server>, mode:'solo'|'mixed'='solo',timeout=3000) =>
  trial(fixture(),262144,mode,{send:s.send,step:1,timeout})

test('no 250k on the 131k process or unknown context pair',async()=>{
  assert.throws(()=>validateCase(131072,250000))
  assert.throws(()=>validateCase(524288,250000))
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
  assert.equal(rows.length,24)
  assert.equal(new Set(rows.map(r=>r.owner)).size,8)
  assert.equal(rows.filter(r=>r.phase==='during'&&r.beforeFirst).length,7)
  assert.equal(rows.filter(r=>r.phase==='after'&&r.cached===800).length,7)
  assert.ok(rows.every(r=>r.exact))
})
