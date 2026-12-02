import test from 'node:test'
import assert from 'node:assert/strict'
import { createDraftStore, draftKey, independentPrefix } from '../src/drafts.js'

const owner = { connectionId: 'local', profile: 'default' }
const prefix = independentPrefix(owner)
const id = prefix + 'first'
const source = { revision: 1, writer: 'writer-a', doc: { type: 'doc' }, title: 'Retained title', attempt: 'attempted Markdown' }
const completed = { revision: 2, writer: 'writer-a', title: '', completed: true }

function fixture() {
  const data = new Map()
  const blocked = new Set()
  const storage = {
    get: (key, fallback) => structuredClone(data.get(key) ?? fallback),
    set(key, value) {
      if (blocked.has(key)) throw new Error('Isolated write failure')
      data.set(key, structuredClone(value))
    }
  }
  return { data, blocked, reopen: () => createDraftStore(storage) }
}

test('document write failure retains the original title, body and attempt across restart', () => {
  const { blocked, reopen } = fixture()
  assert.ok(reopen().save(id, source, null))
  blocked.add('r2-draft:' + id)
  assert.equal(reopen().save(id, completed, 1), false)
  assert.deepEqual(reopen().load(id), source)
  assert.deepEqual(reopen().recent(prefix), [{ id, title: source.title }])
})

test('an index write failure during first save still permits discovery after restart', () => {
  const { blocked, reopen } = fixture()
  blocked.add('r2-recent:' + prefix)
  assert.ok(reopen().save(id, source, null))
  assert.deepEqual(reopen().recent(prefix), [{ id, title: source.title }])
  assert.deepEqual(reopen().load(id), source)
  assert.ok(reopen().save(id, completed, 1))
  assert.deepEqual(reopen().recent(prefix), [])
})

test('legacy index titles, duplicate IDs, completed and out-of-scope records cannot override the document', () => {
  const { data, reopen } = fixture()
  const other = { ...owner, profile: 'review-b' }
  const otherPrefix = independentPrefix(other)
  const otherId = otherPrefix + 'first'
  const scopeSession = draftKey(owner,'same-id')
  const otherSession = draftKey(other,'same-id')
  assert.ok(reopen().save(id, source, null))
  for (const key of [otherId,scopeSession,otherSession]) {
    assert.ok(reopen().save(key,{ ...source,title:key },null))
  }
  data.set('r2-recent:' + prefix, [
    {id, title:''}, {id,title:'stale'}, {id:prefix+'missing',title:'missing'},
    {id:otherId,title:'wrong profile'}, {id:scopeSession,title:'session'}
  ])
  assert.deepEqual(reopen().recent(prefix), [{id, title:source.title}])
  assert.ok(reopen().save(id,completed,1))
  assert.deepEqual(reopen().recent(prefix), [])
  assert.deepEqual(reopen().recent(otherPrefix), [{id:otherId, title:otherId}])
  for (const key of [otherId,scopeSession,otherSession]) assert.equal(reopen().load(key).title,key)
})

test('silent index rejection, failed reads and unsupported legacy values leave old entries intact', () => {
  const primary = 'r2-recent:' + prefix
  const backup = 'r2-recent-fallback:' + prefix
  for (const failure of ['silent', 'read', 'shape']) {
    const old = prefix + 'older'
    const oldIndex = failure === 'shape' ? { unknownFormat: true } : [{ id: old, title: 'legacy' }]
    const memory = new Map([[primary, oldIndex], ['r2-draft:' + old, { ...source, title: 'Earlier' }]])
    const storage = {
      get(key, absent) {
        if (key === primary && failure === 'read') throw new Error('Unavailable')
        return memory.get(key) ?? absent
      },
      set(key, value) {
        if (key === primary && failure === 'silent') return
        memory.set(key,value)
      }
    }
    assert.ok(createDraftStore(storage).save(id,source,null))
    assert.deepEqual(memory.get(primary),oldIndex)
    assert.equal(memory.get(backup)[0].id,id)
    assert.ok(createDraftStore(storage).recent(prefix).some(row => row.id === id && row.title === source.title))
    assert.equal(createDraftStore(storage).load(old).title,'Earlier')
  }
})

test('refusing all index writes leaves no orphan body and permits a safe retry', () => {
  const { data, blocked, reopen } = fixture()
  blocked.add('r2-recent:' + prefix)
  blocked.add('r2-recent-fallback:' + prefix)
  assert.equal(reopen().save(id,source,null),false)
  assert.equal(data.size,0)
  blocked.clear()
  assert.ok(reopen().save(id,source,null))
  assert.deepEqual(reopen().recent(prefix),[{id,title:source.title}])
})

test('explicit recovery of an ambiguous session copies its scoped document without modifying the original', async () => {
  const { recoverableDrafts, recoverDraftId } = await import('../src/drafts.js')
  const store = fixture().reopen()
  const pending = new Map()
  const recoveryKey = draftKey(owner, 'shared')
  const scope = { prefix, recoveryKey }
  assert.ok(store.save(recoveryKey, source, null))
  assert.deepEqual(recoverableDrafts(store, pending, prefix, recoveryKey), [{ id: recoveryKey, title: source.title }])
  const id = recoverDraftId(store, pending, scope, recoveryKey, () => 'copy')
  assert.equal(id, prefix + 'copy')
  assert.deepEqual(store.load(id).doc, source.doc)
  assert.equal(store.load(id).title, source.title)
  assert.deepEqual(store.load(recoveryKey), source)
  const foreign = { connectionId: 'local', profile: 'review-b' }
  assert.equal(recoverDraftId(store, pending, { prefix: independentPrefix(foreign), recoveryKey: draftKey(foreign, 'shared') }, recoveryKey, () => 'unused'), null)
  assert.ok(store.save(recoveryKey, completed, 1))
  assert.equal(recoverDraftId(store, pending, scope, recoveryKey, () => 'unused'), null)
})
