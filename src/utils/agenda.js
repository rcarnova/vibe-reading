import { authedFetch } from '../lib/authedFetch'

const DAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato']

function dayLabel(key) {
  const d = new Date(`${key}T12:00:00`)
  return `${DAYS[d.getDay()]} ${d.getDate()}`
}

// Appointments and active Notion projects as one list of things to read for.
export function toItems(events, projects) {
  return [
    ...events.map((e) => ({
      id: `${e.day}|${e.time ?? ''}|${e.title}`,
      group: dayLabel(e.day),
      time: e.time,
      title: e.title,
    })),
    ...projects.map((p) => ({ id: `progetto|${p.name}`, group: 'Progetti', time: null, title: p.name })),
  ]
}

// What the AI receives: only the picked items, without times.
export function describeItems(items) {
  return items
    .map((i) => (i.group === 'Progetti' ? `progetto di lavoro "${i.title}"` : `${i.group}, "${i.title}"`))
    .join('; ')
}

async function getJson(url) {
  const res = await authedFetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res.json()
}

export async function loadAgenda() {
  const [cal, notion] = await Promise.allSettled([getJson('/api/agenda'), getJson('/api/notion-projects')])
  const events = cal.status === 'fulfilled' ? cal.value.events : []
  const calendars = cal.status === 'fulfilled' ? cal.value.calendars : [{ name: 'Google', status: 'error' }]
  const projects = notion.status === 'fulfilled' ? notion.value.projects : []

  const missing = calendars.filter((c) => c.status === 'missing').map((c) => c.name)
  const failed = calendars.filter((c) => c.status === 'error').map((c) => c.name)
  if (notion.status === 'rejected') failed.push('Notion')
  const notes = []
  if (missing.length) notes.push(`Calendario da collegare: ${missing.join(', ')}.`)
  if (failed.length) notes.push(`Non riesco a leggere: ${failed.join(', ')}.`)
  return { items: toItems(events, projects), note: notes.join(' ') }
}
