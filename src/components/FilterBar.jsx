import { isReadWithoutTakeaway } from '../utils/formatReadBook'

const statusOptions = [
  { value: '', label: 'Tutti gli stati' },
  { value: 'read', label: 'Letto' },
  { value: 'reading', label: 'In lettura' },
  { value: 'to-read', label: 'Da leggere' },
  { value: 'in-consultazione', label: 'In consultazione' },
]

const ownershipOptions = [
  { value: '', label: 'Tutti' },
  { value: 'owned', label: 'Posseduti' },
  { value: 'wishlist', label: 'Wishlist' },
]

const formatOptions = [
  { value: '', label: 'Tutti i formati' },
  { value: 'cartaceo', label: 'Cartacei' },
  { value: 'ebook', label: 'Ebook' },
]

const locationOptions = [
  { value: '', label: 'Tutti i luoghi' },
  { value: 'vercelli', label: 'Vercelli' },
  { value: 'vibo-marina', label: 'Vibo Marina' },
  { value: 'apple-books', label: 'Apple Libri' },
  { value: 'kindle', label: 'Kindle' },
  { value: 'none', label: 'Luogo non specificato' },
]

const ratingOptions = [
  { value: '', label: 'Qualsiasi voto' },
  { value: '5', label: '5 stelle' },
  { value: '4', label: '4+ stelle' },
  { value: '3', label: '3+ stelle' },
]

export default function FilterBar({ books, filters, onChange }) {
  const genres = [...new Set(books.map((b) => b.genre))].filter(Boolean).sort()
  const noTraceCount = books.filter(isReadWithoutTakeaway).length
  const readYears = [...new Set(books.map((b) => b.read_year).filter((y) => y > 0))].sort((a, b) => b - a)
  const readNoYear = books.filter((b) => b.status === 'read' && !b.read_year).length

  const selectClass = [
    'bg-transparent appearance-none cursor-pointer',
    'font-sans text-xs uppercase tracking-[0.12em]',
    'text-ink',
    'border-0 border-b border-ink',
    'py-1 pr-6 pl-0',
    'focus:outline-none focus:border-accent',
    'transition-colors',
  ].join(' ')

  return (
    <div className="flex flex-wrap gap-6 items-end">
      <div className="relative">
        <select
          value={filters.genre}
          onChange={(e) => onChange({ ...filters, genre: e.target.value })}
          className={selectClass}
        >
          <option value="">Tutti i generi</option>
          {genres.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <ChevronIcon />
      </div>

      <div className="relative">
        <select
          value={filters.status}
          onChange={(e) => onChange({ ...filters, status: e.target.value })}
          className={selectClass}
        >
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
          <option value="read-no-takeaway">Letti senza traccia ({noTraceCount})</option>
        </select>
        <ChevronIcon />
      </div>

      <div className="relative">
        <select
          value={filters.rating}
          onChange={(e) => onChange({ ...filters, rating: e.target.value })}
          className={selectClass}
        >
          {ratingOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronIcon />
      </div>

      <div className="relative">
        <select
          value={filters.ownership}
          onChange={(e) => onChange({ ...filters, ownership: e.target.value })}
          className={selectClass}
        >
          {ownershipOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronIcon />
      </div>

      <div className="relative">
        <select
          value={filters.format}
          onChange={(e) => onChange({ ...filters, format: e.target.value })}
          className={selectClass}
        >
          {formatOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronIcon />
      </div>

      <div className="relative">
        <select
          value={filters.location ?? ''}
          onChange={(e) => onChange({ ...filters, location: e.target.value })}
          className={selectClass}
        >
          {locationOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronIcon />
      </div>

      <div className="relative">
        <select
          value={filters.readyear ?? ''}
          onChange={(e) => onChange({ ...filters, readyear: e.target.value })}
          className={selectClass}
        >
          <option value="">Ogni anno di lettura</option>
          {readYears.map((y) => (
            <option key={y} value={String(y)}>Letti nel {y}</option>
          ))}
          <option value="none">Letti, anno ignoto ({readNoYear})</option>
        </select>
        <ChevronIcon />
      </div>

      {(filters.genre || filters.status || filters.rating || filters.ownership || filters.format || filters.location || filters.readyear) && (
        <button
          onClick={() => onChange({ genre: '', status: '', rating: '', ownership: '', format: '', location: '', readyear: '' })}
          className="font-sans text-xs uppercase tracking-[0.12em] text-muted hover:text-accent transition-colors pb-1 border-b border-transparent hover:border-accent"
        >
          Cancella filtri
        </button>
      )}
    </div>
  )
}

function ChevronIcon() {
  return (
    <svg
      className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  )
}
