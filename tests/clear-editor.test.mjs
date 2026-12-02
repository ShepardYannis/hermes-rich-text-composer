import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from 'prosemirror-state'
import { history, undo, redo } from 'prosemirror-history'
import { parseMarkdown } from '../src/markdown.js'
import { clearEditor } from '../src/editor.js'

test('clear removes text and formatting as one reversible edit', () => {
  const doc = parseMarkdown('# Title\n\n**Bold**')
  let state = EditorState.create({ doc, plugins: [history()] })
  const dispatch = tr => { state = state.apply(tr) }
  clearEditor({ get state() { return state }, dispatch, focus() {} })
  assert.deepEqual(state.doc.toJSON(), parseMarkdown('').toJSON())
  assert.equal(undo(state, dispatch), true)
  assert.deepEqual(state.doc.toJSON(), doc.toJSON())
  assert.equal(redo(state, dispatch), true)
  assert.deepEqual(state.doc.toJSON(), parseMarkdown('').toJSON())
})
