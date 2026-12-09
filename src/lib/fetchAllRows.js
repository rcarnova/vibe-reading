// PostgREST (Supabase) caps every response at 1000 rows, so a plain
// .select() silently drops everything past the first 1000 books. This
// pages through the table until a short page comes back.
//
// buildQuery must return a fresh query each call, e.g.
//   fetchAllRows(() => supabase.from('books').select('*'))
// Returns { data, error } like a normal Supabase query.
const PAGE_SIZE = 1000

export async function fetchAllRows(buildQuery) {
  const rows = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildQuery()
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (error) return { data: null, error }
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) return { data: rows, error: null }
  }
}
