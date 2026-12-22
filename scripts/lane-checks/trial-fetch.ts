// Only the isolated measurement. The Tessera grant's abort signal owns the deadline.
// No pool, redirects, retry, global client settings or five-minute body-idle timer.
import http from 'node:http'
import { Readable } from 'node:stream'
import { TEST_BASE, TEST_CHAT, type Fetch } from './stream-provider.ts'

function diagnostic(phase:'headers'|'body', err:NodeJS.ErrnoException) {
  const code = err.code && /^[A-Z0-9_]{1,60}$/.test(err.code) ? err.code : 'UNKNOWN'
  console.error(JSON.stringify({phase, code}))
}

export const trialFetch: Fetch = async (url, init) => {
  const { method, body, signal } = init
  if (!signal || init.redirect !== 'manual') throw Error('missing cancellation or redirect protection')
  if (url === TEST_BASE+'/v1/models' && method === 'GET') return fetch(url, init)
  if (url !== TEST_CHAT || method !== 'POST' || typeof body !== 'string') throw Error('not an isolated trial')
  signal.throwIfAborted()
  const headers = new Headers(init.headers)
  const fields:Record<string,string> = {'content-length':String(Buffer.byteLength(body))}
  for (const key of ['content-type','accept','x-gw-agent']) {
    const val=headers.get(key)
    if (val!==null) fields[key]=val
  }
  return new Promise((resolve,reject)=>{
    let received=false
    const req=http.request(TEST_CHAT,{method,headers:fields,agent:false,timeout:0,signal},res=>{
      received=true
      res.on('error',err=>{ if(!signal.aborted) diagnostic('body',err) })
      const status=res.statusCode ?? 500
      if(status!==200){
        res.resume()
        resolve(new Response(null,{status}))
        return
      }
      resolve(new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>,{
        status,headers:{'content-type':res.headers['content-type'] ?? ''}
      }))
    })
    req.on('error',err=>{
      if (!received && !signal.aborted) diagnostic('headers',err)
      reject(err)
    })
    req.end(body)
  })
}
