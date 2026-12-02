import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'

const entry = await readFile(new URL('../desktop/plugin.js', import.meta.url), 'utf8')
const composer = { COMPOSER_AREAS: { top: 'composer.top' }, useComposerSession() {} }

async function loadPlugin(sdk = {}) {
  const context = createContext({})
  const dependencies = {
    '@hermes/plugin-sdk': sdk,
    react: { createElement() {}, useEffect() {}, useId() {}, useLayoutEffect() {}, useMemo() {}, useRef() {}, useState() {} }
  }
  const plugin = new SourceTextModule(entry, { context })
  await plugin.link(specifier => {
    assert.ok(Object.hasOwn(dependencies, specifier), 'Only SDK and host React are external')
    const exports = dependencies[specifier]
    return new SyntheticModule(Object.keys(exports), function defineExports() {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
    }, { context })
  })
  await plugin.evaluate()
  return plugin.namespace.default
}

test('standard manifests and official composer top contribution', async () => {
  const plugin = await loadPlugin(composer)
  const entries = []
  let locales
  plugin.register({ i18n: { register: bundles => { locales = bundles } }, register: entry => entries.push(entry) })
  assert.deepEqual(Object.keys(locales), ['en', 'zh', 'zh-hant', 'ja', 'ar', 'ru', 'fr', 'de', 'es'])
  for (const path of ['../plugin.yaml', '../desktop/plugin.yaml']) {
    const descriptor = await readFile(new URL(path, import.meta.url), 'utf8')
    assert.match(descriptor, new RegExp(`^name: ${plugin.id}$`, 'm'))
    assert.match(descriptor, /^version: "1\.0\.0"$/m)
  }
  assert.equal(entries.length, 1)
  assert.equal(entries[0].area, 'composer.top')
  assert.doesNotMatch(entry, /showModal|::backdrop|type:"submit"/)
  assert.equal(typeof entries[0].render, 'function')
  assert.match(entry, /\.composer\.insertText/)
  assert.doesNotMatch(entry, /COMPOSER_FORMATTING_AREA|useComposerFormatting|\.composer\.submit|\.composer\.setDraft/)
})

test('missing public contribution reports a compatibility reason', async () => {
  const plugin = await loadPlugin()
  assert.throws(() => plugin.register({ register: assert.fail }), /requires the Hermes Desktop composer.top SDK/)
})