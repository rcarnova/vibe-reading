import { useState, useRef, useEffect } from 'react'
import { authedFetch } from '../lib/authedFetch'
import { Link } from 'react-router-dom'
import { Copy, ExternalLink, Sparkles } from 'lucide-react'
import VibeLogo from '../components/VibeLogo'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import WeeklyShelf from '../components/WeeklyShelf'
import { loadAgenda, AGENDA_MAX } from '../utils/agenda'
import { fetchAllRows } from '../lib/fetchAllRows'
import { useCoverImage } from '../hooks/useCoverImage'
import { generateCoverPlaceholder } from '../utils/generateCoverPlaceholder'
import { formatReadBook, USER_VOICE_INSTRUCTION } from '../utils/formatReadBook'

// ─── Recommendations API ──────────────────────────────────────────────────────

async function getRecommendations(userInput, toReadBooks, agenda, readBooks = []) {
  const bookList = toReadBooks
    .map((b) => `${b.owned === false ? '○' : '✓'} ${b.title} — ${b.author ?? ''}`)
    .join('\n')

  const agendaLine = agenda?.trim()
    ? `Questa settimana ha in agenda: ${agenda.trim()}\n\n`
    : ''

  const readLine = readBooks.length
    ? `Libri già letti che gli hanno lasciato qualcosa (★ = rating, impatto da 1 a 5, tra apici il suo takeaway):\n${readBooks.map(formatReadBook).join('\n')}\n\n`
    : ''

  const agendaSuffix = agenda?.trim()
    ? ' e che siano utili anche rispetto a quello che ha in agenda'
    : ''

  const res = await authedFetch('/api/anthropic', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 800,
      system: 'Sei un consulente di lettura personale. Rispondi sempre in italiano. Sii diretto e coinvolgente. Preferisci suggerire libri già posseduti dall\'utente (✓) rispetto a quelli in wishlist (○), a meno che non sia chiaramente più pertinente. ' + USER_VOICE_INSTRUCTION,
      messages: [{
        role: 'user',
        content: `Il lettore è curioso di: '${userInput}'

${agendaLine}${readLine}Libri da leggere (✓ = posseduto, ○ = wishlist):
${bookList}

Scegli esattamente 3 libri da questa lista che rispondono alla sua curiosità${agendaSuffix}. Per ognuno scrivi:
- Titolo esatto (deve corrispondere alla lista)
- Una sola frase (max 20 parole) che spiega perché questo libro risponde alla sua curiosità specifica

Se nessun libro della lista è adatto, suggerisci 1 libro esterno chiaramente marcato come [Nuovo] e spiega brevemente.

Formato risposta (JSON):
{
  "books": [
    {
      "title": "titolo esatto",
      "reason": "una frase breve",
      "isExternal": false
    }
  ]
}
Rispondi SOLO con il JSON, niente altro.`,
      }],
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err?.error?.message || `Errore API ${res.status}`)
  }

  const data = await res.json()
  const text = data.content[0].text.trim()
  const clean = text.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
  return JSON.parse(clean)
}

// ─── Work projects API ─────────────────────────────────────────────────────────

const TIPOLOGIA_TO_GENRES = {
  'Coaching': ['Leadership e management', 'Crescita personale'],
  'Strategy': ['Leadership e management', 'Vendita e business'],
  'Rebranding': ['Arte e design', 'Comunicazione e media'],
  'Identity': ['Arte e design', 'Comunicazione e media'],
  'Branding': ['Arte e design', 'Comunicazione e media'],
  'Brand Building': ['Arte e design', 'Comunicazione e media'],
  'Copy': ['Comunicazione e media'],
  'Speaker': ['Comunicazione e media'],
  'Marketing': ['Vendita e business', 'Comunicazione e media'],
  'Cultura organizzativa': ['Leadership e management', 'Crescita personale'],
  'Affiancamento': ['Leadership e management'],
  'Interno Venturo': ['Leadership e management'],
}

async function fetchActiveProjects() {
  const res = await authedFetch('/api/notion-projects')
  if (!res.ok) return []
  const data = await res.json()
  return data.projects ?? []
}

async function fetchProjectBooks(projects) {
  if (!projects.length) return []

  const genreSet = new Set()
  projects.forEach((p) => {
    (p.tipologia ?? []).forEach((t) => {
      (TIPOLOGIA_TO_GENRES[t] ?? []).forEach((g) => genreSet.add(g))
    })
  })
  if (!genreSet.size) return []

  const { data: candidates } = await supabase
    .from('books')
    .select('id, title, author, genre, synopsis, cover_url')
    .in('genre', Array.from(genreSet))
    .not('synopsis', 'is', null)
    .limit(40)

  if (!candidates?.length) return []

  const projectList = projects
    .map((p) => `- "${p.name}" (${(p.tipologia ?? []).join(', ') || 'senza tipologia'}, fase: ${p.fase ?? 'n/d'})`)
    .join('\n')

  const list = candidates
    .map((c, i) => `${i}. "${c.title}" — ${c.author ?? 'autore sconosciuto'} [${c.genre}]. ${(c.synopsis ?? '').slice(0, 150)}`)
    .join('\n')

  const res = await authedFetch('/api/anthropic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 500,
      system: 'Sei un consulente di lettura personale. Rispondi sempre in italiano.',
      messages: [{
        role: 'user',
        content: `Questi sono i progetti di lavoro attualmente in corso:
${projectList}

Questi sono i libri disponibili nella biblioteca, numerati:
${list}

Scegli fino a 3 libri da questo elenco che sarebbero utili rispetto a questi progetti di lavoro — per temi, competenze o prospettiva. Per ognuno indica a quale progetto si collega. Motiva con una frase breve (max 20 parole).

Rispondi in questo formato JSON:
{
  "picks": [
    { "index": 0, "project": "nome del progetto", "reason": "una frase breve" }
  ]
}
Solo JSON, nient'altro. Se nessun libro è rilevante, restituisci una lista vuota.`,
      }],
    }),
  })

  if (!res.ok) return []

  const data = await res.json()
  const text = data.content[0].text.trim()
  const clean = text.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')

  let parsed
  try { parsed = JSON.parse(clean) } catch { return [] }

  const seen = new Set()
  return (parsed.picks ?? [])
    .map((p) => {
      const c = candidates[p.index]
      if (!c) return null
      return { id: c.id, title: c.title, author: c.author, cover_url: c.cover_url, reason: p.reason, project: p.project }
    })
    .filter(Boolean)
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .slice(0, 3)
}

