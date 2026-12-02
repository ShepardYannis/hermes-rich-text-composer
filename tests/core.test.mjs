import assert from 'node:assert/strict'
import test from 'node:test'

test('Markdown preserves literal markers and code', async () => {
  const { schema, parseMarkdown, exportMarkdown } = await import('../src/markdown.js')
  const literal = '    1. *星号* and `backticks` [label](url) <i> &copy;'
  const doc = schema.node('doc', null, [schema.node('paragraph', null, schema.text(literal))])
  assert.deepEqual(parseMarkdown(exportMarkdown(doc)).toJSON(), doc.toJSON())

  const sample = '# Heading\n\n> **Bold** and *italic*\n\n3. one\n4. two\n\n- item\n\n````js\nconst ticks = "```";\n````'
  const parsed = parseMarkdown(sample)
  assert.deepEqual(parseMarkdown(exportMarkdown(parsed)).toJSON(), parsed.toJSON())
  assert.equal(parsed.lastChild.textContent, 'const ticks = "```";')
})

test('links admit only explicit supported protocols', async () => {
  const { safeLink, parseMarkdown } = await import('../src/markdown.js')
  assert.equal(safeLink(' https://example.test/(a) '), 'https://example.test/(a)')
  assert.equal(safeLink('mailto:editor@example.test'), 'mailto:editor@example.test')
  for (const text of ['javascript:alert(1)', '//example.test', '/relative', 'http://', 'https://ok.test/\nno']) {
    assert.equal(safeLink(text), null, text)
  }
  let hasLink = false
  parseMarkdown('[label](ftp://example.test)').descendants(node => {
    hasLink ||= node.marks.some(mark => mark.type.name === 'link')
  })
  assert.equal(hasLink, false)
})

test('draft keys separate connection, profile, session and independent documents', async () => {
  const { draftKey, independentPrefix } = await import('../src/drafts.js')
  assert.notEqual(draftKey({ connectionId: 'one', profile: 'default' }, 's'), draftKey({ connectionId: 'two', profile: 'default' }, 's'))
  assert.notEqual(draftKey({ connectionId: 'one', profile: 'default' }, 's'), draftKey({ connectionId: 'one', profile: 'work' }, 's'))
  assert.notEqual(draftKey({ connectionId: 'one', profile: 'default' }, 's'), draftKey({ connectionId: 'one', profile: 'default' }, 't'))
  assert.equal(draftKey({ connectionId: 'one' }, 's'), null)
  assert.equal(draftKey({ connectionId: 'one', profile: 'default' }, 'new'), null)
  assert.notEqual(independentPrefix({ connectionId: 'one', profile: 'default' }), independentPrefix({ connectionId: 'one', profile: 'work' }))
  assert.notEqual(independentPrefix({ connectionId: 'one', profile: 'default' }), independentPrefix({}))
})

test('revisions cannot overwrite newer drafts and lost writes are reported', async () => {
  const { createDraftStore } = await import('../src/drafts.js')
  const memory = new Map()
  const repo = createDraftStore({ get: (key, fallback) => memory.get(key) ?? fallback, set: (key, value) => memory.set(key, value) })
  assert.equal(repo.save('alpha', { revision: 2, doc: { text: 'newer' } }), true)
  assert.equal(repo.save('beta', { revision: 1, doc: { text: 'separate' } }), true)
  assert.equal(repo.save('alpha', { revision: 1, doc: { text: 'stale' } }), false)
  assert.equal(repo.load('alpha').doc.text, 'newer')
  assert.equal(repo.load('beta').doc.text, 'separate')
  assert.equal(createDraftStore({ get: (_, fallback) => fallback, set() {} }).save('alpha', { revision: 1, doc: {} }), false)
})

test('exports overlapping bold and italic without changing text or marks', async () => {
  const { schema, parseMarkdown, exportMarkdown } = await import('../src/markdown.js')
  const bold = schema.marks.strong.create()
  const em = schema.marks.em.create()
  const nodes = [['a', [bold]], ['b', [em]], ['c', [bold, em]], ['d', [bold]], ['e', [em]]]
    .map(([text, marks]) => schema.text(text, marks))
  const doc = schema.node('doc', null, schema.node('paragraph', null, nodes))
  assert.deepEqual(parseMarkdown(exportMarkdown(doc)).toJSON(), doc.toJSON())
})

