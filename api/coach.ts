// Vercel serverless function: the AI coach. Turns simulator and on-course numbers into practice drills.
// The Anthropic API key stays here on the server (ANTHROPIC_API_KEY in Vercel), never in the app.

import Anthropic from '@anthropic-ai/sdk'
import { refuse } from './_signedIn.js'
import { COACH_SCHEMA, COACH_SYSTEM, coachUserMessage, readCoachReply, type CoachRequest } from '../src/engine/coachPrompt.js'

const env = (k: string) => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k]

export async function POST(request: Request) {
  if (!env('ANTHROPIC_API_KEY')) return Response.json({ error: 'not_configured' }, { status: 503 })
  const no = await refuse(request)
  if (no) return no
  const raw = await request.text()
  // A bag of 14 clubs plus round stats is a few KB. Refuse anything far bigger.
  if (raw.length > 40_000) return Response.json({ error: 'too_large' }, { status: 413 })
  let body: CoachRequest
  try {
    body = JSON.parse(raw)
  } catch {
    return Response.json({ error: 'bad_json' }, { status: 400 })
  }
  if (!Array.isArray(body?.clubs) || !body.clubs.length || body.clubs.length > 20 || typeof body.handicapIndex !== 'number')
    return Response.json({ error: 'bad_request' }, { status: 400 })

  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: COACH_SCHEMA } },
      system: COACH_SYSTEM,
      messages: [{ role: 'user', content: coachUserMessage({ ...body, ruleDrills: (body.ruleDrills ?? []).slice(0, 10) }) }],
    })
    if (response.stop_reason === 'refusal') return Response.json({ error: 'declined' }, { status: 502 })
    const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    const reply = readCoachReply(JSON.parse(text))
    if (!reply) return Response.json({ error: 'bad_reply' }, { status: 502 })
    return Response.json(reply)
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return Response.json({ error: 'busy' }, { status: 429 })
    if (e instanceof Anthropic.AuthenticationError) return Response.json({ error: 'not_configured' }, { status: 503 })
    if (e instanceof Anthropic.APIError) return Response.json({ error: `api_${e.status}` }, { status: 502 })
    return Response.json({ error: (e as Error).message }, { status: 502 })
  }
}
