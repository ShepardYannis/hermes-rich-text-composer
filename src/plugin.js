import * as sdk from '@hermes/plugin-sdk'
import { createElement as h, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { createDraftStore, recoverableDrafts, recoverDraftId, resolveDraftScope } from './drafts.js'
import { applyLink, clearEditor, createEditor, getFormats, importMarkdown, runFormat } from './editor.js'
import { exportMarkdown, parseMarkdown, schema } from './markdown.js'
import { countVisibleAddress, createCompositionGuard, createHandoff, resolveHandoffTarget } from './handoff.js'
import { bundles, translator } from './locales/index.js'
import { createDraftTransfer } from './settings-draft.js'
import styles from './panel.css'

const pluginId = 'hermes-rich-text-composer'
const useScopedTranslation = sdk.usePluginI18n ?? (() => undefined)
const mintId = () => sdk.randomUuid?.() ?? crypto.randomUUID()

const actions = [
  ['bold', 'bold', 'Alt+Ctrl+B'],
  ['italic', 'italic', 'Ctrl+I'],
  ['link', 'link', 'Alt+Ctrl+K'],
  ['unorderedList', 'list-unordered'],
  ['orderedList', 'list-ordered'],
  ['code', 'code'],
  ['codeBlock', 'file-code'],
  ['quote', 'quote'],
  ['clear', 'clear-all'],
  ['undo', 'discard'],
  ['redo', 'redo']
]
const blocks = ['paragraph', 'h1', 'h2', 'h3']

function Icon({ name }) {
  if (name === 'bold') return h('strong', { 'aria-hidden': true }, 'B')
  if (name === 'italic') return h('em', { 'aria-hidden': true }, 'I')
  return sdk.Codicon ? h(sdk.Codicon, { name, size: '15px', 'aria-hidden': true }) : null
}

function button(name, action, props = {}) {
  return h('button', { type: 'button', onClick: action, ...props }, name)
}

function FormatToolbar({ info, run, composing, onDismiss, t }) {
  const toolbar = useRef(null)
  const [menu, setMenu] = useState(false)
  const [menuLayout, setMenuLayout] = useState({ up: false, height: 140 })
  const { rect, formats } = info
  const block = blocks.find(command => formats[command]) ?? blocks[0]

  useLayoutEffect(() => {
    const node = toolbar.current
    if (!node || !rect) return
    const panel = node.closest('[data-hrtc-panel]').getBoundingClientRect()
    const editor = node.closest('[data-hrtc-panel]').querySelector('.hrtc-editor-shell').getBoundingClientRect()
    const gap = 5
    const x = rect.left + (rect.width - node.offsetWidth) / 2
    const above = rect.top - node.offsetHeight - gap
    const minimum = editor.top + 2
    const maximum = Math.max(minimum, editor.bottom - node.offsetHeight - 2)
    const y = Math.max(minimum, Math.min(maximum, above >= minimum ? above : rect.bottom + gap))
    node.style.left = Math.max(gap, Math.min(panel.width - node.offsetWidth - gap, x - panel.left)) + 'px'
    node.style.top = y - panel.top + 'px'
    const aboveRoom = y - panel.top - gap
    const belowRoom = panel.bottom - y - node.offsetHeight - gap
    const up = belowRoom < 140 && aboveRoom > belowRoom
    setMenuLayout({ up, height: Math.max(24, Math.floor(up ? aboveRoom : belowRoom)) })
  }, [rect, t])

  return h('div', {
    ref: toolbar, className: 'hrtc-tools', 'data-hrtc-toolbar': true, role: 'toolbar',
    'aria-label': t('formatToolbar'),
    onMouseDown: event => { if (event.target.closest('button')) event.preventDefault() },
    onKeyDown: event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (menu) setMenu(false)
      else onDismiss()
    }
  },
  button([t(block), h(Icon, { key: 'chevron', name: 'chevron-down' })], () => setMenu(!menu), {
    'aria-label': t('paragraphStyle'), 'aria-expanded': menu, disabled: composing
  }),
  menu && h('div', {
    className: 'hrtc-block-menu',
    style: {
      [menuLayout.up ? 'bottom' : 'top']: 'calc(100% + 5px)', maxHeight: menuLayout.height
    }
  }, blocks.map(command => button(t(command), () => {
    setMenu(false)
    run(command)
  }, { key: command, 'aria-pressed': command === block[0], disabled: composing }))),
  h('span', { className: 'hrtc-divider', 'aria-hidden': true }),
  actions.map(([command, icon, keys]) => button(sdk.Codicon || /^(bold|italic)$/.test(icon)
    ? h(Icon, { name: icon }) : t(command), () => run(command), {
    key: command, 'data-hrtc-command': command, 'aria-label': t(command),
    'aria-pressed': formats[command], title: t(command) + (keys ? ' (' + keys + ')' : ''),
    disabled: composing
  })))
}

