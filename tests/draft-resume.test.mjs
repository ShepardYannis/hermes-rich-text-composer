import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveDraftScope } from '../src/drafts.js'
import { createDraftTransfer } from '../src/settings-draft.js'

const first = { connectionId: 'local', profile: 'default' }
const second = { connectionId: 'local', profile: 'work' }
const remote = { connectionId: 'remote', profile: 'default' }
const route = '#/sessions/shared'
const signals = { session: 'shared', focusedRuntime: 'runtime', primaryRuntime: 'runtime' }

function scope(active, changes = {}) {
  return resolveDraftScope({ ...signals, active, owner: active, ...changes })
}

function panel(scope, expanded = true) {
  return {
    draft: { ...scope, key: scope.key ?? scope.prefix + 'random', presentation: { height: 190 } },
    expanded, notice: '', route
  }
}

test('returning to each verified established session resumes its expanded panel exactly once', () => {
  const transfer = createDraftTransfer()
  const a = scope(first)
  const b = scope(second)
  transfer.park('#/new', panel(a))
  transfer.park('#/new', panel(b))
  assert.equal(transfer.take(route, scope(remote).identity, scope(remote).resumeKey), null)
  assert.equal(transfer.take(route, b.identity, b.resumeKey)?.draft.key, '["local","work","shared"]')
  assert.equal(transfer.take(route, a.identity, a.resumeKey)?.draft.key, '["local","default","shared"]')
  assert.equal(transfer.take(route, a.identity, a.resumeKey), null)
})

test('ambiguous owner, inactive owner, and closed gateway cannot authorize a profile resume', () => {
  const transfer = createDraftTransfer()
  const verified = scope(first)
  transfer.park('#/new', panel(verified))
  for (const unverified of [scope(first, { owner: null }), scope(second, { owner: first }), scope(first, { focusedRuntime: null })]) {
    assert.equal(unverified?.resumeKey ?? null, null)
    assert.equal(transfer.take(route, unverified?.identity, unverified?.resumeKey), null)
  }
  assert.equal(transfer.take(route, verified.identity, verified.resumeKey)?.expanded, true)
})

test('fresh drafts and manually collapsed panels stay closed after profile navigation', () => {
  for (const state of [panel(scope(first, { session: null, primaryRuntime: null, focusedRuntime: null })), panel(scope(first), false)]) {
    const transfer = createDraftTransfer()
    transfer.park('#/new', state)
    assert.equal(transfer.take(route, state.draft.identity, state.draft.resumeKey), null)
  }
})

test('an ambiguous historical session cannot take another independent panel in the same profile', () => {
  const old = scope(first, { owner: null })
  const other = scope(first, { owner: null, session: 'other' })
  assert.notEqual(old.identity, other.identity)
  assert.equal(other.key, null)
  assert.notEqual(other.identity, scope(first, { session: null }).identity)
})
