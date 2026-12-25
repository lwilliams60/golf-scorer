// Shared by the AI functions. The leading underscore stops Vercel from serving this file as a function of its own.

const env = (k: string) => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k]

/** Every AI request costs money, so once accounts are on only signed-in players can make one. */
async function signedIn(request: Request): Promise<boolean> {
  const url = env('VITE_SUPABASE_URL')
  const apikey = env('VITE_SUPABASE_ANON_KEY')
  if (!url || !apikey || !(env('VITE_SIGNIN') || env('VITE_PHONE_SIGNIN'))) return true
  const authorization = request.headers.get('authorization')
  if (!authorization) return false
  const r = await fetch(`${url}/auth/v1/user`, { headers: { authorization, apikey } })
  return r.ok
}

/** The reply to send when this request isn't allowed, or null to carry on. */
export async function refuse(request: Request): Promise<Response | null> {
  try {
    return (await signedIn(request)) ? null : Response.json({ error: 'sign_in' }, { status: 401 })
  } catch {
    return Response.json({ error: 'busy' }, { status: 503 })
  }
}
