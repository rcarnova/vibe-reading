// Shared formatting for read books in AI prompts, so the user's own
// reflections (impact score + takeaway) reach every model call.

export const USER_VOICE_INSTRUCTION =
  "Dai più peso ai libri con impatto alto e ai takeaway scritti dall'utente: sono la sua voce."

// "- Titolo (Autore) ★4 impatto 5: 'mi ha insegnato che...'"
export function formatReadBook(book) {
  let line = `- ${book.title} (${book.author ?? 'autore sconosciuto'})`
  if (book.read_year) line += ` letto nel ${book.read_year}`
  if (book.rating > 0) line += ` ★${book.rating}`
  if (book.impact_score > 0) line += ` impatto ${book.impact_score}`
  const takeaway = book.takeaway?.trim()
  if (takeaway) line += `: '${takeaway.replace(/'/g, '’')}'`
  return line
}

// "Letti senza traccia": read books with no personal takeaway yet.
export function isReadWithoutTakeaway(book) {
  return book.status === 'read' && !book.takeaway?.trim()
}

export function hasUserVoice(book) {
  return book.impact_score > 0 || !!book.takeaway?.trim()
}