function LinkForm({ range, commit, dismiss, composing, t }) {
  const [url, setUrl] = useState(range.href)
  const [invalid, setInvalid] = useState(false)
  return h('div', {
    role: 'group', className: 'hrtc-link', 'aria-label': t('editLink'),
    onKeyDown: event => {
      const native = event.nativeEvent
      if (composing || native.isComposing || native.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        dismiss()
      }
      if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
        event.preventDefault()
        event.stopPropagation()
        setInvalid(!commit(url, false))
      }
    }
  },
  h('label', null, t('linkAddress'), h('input', {
    autoFocus: true, type: 'text', inputMode: 'url', dir: 'ltr', value: url, required: true, placeholder: 'https://',
    onChange: event => { setUrl(event.target.value); setInvalid(false) }
  })),
  invalid && h('div', { role: 'alert' }, t('invalidLink')),
  h('div', { className: 'hrtc-actions' },
    range.href && button(t('removeLink'), () => commit('', true), { disabled: composing }),
    button(t('cancel'), dismiss, { disabled: composing }),
    button(t('applyLink'), () => setInvalid(!commit(url, false)), { className: 'hrtc-primary', disabled: composing })))
}

function editorHeightLimit() {
  return Math.min(330, Math.max(68, Math.floor(window.innerHeight * .31)))
}

