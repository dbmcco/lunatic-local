import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import { TEST_CHAT } from './stream-provider.ts'
import { trialFetch } from './trial-fetch.ts'

// Redirect only the test double to an ephemeral loopback port. Never contact a model.
test('only a bounded local POST, single attempt, cancellation closes a silent stream',async t=>{
  const {signal}=new AbortController()
  const post={method:'POST',redirect:'manual' as const,body:'{}',signal}
  let calls=0
  const server=http.createServer((req,res)=>{
    calls++
    req.resume()
    if(calls===1){res.writeHead(302,{location:'/again'});res.end();return}
    res.writeHead(200,{'content-type':'text/event-stream'})
    res.write('data: role\n\n')
    if(calls===2)setTimeout(()=>res.end('data: [DONE]\n\n'),80)
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const a=server.address()
  assert(a && typeof a!=='string')
  const request=http.request
  t.mock.method(http,'request',(_url:string,options:http.RequestOptions,cb:(r:http.IncomingMessage)=>void)=>{
    assert.equal(_url,TEST_CHAT)
    assert.equal(options.agent,false)
    assert.equal(options.timeout,0)
    return request('http://127.0.0.1:'+a.port,options,cb)
  })
  await assert.rejects(trialFetch('http://127.0.0.1:8099/v1/chat/completions',post))
  await assert.rejects(trialFetch(TEST_CHAT,{...post,signal:undefined}))
  const redirect=await trialFetch(TEST_CHAT,post)
  assert.equal(redirect.status,302)
  await redirect.body?.cancel()
  assert.equal(await (await trialFetch(TEST_CHAT,post)).text(),'data: role\n\ndata: [DONE]\n\n')
  const stop=new AbortController()
  const reader=(await trialFetch(TEST_CHAT,{...post,signal:stop.signal})).body!.getReader()
  await reader.read()
  const pending=reader.read()
  stop.abort()
  await assert.rejects(pending)
  assert.equal(calls,3)
})
