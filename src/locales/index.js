import en from './en.json' with { type: 'json' }
import zh from './zh.json' with { type: 'json' }
import zhhant from './zh-hant.json' with { type: 'json' }
import ja from './ja.json' with { type: 'json' }
import ar from './ar.json' with { type: 'json' }
import ru from './ru.json' with { type: 'json' }
import fr from './fr.json' with { type: 'json' }
import de from './de.json' with { type: 'json' }
import es from './es.json' with { type: 'json' }

export const bundles = { en, zh, 'zh-hant': zhhant, ja, ar, ru, fr, de, es }

export function translator(scoped) {
  return key => {
    const value = scoped?.(key)
    return value && value !== key ? value : Object.hasOwn(en, key) ? en[key] : ''
  }
}
