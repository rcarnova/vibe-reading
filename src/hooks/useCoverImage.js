import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { generateCoverPlaceholder } from '../utils/generateCoverPlaceholder'
import { generateNobelUtetCover } from '../utils/generateNobelUtetCover'

// Module-level caches. coverCache holds { url } (cards, Home);
// fullCache holds { url, description } once the detail page resolved both.
// Kept apart so a card never hands the detail page a result that skipped
// the synopsis lookup.
const coverCache = new Map()
const fullCache = new Map()

// ─── Cover resolution ─────────────────────────────────────────────────────────

// Returns true if the URL points to a real image. Open Library's cover CDN
// never sends Content-Length on HEAD requests (confirmed for both real and
// missing covers), so that can't be used to tell them apart. What does
// differ: a real cover redirects through archive.org and the final response
// carries a Content-Type; the 1x1 placeholder GIF is served directly with no
// Content-Type at all.
async function isRealImage(url) {
  try {
    const res = await fetch(url, { method: 'HEAD' })
    if (!res.ok) return false
    const contentType = res.headers.get('content-type') ?? ''
    return contentType.startsWith('image/')
  } catch { return false }
}

async function openLibraryCoverByIsbn(isbn) {
  const url = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`
  return (await isRealImage(url)) ? url : null
}

async function openLibraryCoverSearch(title, author) {
  try {
    const q = author
      ? `title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}`
      : `q=${encodeURIComponent(title)}`
    const res = await fetch(`https://openlibrary.org/search.json?${q}&limit=1`)
    if (!res.ok) return null
    const data = await res.json()
    const coverId = data.docs?.[0]?.cover_i
    if (!coverId) return null
    const url = `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`
    return (await isRealImage(url)) ? url : null
  } catch { return null }
}

