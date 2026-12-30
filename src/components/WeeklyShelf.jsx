import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAllRows'
import { useCoverImage } from '../hooks/useCoverImage'
import { parseTitle } from '../utils/parseTitle'
import { generateCoverPlaceholder } from '../utils/generateCoverPlaceholder'
import {
  currentWeek, yearShelf, waitingShelf, pathShelf,
  loadCachedShelf, hydrateTheme, generateTheme, seeded,
} from '../utils/weeklyShelf'

const redLabel = 'font-sans text-[10px] uppercase tracking-[0.14em] text-accent'
const linkBtn = 'font-sans text-[10px] uppercase tracking-[0.18em] text-muted hover:text-ink border-b border-transparent hover:border-ink transition-colors'

const STATUS = { read: 'Letto', reading: 'In lettura', 'to-read': 'Da leggere' }

// One solid colour per pick, shared by its card and its spine in the drawing.
const TINTS = ['#E9B8A6', '#2F5D62', '#E3B23C', '#8FA98F', '#7A4B5E']

// Card widths on a 6-column grid, so any number of picks fills its rows.
const SPANS = {
  1: ['sm:col-span-6'],
  2: ['sm:col-span-3', 'sm:col-span-3'],
  3: ['sm:col-span-2', 'sm:col-span-2', 'sm:col-span-2'],
  4: ['sm:col-span-3', 'sm:col-span-3', 'sm:col-span-3', 'sm:col-span-3'],
  5: ['sm:col-span-3', 'sm:col-span-3', 'sm:col-span-2', 'sm:col-span-2', 'sm:col-span-2'],
}

// Drawing: a shelf of plain spines, with this week's picks coloured and
// pulled up. It changes every week because it is seeded by the week.
function ShelfDrawing({ seed, picks }) {
  const rnd = seeded(`${seed}:shelf`)
  const total = 19
  const spines = Array.from({ length: total }, () => ({ w: 15 + rnd() * 15, h: 82 + rnd() * 42, band: rnd() }))
  const step = total / picks
  const chosen = new Map(Array.from({ length: picks }, (_, i) => [Math.floor(i * step + rnd() * (step - 0.5)), i]))
  const width = spines.reduce((sum, b) => sum + b.w + 3, 0)
  const base = 160
  const xs = spines.map((_, i) => spines.slice(0, i).reduce((sum, b) => sum + b.w + 3, 0))
  return (
    <svg viewBox={`-10 0 ${width + 20} 170`} className="w-full max-w-[520px] mx-auto" aria-hidden="true">
      {spines.map((b, i) => {
        const pick = chosen.get(i)
        const picked = pick !== undefined
        const y = base - b.h - (picked ? 22 : 0)
        return (
          <g key={i} stroke="#1A1A1A" strokeWidth="1.4" strokeLinejoin="round">
            <rect x={xs[i]} y={y} width={b.w} height={b.h} rx="1.5" fill={picked ? TINTS[pick] : '#FAFAF8'} />
            <line x1={xs[i]} x2={xs[i] + b.w} y1={y + 12 + b.band * 10} y2={y + 12 + b.band * 10} />
            <line x1={xs[i]} x2={xs[i] + b.w} y1={y + b.h - 14} y2={y + b.h - 14} />
          </g>
        )
      })}
      <line x1="-10" x2={width + 10} y1={base + 1} y2={base + 1} stroke="#1A1A1A" strokeWidth="2" />
    </svg>
  )
}

