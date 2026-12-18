import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { setReminders } from '@/data/store'
import { VAPID_PUBLIC_KEY } from '@/lib/nudges'

// Reminders on this phone: are they on, and the switch.
//   unsupported: this browser can't show them (or the app isn't the installed, built one)
//   blocked: notifications are blocked for Pisada in the phone's settings
// The phone itself knows whether it is subscribed; the database only holds where to send.
export type RemindersState = 'loading' | 'unsupported' | 'blocked' | 'off' | 'on'

const DEMO = import.meta.env.MODE === 'demo'
// A key as text, the way the sender expects it (base64url)
const text = (key: ArrayBuffer | null) =>
  key ? btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : ''

async function registration() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

export function useReminders() {
  // The demo has no service worker (it is never installable): its switch only shows the card
  const [state, setState] = useState<RemindersState>(DEMO ? 'off' : 'loading')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (DEMO) return
    let alive = true
    void (async () => {
      const reg = await registration().catch(() => null)
      if (!alive) return
      if (!reg) return setState('unsupported')
      if (Notification.permission === 'denied') return setState('blocked')
      const sub = await reg.pushManager.getSubscription().catch(() => null)
      if (alive) setState(sub ? 'on' : 'off')
    })()
    return () => {
      alive = false
    }
  }, [])

  const turnOn = useCallback(async () => {
    if (DEMO) return setState('on')
    setBusy(true)
    try {
      const reg = await registration()
      if (!reg) return setState('unsupported')
      // The phone asks "Allow Pisada to send notifications?" here, once
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') return setState(permission === 'denied' ? 'blocked' : 'off')
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VAPID_PUBLIC_KEY })
      const saved = await setReminders({
        endpoint: sub.endpoint,
        p256dh: text(sub.getKey('p256dh')),
        auth: text(sub.getKey('auth')),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
      if (!saved) {
        await sub.unsubscribe()
        return setState('off')
      }
      setState('on')
      // The first one comes from the phone itself: it shows what a reminder looks like
      await reg.showNotification('Reminders are on', {
        body: 'Pisada will nudge you here: mornings and evenings, twice a day at most.',
        tag: 'pisada-note',
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-monochrome-512.png',
      })
    } catch (e) {
      console.error(e)
      toast.error('Reminders not turned on. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }, [])

  const turnOff = useCallback(async () => {
    if (DEMO) return setState('off')
    setBusy(true)
    try {
      const sub = await (await registration())?.pushManager.getSubscription()
      if (sub) {
        // The row first: if it can't be removed, the phone stays subscribed and says so
        if (!(await setReminders({ endpoint: sub.endpoint, off: true }))) return
        await sub.unsubscribe()
      }
      setState('off')
    } catch (e) {
      console.error(e)
      toast.error('Reminders not turned off. Try again.')
    } finally {
      setBusy(false)
    }
  }, [])

  return { state, busy, turnOn, turnOff }
}
