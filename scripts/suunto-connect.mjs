// Connects Pisada to Pedro's Suunto account. Run it from the "Suunto connect" Action right after
// approving Pisada on Suunto's page: it swaps the one-time code for tokens, saves them in the
// locked table public.suunto_auth, and checks they work by reading the workout list once.
// Needed again only if the access is ever lost (e.g. Pedro removes Pisada in the Suunto app).
//
// Env: CODE (the address Suunto redirected to, or just the code in it), plus the ones in suunto.mjs.
// Public logs: counts and yes/no only (see suunto.mjs).
import { REDIRECT_URI, accessToken, env, mask, requestTokens, saveTokens, suuntoGet } from './suunto.mjs'

// Accept the whole address from the browser or the code alone
const input = env('CODE')
const code = input.includes('code=') ? new URL(input).searchParams.get('code') : input
if (!code) throw new Error('No code found in the input')
mask(code)

const tokens = await requestTokens({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI })
await saveTokens(tokens)
console.log(`Connected: access saved, it renews by itself (each token lasts ${Math.round(tokens.expires_in / 3600)} h)`)

// Read it back from the table, the way the sync will, and make one call with it
const list = await suuntoGet('/v3/workouts?limit=5', await accessToken())
console.log(`Check: read ${Array.isArray(list?.payload) ? list.payload.length : 0} workouts`)
