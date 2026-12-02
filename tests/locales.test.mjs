import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { bundles, translator } from '../src/locales/index.js'

const locales = ['en', 'zh', 'zh-hant', 'ja', 'ar', 'ru', 'fr', 'de', 'es']

test('every official locale supplies every distinct UI key with a nonempty translation', async () => {
  assert.deepEqual(Object.keys(bundles), locales)
  const expected = Object.keys(bundles.en).sort()
  for (const locale of locales) {
    const raw = await readFile(new URL('../src/locales/' + locale + '.json', import.meta.url), 'utf8')
    const bundle = bundles[locale]
    assert.equal(raw, JSON.stringify(bundle, null, 2) + '\n', locale + ' has duplicate keys or noncanonical formatting')
    assert.deepEqual(Object.keys(bundle).sort(), expected, locale)
    for (const key of expected) {
      assert.ok(typeof bundle[key] === 'string' && bundle[key].trim(), locale + ': ' + key)
      if (locale !== 'en') assert.notEqual(bundle[key], bundles.en[key], locale + ' fell back to English: ' + key)
    }
  }

  const source = await readFile(new URL('../src/plugin.js', import.meta.url), 'utf8')
  const staticKeys = [...source.matchAll(/\b(?:t|setNotice|onCollapse)\('([a-z][a-zA-Z0-9]+)'/g)].map(match => match[1])
    .filter(key => key !== 'pagehide' && key !== 'resize')
  for (const key of staticKeys) assert.ok(Object.hasOwn(bundles.en, key), 'Unknown key ' + key)
  assert.doesNotMatch(source, /document\.documentElement\.lang|navigator\.language|\blabel\(\s*['"]/)
})

test('uses the scoped SDK result and falls back to English when a locale or key is unsupported', () => {
  assert.equal(translator(key => bundles.ja[key])('panelTitle'), bundles.ja.panelTitle)
  assert.equal(translator(key => key)('panelTitle'), bundles.en.panelTitle)
  assert.equal(translator()('panelTitle'), bundles.en.panelTitle)
  assert.equal(translator(key => key)('unregistered'), '')
})
