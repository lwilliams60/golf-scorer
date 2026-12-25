// Vercel serverless function: reads launch monitor numbers from a photo or screenshot with Claude.
// The Anthropic API key stays here on the server (ANTHROPIC_API_KEY in Vercel), never in the app.

import Anthropic from '@anthropic-ai/sdk'
import { refuse } from './_signedIn.js'
import { PHOTO_SCHEMA, PHOTO_SYSTEM, readPhotoReply } from '../src/engine/photoRead.js'

const env = (k: string) => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k]
const TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
type ImageType = (typeof TYPES)[number]

export async function POST(request: Request) {
  if (!env('ANTHROPIC_API_KEY')) return Response.json({ error: 'not_configured' }, { status: 503 })
  const no = await refuse(request)
  if (no) return no
  let body: { image?: unknown; mediaType?: unknown }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'bad_json' }, { status: 400 })
  }
  const { image, mediaType } = body
  if (typeof image !== 'string' || !image || !TYPES.includes(mediaType as ImageType)) return Response.json({ error: 'bad_request' }, { status: 400 })
  // The app shrinks photos before sending; Vercel refuses bodies over about 4.5 MB anyway.
  if (image.length > 4_000_000) return Response.json({ error: 'too_large' }, { status: 413 })

  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: PHOTO_SCHEMA } },
      system: PHOTO_SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType as ImageType, data: image } },
            { type: 'text', text: 'Transcribe the shot data in this image.' },
          ],
        },
      ],
    })
    if (response.stop_reason === 'refusal') return Response.json({ error: 'declined' }, { status: 502 })
    const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    const reading = readPhotoReply(JSON.parse(text))
    if (!reading) return Response.json({ error: 'bad_reply' }, { status: 502 })
    return Response.json(reading)
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return Response.json({ error: 'busy' }, { status: 429 })
    if (e instanceof Anthropic.AuthenticationError) return Response.json({ error: 'not_configured' }, { status: 503 })
    if (e instanceof Anthropic.APIError) return Response.json({ error: `api_${e.status}` }, { status: 502 })
    return Response.json({ error: (e as Error).message }, { status: 502 })
  }
}
