"use client"

import { createContext, useCallback, useContext, useRef, useState, useEffect, type ReactNode } from "react"
import { getNotifications, markNotificationAsRead, markAllNotificationsAsRead, markResourceNotificationsAsRead, markVoiceMessageNotificationAsRead } from "@/app/actions"
import { useAuth } from "@/contexts/auth-context"
import type { Notification } from "@/components/notifications-dropdown"
import { notificationGroup } from '@/lib/notification-groups'
import { recoverFromStaleServerAction } from '@/lib/server-action-recovery'

type NotificationCounts = {
  total: number
  messages: number
  events: number
  likes: number
  matches: number
}

type NotificationContextType = {
  notifications: Notification[]
  counts: NotificationCounts
  markAsRead: (id: string) => void
  markAllAsRead: () => void
  markResourceAsRead: (resourceLink: string) => Promise<void>
  markVoiceAsHeard: (messageId: string) => Promise<void>
  addNotification: (notification: Notification) => void
}

/** Everything was read, here or on another device: the notices still shown by this phone are out of date. */
async function clearDeviceNotices() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    const notices = await registration?.getNotifications?.()
    notices?.forEach(notice => notice.close())
  } catch { /* Not supported by this browser. */ }
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined)

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([])
  // A list requested before the member read something must not bring the old badge back.
  const readVersion = useRef(0)
  const [counts, setCounts] = useState<NotificationCounts>({
    total: 0,
    messages: 0,
    events: 0,
    likes: 0,
    matches: 0,
  })

  useEffect(() => {
    const userId = user?.id
    if (!userId) return;
    const currentUserId = userId
    let isMounted = true;
    let pollingStopped = false;
    let loading = false;
    let previousIds: Set<string> | null = null
    let lastCheck = 0
    let originalTitle = ''
    let attention: ReturnType<typeof setInterval> | undefined
    function restoreTitle() {
      if (attention === undefined) return
      clearInterval(attention)
      attention = undefined
      document.title = originalTitle
    }
    let interval: NodeJS.Timeout;
    // A tiny request, every 4 seconds while the page is on screen, tells when the
    // list changed. The full list keeps its own slower rhythm.
    let pulse: string | null = null
    async function checkPulse() {
      if (document.hidden || pollingStopped) return
      try {
        const response = await fetch('/api/notifications/pulse', { cache: 'no-store' })
        if (!response.ok || !isMounted) return
        const next = String((await response.json()).pulse)
        const changed = pulse !== null && pulse !== next
        pulse = next
        if (changed) await loadNotifications()
      } catch { /* Offline or signed out: the regular refresh handles it. */ }
    }
    const pulseInterval = setInterval(checkPulse, 4000)
    async function loadNotifications() {
      if (loading || pollingStopped) return
      if (document.hidden && Date.now() - lastCheck < 60000) return
      lastCheck = Date.now()
      loading = true
      try {
        const version = readVersion.current
        const { notifications } = await getNotifications(currentUserId)
        if (!isMounted || version !== readVersion.current) return
        if (!notifications.some(item => !item.read)) void clearDeviceNotices()
        const ids = new Set<string>(notifications.map(item => item.id))
        if (document.hidden && previousIds && attention === undefined &&
            notifications.some(item => !item.read && !previousIds?.has(item.id))) {
          originalTitle = document.title
          document.title = 'Nouvelle notification'
          attention = setInterval(() => {
            document.title = document.title === originalTitle ? 'Nouvelle notification' : originalTitle
          }, 2500)
        }
        previousIds = ids
        setNotifications(notifications)
      } catch (error) {
        if (isMounted) pollingStopped = recoverFromStaleServerAction(error)
      } finally {
        loading = false
      }
    }
    function handleVisibilityChange() {
      if (document.visibilityState !== "hidden") {
        restoreTitle()
        void loadNotifications()
      }
    }
    loadNotifications()
    interval = setInterval(loadNotifications, 15000)
    window.addEventListener("focus", loadNotifications)
    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => {
      isMounted = false;
      restoreTitle()
      window.removeEventListener("focus", loadNotifications)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      clearInterval(interval)
      clearInterval(pulseInterval)
    }
  }, [user?.id])

  // Mettre à jour les compteurs chaque fois que les notifications changent
  useEffect(() => {
    const unreadNotifications = notifications.filter((n) => !n.read)

    setCounts({
      total: unreadNotifications.length,
      messages: unreadNotifications.filter((n) => notificationGroup(n.type) === 'messages').length,
      events: unreadNotifications.filter((n) => notificationGroup(n.type) === 'events').length,
      likes: unreadNotifications.filter((n) => n.type === "like").length,
      matches: unreadNotifications.filter((n) => n.type.startsWith('match')).length,
    })
  }, [notifications])

  const markAsRead = async (id: string) => {
    readVersion.current += 1
    setNotifications((prev) => {
      const notification = prev.find((n) => n.id === id)
      if (!notification || notification.read) {
        return prev
      }
      return prev.map((notification) => (notification.id === id ? { ...notification, read: true } : notification))
    })
    try {
      await markNotificationAsRead(id)
      if (user?.id) {
        const { notifications } = await getNotifications(user.id)
        setNotifications(notifications)
      }
    } catch (e) {
      recoverFromStaleServerAction(e)
    }
  }

  const markAllAsRead = async () => {
    readVersion.current += 1
    setNotifications((prev) => prev.map((notification) => ({ ...notification, read: true })))
    if (user?.id) {
      try {
        await markAllNotificationsAsRead(user.id)
        const { notifications } = await getNotifications(user.id)
        setNotifications(notifications)
      } catch (e) {
        recoverFromStaleServerAction(e)
      }
    }
  }

  const markResourceAsRead = useCallback(async (resourceLink: string) => {
    if (!user?.id) return

    readVersion.current += 1
    setNotifications((prev) => prev.map((notification) => (
      notification.link === resourceLink && !notification.metadata?.voice_message_id ? { ...notification, read: true } : notification
    )))

    try {
      await markResourceNotificationsAsRead(user.id, resourceLink)
    } catch (error) {
      recoverFromStaleServerAction(error)
    }
    try {
      const version = readVersion.current
      const { notifications } = await getNotifications(user.id)
      if (version === readVersion.current) setNotifications(notifications)
    } catch (refreshError) {
      recoverFromStaleServerAction(refreshError)
    }
  }, [user?.id])

  const markVoiceAsHeard = useCallback(async (messageId: string) => {
    readVersion.current += 1
    setNotifications((prev) => prev.map((notification) => (
      notification.metadata?.voice_message_id === messageId ? { ...notification, read: true } : notification
    )))
    try {
      await markVoiceMessageNotificationAsRead(messageId)
    } catch (error) {
      recoverFromStaleServerAction(error)
    }
  }, [])

  const addNotification = (notification: Notification) => {
    setNotifications((prev) => [notification, ...prev])
  }

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        counts,
        markAsRead,
        markAllAsRead,
        markResourceAsRead,
        markVoiceAsHeard,
        addNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  const context = useContext(NotificationContext)
  if (context === undefined) {
    throw new Error("useNotifications must be used within a NotificationProvider")
  }
  return context
}
