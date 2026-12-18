import { describe, expect, it } from 'vitest'
import { daysApart, nudgeDue, nudgeFor, phoneClock, QUIET_AFTER_DAYS } from '@/lib/nudges'

const facts = { open: [] as string[], eveningAnswered: false, daysSinceLog: 0 as number | null }

describe('when a reminder is due', () => {
  const none = { morning: null, evening: null }
  it('reads the phone’s clock, not the server’s', () => {
    expect(phoneClock(new Date('2026-12-18T06:10:00Z'), 'Europe/Madrid')).toEqual({ date: '2026-12-18', hour: 7 })
    expect(phoneClock(new Date('2026-07-01T22:30:00Z'), 'Europe/Madrid')).toEqual({ date: '2026-07-02', hour: 0 })
  })
  it('morning from 7 to 11, evening from 20 to 23, nothing in between or at night', () => {
    const at = (hour: number) => nudgeDue({ date: '2026-12-18', hour }, none)
    expect([6, 7, 10, 11, 15, 19, 20, 22, 23, 2].map(at)).toEqual([null, 'morning', 'morning', null, null, null, 'evening', 'evening', null, null])
  })
  it('once a day each', () => {
    expect(nudgeDue({ date: '2026-12-18', hour: 8 }, { morning: '2026-12-18', evening: null })).toBeNull()
    expect(nudgeDue({ date: '2026-12-18', hour: 8 }, { morning: '2026-12-17', evening: null })).toBe('morning')
    expect(nudgeDue({ date: '2026-12-18', hour: 21 }, { morning: '2026-12-18', evening: '2026-12-18' })).toBeNull()
  })
})

describe('the morning reminder', () => {
  it('names the day’s session', () => {
    expect(nudgeFor('morning', { ...facts, open: ['Easy walk'] })?.title).toBe('Today: Easy walk')
    expect(nudgeFor('morning', { ...facts, open: ['Neck', 'Run'] })?.title).toBe('Today: Neck and Run')
    const many = nudgeFor('morning', { ...facts, open: ['Neck', 'Run', 'Mobility'] })
    expect(many?.title).toBe('Today: 3 sessions')
    expect(many?.body).toContain('Neck, Run and Mobility')
  })
  it('is quiet on a rest day', () => {
    expect(nudgeFor('morning', { ...facts, daysSinceLog: 1 })).toBeNull()
  })
  it('after days away with nothing planned: day 3, then once a week', () => {
    const days = Array.from({ length: 22 }, (_, i) => i).filter((d) => nudgeFor('morning', { ...facts, daysSinceLog: d }))
    expect(days).toEqual([3, 7, 14, 21])
    expect(nudgeFor('morning', { ...facts, daysSinceLog: 3 })?.body).toContain('3 days without a log')
    expect(nudgeFor('morning', { ...facts, daysSinceLog: null })?.body).toContain('Nothing logged yet')
  })
})

describe('the evening reminder', () => {
  it('asks about a session still open, then the check-in, then nothing', () => {
    expect(nudgeFor('evening', { ...facts, open: ['Easy walk'] })?.title).toBe('Did you do Easy walk?')
    expect(nudgeFor('evening', facts)?.title).toBe('Evening check-in')
    expect(nudgeFor('evening', { ...facts, eveningAnswered: true })).toBeNull()
  })
  it('stays quiet after a week away', () => {
    expect(nudgeFor('evening', { ...facts, open: ['Run'], daysSinceLog: QUIET_AFTER_DAYS })).not.toBeNull()
    expect(nudgeFor('evening', { ...facts, open: ['Run'], daysSinceLog: QUIET_AFTER_DAYS + 1 })).toBeNull()
    expect(nudgeFor('evening', { ...facts, daysSinceLog: null })).toBeNull()
  })
})

it('counts days between dates', () => {
  expect(daysApart('2026-11-17', '2026-12-18')).toBe(31)
  expect(daysApart('2026-03-28', '2026-03-30')).toBe(2)
})
