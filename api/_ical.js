// Turns an iCal feed into a short list of upcoming events: title and time only.
// Descriptions, places and guests are never returned.
import ICAL from 'ical.js'

const TZ = 'Europe/Rome'
const DAY_MS = 86400000
const MAX_STEPS = 20000 // safety cap for very old, very frequent repeats

const dayKey = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
const hour = (date) => new Intl.DateTimeFormat('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(date)
const shiftDay = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
const icalDay = (t) => `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`

function isHidden(component, owners) {
  if ((component.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED') return true
  return component.getAllProperties('attendee').some((a) => {
    const email = String(a.getFirstValue() || '').replace(/^mailto:/i, '').toLowerCase()
    return owners.includes(email) && (a.getParameter('partstat') || '').toUpperCase() === 'DECLINED'
  })
}

export function upcomingEvents(text, { now = new Date(), days = 7, owners = [] } = {}) {
  const firstDay = dayKey(now)
  const lastDay = shiftDay(firstDay, days - 1)
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz)

  const out = []
  const add = (component, start, end) => {
    if (isHidden(component, owners)) return
    const title = String(component.getFirstPropertyValue('summary') || '').replace(/\s+/g, ' ').trim()
    if (!title) return
    if (start.isDate) {
      const from = icalDay(start)
      const until = end && end.compare(start) > 0 ? shiftDay(icalDay(end), -1) : from // DTEND is exclusive
      if (until < firstDay || from > lastDay) return
      out.push({ title, day: from < firstDay ? firstDay : from, time: null })
      return
    }
    const s = start.toJSDate()
    const e = end ? end.toJSDate() : s
    if (e < now || dayKey(s) > lastDay) return
    const day = dayKey(s)
    out.push({ title, day: day < firstDay ? firstDay : day, time: day < firstDay ? null : hour(s) })
  }

  const masters = []
  const moved = new Map() // uid -> Set of replaced occurrences
  for (const c of root.getAllSubcomponents('vevent')) {
    const rid = c.getFirstPropertyValue('recurrence-id')
    if (!rid) { masters.push(c); continue }
    const uid = c.getFirstPropertyValue('uid')
    if (!moved.has(uid)) moved.set(uid, new Set())
    moved.get(uid).add(rid.toJSDate().getTime())
    const ev = new ICAL.Event(c)
    add(c, ev.startDate, ev.endDate)
  }

  for (const c of masters) {
    const ev = new ICAL.Event(c)
    if (!ev.startDate) continue
    if (!ev.isRecurring()) { add(c, ev.startDate, ev.endDate); continue }
    const replaced = moved.get(ev.uid)
    const it = ev.iterator()
    let next
    let steps = 0
    while (steps++ < MAX_STEPS && (next = it.next())) {
      const day = next.isDate ? icalDay(next) : dayKey(next.toJSDate())
      if (day > lastDay) break
      if (day < shiftDay(firstDay, -31)) continue
      if (replaced?.has(next.toJSDate().getTime())) continue
      const end = next.clone()
      end.addDuration(ev.duration)
      add(c, next, end)
    }
  }
  return out
}

// Merges calendars, drops the same event present in both, sorts by day and time.
export function mergeEvents(lists) {
  const seen = new Set()
  return lists.flat()
    .filter((e) => {
      const key = `${e.day}|${e.time}|${e.title.toLowerCase()}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? ''))
}
