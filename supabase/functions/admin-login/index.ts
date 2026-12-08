const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json'
}

const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers })

const invalid = () => reply(401, { error: 'invalid_credentials' })

export function createAdminLogin({
  url, adminKey, publicKey, request = fetch
}: { url: string; adminKey: string; publicKey: string; request?: typeof fetch }) {
  const base = url.replace(/\/$/, '')
  const post = (path: string, key: string, body: object, authorize = false) =>
    request(base + path, {
      method: 'POST',
      headers: {
        apikey: key,
        'Content-Type': 'application/json',
        ...(authorize && !key.startsWith('sb_secret_') ? { Authorization: 'Bearer ' + key } : {})
      },
      body: JSON.stringify(body)
    })

  return async (input: Request) => {
    if (input.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (input.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
    if (!base || !publicKey || !adminKey) return reply(503, { error: 'login_unavailable' })

    let payload
    try {
      const body = await input.text()
      if (body.length > 4096) return reply(413, { error: 'request_too_large' })
      payload = JSON.parse(body)
    } catch {
      return invalid()
    }

    const username = typeof payload?.username === 'string' ? payload.username.trim().toLowerCase() : ''
    const password = payload?.password
    if (!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(username)
      || typeof password !== 'string' || !password || password.length > 1024) return invalid()

    try {
      const lookup = await post('/rest/v1/rpc/lookup_club_admin_email', adminKey, { login_name: username }, true)
      if (!lookup.ok) return reply(503, { error: 'login_unavailable' })
      const value = await lookup.json()
      const email = typeof value === 'string' ? value : ''
      // Keep failed lookups on the same Auth path as incorrect passwords.
      const auth = await post('/auth/v1/token?grant_type=password', publicKey, {
        email: email || 'unassigned@example.invalid', password
      })
      if (auth.status === 429) return reply(429, { error: 'try_later' })
      if (auth.status >= 500) return reply(503, { error: 'login_unavailable' })
      if (!email || !auth.ok) return invalid()
      const session = await auth.json()
      if (!session.access_token || !session.refresh_token) return invalid()
      return reply(200, { access_token: session.access_token, refresh_token: session.refresh_token })
    } catch {
      return reply(503, { error: 'login_unavailable' })
    }
  }
}

if (typeof Deno !== 'undefined') {
  const environmentKey = (name: string, legacyName: string) => {
    const keys = Deno.env.get(name)
    if (keys) {
      const key = JSON.parse(keys).default
      if (typeof key === 'string' && key) return key
    }
    return Deno.env.get(legacyName) ?? ''
  }

  Deno.serve(createAdminLogin({
    url: Deno.env.get('SUPABASE_URL') ?? '',
    adminKey: environmentKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
    publicKey: environmentKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')
  }))
}
