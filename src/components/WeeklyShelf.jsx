import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAllRows'
import { useCoverImage } from '../hooks/useCoverImage'
import { parseTitle } from '../utils/parseTitle'
import { generateCoverPlaceholder } from '../utils/generateCoverPlaceholder'
import {
  currentWeek, yearShelf, waitingShelf, pathShelf,
  loadCachedShelf, hydrateTheme, generateTheme,
} from '../utils/weeklyShelf'

const kicker = 'font-sans text-[10px] uppercase tracking-[0.22em] text-accent'
const linkBtn = 'font-sans text-[10px] uppercase tracking-[0.18em] text-muted hover:text-ink border-b border-transparent hover:border-ink transition-colors'

const STATUS = { read: 'Letto', reading: 'In lettura', 'to-read': 'Da leggere' }

function ShelfItem({ item, rank }) {
  const { book, why, whyIsMine } = item
  const { loading, url } = useCoverImage(book, { fetchDescription: false })
  const placeholder = generateCoverPlaceholder(book.title, book.author)
  const { title } = parseTitle(book.title)
  const status = book.status === 'read' && book.read_year ? `Letto nel ${book.read_year}` : STATUS[book.status]

  return (
    <Link to={`/book/${book.id}`} className="group flex flex-col">
      <span className="font-display italic text-3xl text-rule leading-none mb-3 group-hover:text-accent transition-colors">
        {rank}
      </span>
      <div className="relative bg-badge aspect-[2/3] overflow-hidden" style={{ boxShadow: '2px 3px 12px rgba(0,0,0,0.14)' }}>
        {loading ? (
          <div className="absolute inset-0 animate-pulse bg-rule" />
        ) : (
          <img
            src={url || placeholder}
            alt={`Copertina di ${book.title}`}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = placeholder }}
          />
        )}
      </div>
      <h3 className="font-display font-bold text-[1.05rem] leading-snug text-ink mt-4 group-hover:text-accent transition-colors">
        {title}
      </h3>
      {book.author && (
        <p className="font-sans text-[10px] uppercase tracking-[0.14em] text-muted mt-1">{book.author}</p>
      )}
      {why && (
        <p className="font-serif text-sm leading-relaxed text-ink mt-3">
          {whyIsMine ? <>&ldquo;{why}&rdquo;</> : why}
        </p>
      )}
      {status && <p className="font-sans text-[10px] tracking-wide text-muted mt-3">{status}</p>}
    </Link>
  )
}

const BOOK_FIELDS = 'id, title, author, genre, status, owned, rating, impact_score, takeaway, read_year, synopsis, isbn, cover_url, format, tags, created_at'

export default function WeeklyShelf({ user, className = 'mb-16', style }) {
  const week = currentWeek()
  const [books, setBooks] = useState([])

  // Loads its own catalogue, without the Nobel UTET collection (it has its own page).
  useEffect(() => {
    let cancelled = false
    fetchAllRows(() => supabase.from('books').select(BOOK_FIELDS)).then(({ data }) => {
      if (!cancelled) setBooks((data ?? []).filter((b) => !b.tags?.includes('Nobel UTET')))
    })
    return () => { cancelled = true }
  }, [])
  const [shelf, setShelf] = useState(null)
  const [paths, setPaths] = useState(null)
  const [themeState, setThemeState] = useState({ status: 'idle', error: null })

  // Saved reading paths are only needed on "percorso" weeks.
  useEffect(() => {
    if (week.kind !== 'percorso') return
    let cancelled = false
    supabase.from('reading_paths').select('id, content, created_at').order('created_at').then(({ data }) => {
      if (!cancelled) setPaths(data ?? [])
    })
    return () => { cancelled = true }
  }, [week.kind])

  useEffect(() => {
    if (!books.length) return
    let cancelled = false
    async function build() {
      let result = null
      if (week.kind === 'anno') result = yearShelf(books)
      else if (week.kind === 'percorso') {
        if (paths === null) return
        result = pathShelf(books, paths, week.cycle)
      } else if (week.kind === 'tema') {
        const cached = await loadCachedShelf(week.key)
        result = hydrateTheme(cached?.payload, books)
        if (!result && user) {
          setThemeState({ status: 'loading', error: null })
          try {
            const payload = await generateTheme(books, week.key)
            result = hydrateTheme(payload, books)
            setThemeState({ status: 'idle', error: null })
          } catch {
            setThemeState({ status: 'idle', error: 'Non sono riuscito a preparare il tema di questa settimana.' })
          }
        }
      }
      // Fallback so the page never opens empty
      if (!result) result = waitingShelf(books, week.key) ?? yearShelf(books)
      if (!cancelled) setShelf(result)
    }
    build()
    return () => { cancelled = true }
  }, [books, paths, user, week.kind, week.key, week.cycle])

  async function regenerate() {
    setThemeState({ status: 'loading', error: null })
    try {
      const payload = await generateTheme(books, week.key)
      const result = hydrateTheme(payload, books)
      if (result) setShelf(result)
      setThemeState({ status: 'idle', error: null })
    } catch {
      setThemeState({ status: 'idle', error: 'Non sono riuscito a preparare un nuovo tema.' })
    }
  }

  if (!shelf) {
    if (themeState.status !== 'loading') return null
    return (
      <section className={className} style={style}>
        <p className={kicker}>La scelta della settimana · {week.label}</p>
        <div className="h-10 w-2/3 bg-rule animate-pulse mt-4" />
        <p className="font-sans text-xs text-muted mt-4">Sto scegliendo il tema di questa settimana tra i tuoi libri…</p>
      </section>
    )
  }

  return (
    <section className={className} style={style}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className={kicker}>La scelta della settimana · {week.label}</p>
        {user && shelf.kind === 'tema' && (
          <button onClick={regenerate} disabled={themeState.status === 'loading'} className={linkBtn}>
            {themeState.status === 'loading' ? 'Scelgo…' : 'Proponimi un altro tema'}
          </button>
        )}
      </div>
      <p className="font-sans text-[10px] uppercase tracking-[0.18em] text-muted mt-6">{shelf.kicker}</p>
      <h2 className="font-display italic font-black text-4xl sm:text-5xl text-ink leading-[1.05] mt-2 max-w-3xl">
        {shelf.title}
      </h2>
      {shelf.intro && (
        <p className="font-serif text-lg leading-relaxed text-ink mt-5 max-w-2xl">{shelf.intro}</p>
      )}
      <hr className="border-ink mt-8 mb-8" />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-8 gap-y-12">
        {shelf.items.map((item, i) => (
          <ShelfItem key={item.book.id} item={item} rank={i + 1} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-8">
        <p className="font-sans text-[10px] tracking-wide text-muted">
          {shelf.aiNote ? 'Tema e motivazioni scelti dall\'AI tra i tuoi libri, a partire da sinossi e riflessioni. ' : ''}
          Ogni lunedì una scelta diversa.
        </p>
        {shelf.link && user && (
          <Link to={shelf.link.to} className={linkBtn}>{shelf.link.label}</Link>
        )}
      </div>
      {themeState.error && <p className="font-sans text-xs text-accent mt-3">{themeState.error}</p>}
    </section>
  )
}