test('lone list markers stay literal and hard breaks survive code-block conversion', async () => {
  const { schema, parseMarkdown, exportMarkdown } = await import('../src/markdown.js')
  const { setBlockType } = await import('prosemirror-commands')
  const { EditorState } = await import('prosemirror-state')
  const paragraph = schema.nodes.paragraph.create(null, schema.text('+'))
  const literal = schema.node('doc', null, paragraph)
  assert.deepEqual(parseMarkdown(exportMarkdown(literal)).toJSON(), literal.toJSON())
  let state = EditorState.create({ schema, doc: parseMarkdown('a\nb\nc') })
  assert.equal(setBlockType(schema.nodes.code_block)(state, tr => { state = state.apply(tr) }), true)
  assert.equal(state.doc.firstChild.textContent, 'a\nb\nc')
})


test('escapes block markers after soft line breaks and closing heading markers', async () => {
  const { schema, parseMarkdown, exportMarkdown } = await import('../src/markdown.js')
  const content = ['first', '# heading', '1. item', '----', '>', '+']
    .flatMap((line, index) => index ? [schema.nodes.hard_break.create(), schema.text(line)] : [schema.text(line)])
  const heading = schema.nodes.heading.create({ level: 1 }, schema.text('heading #'))
  const doc = schema.node('doc', null, [schema.nodes.paragraph.create(null, content), heading])
  assert.deepEqual(parseMarkdown(exportMarkdown(doc)).toJSON(), doc.toJSON())
})


test('an unsaved independent draft remains recoverable in its scope', async () => {
  const { createDraftStore, independentPrefix, recoverableDrafts } = await import('../src/drafts.js')
  const prefix = independentPrefix({ connectionId: 'one', profile: 'default' })
  const other = independentPrefix({ connectionId: 'one', profile: 'work' })
  const pending = new Map([
    [prefix + 'first', { baseline: null, snapshot: { title: 'Local recovery' } }],
    [other + 'second', { baseline: null, snapshot: { title: 'Other profile' } }]
  ])
  const repo = createDraftStore(undefined)
  assert.deepEqual(recoverableDrafts(repo, pending, prefix), [{ id: prefix + 'first', title: 'Local recovery' }])
})


test('keeps ampersand entities literal inside link targets', async () => {
  const { schema, parseMarkdown, exportMarkdown } = await import('../src/markdown.js')
  const href = 'https://example.test/?x=1&copy;'
  const link = schema.marks.link.create({ href })
  const paragraph = schema.nodes.paragraph.create(null, schema.text('Link label', [link]))
  const doc = schema.node('doc', null, paragraph)
  assert.equal(parseMarkdown(exportMarkdown(doc)).firstChild.firstChild.marks[0].attrs.href, href)
})

test('an ambiguous primary can only open independent editing and offer a scoped document for manual recovery', async () => {
  const { resolveDraftScope } = await import('../src/drafts.js')
  const primary = { connectionId: 'local', profile: 'default' }
  const secondary = { connectionId: 'local', profile: 'work' }
  const focus = { session: 'same-id', focusedRuntime: 'live-primary', primaryRuntime: 'live-primary', active: primary, owner: null }
  assert.equal(resolveDraftScope(focus).key, null)
  assert.equal(resolveDraftScope(focus).recoveryKey, '["local","default","same-id"]')
  assert.equal(resolveDraftScope({ ...focus, active: secondary }).key, null)
  assert.equal(resolveDraftScope({ ...focus, active: secondary }).prefix, 'independent:["local","work"]:')
  assert.equal(resolveDraftScope({ ...focus, focusedRuntime: 'different-tile' }), null)
  assert.equal(resolveDraftScope({ ...focus, focusedRuntime: null, primaryRuntime: null }), null)
  assert.equal(resolveDraftScope({ ...focus, owner: secondary, focusedRuntime: 'different-tile' }), null)
})

test('new drafts follow their active route and unknown scopes never share a recovery list', async () => {
  const { resolveDraftScope } = await import('../src/drafts.js')
  const primary = { connectionId: 'local', profile: 'default' }
  const secondary = { connectionId: 'local', profile: 'work' }
  assert.equal(resolveDraftScope({ session: null, active: secondary, owner: primary }), null)
  assert.equal(resolveDraftScope({ session: null, active: secondary, owner: null }).prefix, 'independent:["local","work"]:')
  assert.equal(resolveDraftScope({ session: null, active: null, owner: primary }), null)
  assert.equal(resolveDraftScope({ session: null, active: { profile: 'work' }, owner: null }), null)
  assert.equal(resolveDraftScope({ session: 'same-id', active: primary, owner: secondary }), null)
})