// ─── Reality bridge API ───────────────────────────────────────────────────────

const RSS_FEEDS = [
  { url: 'https://api.rss2json.com/v1/api.json?rss_url=https://www.repubblica.it/rss/homepage/rss2.0.xml', source: 'Repubblica' },
  { url: 'https://api.rss2json.com/v1/api.json?rss_url=https://www.ilsole24ore.com/rss/italia.xml',       source: 'Il Sole 24 Ore' },
  { url: 'https://api.rss2json.com/v1/api.json?rss_url=https://www.ansa.it/sito/ansait_rss.xml',          source: 'ANSA' },
  { url: 'https://api.rss2json.com/v1/api.json?rss_url=https://www.internazionale.it/sitemaps/rss.xml',   source: 'Internazionale' },
]

const NEWS_MAX_AGE_MS = 36 * 60 * 60 * 1000
const NEWS_PER_SOURCE = 6

// rss2json returns pubDate as "YYYY-MM-DD HH:MM:SS" in UTC; fall back to Date.parse for other formats
function parsePubDate(raw) {
  if (!raw) return null
  const s = String(raw).trim()
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/)
  const t = m ? Date.parse(`${m[1]}T${m[2]}Z`) : Date.parse(s)
  return Number.isNaN(t) ? null : t
}

// e.g. "10 dicembre, 13:55"
function formatNewsDate(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const day = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', timeZone: 'Europe/Rome' })
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' })
  return `${day}, ${time}`
}

async function fetchNews() {
  const now = Date.now()
  const results = await Promise.allSettled(
    RSS_FEEDS.map(({ url, source }) =>
      fetch(url)
        .then((r) => r.json())
        .then((data) =>
          (data.items ?? [])
            .map((item) => ({
              title:       (item.title ?? '').trim(),
              description: (item.description ?? '').replace(/<[^>]+>/g, '').slice(0, 200).trim(),
              link:        item.link ?? '',
              pubDate:     parsePubDate(item.pubDate),
              source,
            }))
            .filter((item) => item.pubDate && now - item.pubDate <= NEWS_MAX_AGE_MS)
            .sort((a, b) => b.pubDate - a.pubDate)
            .slice(0, NEWS_PER_SOURCE)
        )
    )
  )

  const allItems = results
    .filter((r) => r.status === 'fulfilled')
    .flatMap((r) => r.value)

  const seen = new Set()
  return allItems
    .filter((item) => {
      if (!item.title || seen.has(item.title)) return false
      seen.add(item.title)
      return true
    })
    .sort((a, b) => b.pubDate - a.pubDate)
}

// Find the fetched news item the AI picked, by title (never trust URLs from the AI)
function matchNewsItem(news, title) {
  if (!title || !news?.length) return null
  const t = title.toLowerCase().trim()
  return news.find((n) => n.title?.toLowerCase().trim() === t)
    ?? news.find(
      (n) => n.title?.toLowerCase().includes(t.slice(0, 30))
        || t.includes(n.title?.toLowerCase()?.slice(0, 30))
    )
    ?? null
}

async function generateConnection(news, books, agenda) {
  const agendaLine = agenda?.trim()
    ? `L'utente questa settimana ha in agenda: ${agenda.trim()}.\n\n`
    : ''

  const agendaSuffix = agenda?.trim()
    ? ', tenendo conto del suo contesto settimanale'
    : ''

  const res = await authedFetch('/api/anthropic', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 600,
      system: `Sei un consulente culturale. Rispondi sempre in italiano. ${USER_VOICE_INSTRUCTION}`,
      messages: [{
        role: 'user',
        content: `${agendaLine}Queste sono le notizie di oggi:
${news.map((n) => `- [${formatNewsDate(n.pubDate)}] ${n.title}: ${n.description}`).join('\n')}

Questi sono i libri nella biblioteca dell'utente (tutti gli stati):
${books.map((b) => `${b.status === 'read' ? formatReadBook(b) : `- ${b.title} (${b.author ?? ''})`} [${b.status}]`).join('\n')}

Trova UN SOLO collegamento interessante tra una notizia attuale e un libro in biblioteca${agendaSuffix}. Scegli il collegamento più sorprendente e non ovvio.

Rispondi in JSON:
{
  "news_title": "titolo esatto della notizia, senza la data",
  "book_title": "titolo esatto del libro in biblioteca",
  "connection": "una frase di max 30 parole che spiega il collegamento inaspettato",
  "spark": "una domanda provocatoria di max 15 parole che collega i due"
}
Solo JSON.`,
      }],
    }),
  })
  if (!res.ok) throw new Error(`API error ${res.status}`)
  const data = await res.json()
  const text = data.content[0].text.trim()
  const clean = text.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
  const conn = JSON.parse(clean)
  delete conn.news_url
  const item = matchNewsItem(news, conn.news_title)
  conn.news_link = item?.link || null
  conn.news_pubDate = item?.pubDate || null
  return conn
}

// ─── Recommended card ─────────────────────────────────────────────────────────

