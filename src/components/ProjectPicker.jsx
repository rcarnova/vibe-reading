// Active Notion projects as buttons: pick what you want to read for.
export default function ProjectPicker({ projects, picked, onToggle, error }) {
  if (error) return <p className="font-sans text-[12px] text-ink/80">Non riesco a leggere i progetti da Notion. Ricarica la pagina per riprovare.</p>
  if (!projects.length) return null

  return (
    <div className="flex flex-col gap-2.5">
      <p className="font-sans text-[13px] text-ink">Oppure tocca un progetto per cui vuoi leggere</p>
      <div className="flex flex-wrap gap-1.5">
        {projects.map(({ name }) => {
          const on = picked.includes(name)
          return (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(name)}
              className={`font-sans text-[13px] text-left leading-snug px-3 py-1.5 border transition-colors ${
                on ? 'bg-ink text-white border-ink' : 'bg-white/30 text-ink border-white/50 hover:bg-white/60'
              }`}
            >
              {name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
