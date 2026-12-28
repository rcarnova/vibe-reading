import { useState } from 'react'
import { LOCATIONS } from '../utils/bookLocation'
import { Check } from 'lucide-react'

// Wraps a BookCard / BookListRow while the library is in selection mode:
// clicks toggle the selection instead of opening the book.
export function SelectableItem({ selecting, selected, onToggle, variant = 'grid', children }) {
  if (!selecting) return children

  function handleClick(e) {
    e.preventDefault()
    e.stopPropagation()
    onToggle()
  }

  function handleKey(e) {
    if (e.key === ' ' || e.key === 'Enter') handleClick(e)
  }

  const box = (
    <span
      aria-hidden="true"
      className={[
        'flex items-center justify-center w-5 h-5 border-2 transition-colors',
        selected ? 'bg-accent border-accent text-paper' : 'bg-paper border-ink',
      ].join(' ')}
    >
      {selected && <Check size={13} strokeWidth={3} />}
    </span>
  )

  return (
    <div
      role="checkbox"
      aria-checked={selected}
      tabIndex={0}
      onClickCapture={handleClick}
      onKeyDown={handleKey}
      className={[
        'relative cursor-pointer select-none outline-none focus-visible:outline-2 focus-visible:outline-accent',
        variant === 'list' ? 'pl-9' : '',
      ].join(' ')}
    >
      <div className={selected ? 'opacity-60' : ''}>{children}</div>
      <div className={variant === 'list' ? 'absolute left-0 top-1/2 -translate-y-1/2' : 'absolute top-2 left-2 z-10'}>
        {box}
      </div>
    </div>
  )
}

// Sticky bar shown at the bottom of the library in selection mode.
export function SelectionBar({ count, visibleCount, onSelectVisible, onClear, onDelete, onMove, onDone }) {
  const [confirming, setConfirming] = useState(false)
  const [moving, setMoving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState(null)

  async function handleConfirm() {
    setDeleting(true)
    setError(null)
    const err = await onDelete()
    setDeleting(false)
    if (err) {
      setError(err)
    } else {
      setConfirming(false)
    }
  }

  async function handleMove(location) {
    setMoving(true)
    setError(null)
    setNotice(null)
    const { message, error: err } = await onMove(location)
    setMoving(false)
    if (err) setError(err)
    else setNotice(message)
  }

  const link = 'font-sans text-xs uppercase tracking-[0.12em] text-ink hover:text-accent transition-colors disabled:opacity-30 disabled:cursor-not-allowed'

  return (
    <div className="sticky bottom-0 z-40 -mx-6 mt-10 px-6 py-4 bg-paper border-t-2 border-ink">
      {confirming ? (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-serif text-sm text-ink">
            Eliminare {count === 1 ? '1 libro' : `${count} libri`}? L'operazione non si può annullare.
          </p>
          <div className="flex items-center gap-5">
            {error && <span className="font-sans text-xs text-accent">{error}</span>}
            <button onClick={() => setConfirming(false)} disabled={deleting} className={link}>
              Annulla
            </button>
            <button
              onClick={handleConfirm}
              disabled={deleting}
              className="font-sans text-xs uppercase tracking-[0.12em] px-4 py-2 bg-accent text-paper hover:bg-ink transition-colors disabled:opacity-50"
            >
              {deleting ? 'Elimino…' : 'Sì, elimina'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-sans text-xs uppercase tracking-[0.16em] text-muted">
              {count === 0 ? 'Nessun libro selezionato' : `${count} ${count === 1 ? 'selezionato' : 'selezionati'}`}
            </p>
            {notice && <p className="font-serif text-sm text-ink mt-1">{notice}</p>}
            {error && <p className="font-sans text-xs text-accent mt-1">{error}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button onClick={onSelectVisible} disabled={visibleCount === 0} className={link}>
              Seleziona tutti i {visibleCount} risultati
            </button>
            <button onClick={onClear} disabled={count === 0} className={link}>
              Deseleziona
            </button>
            <button onClick={onDone} className={link}>
              Fine
            </button>
            {onMove && (
              <span className="flex items-center gap-3">
                <span className="font-sans text-xs uppercase tracking-[0.12em] text-muted">Sposta a</span>
                {LOCATIONS.map((o) => (
                  <button
                    key={o.value}
                    onClick={() => handleMove(o.value)}
                    disabled={count === 0 || moving}
                    className="font-sans text-xs uppercase tracking-[0.12em] px-3 py-2 border border-ink text-ink hover:bg-ink hover:text-paper transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    {o.label}
                  </button>
                ))}
              </span>
            )}
            <button
              onClick={() => { setError(null); setNotice(null); setConfirming(true) }}
              disabled={count === 0}
              className="font-sans text-xs uppercase tracking-[0.12em] px-4 py-2 border border-accent text-accent hover:bg-accent hover:text-paper transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Elimina{count > 0 ? ` (${count})` : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
