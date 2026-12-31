// Server-side proxy for the Anthropic Messages API.
// Keeps ANTHROPIC_API_KEY out of the client bundle — the browser calls this
// endpoint instead of api.anthropic.com directly.

import { requireOwner } from './_auth.js'

const ALLOWED_MODELS = new Set(['claude-haiku-4-5-20251001', 'claude-sonnet-5-6'])
const MAX_TOKENS_CAP = 3000

// Claude Sonnet 5.6 always thinks before answering, and thinking counts toward
// max_tokens: keep it short and leave room for it on top of the answer.
const THINKING_MODELS = new Set(['claude-sonnet-5-6'])
const THINKING_ROOM = 6000

export const config = { maxDuration: 60 }

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: { message: 'Method not allowed' } })
    return
  }

  if (!(await requireOwner(req, res))) return

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: { message: 'ANTHROPIC_API_KEY not configured' } })
    return
  }

  const { model, max_tokens, system, messages } = req.body ?? {}

  if (!ALLOWED_MODELS.has(model)) {
    res.status(400).json({ error: { message: 'Unsupported model' } })
    return
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: { message: 'messages is required' } })
    return
  }

  const thinks = THINKING_MODELS.has(model)
  const answerTokens = Math.min(max_tokens ?? 1000, MAX_TOKENS_CAP)

  try {
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: thinks ? answerTokens + THINKING_ROOM : answerTokens,
        ...(thinks && { output_config: { effort: 'low' } }),
        system,
        messages,
      }),
    })

    const data = await anthropicRes.json()
    if (anthropicRes.ok) {
      // The client reads content[0].text, so thinking blocks stay here
      data.content = (data.content ?? []).filter((block) => block.type === 'text')
      if (data.content.length === 0) {
        console.error('Empty answer from', model, data.stop_reason)
        res.status(502).json({ error: { message: 'Risposta vuota dal modello, riprova.' } })
        return
      }
    } else {
      console.error('Anthropic error', anthropicRes.status, model, data?.error?.type)
    }
    res.status(anthropicRes.status).json(data)
  } catch (err) {
    res.status(502).json({ error: { message: err.message || 'Upstream request failed' } })
  }
}
