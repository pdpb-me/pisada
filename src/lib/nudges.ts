// The reminders Pisada sends to the phone: what each one says, and when to stay quiet.
// Calm by rule: two a day at most (one in the morning, one in the evening), nothing on a
// rest day, and less and less after days without the app.
//
// No imports here: scripts/send-nudges.mjs (the GitHub Action that sends them) reads this
// file as it is.

// The public half of the key pair that signs the notifications (the private half is the
// GitHub secret VAPID_PRIVATE_KEY). The phone subscribes with it; it is not a secret.
export const VAPID_PUBLIC_KEY = 'BOVxTSBEIik1dfvvtGauET47sBSbXRsBbzjn2rs9ymPiEXheKvp561i_TwdeIljHXC9kuLbw69z-Su14XvUpX8E'

export type NudgeKind = 'morning' | 'evening'
export type Nudge = { kind: NudgeKind; title: string; body: string }

// The hours (on the phone's clock) in which each reminder may go out. The sender runs a
// few times inside each window and sends once: the first run that finds something to say.
export const WINDOWS: Record<NudgeKind, { from: number; until: number }> = {
  morning: { from: 7, until: 11 },
  evening: { from: 20, until: 23 },
}

// After this many days without a log or a check-in, the evening stays quiet
export const QUIET_AFTER_DAYS = 7

// The date ('YYYY-MM-DD') and hour on the phone's clock
export function phoneClock(at: Date, timeZone: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(at)
  const get = (type: string) => parts.find((p) => p.type === type)!.value
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}

// Which reminder this hour is for, unless today's has already gone out
export function nudgeDue(clock: { date: string; hour: number }, sent: { morning: string | null; evening: string | null }): NudgeKind | null {
  for (const kind of ['morning', 'evening'] as const) {
    const w = WINDOWS[kind]
    if (clock.hour >= w.from && clock.hour < w.until) return sent[kind] === clock.date ? null : kind
  }
  return null
}

const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0])

export type NudgeFacts = {
  open: string[] // titles of today's sessions with no log yet, in the day's order
  eveningAnswered: boolean // any answer to today's evening check-in
  daysSinceLog: number | null // days since the last log or check-in (0 = today); null = never
}

// What to say, or null to stay quiet
export function nudgeFor(kind: NudgeKind, facts: NudgeFacts): Nudge | null {
  const { open, eveningAnswered, daysSinceLog } = facts
  const away = daysSinceLog ?? Infinity

  if (kind === 'morning') {
    if (open.length > 0) {
      return {
        kind,
        title: `Today: ${open.length > 2 ? `${open.length} sessions` : list(open)}`,
        body: open.length > 2 ? `${list(open)}. Start with the first.` : 'Tap to open it. Done, partly or skipped: all count as an answer.',
      }
    }
    // Nothing to do today: quiet, unless the app has been left alone. Then day 3, and
    // once a week after that: a reminder that never stops is one he learns to ignore.
    if (away >= 3 && (away === 3 || away % 7 === 0 || away === Infinity)) {
      return {
        kind,
        title: 'Ten minutes today?',
        body: `${away === Infinity ? 'Nothing logged yet' : `${away} days without a log`}. A short walk counts. Or ask the coach for an easy week.`,
      }
    }
    return null
  }

  if (away > QUIET_AFTER_DAYS) return null
  if (open.length > 0) {
    return {
      kind,
      title: `Did you do ${open.length > 2 ? "today's sessions" : list(open)}?`,
      body: eveningAnswered ? 'One tap: done, partly or skipped.' : 'One tap to log it, then the evening check-in.',
    }
  }
  if (!eveningAnswered) return { kind, title: 'Evening check-in', body: 'Neck and hands today: two taps.' }
  return null
}

// Days from one 'YYYY-MM-DD' to a later one
export function daysApart(from: string, to: string) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000)
}
