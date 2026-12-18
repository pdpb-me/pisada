import { BellIcon, BellOffIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useReminders } from '@/hooks/use-reminders'

// Reminders on this phone: what they are, and one button to turn them on or off
export function RemindersCard() {
  const { state, busy, turnOn, turnOff } = useReminders()
  if (state === 'loading') return <Skeleton className="h-20 rounded-xl" />
  // A browser that can't show them (or the app opened outside the installed one): say nothing
  if (state === 'unsupported') return null
  const on = state === 'on'
  const Icon = on ? BellIcon : BellOffIcon
  return (
    <Card className="flex-row items-center gap-3 px-4 py-3">
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold">Reminders {on ? 'on' : 'off'}</span>
        <span className="text-sm text-muted-foreground">
          {state === 'blocked'
            ? 'Notifications are blocked for Pisada. Allow them in the phone’s settings: Apps, Pisada, Notifications.'
            : on
              ? 'Morning: today’s session. Evening: what is still open. Quiet on rest days.'
              : 'A nudge in the morning and one in the evening, twice a day at most.'}
        </span>
      </div>
      {state !== 'blocked' && (
        <Button variant={on ? 'outline' : 'default'} className="h-11 shrink-0 rounded-full px-4" disabled={busy} onClick={on ? turnOff : turnOn}>
          {on ? 'Turn off' : 'Turn on'}
        </Button>
      )}
    </Card>
  )
}
