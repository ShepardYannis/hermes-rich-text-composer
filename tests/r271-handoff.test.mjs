import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandoff } from '../src/handoff.js'
const target = () => ({ address: 'room', signature: 'owner/room' })

test('confirmation requires a matching full readback before another transaction can begin', async () => {
  let native = 'existing'
  const handoff = createHandoff(async (_,text) => { native += '\n\n' + text; return true }, 100, () => native)
  assert.equal(await handoff.run('doc','text',target),'confirmed')
  handoff.finish('doc')
  assert.equal(await handoff.run('doc','text',target),'confirmed')
  assert.equal(native, 'existing\n\ntext\n\ntext')
})

test('missing readback, trim risk and partial writes preserve uncertainty', async () => {
  for (const [before,text,count] of [[null,'text',0],['',' text ',0],['old','text',1]]) {
    let calls = 0
    const handoff = createHandoff(() => { calls++; return true },100,() => before)
    assert.equal(await handoff.run('doc',text,target),'unconfirmed')
    assert.equal(await handoff.run('doc',text,target),'unconfirmed')
    assert.equal(calls,count)
  }
})