function RecommendedCard({ rec, libraryBook, index, onNavigate }) {
  const bookForCover = libraryBook ?? {
    title: rec.title,
    author: rec.author ?? '',
    isbn: null,
    genre: null,
    cover_url: null,
  }
  const { loading, url } = useCoverImage(bookForCover)
  const [imgError, setImgError] = useState(false)

  const inner = (
    <div
      className="fade-in flex flex-col h-full rounded-sm overflow-hidden"
      style={{
        animationDelay: `${index * 0.12}s`,
        background: 'rgba(255,255,255,0.85)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        boxShadow: '0 4px 24px rgba(0,0,0,0.1)',
      }}
    >
      <div className="w-full aspect-[2/3] overflow-hidden flex-shrink-0">
        {loading ? (
          <div className="w-full h-full animate-pulse bg-rule" />
        ) : url && !imgError ? (
          <img
            src={url}
            alt={rec.title}
            className="w-full h-full object-cover"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-badge">
            <svg className="w-8 h-8 text-rule" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5 p-4">
        {rec.isExternal && (
          <span className="self-start font-sans text-[9px] uppercase tracking-[0.18em] border border-accent text-accent px-1.5 py-px">
            Nuovo
          </span>
        )}
        <h3 className="font-display font-bold text-[0.92rem] leading-snug text-ink line-clamp-2">
          {rec.title}
        </h3>
        {(libraryBook?.author || rec.author) && (
          <p className="font-sans text-[10px] uppercase tracking-[0.14em] text-muted">
            {libraryBook?.author ?? rec.author}
          </p>
        )}
        <p className="font-serif text-[0.78rem] leading-relaxed text-muted italic mt-1">
          {rec.reason}
        </p>
      </div>
    </div>
  )

  if (libraryBook && !rec.isExternal) {
    return (
      <Link to={`/book/${libraryBook.id}`} onClick={onNavigate} className="flex flex-col hover:opacity-90 transition-opacity">
        {inner}
      </Link>
    )
  }

  return <div className="flex flex-col">{inner}</div>
}

// ─── Reality bridge components ────────────────────────────────────────────────

function BookThumbnail({ book }) {
  const { loading, url } = useCoverImage(book)
  const placeholder = generateCoverPlaceholder(book.title ?? '', book.author ?? '')
  return (
    <div className="flex-shrink-0 overflow-hidden" style={{ width: '40px', aspectRatio: '2/3' }}>
      {loading ? (
        <div className="w-full h-full animate-pulse" style={{ background: 'rgba(255,255,255,0.2)' }} />
      ) : (
        <img
          src={url || placeholder}
          alt={book.title}
          className="w-full h-full object-cover"
          onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = placeholder }}
        />
      )}
    </div>
  )
}

function RealityBridgeSkeleton() {
  return (
    <div
      className="rounded-sm overflow-hidden"
      style={{
        background: 'rgba(255,255,255,0.12)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: '1px solid rgba(255,255,255,0.2)',
        padding: '24px',
      }}
    >
      <div className="flex gap-6">
        <div className="flex-1 flex flex-col gap-2">
          <div className="h-2 rounded animate-pulse w-1/4" style={{ background: 'rgba(255,255,255,0.25)' }} />
          <div className="h-3 rounded animate-pulse w-full" style={{ background: 'rgba(255,255,255,0.2)' }} />
          <div className="h-3 rounded animate-pulse w-3/4" style={{ background: 'rgba(255,255,255,0.15)' }} />
        </div>
        <div className="w-px self-stretch" style={{ background: 'rgba(255,255,255,0.2)' }} />
        <div className="flex gap-3 items-start w-48 flex-shrink-0">
          <div className="flex-shrink-0 animate-pulse rounded-sm" style={{ width: '40px', height: '60px', background: 'rgba(255,255,255,0.2)' }} />
          <div className="flex flex-col gap-2 flex-1">
            <div className="h-3 rounded animate-pulse w-full" style={{ background: 'rgba(255,255,255,0.2)' }} />
            <div className="h-3 rounded animate-pulse w-2/3" style={{ background: 'rgba(255,255,255,0.15)' }} />
          </div>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-2">
        <div className="h-2.5 rounded animate-pulse w-full" style={{ background: 'rgba(255,255,255,0.15)' }} />
        <div className="h-2.5 rounded animate-pulse w-5/6" style={{ background: 'rgba(255,255,255,0.12)' }} />
        <div className="h-2 rounded animate-pulse w-1/2 mt-1" style={{ background: 'rgba(255,255,255,0.1)' }} />
      </div>
    </div>
  )
}

