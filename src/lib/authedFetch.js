import { supabase } from './supabase'

// fetch() for our own /api endpoints: adds the current Supabase session token,
// which the server checks before spending AI credits or reading Notion.
export async function authedFetch(url, options = {}) {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  const headers = new Headers(options.headers || {})
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return fetch(url, { ...options, headers })
}
