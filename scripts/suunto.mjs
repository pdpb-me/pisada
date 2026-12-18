// Shared by the scripts that talk to Suunto directly (no intervals.icu in the middle).
// Pisada's access lives in the locked table public.suunto_auth (service role only): an access
// token that lasts 24 h and a refresh token. Each refresh hands out a new pair; save the newest.
//
// Env (GitHub Actions secrets): SUUNTO_CLIENT_ID, SUUNTO_CLIENT_SECRET, SUUNTO_SUBSCRIPTION_KEY,
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PISADA_USER_ID.
//
// The repo is public, so are Action logs: every token is masked as soon as it arrives, and
// callers print counts only, never dates, health values or the Suunto user name.

export const REDIRECT_URI = 'https://pdpb-me.github.io/pisada/suunto-connected'
const OAUTH = 'https://cloudapi-oauth.suunto.com/oauth/token'
const API = 'https://cloudapi.suunto.com'
// Refresh a little before the access token runs out, so a call never meets an expired one
const MARGIN_MS = 10 * 60 * 1000

export const env = (name) => {
  const v = process.env[name]
  if (!v) throw new Error(`Missing env ${name}`)
  return v.trim()
}

// Hide a value from the Action log from here on
export const mask = (secret) => secret && console.log(`::add-mask::${secret}`)

const supabase = () => {
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  return {
    url: env('SUPABASE_URL').replace(/\/$/, ''),
    headers: {
      apikey: key,
      // New secret keys (sb_secret_…) go in apikey only; a legacy service_role JWT also needs Bearer
      ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }),
      'Content-Type': 'application/json',
    },
  }
}

// Ask Suunto's OAuth server for tokens: a code from the approval page, or a refresh token
export async function requestTokens(params) {
  const id = env('SUUNTO_CLIENT_ID')
  const secret = env('SUUNTO_CLIENT_SECRET')
  const res = await fetch(OAUTH, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params),
  })
  const text = await res.text()
  let body = null
  try {
    body = JSON.parse(text)
  } catch {
    // not JSON: the text goes into the error below
  }
  mask(body?.access_token)
  mask(body?.refresh_token)
  // An error body holds no tokens; it says what Suunto didn't like (e.g. an expired code)
  if (!res.ok || !body?.access_token || !body?.refresh_token) {
    throw new Error(`Suunto login answered ${res.status}: ${text.slice(0, 300)}`)
  }
  return body
}

// Save a fresh pair of tokens as Pisada's access
export async function saveTokens(tokens) {
  const claims = JSON.parse(Buffer.from(tokens.access_token.split('.')[1], 'base64url').toString())
  mask(claims.user)
  const row = {
    user_id: env('PISADA_USER_ID'),
    suunto_user: claims.user ?? '',
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: new Date(Date.now() + Number(tokens.expires_in) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }
  const db = supabase()
  const res = await fetch(`${db.url}/rest/v1/suunto_auth?on_conflict=user_id`, {
    method: 'POST',
    headers: { ...db.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(row),
  })
  if (!res.ok) throw new Error(`Supabase answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return row
}

// A working access token: the saved one, or a refreshed one (saved straight away)
export async function accessToken() {
  const db = supabase()
  const res = await fetch(`${db.url}/rest/v1/suunto_auth?user_id=eq.${env('PISADA_USER_ID')}&select=*`, {
    headers: db.headers,
  })
  if (!res.ok) throw new Error(`Supabase answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const [row] = await res.json()
  if (!row) throw new Error('Pisada is not connected to Suunto yet: run the "Suunto connect" Action')
  mask(row.access_token)
  mask(row.refresh_token)
  mask(row.suunto_user)
  if (new Date(row.expires_at).getTime() - Date.now() > MARGIN_MS) return row.access_token
  const fresh = await requestTokens({ grant_type: 'refresh_token', refresh_token: row.refresh_token })
  return (await saveTokens(fresh)).access_token
}

// GET from the Suunto API; returns the parsed JSON
export async function suuntoGet(path, access) {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${access}`, 'Ocp-Apim-Subscription-Key': env('SUUNTO_SUBSCRIPTION_KEY') },
  })
  if (!res.ok) throw new Error(`Suunto answered ${res.status} for ${path.split('?')[0]}`)
  return res.json()
}
