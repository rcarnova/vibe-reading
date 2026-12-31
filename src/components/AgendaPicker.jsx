// Appointments and projects as buttons: pick what you want to read for.
export default function AgendaPicker({ items, picked, onToggle, onRefresh, loading, note }) {
  const groups = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    if (last?.name === item.group) last.items.push(item)
    else groups.push({ name: item.group, items: [item] })
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="font-sans text-[13px] text-ink">
          {items.length ? 'Oppure tocca un impegno o un progetto per cui vuoi leggere' : 'Impegni e progetti'}
        </p>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="font-sans text-[11px] text-ink/70 underline underline-offset-2 disabled:no-underline"
        >
          {loading ? 'Leggo calendari e Notion…' : 'Aggiorna'}
        </button>
      </div>

      {groups.map((g) => (
        <div key={g.name} className="flex flex-col sm:flex-row gap-1.5 sm:gap-3">
          <p className="font-sans text-[11px] text-ink/70 sm:w-24 shrink-0 sm:pt-2">{g.name}</p>
          <div className="flex flex-wrap gap-1.5 min-w-0">
            {g.items.map((item) => {
              const on = picked.includes(item.id)
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onToggle(item.id)}
                  className={`font-sans text-[13px] text-left leading-snug px-3 py-1.5 border transition-colors ${
                    on
                      ? 'bg-ink text-white border-ink'
                      : 'bg-white/30 text-ink border-white/50 hover:bg-white/60'
                  }`}
                >
                  {item.time && <span className="opacity-70 mr-1.5">{item.time}</span>}
                  {item.title}
                </button>
              )
            })}
          </div>
        </div>
      ))}

      {!loading && !items.length && !note && (
        <p className="font-sans text-[12px] text-ink/70">Nessun impegno nei prossimi sette giorni.</p>
      )}
      {note && <p className="font-sans text-[12px] text-ink/80">{note}</p>}
    </div>
  )
}
