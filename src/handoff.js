const sameOwner = (first, second) => first?.connectionId === second.connectionId && first?.profile === second.profile

export function countVisibleAddress(mounts, address) {
  return Array.from(mounts).filter(mount => mount.address === address && mount.isVisible()).length
}

export function resolveHandoffTarget({ mounted, focusedStored, focusedRuntime, primaryRuntime, active, owner, gateway, matchingComposers, visible }) {
  if (!mounted || !visible || gateway !== 'open' || !active?.connectionId || !active?.profile || matchingComposers !== 1) return null
  const stored = mounted?.storedSessionId ?? null
  const runtime = mounted?.sessionId ?? null
  if (owner && !sameOwner(owner, active)) return null
  if (stored == null && runtime == null && focusedStored == null && focusedRuntime == null && primaryRuntime == null) {
    return { address: 'new', signature: JSON.stringify([active.connectionId, active.profile, 'new']) }
  }
  if (!stored || stored === 'new' || !runtime || runtime === 'new' || (!owner && primaryRuntime !== runtime)) return null
  if (stored !== focusedStored || runtime !== focusedRuntime) return null
  return { address: runtime, signature: JSON.stringify([active.connectionId, active.profile, stored, runtime, primaryRuntime]) }
}

export function createHandoff(insertText, timeoutMs = 8000, readDraft) {
  const attempts = new Map()
  let busy = false

  function previous(documentId, text) {
    const attempt = attempts.get(documentId)
    return attempt?.text === text ? attempt.outcome : undefined
  }

  return {
    previous,
    finish(id) { attempts.delete(id) },
    async run(documentId, text, readTarget) {
      if (busy) return 'busy'
      const replay = previous(documentId, text)
      if (replay) return replay
      const target = readTarget()
      if (!target || !text.trim()) return 'unavailable'
      busy = true
      let outcome = 'unconfirmed'
      let timer
      try {
        const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs) })
        let before
        if (readDraft) {
          before = await Promise.race([readDraft(target.address), timeout])
          if (typeof before !== 'string' || readTarget()?.signature !== target.signature || text !== text.trim()) return outcome
        }
        let accepted = await Promise.race([insertText(target.address, text, { mode: 'block' }), timeout])
        if (accepted === true && readDraft && readTarget()?.signature === target.signature) {
          const separator = before && !before.endsWith('\n') ? '\n\n' : ''
          accepted = await Promise.race([readDraft(target.address), timeout]) === before + separator + text
        }
        if (accepted === true && readTarget()?.signature === target.signature) outcome = 'confirmed'
      } catch {
        // The host may have applied the edit before losing the acknowledgement.
      } finally {
        clearTimeout(timer)
        attempts.set(documentId, { text, outcome })
        busy = false
      }
      return outcome
    }
  }
}

export function createCompositionGuard() {
  const listeners = new Set()
  let blocked = false
  let detach

  function update(next) {
    if (blocked === next) return
    blocked = next
    for (const notify of listeners) notify(next)
  }

  return {
    blocked: () => blocked,
    listen(document, notify) {
      if (!detach) {
        const window = document.defaultView
        let target
        let frame
        const start = event => {
          window.cancelAnimationFrame(frame)
          target = event.target
          update(true)
        }
        const finish = event => {
          if (target !== event.target) return
          window.cancelAnimationFrame(frame)
          frame = window.requestAnimationFrame(() => {
            frame = window.requestAnimationFrame(() => {
              target = null
              update(false)
            })
          })
        }
        document.addEventListener('compositionstart', start, true)
        document.addEventListener('compositionend', finish, true)
        document.addEventListener('focusout', finish, true)
        detach = () => {
          document.removeEventListener('compositionstart', start, true)
          document.removeEventListener('compositionend', finish, true)
          document.removeEventListener('focusout', finish, true)
          window.cancelAnimationFrame(frame)
          update(false)
        }
      }
      listeners.add(notify)
      notify(blocked)
      return () => {
        listeners.delete(notify)
        if (!listeners.size) {
          detach()
          detach = null
        }
      }
    }
  }
}
