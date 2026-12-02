import test from 'node:test'
import assert from 'node:assert/strict'
import * as routes from '../src/handoff.js'
import { createHandoff, resolveHandoffTarget } from '../src/handoff.js'

const active = { connectionId: 'review', profile: 'default' }
const session = {
  mounted: { storedSessionId: 'saved', sessionId: 'running' },
  focusedStored: 'saved', focusedRuntime: 'running', primaryRuntime: 'main',
  active, owner: active, gateway: 'open', matchingComposers: 1, visible: true
}

test('addresses only the uniquely mounted, focused composer for the active connection and Profile', () => {
  assert.equal(resolveHandoffTarget(session).address, 'running')
  for (const changes of [
    { gateway: 'closed' }, { visible: false }, { matchingComposers: 2 }, { matchingComposers: 0 },
    { owner: null }, { owner: { ...active, profile: 'review-b' } },
    { owner: { ...active, connectionId: 'elsewhere' } },
    { focusedRuntime: 'stale' }, { focusedStored: 'another' },
    { mounted: { storedSessionId: 'saved', sessionId: null } }
  ]) assert.equal(resolveHandoffTarget({ ...session, ...changes }), null)
  const blank = {
    ...session, mounted: {}, focusedStored: null, focusedRuntime: null, primaryRuntime: null, owner: null
  }
  assert.equal(resolveHandoffTarget(blank)?.address, 'new')
  assert.equal(resolveHandoffTarget({ ...blank, owner: active })?.address, 'new')
  assert.equal(resolveHandoffTarget({ ...blank, mounted: null }), null)
  assert.equal(resolveHandoffTarget({ ...session, owner: null, primaryRuntime: 'running' })?.address, 'running')
  assert.equal(resolveHandoffTarget({ ...session, mounted: { storedSessionId: 'new', sessionId: 'running' }, focusedStored: 'new' }), null)
  assert.equal(resolveHandoffTarget({ ...blank, primaryRuntime: 'switching' }), null)
})

test('blocks concurrent and repeated unchanged dispatch, preserves uncertainty across a route transition', async () => {
  let target = resolveHandoffTarget(session)
  let settle
  const calls = []
  const handoff = createHandoff((...args) => {
    calls.push(args)
    return new Promise(done => { settle = done })
  })
  const send = (doc = 'draft-A', text = '**Draft**') => handoff.run(doc, text, () => target)
  const first = send()
  assert.equal(await send('draft-B'), 'busy')
  target = resolveHandoffTarget({ ...session, primaryRuntime: 'other' })
  settle(true)
  assert.equal(await first, 'unconfirmed')
  assert.equal(await send(), 'unconfirmed')
  assert.deepEqual(calls, [['running', '**Draft**', { mode: 'block' }]])
  const edited = send('draft-A', 'edited')
  settle(true)
  assert.equal(await edited, 'confirmed')
  assert.equal(await send('draft-A', 'edited'), 'confirmed')
  assert.equal(calls.length, 2)
})

test('keeps negative, rejected, and missing acknowledgements unconfirmed without retry', async () => {
  const target = resolveHandoffTarget(session)
  for (const reply of [() => false, () => { throw Error('offline') }, () => new Promise(() => {})]) {
    let calls = 0
    const handoff = createHandoff(() => { calls++; return reply() }, 5)
    assert.equal(await handoff.run('draft', 'text', () => target), 'unconfirmed')
    assert.equal(await handoff.run('draft', 'text', () => target), 'unconfirmed')
    assert.equal(handoff.previous('draft', 'text'), 'unconfirmed')
    assert.equal(calls, 1)
    assert.equal(await handoff.run('empty', 'text', () => null), 'unavailable')
  }
})

test('counts visible panes sharing the SDK address, including the new-chat address', () => {
  const pane = (address, visible = true) => ({ address, isVisible: () => visible })
  const panes = [pane('left'), pane('right'), pane('left', false), pane('new')]
  assert.equal(routes.countVisibleAddress(panes, 'left'), 1)
  assert.equal(routes.countVisibleAddress(panes, 'right'), 1)
  assert.equal(routes.countVisibleAddress([...panes, pane('left')], 'left'), 2)
  assert.equal(routes.countVisibleAddress([...panes, pane('new')], 'new'), 2)
})
