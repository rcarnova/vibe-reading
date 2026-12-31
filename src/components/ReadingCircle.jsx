import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAllRows'
import { useCoverImage } from '../hooks/useCoverImage'
import { generateCoverPlaceholder } from '../utils/generateCoverPlaceholder'
import { bookLocationLabel } from '../utils/bookLocation'

const TZ = 'Europe/Rome'
const DAY_MS = 86400000
const STATUS = { read: 'Letto', reading: 'In lettura', 'to-read': 'Da leggere', 'in-consultazione': 'In consultazione' }

const norm = (s) => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const dayNumber = (d) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d)) / DAY_MS
const longDate = (d) => new Intl.DateTimeFormat('it-IT', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(d)
const shortDate = (d) => new Intl.DateTimeFormat('it-IT', { timeZone: TZ, day: 'numeric', month: 'long' }).format(d)
const hour = (d) => new Intl.DateTimeFormat('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d)

function countdown(date) {
  const n = dayNumber(date) - dayNumber(new Date())
  return n <= 0 ? 'è oggi' : n === 1 ? 'è domani' : `tra ${n} giorni`
}

// Same title (or one is the start of the other) and same author surname
function findInLibrary({ title, author }, library) {
  const t = norm(title)
  const surname = norm(author).split(' ').pop()
  return library.find((b) => {
    const bt = norm(b.title)
    return norm(b.author).includes(surname) && (bt === t || bt.startsWith(`${t} `) || t.startsWith(`${bt} `))
  }) ?? null
}

const addLink = ({ title, author }) => `/add-book?q=${encodeURIComponent(`${title} ${author}`)}`

function CircleBook({ book, owned }) {
  const { loading, url } = useCoverImage(owned ?? { title: book.title, author: book.author, isbn: null, genre: null, cover_url: null }, { fetchDescription: false })
  const placeholder = generateCoverPlaceholder(book.title, book.author)
  const facts = owned
    ? [
        owned.status === 'read' && owned.read_year ? `Letto nel ${owned.read_year}` : STATUS[owned.status],
        [owned.format === 'ebook' ? 'ebook' : 'cartaceo', bookLocationLabel(owned)].filter(Boolean).join(', '),
        owned.pages && `${owned.pages} pagine`,
      ].filter(Boolean).join(' · ')
    : 'Non è nella tua libreria'

  return (
    <Link to={owned ? `/book/${owned.id}` : addLink(book)} className="group flex gap-4 min-w-0">
      <div className="w-20 shrink-0 aspect-[2/3] bg-badge overflow-hidden" style={{ boxShadow: '2px 3px 8px rgba(0,0,0,0.18)' }}>
        {!loading && (
          <img
            src={url || placeholder}
            alt={`Copertina di ${book.title}`}
            className="w-full h-full object-cover"
            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = placeholder }}
          />
        )}
      </div>
      <div className="min-w-0">
        <h3 className="font-serif text-lg leading-snug text-ink group-hover:underline underline-offset-4 decoration-1">{book.title}</h3>
        <p className="font-sans text-[12px] font-semibold text-ink mt-1">{book.author}</p>
        <p className="font-sans text-[12px] text-muted mt-1.5">{facts}</p>
        <p className="font-sans text-[12px] text-accent mt-1.5">
          {!owned ? 'Cercalo e aggiungilo' : owned.takeaway ? 'Rileggi cosa ti ha lasciato' : 'Apri la scheda e prepara i tuoi appunti'}
        </p>
      </div>
    </Link>
  )
}

export default function ReadingCircle({ className = '', style }) {
  const [data, setData] = useState(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      // Stays visible until the evening of the meeting
      const since = new Date(Date.now() - 3 * 3600000).toISOString()
      const { data: meetings } = await supabase
        .from('circle_meetings').select('id, meets_at, place, books').gte('meets_at', since).order('meets_at')
      if (!meetings?.length || cancelled) return
      const { data: library } = await fetchAllRows(() => supabase
        .from('books').select('id, title, author, status, format, location, pages, read_year, takeaway, isbn, cover_url, genre, tags'))
      if (!cancelled) setData({ meetings, library: library ?? [] })
    }
    load()
    return () => { cancelled = true }
  }, [])

  if (!data) return null
  const [next, ...later] = data.meetings
  const date = new Date(next.meets_at)

  return (
    <section className={className} style={style}>
      <p className="font-sans text-[10px] uppercase tracking-[0.14em] text-accent">Circolo letterario</p>
      <h2 className="font-display font-bold text-2xl sm:text-3xl text-ink leading-tight mt-2">
        Il prossimo incontro {countdown(date)}
      </h2>
      <p className="font-sans text-[13px] text-ink mt-2">
        {longDate(date).replace(/^./, (c) => c.toUpperCase())}, ore {hour(date)}{next.place ? `, ${next.place}` : ''}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-6">
        {next.books.map((b) => <CircleBook key={b.title} book={b} owned={findInLibrary(b, data.library)} />)}
      </div>

      {later.length > 0 && (
        <details className="mt-7 border-t border-rule pt-4">
          <summary className="font-sans text-[12px] text-ink cursor-pointer">
            {later.length === 1 ? 'Un altro incontro in programma' : `Gli altri ${later.length} incontri in programma`}
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {later.map((m) => (
              <li key={m.id} className="flex flex-col sm:flex-row sm:gap-4">
                <span className="font-sans text-[12px] text-muted sm:w-24 shrink-0 sm:pt-0.5">{shortDate(new Date(m.meets_at))}</span>
                <span className="font-serif text-[15px] leading-relaxed text-ink">
                  {m.books.map((b, i) => {
                    const owned = findInLibrary(b, data.library)
                    return (
                      <span key={b.title}>
                        {i > 0 && ', '}
                        <Link to={owned ? `/book/${owned.id}` : addLink(b)} className="underline underline-offset-4 decoration-rule hover:decoration-ink">{b.title}</Link>
                        {!owned && <span className="font-sans text-[11px] text-muted"> (da procurare)</span>}
                      </span>
                    )
                  })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