function Panel({ id, documentId, profile, prefix, recoveryKey, presentation, store, pending, expanded, flush, onCollapse, onSelectDraft, handoff, canInsert, readTarget, compositionGuard, windowComposing, t }) {
  const panel = useRef(null)
  const mount = useRef(null)
  const view = useRef(null)
  const save = useRef(() => true)
  const composing = useRef(false)
  const animation = useRef(0)
  const more = useRef(null)
  const moreControls = useRef(null)
  const sending = useRef(false)
  const checkpoint = useRef(null)
  const attempted = useRef(null)
  const [menu, setMenu] = useState(false)
  const [insertState, setInsertState] = useState('')
  const toolbarDismissed = useRef(false)
  const [isComposing, setComposing] = useState(false)
  const [selectionInfo, setSelectionInfo] = useState(null)
  const [link, setLink] = useState(null)
  const [workingDoc, setWorkingDoc] = useState(null)
  const [showMarkdown, setShowMarkdown] = useState(presentation.showMarkdown ?? false)
  const [importText, setImportText] = useState(null)
  const [copyState, setCopyState] = useState('')
  const [storageState, setStorageState] = useState('')
  const [notice, setNotice] = useState('')
  const [recents, setRecents] = useState(() => recoverableDrafts(store, pending, prefix, recoveryKey))
  const [height, setHeight] = useState(presentation.height ?? 155)
  const [heightLimit, setHeightLimit] = useState(editorHeightLimit)
  const editorLabel = t('editorDraft')
  const returningFromSettings = useRef(Boolean(presentation.editorState))

  useLayoutEffect(() => {
    presentation.height = height
    presentation.showMarkdown = showMarkdown
  }, [presentation, height, showMarkdown])

  function updateSelection(editor, reflow = false) {
    if (!editor) return
    const document = editor.dom.ownerDocument
    const nativeSelection = document.getSelection()
    const focussed = editor.hasFocus() || panel.current?.contains(document.activeElement) &&
      Boolean(document.activeElement?.closest('.hrtc-tools'))
    if (!focussed || editor.state.selection.empty || !nativeSelection?.rangeCount ||
        !editor.dom.contains(nativeSelection.anchorNode) || !editor.dom.contains(nativeSelection.focusNode)) {
      setSelectionInfo(null)
      return
    }
    const rect = nativeSelection.getRangeAt(0).getBoundingClientRect()
    const bounds = mount.current.getBoundingClientRect()
    if (!rect.width || rect.bottom <= bounds.top || rect.top >= bounds.bottom) {
      setSelectionInfo(null)
      return
    }
    if (!reflow) toolbarDismissed.current = false
    setSelectionInfo(toolbarDismissed.current ? null : { rect, formats: getFormats(editor.state) })
  }

  useLayoutEffect(() => {
    const saved = store.load(documentId)
    const unpersisted = pending.get(documentId)
    const source = unpersisted?.snapshot ?? saved
    let doc
    try {
      if (source?.doc) {
        const restored = schema.nodeFromJSON(source.doc)
        restored.check()
        if (restored.type !== schema.topNodeType) throw new Error('Invalid draft document')
        doc = restored
      }
    } catch {
      setNotice('draftUnreadable')
    }
    let baseline = unpersisted?.baseline ?? saved?.revision ?? null
    let revision = source?.revision ?? 0
    let timer
    let selectionOnDeparture
    const writer = mintId()

    function persist(report = true) {
      window.clearTimeout(timer)
      const current = pending.get(documentId)
      if (!current) return true
      const ok = store.save(documentId, current.snapshot, current.baseline)
      if (ok) {
        baseline = current.snapshot.revision
        pending.delete(documentId)
      }
      if (report) {
        setStorageState(ok ? 'saved' : 'error')
      }
      return ok
    }

    attempted.current = source?.attempt ?? null
    checkpoint.current = (doc, attempt, completed = false) => {
      if (!persist()) return false
      const snapshot = { revision: ++revision, writer, completed, title: '' }
      if (!completed) Object.assign(snapshot, { doc: doc.toJSON(), title: doc.textContent.trim().slice(0, 52), attempt })
      if (!store.save(documentId, snapshot, baseline)) return false
      baseline = snapshot.revision
      attempted.current = attempt
      return true
    }
    save.current = persist
    flush.current = persist
    const restoredState = presentation.editorState
    delete presentation.editorState
    view.current = createEditor(mount.current, {
      doc, restoredState, label: editorLabel,
      onLink: range => setLink(range),
      onSelection: updateSelection,
      onChange(next) {
        setWorkingDoc(next)
        setLink(null)
        setCopyState('')
        setInsertState('')
        setStorageState('saving')
        pending.set(documentId, {
          baseline,
          snapshot: {
            revision: ++revision, writer, attempt: attempted.current, doc: next.toJSON(),
            title: next.textContent.trim().slice(0, 52)
          }
        })
        window.clearTimeout(timer)
        timer = window.setTimeout(() => persist(), 300)
      }
    })
    setWorkingDoc(view.current.state.doc)
    if (unpersisted) persist()
    const reflow = () => updateSelection(view.current, true)
    const saveBeforeExit = () => persist(false)
    window.addEventListener('pagehide', saveBeforeExit)
    window.addEventListener('resize', reflow)
    const document = mount.current.ownerDocument
    // Capture before the browser moves focus to a host control. A late DOM
    // selection collapse during navigation must not replace the user's range.
    const rememberDeparture = event => {
      const editor = view.current
      if (!editor?.hasFocus()) return
      if (event.type === 'pointerdown' && editor.dom.contains(event.target)) {
        selectionOnDeparture = null
      } else {
        selectionOnDeparture = editor.state.selection
      }
    }
    document.addEventListener('pointerdown', rememberDeparture, true)
    document.addEventListener('keydown', rememberDeparture, true)
    const resize = new ResizeObserver(reflow)
    resize.observe(mount.current)
    document.addEventListener('selectionchange', reflow)
    document.addEventListener('focusin', reflow)
    window.addEventListener('scroll', reflow, true)
    return () => {
      window.removeEventListener('pagehide', saveBeforeExit)
      window.removeEventListener('resize', reflow)
      resize.disconnect()
      document.removeEventListener('selectionchange', reflow)
      document.removeEventListener('focusin', reflow)
      document.removeEventListener('pointerdown', rememberDeparture, true)
      document.removeEventListener('keydown', rememberDeparture, true)
      window.removeEventListener('scroll', reflow, true)
      if (flush.current === persist) flush.current = null
      window.cancelAnimationFrame(animation.current)
      const state = view.current.state
      presentation.editorState = selectionOnDeparture?.$from.doc === state.doc && !selectionOnDeparture.eq(state.selection)
        ? state.apply(state.tr.setSelection(selectionOnDeparture).setMeta('addToHistory', false))
        : state
      persist(false)
      view.current.destroy()
      view.current = null
    }
  }, [documentId, store, pending, flush, presentation])

  useLayoutEffect(() => {
    const editor = view.current
    if (editor) editor.setProps({ attributes: { ...editor.props.attributes, 'aria-label': editorLabel } })
  }, [documentId, editorLabel])

  useLayoutEffect(() => {
    if (!expanded) return
    const editor = view.current
    const selection = editor?.state.selection
    editor?.focus()
    let frame
    const cancelFocus = () => window.cancelAnimationFrame(frame)
    const document = mount.current.ownerDocument
    if (returningFromSettings.current && editor) {
      returningFromSettings.current = false
      // Let the host finish closing Settings before taking focus. A user
      // action intervening in this frame always wins.
      document.addEventListener('pointerdown', cancelFocus, true)
      document.addEventListener('keydown', cancelFocus, true)
      frame = window.requestAnimationFrame(() => {
        if (view.current !== editor || editor.composing || compositionGuard.blocked()) return
        if (selection.$from.doc === editor.state.doc && !selection.eq(editor.state.selection)) {
          editor.dispatch(editor.state.tr.setSelection(selection))
        }
        editor.focus()
      })
    }
    const resize = () => setHeightLimit(editorHeightLimit())
    resize()
    window.addEventListener('resize', resize)
    return () => {
      cancelFocus()
      document.removeEventListener('pointerdown', cancelFocus, true)
      document.removeEventListener('keydown', cancelFocus, true)
      window.removeEventListener('resize', resize)
    }
  }, [expanded, documentId])

  const composingNow = () => composing.current || Boolean(view.current?.composing)
  const markdown = workingDoc ? exportMarkdown(workingDoc) : ''
  const lastHandoff = attempted.current === markdown ? 'unconfirmed' : handoff?.previous(documentId, markdown)

  useLayoutEffect(() => {
    if (!expanded || !menu) return
    const document = more.current.ownerDocument
    const dismissOutside = event => {
      if (!moreControls.current?.contains(event.target)) setMenu(false)
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    return () => document.removeEventListener('pointerdown', dismissOutside, true)
  }, [expanded, menu])

  function closeMore(returnFocus) {
    setMenu(false)
    if (returnFocus) more.current?.focus()
  }
  const independent = Boolean(prefix)

  function recentTitle(item) {
    if (!item.title) return t('emptyDraft')
    if (item.title !== bundles.en.emptyDraft && item.title !== bundles.zh.emptyDraft) return item.title
    const saved = pending.get(item.id)?.snapshot ?? store.load(item.id)
    try {
      if (saved?.doc && !schema.nodeFromJSON(saved.doc).textContent.trim()) return t('emptyDraft')
    } catch {
      // Preserve the saved title for unreadable documents.
    }
    return item.title
  }

  function close() {
    if (composingNow()) return
    closeMore(false)
    const saved = save.current()
    onCollapse(saved ? (workingDoc?.textContent ? 'draftSaved' : '') : 'draftInWindow')
  }

  function pickDraft(nextId) {
    if (!nextId || composingNow()) return
    if (save.current()) {
      closeMore(false)
      if (!onSelectDraft(nextId)) setNotice('draftUnreadable')
    }
  }

  function run(action) {
    if (composingNow()) return
    if (!runFormat(view.current, action, setLink) && action === 'link') {
      setNotice('selectLinkText')
    } else setNotice('')
  }

  async function insert() {
    const editor = view.current
    if (!editor || !handoff || sending.current || compositionGuard.blocked() || composingNow() || importText !== null || link) return
    const doc = editor.state.doc
    const text = exportMarkdown(doc)
    if (!text.trim() || lastHandoff) return
    if (text.trim() !== text) {
      setInsertState('whitespace')
      return
    }
    if (!readTarget()) {
      setInsertState('unavailable')
      return
    }
    if (!checkpoint.current(doc, text)) {
      setStorageState('error')
      return
    }
    sending.current = true
    setInsertState('sending')
    const outcome = await handoff.run(documentId, text, readTarget)
    sending.current = false
    if (view.current !== editor) return
    setInsertState(outcome)
    if (outcome === 'confirmed' && editor.state.doc === doc && !composingNow() && !compositionGuard.blocked()) {
      if (!checkpoint.current(doc, null, true)) {
        setInsertState('completionFailed')
        return
      }
      handoff.finish(documentId)
      closeMore(false)
      // The SDK returns success after the native composer applies the edit and takes focus.
      onCollapse('insertedAndSaved', true)
    }
  }

  async function copy() {
    const editor = view.current
    if (!editor || composingNow()) return
    const doc = editor.state.doc
    const text = exportMarkdown(doc)
    if (!text.trim()) {
      setCopyState('empty')
      return
    }
    setCopyState('copying')
    try {
      if (typeof sdk.writeClipboardText !== 'function') throw new Error('Clipboard unavailable')
      const accepted = await sdk.writeClipboardText(text)
      if (accepted === false) throw new Error('Clipboard write declined')
      if (view.current !== editor) return
      setCopyState('copied')

    } catch {
      if (view.current !== editor) return
      setShowMarkdown(true)
      setCopyState('manual')
    }
  }

  function commitLink(url, remove) {
    if (composingNow() || !applyLink(view.current, link, url, remove)) return false
    setLink(null)
    return true
  }

  function startImport() {
    if (composingNow() || !view.current) return
    setImportText(exportMarkdown(view.current.state.doc))
    setShowMarkdown(false)
  }

  const copyMessage = {
    copied: t('copied'),
    empty: t('copyEmpty'),
    manual: t('copyManual')
  }[copyState]
  const storageMessage = {
    saving: t('draftSaving'),
    saved: t('draftSaved'),
    error: t('draftSaveError')
  }[storageState]
  const closeLabel = t('collapseEditor')
  const insertMessage = windowComposing ? t('finishComposition') : {
    whitespace: t('insertWhitespace'),
    sending: t('insertSending'),
    confirmed: t('insertConfirmed'),
    unconfirmed: t('insertUnknown'),
    busy: t('insertBusy'),
    unavailable: t('insertUnavailable')
  }[insertState || lastHandoff || (!canInsert ? 'unavailable' : '')]

  return h('section', {
    id, ref: panel, className: 'hrtc-panel', hidden: !expanded,
    'data-hrtc-panel': true, 'aria-labelledby': id + '-title',
    onCompositionStart: () => {
      window.cancelAnimationFrame(animation.current)
      composing.current = true
      setComposing(true)
    },
    onCompositionEnd: () => {
      animation.current = window.requestAnimationFrame(() => {
        animation.current = window.requestAnimationFrame(() => {
          composing.current = false
          setComposing(false)
        })
      })
    },
    onKeyDown: event => {
      event.stopPropagation()
      if (event.key !== 'Enter' || !(event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || composingNow())) return
      if (!event.target.matches('input, textarea, [contenteditable=true]')) event.preventDefault()
    },
    onPaste: event => event.stopPropagation()
  },
  h('header', { className: 'hrtc-header' },
    h('div', null, h('h2', { id: id + '-title' }, t('panelTitle')),
      h('div', { className: 'hrtc-note', 'data-hrtc-document': true },
        (independent ? t('independentDraft') : t('sessionDraft')) + ' · ', h('bdi', null, profile))),
    h('div', { className: 'hrtc-header-controls', ref: moreControls, onKeyDown: event => {
      if (menu && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeMore(true)
      }
    } },
    button(t('clearDraft'), () => {
      if (!view.current || composingNow() || compositionGuard.blocked() || insertState === 'sending') return
      closeMore(false)
      clearEditor(view.current)
    }, {
      title: t('clearDraft'),
      disabled: !workingDoc || workingDoc.eq(parseMarkdown('')) || isComposing || windowComposing ||
        insertState === 'sending' || importText !== null || Boolean(link)
    }),
    button(t('copyMarkdown'), () => { closeMore(false); copy() },
      { disabled: isComposing || copyState === 'copying' }),
    button(t('importMarkdown'), () => { closeMore(false); startImport() },
      { disabled: isComposing || importText !== null }),
    button('…', () => {
      if (composingNow()) return
      if (!menu && independent) setRecents(recoverableDrafts(store, pending, prefix, recoveryKey))
      setMenu(!menu)
    }, {
      ref: more, 'aria-label': t('more'), 'aria-expanded': menu,
      'aria-controls': id + '-more', disabled: isComposing
    }),
    button(t('collapse'), close, {
      className: 'hrtc-close', 'aria-label': closeLabel, 'aria-expanded': true, title: closeLabel, disabled: isComposing
    }),
    h('div', { id: id + '-more', className: 'hrtc-more', hidden: !menu },
      independent && h('select', {
        'aria-label': t('recoverIndependent'),
        value: '', disabled: isComposing, onChange: event => pickDraft(event.target.value)
      },
      h('option', { value: '' }, t('recover')),
      ...recents.filter(item => item.id !== documentId).map(item => h('option', { key: item.id, value: item.id, dir: 'auto' }, recentTitle(item)))),
      button(showMarkdown ? t('hideMarkdown') : t('showMarkdown'),
        () => { closeMore(true); setShowMarkdown(!showMarkdown) }, { 'aria-expanded': showMarkdown, disabled: importText !== null })))),
  h('div', {
    className: 'hrtc-workspace', 'data-source-open': showMarkdown || importText !== null || undefined,
    style: { '--hrtc-height': Math.min(height, heightLimit) + 'px' }
  },
    h('div', { ref: mount, className: 'hrtc-editor-shell' }),
    importText !== null ? h('div', { className: 'hrtc-markdown' },
      h('label', null, t('markdownToImport'), h('textarea', {
        autoFocus: true, dir: 'auto', value: importText, onChange: event => setImportText(event.target.value)
      })),
      h('div', { className: 'hrtc-actions' },
        button(t('cancelImport'), () => { setImportText(null); view.current.focus() }, { disabled: isComposing }),
        button(t('applyMarkdown'), () => {
          if (composingNow()) return
          importMarkdown(view.current, importText)
          setImportText(null)
        }, { className: 'hrtc-primary', disabled: isComposing }))) :
    showMarkdown && h('div', { className: 'hrtc-markdown' },
      h('label', null, t('markdownExport'),
        h('textarea', { 'data-hrtc-export': true, dir: 'auto', readOnly: true, value: markdown }))),
    link && h(LinkForm, { t, range: link, commit: commitLink, composing: isComposing, dismiss: () => {
      setLink(null)
      view.current.focus()
    } })),
  !link && importText === null && selectionInfo && h(FormatToolbar, {
    info: selectionInfo, run, composing: isComposing, t,
    onDismiss: () => {
      view.current.focus()
      toolbarDismissed.current = true
      updateSelection(view.current, true)
    }
  }),
  h('footer', { className: 'hrtc-footer' },
    h('button', {
      type: 'button', className: 'hrtc-insert', onClick: insert, 'aria-busy': insertState === 'sending',
      disabled: !canInsert || !markdown.trim() || Boolean(lastHandoff) || isComposing || windowComposing ||
        insertState === 'sending' || importText !== null || Boolean(link),
      onMouseDown: event => { if (composingNow()) event.preventDefault() }
    },
    h('svg', {
      className: 'hrtc-insert-arrow', 'aria-hidden': true, viewBox: '0 0 16 16',
      fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round'
    }, h('path', { d: 'M8 4.25v7m-3-3 3 3 3-3' })),
    h('span', { className: 'hrtc-insert-label' }, t('insert'))),
    h('div', { className: 'hrtc-note', role: 'status' }, insertState === 'completionFailed'
      ? t('insertedDraftRetained')
      : [storageMessage, copyMessage, insertMessage, notice && t(notice)].filter(Boolean).join(' · ')),
    h('label', { className: 'hrtc-resize' }, t('height'), h('input', {
      type: 'range', 'aria-label': t('editorHeight'),
      min: 68, max: heightLimit, value: Math.min(height, heightLimit),
      onChange: event => setHeight(Number(event.target.value))
    }))))
}

function readDraftScope(state, composer) {
  const session = state?.focusedStoredSessionId?.get() ?? null
  const focusedRuntime = state?.focusedSessionId?.get() ?? null
  const mountedSession = composer?.storedSessionId ?? null
  const mountedRuntime = composer?.sessionId ?? null
  if (mountedSession !== session || (mountedRuntime && mountedRuntime !== focusedRuntime) ||
      (mountedSession && !mountedRuntime)) return null
  return resolveDraftScope({
    owner: state?.focusedSessionOwner?.get(),
    active: { connectionId: state?.connectionId?.get(), profile: state?.profile?.get() },
    session,
    focusedRuntime: state?.gateway?.get() === 'open' ? focusedRuntime : null,
    primaryRuntime: state?.activeSessionId?.get()
  })
}

function Entry({ store, pending, claim, handoff, compositionGuard, draftTransfer }) {
  const [draft, setDraft] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const [notice, setNotice] = useState('')
  const entry = useRef(null)
  const trigger = useRef(null)
  const flush = useRef(null)
  const restoreTrigger = useRef(false)
  const state = sdk.host?.state
  const composer = sdk.useComposerSession()
  const id = useId()
  const scoped = useScopedTranslation(pluginId)
  const t = useMemo(() => translator(scoped), [scoped])
  const draftIdentity = draft?.identity
  const activePresentation = useRef(null)
  activePresentation.current = { draft, expanded, notice, route: draft?.route }
  const composerRef = useRef(composer)
  composerRef.current = composer
  const signature = useRef({ route: undefined, generation: 0 })
  const [canInsert, setCanInsert] = useState(false)
  const [windowComposing, setWindowComposing] = useState(compositionGuard.blocked)
  useLayoutEffect(() => compositionGuard.listen(document, setWindowComposing), [compositionGuard])
  const mountedSession = composer?.storedSessionId ?? null

  const mountedAddress = composer?.sessionId ?? 'new'
  function isVisible() {
    return Boolean(entry.current?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && entry.current.getClientRects().length)
  }

  function readTarget() {
    if (!handoff || !claim.owns(id)) return null
    const mounted = composerRef.current
    const target = resolveHandoffTarget({
      mounted,
      focusedStored: state?.focusedStoredSessionId?.get() ?? null,
      focusedRuntime: state?.focusedSessionId?.get() ?? null,
      primaryRuntime: state?.activeSessionId?.get() ?? null,
      active: { connectionId: state?.connectionId?.get(), profile: state?.profile?.get() },
      owner: state?.focusedSessionOwner?.get(),
      gateway: state?.gateway?.get(),
      matchingComposers: claim.visibleCount(mounted?.sessionId ?? 'new'),
      visible: isVisible()
    })
    if (signature.current.route !== target?.signature) {
      signature.current = { route: target?.signature, generation: signature.current.generation + 1 }
    }
    return target && { ...target, signature: target.signature + ':' + signature.current.generation }
  }

  function open() {
    const scope = readDraftScope(state, composer)
    if (!scope) {
      setNotice('focusChat')
      return
    }
    claimEntry()
    setNotice('')
    if (draftIdentity !== scope.identity) {
      setDraft({ ...scope, key: scope.key ?? scope.prefix + mintId(), presentation: {}, route: window.location.hash })
    }
    setExpanded(true)
  }

  function claimEntry() {
    claim.replace(id, () => {
      flush.current?.()
      setDraft(null)
      setExpanded(false)
    })
  }

  useLayoutEffect(() => () => {
    if (claim.owns(id)) draftTransfer.park(window.location.hash, activePresentation.current)
    claim.release(id)
  }, [claim, id, draftTransfer])
  useLayoutEffect(() => claim.mount(id, mountedSession, mountedAddress, isVisible), [claim, id, mountedSession, mountedAddress])
  useLayoutEffect(() => {
    let mounted = true
    function update() {
      if (!draftIdentity) {
        // All composers register before a returning pane can claim its draft.
        queueMicrotask(() => {
          if (!mounted || claim.count(mountedSession) !== 1) return
          const scope = readDraftScope(state, composerRef.current)
          const saved = draftTransfer.take(window.location.hash, scope?.identity, scope?.resumeKey)
          if (!saved) return
          claimEntry()
          setDraft(saved.draft)
          setExpanded(saved.expanded)
          setNotice(saved.notice)
        })
        return
      }
      setCanInsert(Boolean(readTarget()))
      if (readDraftScope(state, composerRef.current)?.identity === draftIdentity) return
      flush.current?.()
      if (claim.owns(id)) draftTransfer.park(window.location.hash, activePresentation.current)
      setExpanded(false)
      setDraft(null)
      setNotice('')
    }
    const sources = [state?.focusedStoredSessionId, state?.focusedSessionOwner,
      state?.connectionId, state?.profile, state?.focusedSessionId, state?.activeSessionId, state?.gateway]
    const subscriptions = sources.map(atom => atom?.listen?.(update))
    subscriptions.push(claim.listen(update))
    update()
    window.addEventListener('hashchange', update)
    return () => {
      mounted = false
      window.removeEventListener('hashchange', update)
      for (const unsubscribe of subscriptions) unsubscribe?.()
    }
  }, [state, composer?.sessionId, mountedSession, draftIdentity, draftTransfer])

  function collapse(message, inserted = false) {
    setExpanded(false)
    setNotice(message)
    if (inserted) setDraft(null)
    restoreTrigger.current = !inserted
  }

  useLayoutEffect(() => {
    if (expanded || !restoreTrigger.current) return
    restoreTrigger.current = false
    trigger.current?.focus()
  }, [expanded])

  return h('div', { ref: entry, className: 'hrtc-entry', 'data-hrtc-entry': true },
    h('style', null, styles),
    !expanded && h('div', { className: 'hrtc-collapsed' },
      button(t('panelTitle'), open, {
        ref: trigger, 'aria-expanded': false, 'aria-controls': draft ? id : undefined
      }),
      notice && h('span', { className: 'hrtc-note', role: 'status' }, t(notice))),
    draft && h(Panel, {
      key: draft.key, id, documentId: draft.key, profile: draft.profile, prefix: draft.prefix, recoveryKey: draft.recoveryKey, presentation: draft.presentation,
      store, pending, expanded, flush, onCollapse: collapse, handoff, canInsert, readTarget, compositionGuard, windowComposing, t,
      onSelectDraft: selected => {
        const scope = readDraftScope(state, composerRef.current)
        if (!claim.owns(id) || scope?.identity !== draftIdentity) return false
        const key = recoverDraftId(store, pending, scope, selected, mintId)
        if (!key) return false
        setDraft({ ...draft, key, presentation: {} })
        return true
      }
    }))
}

export default {
  id: pluginId,
  name: 'Hermes Rich Text Composer',
  description: 'Edit rich text in a plugin panel and hand it off as Markdown.',
  register(ctx) {
    ctx.i18n?.register(bundles)
    if (typeof sdk.COMPOSER_AREAS?.top !== 'string' || typeof sdk.useComposerSession !== 'function') {
      throw new Error(translator(ctx.i18n?.t)('requiresComposer'))
    }
    const store = createDraftStore(ctx.storage)
    const pending = new Map()
    const handoff = typeof sdk.host?.composer?.insertText === 'function'
      ? createHandoff((...args) => sdk.host.composer.insertText(...args), 8000, address => sdk.host.composer.getDraft(address)) : null
    const compositionGuard = createCompositionGuard()
    const draftTransfer = createDraftTransfer()
    const mounts = new Map()
    const listeners = new Set()
    const notify = () => { for (const listener of listeners) listener() }
    let owner
    const claim = {
      mount(id, session, address, isVisible) {
        mounts.set(id, { session, address, isVisible })
        notify()
        return () => { mounts.delete(id); notify() }
      },
      listen(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      visibleCount(address) { return countVisibleAddress(mounts.values(), address) },
      count(session) {
        return Array.from(mounts.values()).filter(mounted => mounted.session === session).length
      },
      owns(id) { return owner?.id === id },
      replace(id, release) {
        if (owner && owner.id !== id) owner.release()
        owner = { id, release }
      },
      release(id) {
        if (owner?.id === id) owner = null
      }
    }
    ctx.register({ id: 'entry', area: sdk.COMPOSER_AREAS.top, render: () => h(Entry, { store, pending, claim, handoff, compositionGuard, draftTransfer }) })
  }
}
