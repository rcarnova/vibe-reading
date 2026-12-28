// Shared guard for the serverless endpoints. Files starting with "_" are not
// routes on Vercel, so this is only imported, never served.
//
// A request passes only if it carries a valid Supabase session token
// (Authorization: Bearer <access_token>) whose user email is listed in
// ALLOWED_EMAILS (comma separated). Without that variable every request is
// refused: the endpoints spend money (Anthropic) or expose private data
// (Notion), so they fail closed.

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY

function allowedEmails() {
  return (process.env.ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

// Returns the user when allowed. Otherwise sends the error response and
// returns null, so the handler just does: if (!(await requireOwner(req, res))) return
export async function requireOwner(req, res) {
  const allowed = allowedEmails()
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || allowed.length === 0) {
    res.status(500).json({ error: { message: 'Auth not configured' } })
    return null
  }

  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) {
    res.status(401).json({ error: { message: 'Login required' } })
    return null
  }

  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
    })
    if (!r.ok) {
      res.status(401).json({ error: { message: 'Invalid session' } })
      return null
    }
    const user = await r.json()
    if (!allowed.includes((user?.email || '').toLowerCase())) {
      res.status(403).json({ error: { message: 'Not allowed' } })
      return null
    }
    return user
  } catch {
    res.status(502).json({ error: { message: 'Auth check failed' } })
    return null
  }
}
