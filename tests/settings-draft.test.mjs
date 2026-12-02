import assert from 'node:assert/strict'
import test from 'node:test'
import { createDraftTransfer } from '../src/settings-draft.js'

test('Settings round trip hands the same scoped draft and presentation back exactly once', () => {
  const transfer = createDraftTransfer()
  const draft = { identity: 'local/review-b/chat', prefix: 'independent:scope:', key: 'original-random-key', presentation: { height: 193 } }
  const value = { draft, expanded: false, route: '#/chat?tab=1' }
  transfer.park('#/settings?tab=config:appearance', value)
  assert.equal(transfer.take('#/settings?tab=config:appearance', draft.identity), null)
  assert.equal(transfer.take('#/chat', null), null)
  assert.equal(transfer.take('#/chat', draft.identity), value)
  assert.equal(transfer.take('#/chat', draft.identity), null)
})

test('ordinary navigation and different routes or Profiles cannot claim a parked draft', () => {
  const draft = { identity: 'local/profile-a/id' }
  for (const [from, to, target] of [
    ['#/capabilities', '#/id', draft.identity],
    ['#/settings', '#/other', draft.identity],
    ['#/settings', '#/id', 'local/profile-b/id']
  ]) {
    const transfer = createDraftTransfer()
    transfer.park(from, { draft, route: '#/id', expanded: true })
    assert.equal(transfer.take(to, target), null)
    assert.equal(transfer.take('#/id', draft.identity), null)
  }
})

test('settings cannot automatically reopen an established draft without a verified owner', () => {
  const transfer = createDraftTransfer()
  const draft = { identity: 'local/profile-a/shared', key: 'shared', presentation: {} }
  const value = { draft, expanded: true, route: '#/id' }
  transfer.park('#/settings', value)
  assert.equal(transfer.take('#/id', draft.identity, null), null)
})
