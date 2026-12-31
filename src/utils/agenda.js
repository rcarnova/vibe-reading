import { authedFetch } from '../lib/authedFetch'

export const AGENDA_MAX = 1200

const DAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato']

function dayLabel(key) {
  const d = new Date(`${key}T12:00:00`)
  return `${DAYS[d.getDay()]} ${d.getDate()}`
}

// One line per day, then one line with the active Notion projects.
export function formatAgenda(events, projects) {
  const byDay = new Map()
  for (const e of events) {
    if (!byDay.has(e.day)) byDay.set(e.day, [])
    byDay.get(e.day).push(e.time ? `${e.time} ${e.title}` : e.title)
  }
  const lines = [...byDay].map(([day, list]) => `${dayLabel(day)}: ${list.join(', ')}`)
  const names = projects.map((p) => p.name)
  const projectLine = names.length ? `Progetti: ${names.join(', ')}` : ''
  // If it is too long, drop the furthest days and keep the projects.
  while (lines.length && [...lines, projectLine].join('\n').length > AGENDA_MAX) lines.pop()
  return [...lines, projectLine].filter(Boolean).join('\n').slice(0, AGENDA_MAX)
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
  return { text: formatAgenda(events, projects), note: notes.join(' ') }
}
