// Sends the reminders to the phone (Web Push), from the "Reminders" GitHub Action.
// What they say and when they stay quiet: src/lib/nudges.ts (read here as it is).
//
// For each phone that turned reminders on (push_subscriptions): which reminder is due on
// its clock, what Pedro's plan and logs say, then one notification, and the day is noted
// so it goes once. A phone whose subscription the browser has dropped is removed.
//
// Flags: --dry-run  prints what would go out, sends and writes nothing.
//        --test     sends "Test reminder" to every phone now, whatever the hour.
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PRIVATE_KEY.
//
// The repo is public, so are Action logs: a normal run prints counts only.
import webpush from 'web-push'
import { daysApart, nudgeDue, nudgeFor, phoneClock, VAPID_PUBLIC_KEY } from '../src/lib/nudges.ts'

const env = (name) => {
  const v = process.env[name]
  if (!v) throw new Error(`Missing env ${name}`)
  return v
}
const SUPABASE_URL = env('SUPABASE_URL').replace(/\/$/, '')
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const DRY_RUN = process.argv.includes('--dry-run')
const TEST = process.argv.includes('--test')

webpush.setVapidDetails('https://pdpb-me.github.io/pisada/', VAPID_PUBLIC_KEY, env('VAPID_PRIVATE_KEY'))

async function rest(method, path, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      // New secret keys (sb_secret_…) go in apikey only; a legacy service_role JWT also needs Bearer
      ...(SERVICE_KEY.startsWith('sb_') ? {} : { Authorization: `Bearer ${SERVICE_KEY}` }),
      ...(body ? { 'Content-Type': 'application/json', Prefer: 'return=minimal' } : {}),
    },
    body: body && JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Supabase answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return method === 'GET' ? res.json() : null
}
const select = (path) => rest('GET', path)
const q = encodeURIComponent

// What the plan and the logs say for this user on this day
async function factsFor(userId, date) {
  const user = `user_id=eq.${q(userId)}`
  const sessions = await select(`plan_sessions?${user}&date=eq.${date}&select=id,title,slot,created_at&order=slot,created_at`)
  const logged = sessions.length ? await select(`session_logs?${user}&plan_session_id=in.(${sessions.map((s) => s.id).join(',')})&select=plan_session_id`) : []
  const done = new Set(logged.map((l) => l.plan_session_id))
  const evening = await select(`symptoms?${user}&date=eq.${date}&timing=eq.evening&select=id&limit=1`)
  const [lastLog] = await select(`session_logs?${user}&select=logged_at&order=logged_at.desc&limit=1`)
  const [lastCheckIn] = await select(`symptoms?${user}&date=lte.${date}&select=date&order=date.desc&limit=1`)
  const last = [lastLog?.logged_at.slice(0, 10), lastCheckIn?.date].filter(Boolean).sort().pop()
  return {
    open: sessions.filter((s) => !done.has(s.id)).map((s) => s.title),
    eveningAnswered: evening.length > 0,
    daysSinceLog: last ? Math.max(0, daysApart(last, date)) : null,
  }
}

const phones = await select('push_subscriptions?select=id,user_id,endpoint,p256dh,auth,timezone,last_morning,last_evening')
const count = { phones: phones.length, sent: 0, quiet: 0, notDue: 0, removed: 0, failed: 0 }

for (const phone of phones) {
  const clock = phoneClock(new Date(), phone.timezone)
  const kind = TEST ? 'morning' : nudgeDue(clock, { morning: phone.last_morning, evening: phone.last_evening })
  if (!kind) {
    count.notDue++
    continue
  }
  const nudge = TEST ? { kind: 'note', title: 'Test reminder', body: 'If you can read this, reminders reach this phone.' } : nudgeFor(kind, await factsFor(phone.user_id, clock.date))
  if (!nudge) {
    count.quiet++
    continue
  }
  if (DRY_RUN) {
    console.log(`Would send the ${nudge.kind} reminder (${nudge.title.length + nudge.body.length} characters)`)
    count.sent++
    continue
  }
  try {
    // If the phone is off, the push service keeps it for 4 hours: a morning nudge at dinner is noise
    await webpush.sendNotification({ endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } }, JSON.stringify(nudge), { TTL: 4 * 3600, urgency: 'normal' })
    count.sent++
    if (!TEST) await rest('PATCH', `push_subscriptions?id=eq.${phone.id}`, { [`last_${kind}`]: clock.date })
  } catch (e) {
    // 404 or 410: the browser dropped this subscription (app removed, permission taken back)
    if (e.statusCode === 404 || e.statusCode === 410) {
      await rest('DELETE', `push_subscriptions?id=eq.${phone.id}`)
      count.removed++
    } else {
      count.failed++
      console.error(`A reminder was not sent: ${e.statusCode ?? ''} ${e.message}`)
    }
  }
}

console.log(Object.entries(count).map(([k, v]) => `${k}: ${v}`).join(', '))
if (count.failed) process.exit(1)
