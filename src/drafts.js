const namespace = 'r2-draft:'
const recentKey = 'r2-recent:'
const fallbackKey = 'r2-recent-fallback:'

function scopedOwner(owner) {
  return owner?.connectionId && owner.profile ? [owner.connectionId, owner.profile] : null
}

export function draftKey(owner, sessionId) {
  const scope = scopedOwner(owner)
  if (!scope || !sessionId || sessionId === 'new') return null
  return JSON.stringify([...scope, sessionId])
}

export function independentPrefix(owner) {
  return 'independent:' + JSON.stringify(scopedOwner(owner)) + ':'
}

export function resolveDraftScope({ owner, active, session, focusedRuntime, primaryRuntime }) {
  const established = Boolean(session && session !== 'new')
  const live = scopedOwner(active)
  const focused = scopedOwner(owner)
  if (!live || (owner && (!focused || focused[0] !== live[0] || focused[1] !== live[1]))) return null
  // A focused primary can host an independent editor, but does not prove the
  // profile of a stored session during a gateway transition.
  if (established && !focused && (!focusedRuntime || focusedRuntime !== primaryRuntime)) return null
  const sessionKey = established ? draftKey(active, session) : null
  const key = focused ? sessionKey : null
  const prefix = key ? null : independentPrefix(active)
  const recoveryKey = key ? null : sessionKey
  return {
    key, prefix, recoveryKey, profile: active.profile, resumeKey: focusedRuntime ? key : null,
    identity: JSON.stringify([live, key ?? prefix, recoveryKey])
  }
}

export function createDraftStore(storage) {
  const load = id => {
    try {
      return storage?.get(namespace + id, null) ?? null
    } catch {
      return null
    }
  }

  // Storage cannot enumerate keys. Reserve a way to find a new document
  // before writing it. A failed index read must never trigger a replacement.
  function readIndex(key) {
    try {
      const entries = storage?.get(key, [])
      return Array.isArray(entries) ? entries : null
    } catch {
      return null
    }
  }

  function register(key, entry) {
    const entries = readIndex(key)
    if (!entries) return false
    if (entries[0]?.id === entry.id) return true
    try {
      storage.set(key, [entry, ...entries.filter(item => item?.id !== entry.id)])
    } catch {
      // A failed promotion can leave the existing entry in place.
    }
    return readIndex(key)?.some(item => item?.id === entry.id) ?? false
  }

  function recent(prefix) {
    if (!prefix) return []
    const records = new Map()
    for (const key of [recentKey + prefix, fallbackKey + prefix]) {
      for (const item of readIndex(key) ?? []) {
        if (typeof item?.id !== 'string' || !item.id.startsWith(prefix) || records.has(item.id)) continue
        const draft = load(item.id)
        if (draft && !draft.completed) {
          records.set(item.id, { id: item.id, title: draft.title ?? item.title ?? '' })
        }
      }
    }
    return [...records.values()]
  }

  return {
    load,
    recent,
    save(id, snapshot, baseline) {
      if (!storage) return false
      try {
        const stored = storage.get(namespace + id, null)
        const previous = stored?.revision ?? null
        if ((baseline !== undefined && baseline !== previous) || (previous ?? -1) >= snapshot.revision) return false
        if (!snapshot.completed && id.startsWith('independent:')) {
          const prefix = id.slice(0, id.lastIndexOf(':') + 1)
          const entry = { id, title: stored?.title ?? snapshot.title ?? '' }
          if (!register(recentKey + prefix, entry) && !register(fallbackKey + prefix, entry)) return false
        }
        storage.set(namespace + id, snapshot)
        const saved = load(id)
        return saved?.revision === snapshot.revision && saved.writer === snapshot.writer
      } catch {
        return false
      }
    }
  }
}
function historicalSnapshot(store, pending, id) {
  if (!id) return null
  const stored = store.load(id)
  const queued = pending.get(id)
  const current = queued && queued.baseline === (stored?.revision ?? null) ? queued.snapshot : stored
  return current?.doc && !current.completed ? current : null
}

export function recoverableDrafts(store, pending, prefix, recoveryKey) {
  if (!prefix) return []
  const drafts = new Map(store.recent(prefix).map(item => [item.id, item]))
  for (const [id, { snapshot }] of pending) {
    if (id.startsWith(prefix)) drafts.set(id, { id, title: snapshot.title })
  }
  const historical = historicalSnapshot(store, pending, recoveryKey)
  if (historical) drafts.set(recoveryKey, { id: recoveryKey, title: historical.title })
  return [...drafts.values()]
}

export function recoverDraftId(store, pending, scope, selected, mintId) {
  if (!scope?.prefix || !selected) return null
  if (selected === scope.recoveryKey) {
    // Explicit recovery into an independent copy leaves the historical record
    // untouched. Only switch to the copy after its first write is verified.
    const snapshot = historicalSnapshot(store, pending, selected)
    if (!snapshot) return null
    const id = scope.prefix + mintId()
    const copy = { ...snapshot, revision: 1, writer: mintId() }
    return store.save(id, copy, null) ? id : null
  }
  return recoverableDrafts(store, pending, scope.prefix).some(item => item.id === selected) ? selected : null
}
