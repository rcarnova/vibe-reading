import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCoverImage } from '../hooks/useCoverImage'
import { parseTitle } from '../utils/parseTitle'
import { generateCoverPlaceholder } from '../utils/generateCoverPlaceholder'
import { seeded } from '../utils/weeklyShelf'

// Tallest book, px. Shorter on phones, so more spines fit beside the cover.
const shelfHeight = () => (window.innerWidth < 640 ? 270 : 340)
const NEIGHBOURS = 12

// Background and lettering of the spines, all readable at small sizes.
const INKS = [
  ['#E9B8A6', '#5E2413'], ['#2F5D62', '#F3E3C3'], ['#E3B23C', '#3A2A05'], ['#8FA98F', '#16301C'],
  ['#7A4B5E', '#F8D9DF'], ['#D9D5C7', '#1A1A1A'], ['#BE3D29', '#FFF1E2'], ['#24365E', '#F2C14E'],
  ['#BFD4DE', '#17405A'], ['#3B3B38', '#EDB7C4'], ['#F0EBDD', '#A3291B'], ['#4F6B3A', '#F4EFD8'],
]

// Lettering styles: class, tracking (em) and average character width (em).
const FACES = [
  { cls: 'font-sans font-semibold uppercase', track: 0.04, char: 0.7 },
  { cls: 'font-display font-bold', track: 0, char: 0.6 },
  { cls: 'font-serif', track: 0, char: 0.54 },
  { cls: 'font-sans font-medium', track: -0.01, char: 0.58 },
  { cls: 'font-display italic', track: 0, char: 0.56 },
  { cls: 'font-sans font-semibold uppercase', track: 0.22, char: 0.88 },
]

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const spineTitle = (book) => parseTitle(book.title).title.split(/\s*[:([]|\.\s/)[0].replace(/\.$/, '').trim()
const surname = (author) => {
  const words = (author ?? '').split(',')[0].trim().split(/\s+/)
  const particle = words.length > 2 && /^(de|di|da|del|della|dal|dalla|la|lo|le|van|von|du)$/i.test(words.at(-2))
  return words.slice(particle ? -2 : -1).join(' ')
}

// This week's picks among other books of the library, always the same for the week.
function arrange(picks, library, seed, tallest) {
  const rnd = seeded(`${seed}:spines`)
  const ids = new Set(picks.map((b) => b.id))
  const pool = library.filter((b) => !ids.has(b.id) && b.owned && spineTitle(b).length <= 26)
  const row = []
  for (let i = 0; i < NEIGHBOURS && pool.length; i++) {
    row.push({ book: pool.splice(Math.floor(rnd() * pool.length), 1)[0], pick: false })
  }
  // The first pick opens near the centre, the others spread along the shelf
  const slots = [0.5, 0.12, 0.86, 0.3, 0.7]
  const total = row.length + picks.length
  const order = picks.map((book, i) => ({ book, pick: true, at: Math.round(slots[i % 5] * (total - 1)) })).sort((a, b) => a.at - b.at)
  order.forEach(({ at, ...entry }) => row.splice(at, 0, entry))

  const offset = Math.floor(rnd() * INKS.length)
  const books = row.map(({ book, pick }, i) => {
    const pages = book.pages ?? 160 + rnd() * 260
    return {
      book,
      pick,
      width: Math.round(clamp(22 + pages / 14, 28, 66)),
      height: Math.round(tallest * (0.76 + rnd() * 0.22)),
      ink: INKS[(offset + i * 5) % INKS.length], // step coprime with 12: no equal neighbours
      face: FACES[Math.floor(rnd() * FACES.length)],
      lean: 0,
    }
  })
  // A few books lean on a neighbour that is tall enough to hold them
  books.forEach((b, i) => {
    const next = books[i + 1]
    if (next && b.width < 44 && next.height >= b.height - 10 && !books[i - 1]?.lean && rnd() < 0.4) b.lean = 2 + rnd() * 2
  })
  return books
}

function Spine({ entry, onOpen }) {
  const { book, width, height, ink, face, lean } = entry
  const title = spineTitle(book)
  const author = surname(book.author)
  const authorSize = clamp(width * 0.26, 9, 12)
  const room = height - 32 - (author ? author.length * authorSize * 0.58 + 12 : 0)
  const size = clamp(room / (title.length * (face.char + Math.max(face.track, 0) * 0.3)), 10, width * 0.6)
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${title}${book.author ? `, ${book.author}` : ''}. Mostra la copertina`}
      className="group shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      style={{ width, height, marginRight: lean ? Math.ceil(height * Math.sin((lean * Math.PI) / 180)) : 0 }}
    >
      <span className="block w-full h-full" style={{ transform: lean ? `rotate(${lean}deg)` : undefined, transformOrigin: 'bottom right' }}>
        <span
          className="flex w-full h-full items-center gap-3 whitespace-nowrap overflow-hidden motion-safe:transition-transform duration-300 group-hover:-translate-y-3"
          style={{
            // Bottom to top, as on Italian spines
            writingMode: 'vertical-rl',
            padding: '14px 0',
            rotate: '180deg',
            color: ink[1],
            backgroundColor: ink[0],
            backgroundImage: 'linear-gradient(90deg, rgba(0,0,0,0.16), rgba(0,0,0,0) 18%, rgba(255,255,255,0.1) 60%, rgba(0,0,0,0.1))',
          }}
        >
          {author && <span className="font-sans shrink-0" style={{ fontSize: authorSize }}>{author}</span>}
          <span className={`${face.cls} min-h-0 overflow-hidden text-ellipsis leading-[1.25]`} style={{ fontSize: size, letterSpacing: `${face.track}em`, marginInlineStart: 'auto' }}>{title}</span>
        </span>
      </span>
    </button>
  )
}

function FrontCover({ book, height, linkRef }) {
  const { loading, url } = useCoverImage(book, { fetchDescription: false })
  const placeholder = generateCoverPlaceholder(book.title, book.author)
  return (
    <Link
      ref={linkRef}
      to={`/book/${book.id}`}
      className="shrink-0 mx-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      style={{ height }}
    >
      {loading ? (
        <span className="block h-full aspect-[2/3] bg-badge motion-safe:animate-pulse" />
      ) : (
        <img
          src={url || placeholder}
          alt={`Copertina di ${book.title}`}
          className="h-full w-auto max-w-[270px] object-cover"
          style={{ boxShadow: '0 6px 18px rgba(0,0,0,0.22)' }}
          onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = placeholder }}
        />
      )}
    </Link>
  )
}

const STATUS = { read: 'Letto', reading: 'In lettura', 'to-read': 'Da leggere', 'in-consultazione': 'In consultazione' }

// A shelf of real books seen from the spine. One is turned to show its cover;
// touching another spine turns that one instead.
export default function SpineShelf({ picks, library, seed }) {
  const [tallest] = useState(shelfHeight)
  const row = useMemo(() => arrange(picks, library, seed, tallest), [picks, library, seed, tallest])
  const [openId, setOpenId] = useState(null)
  const scroller = useRef(null)
  const front = useRef(null)
  const open = row.find((e) => e.book.id === openId) ?? row.find((e) => e.book.id === picks[0]?.id) ?? row[0]
  const currentId = open?.book.id

  // Keeps the turned book in view on screens narrower than the shelf
  useEffect(() => {
    const box = scroller.current
    const el = front.current
    if (!box || !el) return
    const delta = el.getBoundingClientRect().left + el.offsetWidth / 2 - box.getBoundingClientRect().left - box.clientWidth / 2
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    box.scrollBy({ left: delta, behavior: openId && !calm ? 'smooth' : 'auto' })
    if (openId) el.focus({ preventScroll: true })
  }, [currentId, openId])

  if (!open) return null
  const status = open.book.status === 'read' && open.book.read_year ? `Letto nel ${open.book.read_year}` : STATUS[open.book.status]

  return (
    <div>
      <div ref={scroller} className="-mx-6 sm:-mx-10 overflow-x-auto overflow-y-hidden pt-6" style={{ scrollbarWidth: 'none' }}>
        <div className="flex items-end gap-[3px] w-max mx-auto px-6 sm:px-10 border-b-2 border-ink">
          {row.map((entry) => (
            entry.book.id === currentId
              ? <FrontCover key={entry.book.id} book={entry.book} height={tallest} linkRef={front} />
              : <Spine key={entry.book.id} entry={entry} onOpen={() => setOpenId(entry.book.id)} />
          ))}
        </div>
      </div>
      <p className="text-center mt-4 font-sans text-[12px] text-muted" aria-live="polite">
        <Link to={`/book/${currentId}`} className="font-serif text-[17px] text-ink underline underline-offset-4 decoration-rule hover:decoration-ink">
          {parseTitle(open.book.title).title}
        </Link>
        <span className="block mt-1.5">
          {[open.book.author, status, open.pick ? 'Scelto questa settimana' : 'Dal tuo scaffale'].filter(Boolean).join('  ·  ')}
        </span>
      </p>
    </div>
  )
}
