// The host may remove composer.top while its Settings overlay is open.
// Hold only the departing panel, scoped to the original chat and draft owner.
function routePath(hash) {
  return hash.replace(/^#/, '').split(/[?#]/, 1)[0] || '/'
}

function settingsRoute(hash) {
  return /^\/settings(?:\/|$)/.test(routePath(hash))
}

export function createDraftTransfer() {
  let settings
  const sessions = new Map()
  return {
    park(hash, state) {
      const draft = state?.draft
      if (!draft) return
      if (settingsRoute(hash)) {
        settings = state
        return
      }
      if (!draft.resumeKey) return
      if (state.expanded) {
        // Keep presentation only. Panel loads the latest rich document (or
        // pending save) on return, including changes made by another writer.
        const { height, showMarkdown } = draft.presentation
        sessions.set(draft.resumeKey, { ...state, draft: { ...draft, presentation: { height, showMarkdown } } })
      } else {
        sessions.delete(draft.resumeKey)
      }
    },
    take(hash, identity, resumeKey) {
      if (settingsRoute(hash)) return null
      if (settings && routePath(hash) !== routePath(settings.route)) settings = null
      if (!identity) return null
      if (settings) {
        const previous = settings
        settings = null
        if (previous.draft.identity === identity && (previous.draft.prefix || resumeKey === previous.draft.key)) return previous
      }
      const saved = sessions.get(resumeKey)
      if (!saved || saved.draft.identity !== identity) return null
      sessions.delete(resumeKey)
      return saved
    }
  }
}
