import MarkdownIt from 'markdown-it'
import { Schema } from 'prosemirror-model'
import {
  defaultMarkdownParser, defaultMarkdownSerializer, MarkdownParser, MarkdownSerializer, schema as commonmark
} from 'prosemirror-markdown'

export function safeLink(input) {
  const href = typeof input === 'string' ? input.trim() : ''
  if (!/^(?:https?:\/\/|mailto:)/i.test(href) || /[\s<>"\\\u0000-\u001f\u007f]/.test(href)) return null
  try {
    const url = new URL(href)
    return (url.protocol === 'mailto:' ? url.pathname : url.hostname) ? href : null
  } catch {
    return null
  }
}

const heading = commonmark.spec.nodes.get('heading')
const link = commonmark.spec.marks.get('link')
const code = commonmark.spec.marks.get('code')
const language = value => typeof value === 'string' ? value.trim().match(/^[\w.+#-]+/)?.[0] ?? '' : ''

export const schema = new Schema({
  nodes: commonmark.spec.nodes.remove('image').update('heading', {
    ...heading, content: 'inline*'
  }).update('code_block', {
    ...commonmark.spec.nodes.get('code_block'),
    parseDOM: [{
      tag: 'pre', preserveWhitespace: 'full',
      getAttrs: dom => ({ params: language(dom.getAttribute('data-params') ||
        dom.firstElementChild?.className?.match(/\blanguage-([\w.+#-]+)/)?.[1]) })
    }]
  }).update('hard_break', {
    ...commonmark.spec.nodes.get('hard_break'), linebreakReplacement: true
  }),
  marks: commonmark.spec.marks.update('link', {
    ...link,
    parseDOM: [{
      tag: 'a[href]',
      getAttrs(dom) {
        const href = safeLink(dom.getAttribute('href'))
        return href ? { href, title: dom.getAttribute('title') } : false
      }
    }],
    toDOM: mark => ['a', { href: safeLink(mark.attrs.href), title: mark.attrs.title, rel: 'noopener noreferrer' }]
  }).update('code', { ...code, excludes: 'em strong code' })
})

const tokenizer = new MarkdownIt('commonmark', { html: false, linkify: false }).disable('image')
tokenizer.validateLink = href => Boolean(safeLink(href))

// CommonMark's emphasis delimiters cannot encode every overlap produced by
// the editor. Recognize the exact, attribute-free mark tags used by export.
tokenizer.inline.ruler.before('html_inline', 'editor_emphasis', (state, silent) => {
  const match = /^<(\/?)(em|strong)>/.exec(state.src.slice(state.pos, state.pos + 9))
  if (!match) return false
  if (!silent) {
    const token = state.push('editor_emphasis', '', 0)
    token.content = match[0]
    token.meta = { closing: Boolean(match[1]), mark: match[2] }
  }
  state.pos += match[0].length
  return true
})

tokenizer.core.ruler.after('inline', 'match_editor_emphasis', state => {
  for (const block of state.tokens) {
    if (!block.children) continue
    const stack = []
    for (const token of block.children) {
      if (token.type !== 'editor_emphasis') continue
      token.type = 'text'
      const { closing, mark } = token.meta
      if (!closing) stack.push(token)
      else if (stack.at(-1)?.meta.mark === mark) {
        const open = stack.pop()
        open.type = mark + '_open'
        token.type = mark + '_close'
      }
    }
  }
})
const { image, ...tokens } = defaultMarkdownParser.tokens
const parser = new MarkdownParser(schema, tokenizer, {
  ...tokens,
  fence: { block: 'code_block', getAttrs: token => ({ params: language(token.info) }), noCloseToken: true },
  softbreak: { node: 'hard_break' }
})

function codeDelimiter(node) {
  const text = node.textContent
  let length = 0
  for (const match of text.matchAll(/[\x60]+/g)) length = Math.max(length, match[0].length)
  const pad = length > 0 || (/^ .* $/.test(text) && /[^ ]/.test(text))
  return { fence: '\x60'.repeat(length + 1), pad: pad ? ' ' : '' }
}

const serializers = {
  ...defaultMarkdownSerializer.nodes,
  text(state, node, parent, index) {
    if (state.inAutolink) return state.text(node.text, false)
    const atLineStart = state.atBlockStart || (index > 0 && parent.child(index - 1).type === schema.nodes.hard_break)
    let escaped = state.esc(node.text, atLineStart && parent.type !== schema.nodes.heading)
    if (parent.type === schema.nodes.heading) escaped = escaped.replace(/#/g, '&#35;')
    const encodeSpace = run => run.replace(/ /g, '&#32;').replace(/\t/g, '&#9;')
    if (atLineStart) {
      escaped = escaped.replace(/^(\+|\d+\.)$/, marker => marker.replace(/[+.]/, '\\$&')).replace(/^[ \t]+/, encodeSpace)
    }
    if (index === parent.childCount - 1 || parent.child(index + 1).type === schema.nodes.hard_break) {
      escaped = escaped.replace(/[ \t]+$/, encodeSpace)
    }
    state.text(escaped, false)
  }
}

const linkSerializer = defaultMarkdownSerializer.marks.link
const markSerializers = {
  ...defaultMarkdownSerializer.marks,
  link: {
    ...linkSerializer,
    close(state, mark, parent, index) {
      const attrs = { ...mark.attrs, href: mark.attrs.href.replace(/&/g, '\\&') }
      return linkSerializer.close(state, { ...mark, attrs }, parent, index)
    }
  },
  code: {
    open(_state, _mark, parent, index) {
      const { fence, pad } = codeDelimiter(parent.child(index))
      return fence + pad
    },
    close(_state, _mark, parent, index) {
      const { fence, pad } = codeDelimiter(parent.child(index - 1))
      return pad + fence
    },
    escape: false
  }
}
const options = { escapeExtraCharacters: /[<&|=!)]/g }
const serializer = new MarkdownSerializer(serializers, markSerializers, options)
const markedSerializer = new MarkdownSerializer(serializers, {
  ...markSerializers,
  em: { open: '<em>', close: '</em>' },
  strong: { open: '<strong>', close: '</strong>' }
}, options)

function emphasisRuns(doc) {
  const result = []
  doc.descendants(node => {
    if (!node.isText) return
    const text = node.text.replace(/\s+/gu, '')
    if (!text) return
    const mask = (schema.marks.strong.isInSet(node.marks) ? 1 : 0) |
      (schema.marks.em.isInSet(node.marks) ? 2 : 0)
    if (result.at(-1)?.[0] === mask) result.at(-1)[1] += text
    else result.push([mask, text])
  })
  return JSON.stringify(result)
}

export const parseMarkdown = text => parser.parse(text)
export function exportMarkdown(doc) {
  const markdown = serializer.serialize(doc)
  if (!doc.rangeHasMark(0, doc.content.size, schema.marks.strong) &&
      !doc.rangeHasMark(0, doc.content.size, schema.marks.em)) return markdown
  const parsed = parseMarkdown(markdown)
  return emphasisRuns(parsed) === emphasisRuns(doc) ? markdown : markedSerializer.serialize(doc)
}

export function sanitizePastedHTML(html, document) {
  const template = document.createElement('template')
  template.innerHTML = html
  for (const element of template.content.querySelectorAll(
    'script, style, svg, math, iframe, object, embed, template, noscript, link, meta, base, img, video, audio, source, input'
  )) element.remove()
  for (const element of template.content.querySelectorAll('[data-pm-slice]')) element.removeAttribute('data-pm-slice')
  return template.innerHTML
}
