import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandoff } from '../src/handoff.js'
import { createDraftStore } from '../src/drafts.js'

test('lost acknowledgement after append and a route switch both leave an uncertain attempt', async () => {
  for (const mode of ['lost','switch','mismatch']) {
    let signature='A'
    let native=''
    let calls=0
    const adapter=createHandoff(async (_,text) => {
      calls++
      native=text
      if (mode==='lost') return new Promise(() => {})
      if (mode==='switch') signature='B'
      if (mode==='mismatch') native+=' parallel edit'
      return true
    },15,()=>native)
    const send=()=>adapter.run('owned','synthetic',()=>({address:'id',signature}))
    assert.equal(await send(),'unconfirmed')
    assert.ok(native.startsWith('synthetic'))
    assert.equal(await send(),'unconfirmed')
    assert.equal(calls,1)
  }
})

test('failure writing the completion record leaves the durable attempt recoverable on reopen', () => {
  const data=new Map()
  let fail=false
  const storage={get:(k,d)=>data.get(k)??d,set:(k,v)=>{
    if(fail) throw new Error('synthetic write failure')
    data.set(k,structuredClone(v))
  }}
  const store=createDraftStore(storage)
  const original={revision:1,writer:'panel',doc:{type:'doc'},attempt:'synthetic',title:'synthetic'}
  assert.ok(store.save('owned',original,null))
  fail=true
  assert.equal(store.save('owned',{revision:2,writer:'panel',completed:true,title:''},1),false)
  assert.deepEqual(createDraftStore(storage).load('owned'),original)
})
