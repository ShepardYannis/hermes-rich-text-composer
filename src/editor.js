import { DOMParser, Fragment, Slice } from 'prosemirror-model'
import { EditorState, TextSelection } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { baseKeymap, chainCommands, lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands'
import { closeHistory, history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import { parseMarkdown, safeLink, sanitizePastedHTML, schema } from './markdown.js'

const { nodes, marks } = schema
const listTypes = [nodes.bullet_list, nodes.ordered_list]
const supportedCommands = {
  bold: toggleMark(marks.strong),
  italic: toggleMark(marks.em),
  code: toggleMark(marks.code),
  paragraph: setBlockType(nodes.paragraph),
  h1: setBlockType(nodes.heading, { level: 1 }),
  h2: setBlockType(nodes.heading, { level: 2 }),
  h3: setBlockType(nodes.heading, { level: 3 }),
  quote: wrapIn(nodes.blockquote),
  codeBlock: setBlockType(nodes.code_block),
  undo,
  redo
}

function ancestorPosition(selection, types) {
  const { $from, $to } = selection
  for (let depth = $from.sharedDepth($to.pos); depth > 0; depth--) {
    if (types.includes($from.node(depth).type)) return $from.before(depth)
  }
  return null
}

function toggleList(view, type) {
  const { state, dispatch } = view
  const pos = ancestorPosition(state.selection, listTypes)
  if (pos === null) return wrapInList(type, { tight: true })(state, dispatch)
  if (state.doc.nodeAt(pos).type === type) return liftListItem(nodes.list_item)(state, dispatch)
  dispatch(state.tr.setNodeMarkup(pos, type, { tight: state.doc.nodeAt(pos).attrs.tight }))
  return true
}

function clearFormatting(view) {
  const { from, to } = view.state.selection
  view.dispatch(view.state.tr.removeMark(from, to).setStoredMarks([]))
  while (ancestorPosition(view.state.selection, listTypes) !== null &&
    liftListItem(nodes.list_item)(view.state, view.dispatch)) {
    // Lift all containing list levels before clearing block formats.
  }
  while (ancestorPosition(view.state.selection, [nodes.blockquote]) !== null &&
    lift(view.state, view.dispatch)) {
    // Lift nested quotations without changing their text.
  }
  return setBlockType(nodes.paragraph)(view.state, view.dispatch)
}

function linkRange({ selection }) {
  if (!selection.empty) {
    const selected = selection.$from.doc
    let active
    selected.nodesBetween(selection.from, selection.to, node => {
      if (node.isText && !active) active = marks.link.isInSet(node.marks)
    })
    return { doc: selection.$from.doc, from: selection.from, to: selection.to, href: active?.attrs.href ?? '' }
  }
  const { $from } = selection
  const mark = marks.link.isInSet($from.nodeAfter?.marks ?? []) ||
    marks.link.isInSet($from.nodeBefore?.marks ?? [])
  if (!mark) return null
  const offset = $from.parentOffset
  let from = offset
  let to = offset
  $from.parent.forEach((child, pos) => {
    if (!mark.isInSet(child.marks)) return
    if (pos + child.nodeSize >= from && pos <= offset) from = pos
    if (pos <= to && pos + child.nodeSize >= offset) to = pos + child.nodeSize
  })
  // Expand left in a second pass to include a link split by other marks.
  const children = []
  $from.parent.forEach((child, pos) => children.push({ child, pos }))
  for (const { child, pos } of children.reverse()) {
    if (pos + child.nodeSize === from && mark.isInSet(child.marks)) from = pos
  }
  return { doc: selection.$from.doc, from: $from.start() + from, to: $from.start() + to, href: mark.attrs.href }
}

export function applyLink(view, range, input, remove = false) {
  const href = remove ? null : safeLink(input)
  if (!range || range.doc !== view.state.doc || (!remove && !href) || range.to > view.state.doc.content.size) return false
  const tr = view.state.tr.removeMark(range.from, range.to, marks.link)
  if (href) tr.addMark(range.from, range.to, marks.link.create({ href }))
  view.dispatch(tr.setSelection(TextSelection.between(tr.doc.resolve(range.from), tr.doc.resolve(range.to))))
  view.focus()
  return true
}

export function runFormat(view, action, openLink) {
  if (!view || view.composing) return false
  if (action === 'link') {
    const range = linkRange(view.state)
    if (!range) return false
    openLink(range)
    return true
  }
  const { state, dispatch } = view
  if (action === 'clear') clearFormatting(view)
  else if (action === 'unorderedList') toggleList(view, nodes.bullet_list)
  else if (action === 'orderedList') toggleList(view, nodes.ordered_list)
  else if (action === 'quote' && ancestorPosition(state.selection, [nodes.blockquote]) !== null) lift(state, dispatch)
  else if (action === 'codeBlock' && ancestorPosition(state.selection, [nodes.code_block]) !== null) supportedCommands.paragraph(state, dispatch)
  else supportedCommands[action]?.(state, dispatch)
  view.focus()
  return true
}

export function getFormats({ selection, doc, storedMarks }) {
  const { from, to, $from } = selection
  const includesMark = type => selection.empty
    ? Boolean(type.isInSet(storedMarks ?? $from.marks()))
    : doc.rangeHasMark(from, to, type)

  return {
    bold: includesMark(marks.strong),
    italic: includesMark(marks.em),
    code: includesMark(marks.code),
    link: includesMark(marks.link),
    quote: ancestorPosition(selection, [nodes.blockquote]) !== null,
    orderedList: ancestorPosition(selection, [nodes.ordered_list]) !== null,
    unorderedList: ancestorPosition(selection, [nodes.bullet_list]) !== null,
    codeBlock: $from.parent.type === nodes.code_block,
    paragraph: $from.parent.type === nodes.paragraph,
    h1: $from.parent.type === nodes.heading && $from.parent.attrs.level === 1,
    h2: $from.parent.type === nodes.heading && $from.parent.attrs.level === 2,
    h3: $from.parent.type === nodes.heading && $from.parent.attrs.level === 3
  }
}

function literalPaste(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const content = []
  for (const [index, line] of lines.entries()) {
    if (index) content.push(nodes.hard_break.create())
    if (line) content.push(schema.text(line))
  }
  return new Slice(Fragment.from(nodes.paragraph.create(null, content)), 1, 1)
}

function handleHistory(command) {
  return (state, dispatch) => {
    command(state, dispatch)
    return true
  }
}

export function createEditor(mount, { doc, restoredState, label, onChange, onSelection, onLink }) {
  const plainText = mount.ownerDocument
  const plugins = [
    history(),
    keymap({
      'Mod-Alt-b': supportedCommands.bold,
      'Mod-i': supportedCommands.italic,
      'Mod-Alt-k': (_state, _dispatch, view) => runFormat(view, 'link', onLink),
      'Mod-z': handleHistory(undo),
      'Shift-Mod-z': handleHistory(redo),
      'Mod-y': handleHistory(redo),
      Enter: chainCommands(splitListItem(nodes.list_item), baseKeymap.Enter),
      'Shift-Enter': (state, dispatch) => {
        if (state.selection.$from.parent.type === nodes.code_block) return baseKeymap.Enter(state, dispatch)
        dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView())
        return true
      },
      Tab: sinkListItem(nodes.list_item),
      'Shift-Tab': liftListItem(nodes.list_item)
    }),
    keymap(baseKeymap)
  ]
  const state = restoredState ? restoredState.reconfigure({ plugins }) : EditorState.create({ schema, plugins, doc })
  return new EditorView(mount, {
    state,
    attributes: { 'data-hrtc-editor': 'true', role: 'textbox', 'aria-label': label, 'aria-multiline': 'true' },
    clipboardParser: DOMParser.fromSchema(schema),
    clipboardTextParser: literalPaste,
    transformPastedHTML: html => sanitizePastedHTML(html, plainText),
    handleDrop: (_view, _event, _slice, moved) => !moved,
    handleClick: (_view, _pos, event) => {
      if (event.target.closest?.('a')) event.preventDefault()
      return false
    },
    dispatchTransaction(transaction) {
      this.updateState(this.state.apply(transaction))
      if (transaction.docChanged) onChange(this.state.doc)
      onSelection(this)
    }
  })
}

export function importMarkdown(view, text) {
  const doc = parseMarkdown(text)
  const transaction = view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content)
  transaction.setSelection(TextSelection.atStart(transaction.doc))
  view.dispatch(transaction)
  view.focus()
}

export function clearEditor(view) {
  const doc = parseMarkdown('')
  if (view.state.doc.eq(doc)) return
  const transaction = closeHistory(view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content))
  transaction.setSelection(TextSelection.atStart(transaction.doc))
  view.dispatch(transaction)
  view.focus()
}
