import assert from 'node:assert/strict'
import test from 'node:test'
import { createDraftStore } from '../src/drafts.js'

test('restart preserves an uncertain attempt and excludes only the completed independent draft', () => {
  const disk = new Map()
  const storage = { get: (k,fallback) => disk.get(k) ?? fallback, set: (k,v) => disk.set(k, structuredClone(v)) }
  const prefix = 'independent:["connection","profile"]:'
  const id = prefix + 'current'
  const legacy = prefix + 'legacy'
  const source = { revision: 1, writer: 'panel', title: 'hello', doc: { type: 'doc' }, attempt: 'hello' }
  const store = createDraftStore(storage)
  assert.ok(store.save(legacy, { revision: 2, writer: 'older', title: 'legacy draft' }, null))
  assert.ok(store.save(id, source, null))
  assert.deepEqual(createDraftStore(storage).load(id), source)
  assert.ok(store.save(id, { revision: 2, writer: 'panel', title: '', completed: true }, 1))
  assert.equal(store.save(id, { ...source, revision: 3 }, 1), false)
  assert.deepEqual(createDraftStore(storage).recent(prefix).map(x => x.id), [legacy])
  assert.equal(store.load(id).doc, undefined)
})