function RealityBridgeCard({ connection, newsUrl, newsDate, book, onRefresh, loadingRefresh, onNavigate }) {
  return (
    <div
      className="rounded-sm overflow-hidden fade-in"
      style={{
        background: 'rgba(255,255,255,0.12)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: '1px solid rgba(255,255,255,0.2)',
        padding: '24px',
      }}
    >
      {/* Top row: news + divider + book */}
      <div className="flex gap-6 items-start">
        {/* News side */}
        <div className="flex-1 min-w-0">
          <span
            className="inline-block font-sans text-[8px] uppercase tracking-[0.2em] px-1.5 py-px mb-2"
            style={{ background: '#FF3D5A', color: 'white' }}
          >
            Oggi
          </span>
          <p className="font-sans text-sm font-medium leading-snug" style={{ color: 'white' }}>
            {connection.news_title}
          </p>
          {newsDate && (
            <p className="font-sans text-[10px] mt-1" style={{ color: 'rgba(255,255,255,0.6)' }}>
              {newsDate}
            </p>
          )}
        </div>

        {/* Divider */}
        <div className="w-px self-stretch flex-shrink-0" style={{ background: 'rgba(255,255,255,0.25)' }} />

        {/* Book side */}
        <div className="flex gap-3 items-start flex-shrink-0" style={{ width: '180px' }}>
          {book && <BookThumbnail book={book} />}
          <div className="min-w-0">
            <p className="font-display font-semibold text-sm leading-snug line-clamp-3" style={{ color: 'white' }}>
              {connection.book_title}
            </p>
            {book?.author && (
              <p className="font-sans text-[10px] uppercase tracking-[0.12em] mt-1" style={{ color: 'rgba(255,255,255,0.6)' }}>
                {book.author}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Connection text */}
      <div className="mt-5 pt-5" style={{ borderTop: '1px solid rgba(255,255,255,0.15)' }}>
        <p className="font-serif text-[0.88rem] leading-relaxed italic" style={{ color: 'rgba(255,255,255,0.9)' }}>
          {connection.connection}
        </p>
        <p className="font-sans text-xs mt-3" style={{ color: 'rgba(255,255,255,0.6)' }}>
          → {connection.spark}
        </p>
      </div>

      {/* Action links + refresh */}
      <div className="mt-5 flex flex-wrap items-center gap-4 justify-between">
        <div className="flex items-center gap-4">
          {newsUrl && (
            <a
              href={newsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-sans text-[10px] uppercase tracking-[0.16em] transition-opacity hover:opacity-70"
              style={{ color: 'rgba(255,255,255,0.75)' }}
            >
              <ExternalLink size={10} strokeWidth={1.75} />
              Leggi la notizia
            </a>
          )}
          {book?.id && (
            <Link
              to={`/book/${book.id}`}
              onClick={onNavigate}
              className="font-sans text-[10px] uppercase tracking-[0.16em] transition-opacity hover:opacity-70"
              style={{ color: 'rgba(255,255,255,0.75)' }}
            >
              Vai al libro →
            </Link>
          )}
        </div>
        <button
          onClick={onRefresh}
          disabled={loadingRefresh}
          className="font-sans text-[10px] uppercase tracking-[0.16em] transition-opacity disabled:opacity-40"
          style={{ color: 'rgba(255,255,255,0.5)', background: 'none', border: 'none', cursor: loadingRefresh ? 'not-allowed' : 'pointer' }}
        >
          {loadingRefresh ? 'Cercando…' : 'Trova un altro collegamento'}
        </button>
      </div>
    </div>
  )
}

// ─── Almanac (on this day) ─────────────────────────────────────────────────────

// Real, sourced historical events from Wikipedia — the AI only reasons over
// these, it never recalls "what happened on this day" from memory, which
// would risk hallucinated dates/events.
async function fetchOnThisDayEvents() {
  const now = new Date()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  try {
    const res = await fetch(`https://api.wikimedia.org/feed/v1/wikipedia/it/onthisday/events/${mm}/${dd}`)
    if (!res.ok) return []
    const data = await res.json()
    return (data.events ?? [])
      .filter((e) => e.text && e.year)
      .map((e) => ({ text: e.text, year: e.year }))
  } catch {
    return []
  }
}

async function fetchAlmanacConnection(events, books) {
  if (!events.length || !books.length) return null

  const eventList = events
    .map((e, i) => `${i}. (${e.year}) ${e.text}`)
    .join('\n')

  const bookList = books
    .map((b, i) => `${i}. "${b.title}" — ${b.author ?? ''} [${b.genre ?? 'genere non specificato'}]`)
    .join('\n')

  const res = await authedFetch('/api/anthropic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 400,
      system: 'Sei uno storico e consulente culturale. Rispondi sempre in italiano.',
      messages: [{
        role: 'user',
        content: `Ecco un elenco di eventi realmente accaduti in questo giorno nella storia (fonte: Wikipedia), numerati:
${eventList}

Scegli l'evento più significativo, sorprendente o interessante — solo tra quelli elencati, non inventarne altri.

Questi sono i libri nella biblioteca dell'utente, numerati:
${bookList}

Trova UN libro da questo elenco che si colleghi in modo interessante all'evento scelto — per tema, epoca, contesto o riflessione che suscita.

Rispondi in questo formato JSON:
{
  "event_index": 0,
  "book_index": 0,
  "connection": "una frase di max 30 parole che spiega il collegamento",
  "spark": "una domanda provocatoria di max 15 parole che collega i due"
}
Solo JSON, nient'altro.`,
      }],
    }),
  })

  if (!res.ok) return null

  const data = await res.json()
  const text = data.content[0].text.trim()
  const clean = text.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')

  let parsed
  try { parsed = JSON.parse(clean) } catch { return null }

  const event = events[parsed.event_index]
  const book = books[parsed.book_index]
  if (!event || !book) return null

  return {
    event_text: event.text,
    event_year: event.year,
    book_id: book.id,
    book_title: book.title,
    book_author: book.author,
    book_cover_url: book.cover_url,
    connection: parsed.connection,
    spark: parsed.spark,
  }
}

