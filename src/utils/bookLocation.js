// Where a paper book physically sits. Stored in public.books.location
// ('vercelli' | 'vibo-marina' | null). Ebooks never have a location.

export const LOCATIONS = [
  { value: 'vercelli', label: 'Vercelli' },
  { value: 'vibo-marina', label: 'Vibo Marina' },
]

export function locationLabel(value) {
  return LOCATIONS.find((l) => l.value === value)?.label ?? null
}

export function isPaper(book) {
  return (book?.format ?? 'cartaceo') === 'cartaceo'
}

// Location to show for a book: null for ebooks or when not set.
export function bookLocationLabel(book) {
  return isPaper(book) ? locationLabel(book.location) : null
}

const LAST_KEY = 'last-book-location'

export function getLastLocation() {
  try {
    const v = localStorage.getItem(LAST_KEY)
    return LOCATIONS.some((l) => l.value === v) ? v : null
  } catch {
    return null
  }
}

export function setLastLocation(value) {
  try {
    if (value) localStorage.setItem(LAST_KEY, value)
  } catch {
    // storage unavailable: ignore
  }
}
