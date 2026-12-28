// Bibliographic details of the edition you own: publisher, translator,
// language (ISO 639-1 code, e.g. 'it') and number of pages.

export const LANGUAGES = [
  { value: 'it', label: 'Italiano' },
  { value: 'en', label: 'Inglese' },
  { value: 'fr', label: 'Francese' },
  { value: 'es', label: 'Spagnolo' },
  { value: 'de', label: 'Tedesco' },
  { value: 'pt', label: 'Portoghese' },
]

export function languageLabel(code) {
  return LANGUAGES.find((l) => l.value === code)?.label ?? (code ? code.toUpperCase() : null)
}

// Google Books gives 'it'; Open Library gives '/languages/ita'.
const OL_LANG = { ita: 'it', eng: 'en', fre: 'fr', fra: 'fr', spa: 'es', ger: 'de', deu: 'de', por: 'pt' }
export function normalizeLanguage(raw) {
  if (!raw) return null
  const s = String(raw).toLowerCase().replace('/languages/', '')
  if (s.length === 2) return s
  return OL_LANG[s] ?? null
}
