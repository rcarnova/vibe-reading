// Where a book lives. Stored in public.books.location.
// Paper books: 'vercelli' | 'vibo-marina'. Ebooks: 'apple-books' | 'kindle'.

export const PAPER_LOCATIONS = [
  { value: 'vercelli', label: 'Vercelli' },
  { value: 'vibo-marina', label: 'Vibo Marina' },
]

export const EBOOK_LOCATIONS = [
  { value: 'apple-books', label: 'Apple Libri' },
  { value: 'kindle', label: 'Kindle' },
]

export const LOCATIONS = [...PAPER_LOCATIONS, ...EBOOK_LOCATIONS]

export function locationsFor(format) {
  return format === 'ebook' ? EBOOK_LOCATIONS : PAPER_LOCATIONS
}

export function formatOfLocation(value) {
  if (EBOOK_LOCATIONS.some((l) => l.value === value)) return 'ebook'
  if (PAPER_LOCATIONS.some((l) => l.value === value)) return 'cartaceo'
  return null
}

// Keeps a location only if it fits the format.
export function validLocation(format, value) {
  return locationsFor(format).some((l) => l.value === value) ? value : null
}

export function locationLabel(value) {
  return LOCATIONS.find((l) => l.value === value)?.label ?? null
}

export function isPaper(book) {
  return (book?.format ?? 'cartaceo') === 'cartaceo'
}

export function bookLocationLabel(book) {
  return locationLabel(validLocation(book?.format ?? 'cartaceo', book?.location))
}

const LAST_KEYS = { cartaceo: 'last-book-location', ebook: 'last-ebook-location' }
const DEFAULTS = { cartaceo: null, ebook: 'apple-books' }

export function getLastLocation(format = 'cartaceo') {
  try {
    const v = localStorage.getItem(LAST_KEYS[format] ?? LAST_KEYS.cartaceo)
    return validLocation(format, v) ?? DEFAULTS[format] ?? null
  } catch {
    return DEFAULTS[format] ?? null
  }
}

export function setLastLocation(value, format = 'cartaceo') {
  try {
    if (validLocation(format, value)) localStorage.setItem(LAST_KEYS[format], value)
  } catch {
    // storage unavailable: ignore
  }
}
