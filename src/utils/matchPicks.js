// Turns the AI's picks into cards. Library books come back as the number they
// had in the list, so the link never depends on how the title was written.
export function resolvePicks(picks, list) {
  const seen = new Set()
  const out = []
  for (const p of Array.isArray(picks) ? picks : []) {
    const reason = String(p?.reason ?? '')
    const n = Number.parseInt(p?.number, 10)
    const book = Number.isInteger(n) ? list[n - 1] : null
    if (book) {
      if (seen.has(book.id)) continue
      seen.add(book.id)
      out.push({ rec: { title: book.title, author: book.author, reason, isExternal: false }, libraryBook: book })
    } else if (p?.title) {
      const title = String(p.title).replace(/\s*\[Nuovo\]\s*/i, '').trim()
      out.push({ rec: { title, author: String(p.author ?? '').trim(), reason, isExternal: true }, libraryBook: null })
    }
    if (out.length === 3) break
  }
  return out
}
