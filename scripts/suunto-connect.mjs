// One-off check that Pisada can talk to Suunto directly (the first step towards dropping
// intervals.icu as the middle step). Run it from the "Suunto connect (test)" Action, right
// after approving Pisada on Suunto's page.
//
// It swaps the one-time code for tokens, makes two read calls (workouts, guides) and checks
// how token refresh behaves. Nothing is saved anywhere: a later step stores the tokens.
//
// Env: SUUNTO_CLIENT_ID, SUUNTO_CLIENT_SECRET, SUUNTO_SUBSCRIPTION_KEY (GitHub Actions secrets),
// CODE (the address Suunto redirected to, or just the code in it).
//
// The repo is public, so are Action logs: print counts, field names and yes/no only, never
// tokens, the Suunto user name, dates or health values.

const env = (name) => {
  const v = process.env[name]
  if (!v) throw new Error(`Missing env ${name}`)
  return v.trim()
}

const CLIENT_ID = env('SUUNTO_CLIENT_ID')
const CLIENT_SECRET = env('SUUNTO_CLIENT_SECRET')
const SUBSCRIPTION_KEY = env('SUUNTO_SUBSCRIPTION_KEY')
const REDIRECT_URI = 'https://pdpb-me.github.io/pisada/suunto-connected'
const OAUTH = 'https://cloudapi-oauth.suunto.com/oauth/token'
const API = 'https://cloudapi.suunto.com'

// Accept the whole address from the browser or the code alone
const input = env('CODE')
const code = input.includes('code=') ? new URL(input).searchParams.get('code') : input
if (!code) throw new Error('No code found in the input')
console.log(`::add-mask::${code}`)

const mask = (secret) => secret && console.log(`::add-mask::${secret}`)

async function token(params) {
  const res = await fetch(OAUTH, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params),
  })
  const text = await res.text()
  let body = null
  try {
    body = JSON.parse(text)
  } catch {
    // not JSON: keep the text for the error below
  }
  if (body) {
    mask(body.access_token)
    mask(body.refresh_token)
  }
  return { ok: res.ok, status: res.status, body, text }
}

async function api(path) {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${access}`, 'Ocp-Apim-Subscription-Key': SUBSCRIPTION_KEY },
  })
  if (!res.ok) {
    console.log(`  ${path.split('?')[0]}: HTTP ${res.status}`)
    return null
  }
  return res.json()
}

const filled = (obj) =>
  Object.entries(obj ?? {})
    .filter(([, v]) => v !== null && v !== undefined && v !== 0 && !(Array.isArray(v) && !v.length))
    .map(([k]) => k)
    .sort()

// 1. The one-time code → tokens
console.log('1. Swap the code for tokens')
const first = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI })
if (!first.ok || !first.body?.access_token) {
  // An error body has no tokens in it; it says what Suunto didn't like (e.g. an expired code)
  console.log(`  failed: HTTP ${first.status} ${first.text.slice(0, 300)}`)
  process.exit(1)
}
let access = first.body.access_token
const claims = JSON.parse(Buffer.from(access.split('.')[1], 'base64url').toString())
mask(claims.user)
console.log(`  ok: access token lasts ${Math.round(first.body.expires_in / 3600)} h, scope "${first.body.scope}"`)
console.log(`  refresh token given: ${first.body.refresh_token ? 'yes' : 'no'}`)
console.log(`  Suunto user name in the token: ${claims.user ? 'yes' : 'no'}`)

// 2. Workouts: what the summary carries (names only)
console.log('2. Workouts')
const list = await api('/v3/workouts?limit=5')
const workouts = Array.isArray(list?.payload) ? list.payload : []
console.log(`  workouts read: ${workouts.length}`)
if (workouts.length) {
  const fields = new Set()
  const summary = new Set()
  for (const w of workouts) {
    filled(w).forEach((k) => fields.add(k))
    filled(w.hrdata).forEach((k) => fields.add(`hrdata.${k}`))
    const sum = (w.extensions ?? []).find((e) => e?.type === 'SummaryExtension')
    filled(sum).forEach((k) => summary.add(k))
  }
  console.log(`  fields with a value: ${[...fields].sort().join(', ')}`)
  console.log(`  summary fields with a value: ${[...summary].sort().join(', ') || '(none in the list)'}`)
}

// 3. Guides: can we reach the watch's guide list (intervals.icu puts the planned runs there)
console.log('3. Guides')
const guides = await api('/v2/guides/items')
if (guides) {
  const items = Array.isArray(guides.payload) ? guides.payload : []
  const owners = [...new Set(items.map((g) => g.owner).filter(Boolean))]
  console.log(`  guides on the account: ${items.length}; made by: ${owners.join(', ') || '(none)'}`)
}

// 4. Refresh: does it hand out a new refresh token, and does the old one keep working?
console.log('4. Refresh')
const second = await token({ grant_type: 'refresh_token', refresh_token: first.body.refresh_token })
console.log(`  refresh works: ${second.ok && second.body?.access_token ? 'yes' : `no (HTTP ${second.status})`}`)
if (second.ok && second.body?.refresh_token) {
  console.log(`  new refresh token each time: ${second.body.refresh_token !== first.body.refresh_token ? 'yes' : 'no'}`)
  const again = await token({ grant_type: 'refresh_token', refresh_token: first.body.refresh_token })
  console.log(`  old refresh token still works: ${again.ok && again.body?.access_token ? 'yes' : 'no'}`)
}

console.log('Done. Nothing was saved; approve Pisada once more when the real sync is ready.')