function AlmanaccoCard({ almanac, onRefresh, loadingRefresh, onNavigate }) {
  const book = {
    id: almanac.book_id,
    title: almanac.book_title,
    author: almanac.book_author,
    cover_url: almanac.book_cover_url,
  }

  return (
    <div
      className="rounded-sm overflow-hidden fade-in"
      style={{
        background: 'rgba(255,255,255,0.12)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: '1px solid rgba(255,255,255,0.2)',
        padding: '24px',
      }}
    >
      <div className="flex gap-6 items-start">
        <div className="flex-1 min-w-0">
          <span
            className="inline-block font-sans text-[8px] uppercase tracking-[0.2em] px-1.5 py-px mb-2"
            style={{ background: '#2E4057', color: 'white' }}
          >
            {almanac.event_year}
          </span>
          <p className="font-sans text-sm font-medium leading-snug" style={{ color: 'white' }}>
            {almanac.event_text}
          </p>
        </div>

        <div className="w-px self-stretch flex-shrink-0" style={{ background: 'rgba(255,255,255,0.25)' }} />

        <div className="flex gap-3 items-start flex-shrink-0" style={{ width: '180px' }}>
          <BookThumbnail book={book} />
          <div className="min-w-0">
            <p className="font-display font-semibold text-sm leading-snug line-clamp-3" style={{ color: 'white' }}>
              {book.title}
            </p>
            {book.author && (
              <p className="font-sans text-[10px] uppercase tracking-[0.12em] mt-1" style={{ color: 'rgba(255,255,255,0.6)' }}>
                {book.author}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-5 pt-5" style={{ borderTop: '1px solid rgba(255,255,255,0.15)' }}>
        <p className="font-serif text-[0.88rem] leading-relaxed italic" style={{ color: 'rgba(255,255,255,0.9)' }}>
          {almanac.connection}
        </p>
        <p className="font-sans text-xs mt-3" style={{ color: 'rgba(255,255,255,0.6)' }}>
          → {almanac.spark}
        </p>
      </div>

      <div className="mt-5 flex items-center justify-between">
        <Link
          to={`/book/${book.id}`}
          onClick={onNavigate}
          className="font-sans text-[10px] uppercase tracking-[0.16em] transition-opacity hover:opacity-70"
          style={{ color: 'rgba(255,255,255,0.75)' }}
        >
          Vai al libro →
        </Link>
        <button
          onClick={onRefresh}
          disabled={loadingRefresh}
          className="font-sans text-[10px] uppercase tracking-[0.16em] transition-opacity disabled:opacity-40"
          style={{ color: 'rgba(255,255,255,0.5)', background: 'none', border: 'none', cursor: loadingRefresh ? 'not-allowed' : 'pointer' }}
        >
          {loadingRefresh ? 'Cercando…' : 'Un altro evento'}
        </button>
      </div>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

function ss(key) { try { return JSON.parse(sessionStorage.getItem(key)) } catch { return null } }

// Cache with expiry: entries are stored as { data, generatedAt }
const SIX_HOURS_MS = 6 * 60 * 60 * 1000
const within6h = (t) => Date.now() - t < SIX_HOURS_MS
const sameDay = (t) => new Date(t).toDateString() === new Date().toDateString()

function saveCache(key, data) {
  sessionStorage.setItem(key, JSON.stringify({ data, generatedAt: Date.now() }))
}

function readCache(key, isValid) {
  const entry = ss(key)
  if (!entry || typeof entry.generatedAt !== 'number' || !isValid(entry.generatedAt)) return null
  return entry.data ?? null
}

export default function Home() {
  const [input, setInput] = useState(() => ss('home-query') ?? '')
  const [agenda, setAgenda] = useState(() => sessionStorage.getItem('home-agenda') ?? '')
  const [loading, setLoading] = useState(false)
  const [recommendations, setRecommendations] = useState(() => ss('home-recommendations'))
  const [allToRead, setAllToRead] = useState(null)
  const [error, setError] = useState(null)
  const textareaRef = useRef(null)
  const resultsRef = useRef(null)

  const { user, loading: authLoading } = useAuth()
  const signedIn = !!user
  const [aiPref, setAiPref] = useState(() => localStorage.getItem('ai-enabled') === 'true')
  // AI runs only for the signed-in owner: the server refuses anyone else.
  const aiEnabled = aiPref && !!user

  const toggleAI = () => {
    const newValue = !aiPref
    setAiPref(newValue)
    localStorage.setItem('ai-enabled', String(newValue))
  }

  // Agenda: filled from Google Calendar and Notion once per tab, then editable.
  const [agendaInfo, setAgendaInfo] = useState({ loading: false, note: '' })

  async function refreshAgenda() {
    setAgendaInfo({ loading: true, note: '' })
    const { text, note } = await loadAgenda()
    setAgenda(text)
    sessionStorage.setItem('home-agenda', text)
    setAgendaInfo({ loading: false, note })
  }

  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    async function fillAgenda() {
      if (!signedIn) {
        // Never leave private appointments on screen after signing out
        sessionStorage.removeItem('home-agenda')
        setAgenda('')
        return
      }
      if (sessionStorage.getItem('home-agenda')) return
      setAgendaInfo({ loading: true, note: '' })
      const { text, note } = await loadAgenda()
      if (cancelled) return
      // Keep what the user typed while it was loading
      if (!sessionStorage.getItem('home-agenda')) {
        setAgenda(text)
        sessionStorage.setItem('home-agenda', text)
      }
      setAgendaInfo({ loading: false, note })
    }
    fillAgenda()
    return () => { cancelled = true }
  }, [authLoading, signedIn])

  // Reality bridge state
  const [bridgeBooks, setBridgeBooks] = useState([])
  const [bridgeNews, setBridgeNews] = useState(null)
  const [connection, setConnection] = useState(() => readCache('reality-bridge', within6h))
  const [loadingConnection, setLoadingConnection] = useState(false)
  const [loadingRefresh, setLoadingRefresh] = useState(false)

  // Work projects state
  const [workBooks, setWorkBooks] = useState(() => readCache('work-books', within6h))
  const [loadingWorkBooks, setLoadingWorkBooks] = useState(false)

  // Almanac state
  const [almanac, setAlmanac] = useState(() => readCache('almanacco', sameDay))
  const [loadingAlmanac, setLoadingAlmanac] = useState(false)

  // Restore scroll position after state is hydrated
  useEffect(() => {
    const saved = sessionStorage.getItem('home-scroll')
    if (saved) {
      setTimeout(() => window.scrollTo(0, parseInt(saved, 10)), 100)
      sessionStorage.removeItem('home-scroll')
    }
  }, [])

  function saveScroll() {
    sessionStorage.setItem('home-scroll', String(window.scrollY))
  }

  // Fetch books + news + generate connection on mount
  useEffect(() => {
    // Connection already hydrated from sessionStorage in useState initializer (if < 6h old).
    // Still fetch books + news so bridgeBooks/bridgeNews are populated for URL resolution + refresh.

    if (authLoading) return

    async function init() {
      setLoadingConnection(true)
      try {
        const [newsItems, { data: books }] = await Promise.all([
          fetchNews(),
          fetchAllRows(() => supabase.from('books').select('id, title, author, status, isbn, cover_url, owned, rating, impact_score, takeaway, read_year')),
        ])

        if (!newsItems.length || !books?.length) return

        setBridgeNews(newsItems)
        setBridgeBooks(books)

        if (!aiEnabled) return

        // Only generate if not already cached
        const cached = readCache('reality-bridge', within6h)
        if (cached?.news_title) return

        const conn = await generateConnection(newsItems, books, sessionStorage.getItem('home-agenda') ?? '')
        saveCache('reality-bridge', conn)
        setConnection(conn)
      } catch (err) {
        console.error('Reality bridge init error:', err)
        // Fail silently — section hidden
      } finally {
        setLoadingConnection(false)
      }
    }

    init()
  }, [authLoading, aiEnabled])

  // Fetch active work projects + compute connected books on mount
  useEffect(() => {
    const alreadyCached = !!readCache('work-books', within6h)
    if (alreadyCached || !aiEnabled) return

    async function initWork() {
      setLoadingWorkBooks(true)
      try {
        const projects = await fetchActiveProjects()
        if (!projects.length) return
        const books = await fetchProjectBooks(projects)
        saveCache('work-books', books)
        setWorkBooks(books)
      } catch (err) {
        console.error('Work books init error:', err)
        // Fail silently — section hidden
      } finally {
        setLoadingWorkBooks(false)
      }
    }

    initWork()
  }, [aiEnabled])

  async function handleRefreshWorkBooks() {
    if (!aiEnabled) return
    setLoadingWorkBooks(true)
    setWorkBooks(null)
    try {
      const projects = await fetchActiveProjects()
      const books = projects.length ? await fetchProjectBooks(projects) : []
      saveCache('work-books', books)
      setWorkBooks(books)
    } catch (err) {
      console.error('Work books refresh error:', err)
      setWorkBooks([])
    } finally {
      setLoadingWorkBooks(false)
    }
  }

  // Fetch today's real historical events + compute a book connection on mount
  useEffect(() => {
    const alreadyCached = !!readCache('almanacco', sameDay)
    if (alreadyCached || !aiEnabled) return

    async function initAlmanac() {
      setLoadingAlmanac(true)
      try {
        const [events, { data: books }] = await Promise.all([
          fetchOnThisDayEvents(),
          fetchAllRows(() => supabase.from('books').select('id, title, author, genre, cover_url')),
        ])
        if (!events.length || !books?.length) return
        const result = await fetchAlmanacConnection(events, books)
        if (result) {
          saveCache('almanacco', result)
          setAlmanac(result)
        }
      } catch (err) {
        console.error('Almanac init error:', err)
        // Fail silently — section hidden
      } finally {
        setLoadingAlmanac(false)
      }
    }

    initAlmanac()
  }, [aiEnabled])

  async function handleRefreshAlmanac() {
    if (!aiEnabled) return
    setLoadingAlmanac(true)
    setAlmanac(null)
    try {
      const [events, { data: books }] = await Promise.all([
        fetchOnThisDayEvents(),
        fetchAllRows(() => supabase.from('books').select('id, title, author, genre, cover_url')),
      ])
      const result = events.length && books?.length ? await fetchAlmanacConnection(events, books) : null
      saveCache('almanacco', result)
      setAlmanac(result)
    } catch (err) {
      console.error('Almanac refresh error:', err)
      setAlmanac(null)
    } finally {
      setLoadingAlmanac(false)
    }
  }

  async function handleRefreshConnection() {
    if (!bridgeNews?.length || !bridgeBooks.length || !aiEnabled) return
    setLoadingRefresh(true)
    setConnection(null)
    try {
      const conn = await generateConnection(bridgeNews, bridgeBooks, agenda)
      saveCache('reality-bridge', conn)
      setConnection(conn)
    } catch (err) {
      console.error('Reality bridge refresh error:', err)
    } finally {
      setLoadingRefresh(false)
    }
  }

  // Find the matched book in library
  const bridgeBook = connection
    ? bridgeBooks.find((b) => b.title?.toLowerCase() === connection.book_title?.toLowerCase())
      ?? (connection.book_title ? { id: null, title: connection.book_title, author: '', isbn: null, cover_url: null } : null)
    : null

  // Resolve the news link/date from the fetched items only — never from the AI's output.
  // If no fetched item matches, the "Leggi la notizia" link is hidden.
  const matchedNews = connection ? matchNewsItem(bridgeNews, connection.news_title) : null
  const resolvedNewsUrl = (() => {
    const url = matchedNews?.link || connection?.news_link || ''
    return url.startsWith('http') ? url : null
  })()
  const resolvedNewsDate = formatNewsDate(matchedNews?.pubDate || connection?.news_pubDate)

  // Determine whether to show the bridge section at all
  const showBridge = aiEnabled && (loadingConnection || connection)

  function handleInput(e) {
    const value = e.target.value
    setInput(value)
    const el = e.target
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
    // Clear saved recommendations if query changed
    const savedQuery = sessionStorage.getItem('home-query') ?? ''
    if (value.trim() !== savedQuery.trim()) {
      setRecommendations(null)
      sessionStorage.removeItem('home-recommendations')
      sessionStorage.removeItem('home-query')
    }
  }

  async function handleDiscover() {
    setLoading(true)
    setError(null)
    setRecommendations(null)

    try {
      let toRead = allToRead
      if (!toRead) {
        const { data, error: dbErr } = await fetchAllRows(() => supabase
          .from('books')
          .select('*')
          .eq('status', 'to-read'))
        if (dbErr) throw new Error(dbErr.message)
        toRead = data ?? []
        setAllToRead(toRead)
      }

      // Read books carrying the user's own voice (takeaway / impact)
      const { data: voiced } = await supabase
        .from('books')
        .select('title, author, rating, impact_score, takeaway, read_year')
        .eq('status', 'read')
        .or('takeaway.not.is.null,impact_score.not.is.null')
        .order('impact_score', { ascending: false, nullsFirst: false })
        .limit(60)

      const result = await getRecommendations(input.trim(), toRead, agenda, voiced ?? [])

      const enriched = result.books.map((rec) => {
        const match = toRead.find(
          (b) => b.title.toLowerCase() === rec.title.toLowerCase()
            || b.title.toLowerCase().includes(rec.title.toLowerCase().substring(0, 20))
        )
        return { rec, libraryBook: match ?? null }
      })

      setRecommendations(enriched)
      sessionStorage.setItem('home-recommendations', JSON.stringify(enriched))
      sessionStorage.setItem('home-query', input.trim())
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (recommendations && resultsRef.current) {
      resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [recommendations])

  const [copied, setCopied] = useState(false)

  function handleCopy() {
    const lines = recommendations.map(({ rec, libraryBook }, i) => {
      const title = rec.title
      const author = libraryBook?.author ?? rec.author ?? ''
      const authorPart = author ? ` — ${author}` : ''
      return `${i + 1}. ${title}${authorPart}\n   ${rec.reason}`
    }).join('\n\n')

    const text = `📚 I miei prossimi 3 libri\n${input.trim()}\n\n${lines}\n\n— Vibe Reading`
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const canSubmit = input.trim().length >= 20 && !loading && aiEnabled

  return (
    <div style={{ backgroundColor: '#C8D8E8', position: 'relative', minHeight: '100vh' }}>
      {/* Animated gradient orbs */}
      <div
        aria-hidden="true"
        style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}
      >
        <div
          className="orb-breathe"
          style={{
            position: 'absolute', borderRadius: '50%', filter: 'blur(80px)',
            width: '500px', height: '500px',
            background: 'radial-gradient(circle, #FF8C42, #FF3D5A)',
            top: '20%', left: '35%',
          }}
        />
        <div
          className="orb-breathe-delayed"
          style={{
            position: 'absolute', borderRadius: '50%', filter: 'blur(80px)',
            width: '300px', height: '300px',
            background: 'radial-gradient(circle, #FFB347, #FF6B2B)',
            top: '30%', left: '25%',
          }}
        />
      </div>

      {/* Hero */}
      <section
        style={{ position: 'relative', zIndex: 1 }}
        className="flex flex-col items-center px-6 pt-20 pb-16"
      >
        <h1 className="mb-4">
          <VibeLogo size="lg" theme="light" />
        </h1>

        <p
          className="font-sans font-light text-xs uppercase tracking-[0.28em] mb-10 text-center"
          style={{ color: 'rgba(255,255,255,0.85)' }}
        >
          Cosa ti incuriosisce oggi?
        </p>

        <div style={{ width: 'min(600px, 90vw)' }} className="flex flex-col gap-4">
          <textarea
            ref={textareaRef}
            value={input}
            onInput={handleInput}
            onChange={handleInput}
            placeholder="Descrivi quello che hai in mente..."
            rows={4}
            style={{
              minHeight: '100px', resize: 'none', overflow: 'hidden',
              background: 'rgba(255,255,255,0.15)',
              backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
              border: '1px solid rgba(255,255,255,0.3)', borderRadius: '2px',
              padding: '20px 24px', color: 'white',
              fontSize: '16px', fontFamily: 'Inter, system-ui, sans-serif',
              outline: 'none', width: '100%', boxSizing: 'border-box',
            }}
            onFocus={(e) => { e.target.style.borderColor = 'rgba(255,255,255,0.6)' }}
            onBlur={(e) => { e.target.style.borderColor = 'rgba(255,255,255,0.3)' }}
            className="placeholder:text-white/60 transition-colors"
          />

          {/* Agenda input */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <label
                htmlFor="home-agenda"
                className="font-sans uppercase tracking-[0.18em]"
                style={{ fontSize: '11px', color: '#6B6B6B' }}
              >
                Cosa hai in agenda?
              </label>
              {signedIn && (
                <button
                  type="button"
                  onClick={refreshAgenda}
                  disabled={agendaInfo.loading}
                  className="font-sans text-[11px] underline underline-offset-2 disabled:no-underline"
                  style={{ color: '#4A4A4A' }}
                >
                  {agendaInfo.loading ? 'Leggo calendari e Notion…' : 'Aggiorna da calendari e Notion'}
                </button>
              )}
            </div>
            <textarea
              id="home-agenda"
              rows={Math.min(8, Math.max(1, agenda.split('\n').length))}
              value={agenda}
              maxLength={AGENDA_MAX}
              onChange={(e) => {
                const v = e.target.value
                setAgenda(v)
                sessionStorage.setItem('home-agenda', v)
              }}
              placeholder="es. workshop creatività, meeting con cliente, presentazione strategia..."
              style={{
                background: 'rgba(255,255,255,0.12)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                border: '1px solid rgba(255,255,255,0.25)',
                borderRadius: '2px',
                padding: '10px 16px',
                color: 'white',
                fontSize: '14px',
                fontFamily: 'Inter, system-ui, sans-serif',
                outline: 'none',
                resize: 'vertical',
                lineHeight: 1.5,
                width: '100%',
                boxSizing: 'border-box',
              }}
              onFocus={(e) => { e.target.style.borderColor = 'rgba(255,255,255,0.5)' }}
              onBlur={(e) => { e.target.style.borderColor = 'rgba(255,255,255,0.25)' }}
              className="placeholder:text-white/40 transition-colors"
            />
            {signedIn && agendaInfo.note && (
              <p className="font-sans text-[11px]" style={{ color: '#4A4A4A' }}>{agendaInfo.note}</p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            <button
              onClick={handleDiscover}
              disabled={!canSubmit}
              className="w-full sm:w-auto font-sans font-medium text-xs uppercase tracking-[0.18em] transition-colors"
              style={{
                background: canSubmit ? 'white' : 'rgba(255,255,255,0.4)',
                color: canSubmit ? '#1A1A1A' : 'rgba(255,255,255,0.7)',
                border: 'none', padding: '12px 32px', borderRadius: 0,
                cursor: canSubmit ? 'pointer' : 'not-allowed', letterSpacing: '0.12em',
              }}
              onMouseEnter={(e) => { if (canSubmit) e.currentTarget.style.background = '#F0EFE9' }}
              onMouseLeave={(e) => { if (canSubmit) e.currentTarget.style.background = 'white' }}
            >
              {loading ? 'Sto cercando…' : !user ? 'Accedi per scoprire libri' : !aiEnabled ? 'Attiva AI per scoprire libri' : 'Scopri i tuoi prossimi libri'}
            </button>

            {!user ? (
              <Link
                to="/login"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  border: '1px solid rgba(255,255,255,0.4)',
                  padding: '4px 12px',
                  color: 'rgba(255,255,255,0.7)',
                  fontFamily: 'Inter, system-ui, sans-serif',
                  fontSize: '11px',
                  letterSpacing: '0.05em',
                  flexShrink: 0,
                }}
              >
                <Sparkles size={11} strokeWidth={1.75} />
                Accedi per usare l'AI
              </Link>
            ) : (
            <button
              onClick={toggleAI}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                border: '1px solid rgba(255,255,255,0.4)',
                padding: '4px 12px',
                background: 'transparent',
                cursor: 'pointer',
                color: aiEnabled ? 'white' : 'rgba(255,255,255,0.4)',
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: '11px',
                letterSpacing: '0.05em',
                boxShadow: aiEnabled ? '0 0 8px rgba(255,255,255,0.25)' : 'none',
                transition: 'all 0.2s',
                flexShrink: 0,
              }}
            >
              <Sparkles size={11} strokeWidth={1.75} />
              {aiEnabled ? 'AI attiva' : 'AI disattivata'}
            </button>
            )}
          </div>

          {error && (
            <p className="font-sans text-xs text-center" style={{ color: 'rgba(255,255,255,0.9)' }}>
              {error}
            </p>
          )}
        </div>

        {/* Weekly shelf: an editorial page on paper, the main reading prompt */}
        <WeeklyShelf
          user={user}
          canGenerate={aiEnabled}
          className="bg-paper px-6 sm:px-10 py-10 sm:py-12"
          style={{ width: 'min(1100px, 92vw)', marginTop: '64px', boxShadow: '0 10px 40px rgba(0,0,0,0.08)' }}
        />

        {/* Reality bridge */}
        {showBridge && (
          <div style={{ width: 'min(960px, 90vw)', marginTop: '64px' }}>
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.2)', paddingTop: '40px' }}>
              <p
                className="font-sans text-[9px] uppercase tracking-[0.22em] mb-6"
                style={{ color: '#6B6B6B' }}
              >
                Il mondo oggi, la tua biblioteca sempre
              </p>
              {loadingConnection || (connection && !bridgeBook && loadingRefresh) ? (
                <RealityBridgeSkeleton />
              ) : connection ? (
                <RealityBridgeCard
                  connection={connection}
                  newsUrl={resolvedNewsUrl}
                  newsDate={resolvedNewsDate}
                  book={bridgeBook}
                  onRefresh={handleRefreshConnection}
                  loadingRefresh={loadingRefresh}
                  onNavigate={saveScroll}
                />
              ) : loadingRefresh ? (
                <RealityBridgeSkeleton />
              ) : null}
            </div>
          </div>
        )}

        {/* Work projects bridge */}
        {aiEnabled && (loadingWorkBooks || (workBooks && workBooks.length > 0)) && (
          <div style={{ width: 'min(960px, 90vw)', marginTop: '48px' }}>
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.2)', paddingTop: '40px' }}>
              <div className="flex items-center justify-between mb-6">
                <p
                  className="font-sans text-[9px] uppercase tracking-[0.22em]"
                  style={{ color: '#6B6B6B' }}
                >
                  Dai tuoi progetti in corso
                </p>
                <button
                  onClick={handleRefreshWorkBooks}
                  disabled={loadingWorkBooks}
                  className="font-sans text-[10px] uppercase tracking-[0.16em] transition-opacity disabled:opacity-40"
                  style={{ color: 'rgba(255,255,255,0.5)', background: 'none', border: 'none', cursor: loadingWorkBooks ? 'not-allowed' : 'pointer' }}
                >
                  {loadingWorkBooks ? 'Cercando…' : 'Aggiorna'}
                </button>
              </div>
              {loadingWorkBooks ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="flex flex-col gap-2">
                      <div className="w-full aspect-[2/3] animate-pulse rounded-sm" style={{ background: 'rgba(255,255,255,0.15)' }} />
                      <div className="h-3 rounded animate-pulse w-3/4" style={{ background: 'rgba(255,255,255,0.2)' }} />
                      <div className="h-2.5 rounded animate-pulse w-1/2" style={{ background: 'rgba(255,255,255,0.15)' }} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  {workBooks.map((b, i) => (
                    <RecommendedCard
                      key={b.id}
                      rec={{ title: b.title, author: b.author, reason: b.project ? `${b.project} — ${b.reason}` : b.reason, isExternal: false }}
                      libraryBook={b}
                      index={i}
                      onNavigate={saveScroll}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Almanac */}
        {aiEnabled && (loadingAlmanac || almanac) && (
          <div style={{ width: 'min(960px, 90vw)', marginTop: '48px' }}>
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.2)', paddingTop: '40px' }}>
              <p
                className="font-sans text-[9px] uppercase tracking-[0.22em] mb-6"
                style={{ color: '#6B6B6B' }}
              >
                Accadde oggi, nella tua biblioteca
              </p>
              {loadingAlmanac ? (
                <RealityBridgeSkeleton />
              ) : almanac ? (
                <AlmanaccoCard
                  almanac={almanac}
                  onRefresh={handleRefreshAlmanac}
                  loadingRefresh={loadingAlmanac}
                  onNavigate={saveScroll}
                />
              ) : null}
            </div>
          </div>
        )}
      </section>

      {/* Recommendations results */}
      {recommendations && (
        <section
          ref={resultsRef}
          style={{ position: 'relative', zIndex: 1 }}
          className="px-6 pb-16"
        >
          <div style={{ width: 'min(960px, 100%)', margin: '0 auto' }}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-10">
              {recommendations.map(({ rec, libraryBook }, i) => (
                <RecommendedCard key={i} rec={rec} libraryBook={libraryBook} index={i} onNavigate={saveScroll} />
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-2 font-sans text-xs uppercase tracking-[0.18em] transition-colors"
                style={{
                  background: 'transparent', border: '1px solid white', color: 'white',
                  padding: '10px 24px', cursor: 'pointer', borderRadius: 0,
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)' }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
              >
                <Copy size={13} strokeWidth={1.75} />
                {copied ? 'Copiato ✓' : 'Copia lista libri'}
              </button>

              <Link
                to="/biblioteca"
                onClick={saveScroll}
                className="font-sans text-xs uppercase tracking-[0.18em] transition-colors"
                style={{ color: 'rgba(255,255,255,0.75)' }}
                onMouseEnter={(e) => { e.currentTarget.style.color = 'white' }}
                onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255,255,255,0.75)' }}
              >
                Esplora tutta la biblioteca →
              </Link>
            </div>
          </div>
        </section>
      )}

    </div>
  )
}
