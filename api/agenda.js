// Titles and times of the next 7 days from the owner's calendars, read through
// their secret iCal addresses. The addresses live only in Vercel env vars and
// must never appear in a response or in the logs.
import { requireOwner } from './_auth.js'
import { upcomingEvents, mergeEvents } from './_ical.js'

const CALENDARS = [
  { name: 'Venturo', env: 'AGENDA_ICAL_VENTURO' },
  { name: 'Personale', env: 'AGENDA_ICAL_PERSONALE' },
]

async function readCalendar({ name, env }, owners) {
  const url = (process.env[env] || '').trim()
  if (!url) return { name, status: 'missing', events: [] }
  try {
    if (new URL(url).hostname !== 'calendar.google.com' || !url.startsWith('https://')) throw new Error('bad address')
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw new Error(`status ${r.status}`)
    return { name, status: 'ok', events: upcomingEvents(await r.text(), { owners }) }
  } catch {
    console.error(`Agenda: cannot read calendar ${name}`)
    return { name, status: 'error', events: [] }
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: { message: 'Method not allowed' } })
    return
  }
  if (!(await requireOwner(req, res))) return

  const owners = (process.env.ALLOWED_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  const results = await Promise.all(CALENDARS.map((c) => readCalendar(c, owners)))
  res.setHeader('Cache-Control', 'private, no-store')
  res.status(200).json({
    events: mergeEvents(results.map((r) => r.events)),
    calendars: results.map(({ name, status }) => ({ name, status })),
  })
}