function normalizeForMatch(s) {
  return (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

// Google's `intitle:` search is fuzzy — it can return an unrelated book that
// just shares a word (e.g. searching "Vita liquida" surfacing "La mia vita").
// Only accept a result whose title actually contains (or is contained by)
// the requested title.
function titleRoughlyMatches(requested, found) {
  const r = normalizeForMatch(requested)
  const f = normalizeForMatch(found)
  if (!r || !f) return false
  return r.includes(f) || f.includes(r) || (r.length > 15 && f.includes(r.slice(0, 15)))
}

// Searches by title/author (not ISBN — matching the exact physical edition
// isn't the goal here, getting a good-looking recognizable cover is) and
// picks the most recent Italian edition that actually has cover art. A
// single ISBN-exact lookup often pins the book to whatever edition happens
// to be on record, which can be a plain library-scan cover from an old
// printing even when a nicer modern reprint exists.
async function googleBooksBestCoverOnce(title, author) {
  const GBOOKS_KEY = import.meta.env.VITE_GOOGLE_BOOKS_API_KEY
  const keyParam = GBOOKS_KEY ? `&key=${GBOOKS_KEY}` : ''
  const q = author
    ? `intitle:${encodeURIComponent(title)}+inauthor:${encodeURIComponent(author)}`
    : `intitle:${encodeURIComponent(title)}`
  const res = await fetch(
    `https://www.googleapis.com/books/v1/volumes?q=${q}&maxResults=10${keyParam}`
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()

  const candidates = (data.items ?? [])
    .map((item) => ({
      thumbnail: item.volumeInfo?.imageLinks?.thumbnail,
      year: parseInt(item.volumeInfo?.publishedDate?.slice(0, 4) || '0', 10),
      isItalian: item.volumeInfo?.language === 'it',
      foundTitle: item.volumeInfo?.title,
    }))
    .filter((c) => c.thumbnail && titleRoughlyMatches(title, c.foundTitle))
    // Italian editions first (this library is Italian-language), then most
    // recent — newer printings tend to have nicer, illustrated cover art.
    .sort((a, b) => (b.isItalian - a.isItalian) || (b.year - a.year))

  if (!candidates.length) return null
  // Note: don't upgrade to zoom=3 — for some editions Google Books has no
  // high-zoom asset and serves a literal "image not available" graphic at
  // that zoom level, even though zoom=1 (the default) is a real cover.
  return candidates[0].thumbnail.replace('http:', 'https:').replace('&edge=curl', '')
}

// Google Books returns intermittent 503s — retry once before giving up.
async function googleBooksBestCover(title, author) {
  try {
    return await googleBooksBestCoverOnce(title, author)
  } catch {
    try {
      await new Promise((r) => setTimeout(r, 800))
      return await googleBooksBestCoverOnce(title, author)
    } catch {
      return null
    }
  }
}

// ─── Description resolution ───────────────────────────────────────────────────

async function googleDescription(isbn, title, author) {
  try {
    const GBOOKS_KEY = import.meta.env.VITE_GOOGLE_BOOKS_API_KEY
    const keyParam = GBOOKS_KEY ? `&key=${GBOOKS_KEY}` : ''
    const q = isbn
      ? `isbn:${isbn}`
      : `intitle:${encodeURIComponent(title)}+inauthor:${encodeURIComponent(author)}`
    const res = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=${q}&maxResults=1${keyParam}`
    )
    if (!res.ok) return null
    const data = await res.json()
    return data.items?.[0]?.volumeInfo?.description || null
  } catch { return null }
}

async function openLibraryDescription(isbn, title, author) {
  try {
    const searchUrl = isbn
      ? `https://openlibrary.org/search.json?isbn=${isbn}&limit=1`
      : `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=1`

    const searchRes = await fetch(searchUrl)
    if (!searchRes.ok) return null
    const searchData = await searchRes.json()

    const workKey = searchData.docs?.[0]?.key
    if (!workKey) return null

    const workRes = await fetch(`https://openlibrary.org${workKey}.json`)
    if (!workRes.ok) return null
    const workData = await workRes.json()

    const desc = workData.description
    if (!desc) return null
    return typeof desc === 'string' ? desc : (desc.value ?? null)
  } catch { return null }
}

// ─── Main resolver ────────────────────────────────────────────────────────────

async function resolve(book, { fetchDescription = false, forceRegenerate = false } = {}) {
  const { isbn, title, author } = book

  // Nobel UTET collection entries aren't real catalogued books (their
  // "title" is just the author's name) — searching Google Books/Open
  // Library for them is pointless. Always use the dedicated collection
  // cover style instead of running the full resolution chain.
  if (book.tags?.includes('Nobel UTET')) {
    return { url: generateNobelUtetCover(author, book.year), description: null }
  }

  // ── Cover ──
  let url = book.cover_url || null

  if (!url) {
    // 1. Google Books by title+author — best coverage, picks the most
    // recent edition with real cover art rather than pinning to whatever
    // edition the ISBN on record happens to be.
    url = await googleBooksBestCover(title, author)

    // 2. Open Library search by title+author → cover_i
    if (!url) {
      url = await openLibraryCoverSearch(title, author)
    }

    // 3. Open Library by ISBN, as a last resort if there's one on record
    if (!url && isbn) {
      url = await openLibraryCoverByIsbn(isbn)
    }

    // 4. Placeholder — always show something
    if (!url) {
      url = generateCoverPlaceholder(title, author)
    }
  }

  // ── Synopsis ──
  // Never AI-generated. AI-written synopses in the DB are treated as missing.
  const dbSynopsis = storedSynopsis(book)

  // Cards and Home never look anything up.
  if (!fetchDescription) {
    return { url, description: dbSynopsis }
  }

  // Lookup runs at most once per book: synopsis_checked_at marks it done.
  if (!forceRegenerate && (book.synopsis_checked_at || dbSynopsis)) {
    return { url, description: dbSynopsis }
  }

  // Google Books → Open Library → nothing.
  let description = await googleDescription(isbn, title, author)

  if (!description) {
    description = await openLibraryDescription(isbn, title, author)
  }

  // Always persist the outcome, so the lookup is never repeated. When
  // nothing is found, any old AI text stays in the DB but stays hidden
  // because ai_synopsis is still true.
  const checkedAt = new Date().toISOString()
  const update = description
    ? { synopsis: description, ai_synopsis: false, synopsis_checked_at: checkedAt }
    : { synopsis_checked_at: checkedAt }

  supabase
    .from('books')
    .update(update)
    .eq('id', book.id)
    .then(({ error }) => {
      if (error) console.error('Failed to save synopsis lookup:', error.message)
    })

  return { url, description: description ?? (forceRegenerate ? null : dbSynopsis) }
}

// The DB synopsis, or null when it's missing or was written by AI.
function storedSynopsis(book) {
  return book.synopsis && book.ai_synopsis !== true ? book.synopsis : null
}

/**
 * useCoverImage(book, { fetchDescription })
 *
 * Returns { loading, url, description, regenerate } where:
 *   loading     – true while resolution is in flight
 *   url         – resolved cover image URL (never null — falls back to placeholder)
 *   description – synopsis text, or null. Never AI-generated.
 *
 * fetchDescription (default false): when false, only the DB synopsis is
 * used (if not AI-written) and no external lookup happens — use this for
 * cards and lists. Only the detail page passes true, and only for a
 * signed-in user (the outcome must be saved); the Google Books /
 * Open Library lookup then runs at most once per book.
 */
export function useCoverImage(book, { fetchDescription = false } = {}) {
  const cacheKey = book.isbn || `${book.title}::${book.author}`
  const cache = fetchDescription ? fullCache : coverCache

  const [state, setState] = useState(() => {
    const hit = cache.get(cacheKey) ?? (fetchDescription ? null : fullCache.get(cacheKey))
    if (hit) return { loading: false, url: hit.url, description: hit.description ?? null }
    return { loading: true, url: null, description: null }
  })

  useEffect(() => {
    if (cache.has(cacheKey) || (!fetchDescription && fullCache.has(cacheKey))) return

    let cancelled = false

    resolve(book, { fetchDescription }).then((result) => {
      if (cancelled) return
      cache.set(cacheKey, result)
      setState({ loading: false, ...result })
    })

    return () => { cancelled = true }
  }, [cacheKey, fetchDescription]) // eslint-disable-line react-hooks/exhaustive-deps

  async function regenerate() {
    setState((s) => ({ ...s, loading: true }))
    const result = await resolve(book, { fetchDescription: true, forceRegenerate: true })
    fullCache.set(cacheKey, result)
    setState({ loading: false, ...result })
  }

  // Cards always read the synopsis from the book row itself, never from a
  // cached lookup, so a hidden AI synopsis can't leak through the cache.
  const description = fetchDescription ? state.description : storedSynopsis(book)

  return { ...state, description, regenerate }
}
