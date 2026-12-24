// Vercel serverless function: the swing coach. Reviews ten stills of a swing alongside the player's numbers.
// The Anthropic API key stays here on the server (ANTHROPIC_API_KEY in Vercel), never in the app.

import Anthropic from '@anthropic-ai/sdk'
import { POSITIONS } from '../src/engine/swing.js'
import { readSwingReply, readSwingRequest, SWING_SCHEMA, SWING_SYSTEM, swingUserText } from '../src/engine/swingPrompt.js'

const env = (k: string) => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k]

/** A review costs far more than a practice plan, so once accounts are on only signed-in players can ask for one. */
async function allowed(request: Request): Promise<boolean> {
  const url = env('VITE_SUPABASE_URL')
  const apikey = env('VITE_SUPABASE_ANON_KEY')
  if (!url || !apikey || !(env('VITE_SIGNIN') || env('VITE_PHONE_SIGNIN'))) return true
  const authorization = request.headers.get('authorization')
  if (!authorization) return false
  const r = await fetch(`${url}/auth/v1/user`, { headers: { authorization, apikey } })
  return r.ok
}

export async function POST(request: Request) {
  if (!env('ANTHROPIC_API_KEY')) return Response.json({ error: 'not_configured' }, { status: 503 })
  try {
    if (!(await allowed(request))) return Response.json({ error: 'sign_in' }, { status: 401 })
  } catch {
    return Response.json({ error: 'busy' }, { status: 503 })
  }
  const raw = await request.text()
  // Vercel refuses bodies over about 4.5 MB anyway. The app shrinks the stills to fit.
  if (raw.length > 4_300_000) return Response.json({ error: 'too_large' }, { status: 413 })
  let body
  try {
    body = readSwingRequest(JSON.parse(raw))
  } catch {
    return Response.json({ error: 'bad_json' }, { status: 400 })
  }
  if (!body) return Response.json({ error: 'bad_request' }, { status: 400 })

  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-6',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SWING_SCHEMA } },
      system: SWING_SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            ...body.stills.flatMap((data, i) => [
              { type: 'text' as const, text: `${POSITIONS[i].id} ${POSITIONS[i].name}` },
              { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data } },
            ]),
            { type: 'text', text: swingUserText(body) },
          ],
        },
      ],
    })
    if (response.stop_reason === 'refusal') return Response.json({ error: 'declined' }, { status: 502 })
    // Anything but a normal finish, such as a reply cut short, can't be trusted to be whole.
    if (response.stop_reason !== 'end_turn') return Response.json({ error: 'bad_reply' }, { status: 502 })
    const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    const reply = readSwingReply(JSON.parse(text))
    if (!reply) return Response.json({ error: 'bad_reply' }, { status: 502 })
    return Response.json(reply)
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return Response.json({ error: 'busy' }, { status: 429 })
    if (e instanceof Anthropic.AuthenticationError) return Response.json({ error: 'not_configured' }, { status: 503 })
    if (e instanceof Anthropic.APIError) return Response.json({ error: `api_${e.status}` }, { status: 502 })
    return Response.json({ error: (e as Error).message }, { status: 502 })
  }
}
