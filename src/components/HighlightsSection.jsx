import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const label = 'font-sans text-[9px] uppercase tracking-[0.18em] text-muted'
const linkBtn = 'font-sans text-[9px] uppercase tracking-[0.18em] text-muted hover:text-ink border-b border-transparent hover:border-ink transition-colors'
const textarea = 'w-full border border-rule bg-transparent p-3 font-serif text-sm leading-relaxed text-ink focus:outline-none focus:border-ink'

const SOURCE_LABELS = { apple_books: 'Apple Libri', kindle: 'Kindle', manual: null }

function cleanText(text) {
  // Join hard-wrapped lines (next line starts lowercase), keep lists and paragraphs
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n(?=\p{Ll})/gu, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

function HighlightItem({ h, canEdit, onChange, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(h.note ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function saveNote() {
    setSaving(true)
    setError(null)
    const value = note.trim() || null
    const { error } = await supabase.from('highlights').update({ note: value }).eq('id', h.id)
    setSaving(false)
    if (error) { setError('Salvataggio non riuscito'); return }
    onChange({ ...h, note: value })
    setEditing(false)
  }

  async function remove() {
    if (!window.confirm('Eliminare questa sottolineatura?')) return
    const { error } = await supabase.from('highlights').delete().eq('id', h.id)
    if (error) { setError('Eliminazione non riuscita'); return }
    onDelete(h.id)
  }

  const meta = [h.chapter, SOURCE_LABELS[h.source]].filter(Boolean).join(' · ')

  return (
    <li className="py-4 border-b border-rule last:border-b-0">
      <blockquote className="font-serif text-base leading-relaxed text-ink whitespace-pre-line pl-4 border-l-2 border-rule">
        {cleanText(h.text)}
      </blockquote>
      {meta && <p className={`${label} mt-2 pl-4`}>{meta}</p>}

      {h.note && !editing && (
        <p className="font-sans text-sm leading-relaxed text-ink mt-3 pl-4">
          <span className={`${label} mr-2`}>La mia nota</span>{h.note}
        </p>
      )}

      {editing && (
        <div className="mt-3 pl-4 flex flex-col gap-2">
          <textarea
            className={textarea}
            rows={3}
            value={note}
            autoFocus
            placeholder="Cosa significa per te, con parole tue?"
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-4">
            <button onClick={saveNote} disabled={saving} className={linkBtn}>
              {saving ? 'Salvo…' : 'Salva nota'}
            </button>
            <button onClick={() => { setNote(h.note ?? ''); setEditing(false) }} className={linkBtn}>Annulla</button>
          </div>
        </div>
      )}

      {canEdit && !editing && (
        <div className="mt-3 pl-4 flex gap-4">
          <button onClick={() => setEditing(true)} className={linkBtn}>
            {h.note ? 'Modifica nota' : 'Aggiungi nota'}
          </button>
          <button onClick={remove} className={linkBtn}>Elimina</button>
        </div>
      )}
      {error && <p className="font-sans text-xs text-accent mt-2 pl-4">{error}</p>}
    </li>
  )
}

export default function HighlightsSection({ bookId, user }) {
  const [items, setItems] = useState([])
  const [loadedFor, setLoadedFor] = useState(null)
  const loaded = loadedFor === bookId
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    supabase
      .from('highlights')
      .select('id, text, note, chapter, position, source, highlighted_at')
      .eq('book_id', bookId)
      .order('position', { ascending: true, nullsFirst: false })
      .order('highlighted_at', { ascending: true })
      .then(({ data }) => {
        if (cancelled) return
        setItems(data ?? [])
        setLoadedFor(bookId)
      })
    return () => { cancelled = true }
  }, [bookId])

  async function add() {
    if (!text.trim()) return
    setSaving(true)
    setError(null)
    const { data, error } = await supabase
      .from('highlights')
      .insert({ book_id: bookId, text: text.trim(), note: note.trim() || null, source: 'manual', highlighted_at: new Date().toISOString() })
      .select('id, text, note, chapter, position, source, highlighted_at')
      .single()
    setSaving(false)
    if (error) { setError('Salvataggio non riuscito'); return }
    setItems((prev) => [...prev, data])
    setText('')
    setNote('')
    setAdding(false)
  }

  if (!loaded) return null
  if (items.length === 0 && !user) return null

  return (
    <section className="mb-8">
      <hr className="border-rule mb-5" />
      <div className="flex items-center justify-between mb-2">
        <h2 className={label}>
          Sottolineature{items.length > 0 ? ` (${items.length})` : ''}
        </h2>
        {user && !adding && (
          <button onClick={() => setAdding(true)} className={linkBtn}>Aggiungi</button>
        )}
      </div>

      {adding && (
        <div className="flex flex-col gap-2 my-4">
          <textarea className={textarea} rows={3} value={text} autoFocus placeholder="Il passaggio del libro" onChange={(e) => setText(e.target.value)} />
          <textarea className={textarea} rows={2} value={note} placeholder="La tua nota (facoltativa)" onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-4">
            <button onClick={add} disabled={saving || !text.trim()} className={linkBtn}>{saving ? 'Salvo…' : 'Salva'}</button>
            <button onClick={() => { setAdding(false); setText(''); setNote('') }} className={linkBtn}>Annulla</button>
          </div>
          {error && <p className="font-sans text-xs text-accent">{error}</p>}
        </div>
      )}

      {items.length === 0 && !adding && (
        <p className="font-sans text-sm text-muted">Nessuna sottolineatura per ora.</p>
      )}

      <ul>
        {items.map((h) => (
          <HighlightItem
            key={h.id}
            h={h}
            canEdit={!!user}
            onChange={(u) => setItems((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
            onDelete={(id) => setItems((prev) => prev.filter((x) => x.id !== id))}
          />
        ))}
      </ul>
    </section>
  )
}