function ShelfItem({ item, index, span }) {
  const { book, why, whyIsMine } = item
  const { loading, url } = useCoverImage(book, { fetchDescription: false })
  const placeholder = generateCoverPlaceholder(book.title, book.author)
  const { title } = parseTitle(book.title)
  const status = book.status === 'read' && book.read_year ? `Letto nel ${book.read_year}` : STATUS[book.status]

  return (
    <Link to={`/book/${book.id}`} className={`group flex flex-col text-left ${span}`}>
      <div className="flex items-center justify-center h-60 sm:h-64" style={{ backgroundColor: TINTS[index % TINTS.length] }}>
        {loading ? (
          <div className="h-[78%] aspect-[2/3] animate-pulse bg-paper/40" />
        ) : (
          <img
            src={url || placeholder}
            alt={`Copertina di ${book.title}`}
            className="h-[78%] w-auto max-w-[70%] object-contain group-hover:-translate-y-1 transition-transform duration-300"
            style={{ filter: 'drop-shadow(3px 4px 7px rgba(0,0,0,0.3))' }}
            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = placeholder }}
          />
        )}
      </div>
      <p className={`${redLabel} mt-3`}>{book.genre || 'Libri'}</p>
      <h3 className="font-serif text-xl leading-snug text-ink mt-1 group-hover:underline underline-offset-4 decoration-1">
        {title}
      </h3>
      {why && (
        <p className="font-serif text-[15px] leading-relaxed text-ink mt-2">
          {whyIsMine ? <>&ldquo;{why}&rdquo;</> : why}
        </p>
      )}
      <p className="font-sans text-[11px] text-ink mt-3">
        {book.author && <span className="font-semibold">Di {book.author}</span>}
        {status && <span className="text-muted">{book.author ? '  ·  ' : ''}{status}</span>}
      </p>
    </Link>
  )
}

const BOOK_FIELDS = 'id, title, author, genre, status, owned, rating, impact_score, takeaway, read_year, synopsis, isbn, cover_url, format, tags, created_at'

export default function WeeklyShelf({ user, canGenerate = false, className = 'mb-16', style }) {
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
        if (!result && canGenerate) {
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
  }, [books, paths, canGenerate, week.kind, week.key, week.cycle])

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
    return (
      <section className={className} style={style}>
        <div className="max-w-2xl mx-auto text-center py-10">
          <p className={redLabel}>La scelta della settimana</p>
          <div className="h-10 w-2/3 bg-rule animate-pulse mt-5 mx-auto" />
          {themeState.status === 'loading' && (
            <p className="font-sans text-xs text-muted mt-5">Sto scegliendo il tema di questa settimana tra i tuoi libri…</p>
          )}
        </div>
      </section>
    )
  }

  const spans = SPANS[shelf.items.length] ?? SPANS[5]

  return (
    <section className={className} style={style}>
      <header className="max-w-2xl mx-auto text-center">
        <ShelfDrawing seed={week.key} picks={shelf.items.length} />
        <p className={`${redLabel} mt-8`}>{shelf.kicker}</p>
        <h2 className="font-display font-bold text-4xl sm:text-5xl text-ink leading-[1.1] mt-3">{shelf.title}</h2>
        {shelf.intro && <p className="font-serif text-lg leading-relaxed text-ink mt-5">{shelf.intro}</p>}
        <p className="font-sans text-[11px] text-ink mt-6">
          <span className="font-semibold">La scelta della settimana</span>
          <span className="text-muted ml-2">{week.label}</span>
        </p>
      </header>
      <hr className="border-rule mt-8 mb-8" />
      <div className="grid grid-cols-1 sm:grid-cols-6 gap-x-6 gap-y-10">
        {shelf.items.map((item, i) => (
          <ShelfItem key={item.book.id} item={item} index={i} span={spans[i]} />
        ))}
      </div>
      <hr className="border-rule mt-10 mb-5" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-sans text-[11px] text-muted">
          {shelf.aiNote ? "Tema e motivazioni scelti dall'AI tra i tuoi libri. " : ''}Ogni lunedì una scelta diversa.
        </p>
        {canGenerate && week.kind === 'tema' && (
          <button onClick={regenerate} disabled={themeState.status === 'loading'} className={linkBtn}>
            {themeState.status === 'loading' ? 'Scelgo…' : shelf.kind === 'tema' ? 'Proponimi un altro tema' : 'Scegli il tema della settimana'}
          </button>
        )}
        {shelf.link && user && (
          <Link to={shelf.link.to} className={linkBtn}>{shelf.link.label}</Link>
        )}
      </div>
      {themeState.error && <p className="font-sans text-xs text-accent mt-3">{themeState.error}</p>}
    </section>
  )
}
