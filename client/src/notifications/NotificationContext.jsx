import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { deleteNotification, latestNotifications, readAllNotifications, readNotification } from './api'

const Context = createContext(null)
const empty = { items: [], unread: 0, ready: false }

export function NotificationProvider({ children }) {
  const { currentUser, getToken, logout } = useAuth()
  const { showToast } = useToast()
  const { pathname } = useLocation()
  const token = currentUser && !pathname.startsWith('/admin') ? getToken() : null
  const [recent, setRecent] = useState(empty)
  const [revision, setRevision] = useState(0)
  const cursor = useRef(null)
  const current = useRef({ logout, showToast })
  useEffect(() => { current.current = { logout, showToast } }, [logout, showToast])

  useEffect(() => {
    cursor.current = null
    setRecent(empty)
  }, [token])

  useEffect(() => {
    if (!token) return
    let timer, request, stopped = false
    async function poll() {
      if (stopped || document.hidden || request) return
      const controller = new AbortController()
      request = controller
      const previous = cursor.current
      let delay = 60000
      try {
        const data = await latestNotifications(token, previous || 0, controller.signal)
        if (controller.signal.aborted || stopped) return
        cursor.current = Math.max(previous || 0, data.items[0]?.id || 0)
        setRecent({ ...data, ready: true })
        if (previous !== null && cursor.current > previous && data.newUnread > 0) {
          const next = data.items.find((item) => item.id > previous && !item.read_at)
          current.current.showToast(data.newUnread === 1 && next ? next.title : `${data.newUnread} new notifications`)
        }
      } catch (err) {
        if (controller.signal.aborted || stopped) return
        if (err.response?.status === 401) {
          stopped = true
          current.current.logout()
        } else {
          delay = Math.max(60000, (Number(err.response?.headers?.['retry-after']) || 120) * 1000)
          setRecent((value) => ({ ...value, error: 'Could not load recent notifications.' }))
        }
      } finally {
        if (request === controller) {
          request = null
          if (!stopped && !document.hidden) timer = setTimeout(poll, delay)
        }
      }
    }
    function visibility() {
      clearTimeout(timer)
      if (document.hidden) {
        request?.abort()
        request = null
      } else poll()
    }
    poll()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      stopped = true
      clearTimeout(timer)
      request?.abort()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [token, revision])

  async function change(operation) {
    if (!token) return
    try {
      await operation(token)
      setRevision((value) => value + 1)
    } catch (err) {
      if (err.response?.status === 401) logout()
      if (err.response?.status === 404) setRevision((value) => value + 1)
      else throw err
    }
  }

  return <Context.Provider value={{
    ...(token ? recent : empty), revision, token, refresh: () => setRevision((value) => value + 1),
    markRead: (id) => change((key) => readNotification(key, id)),
    markAllRead: () => change((key) => readAllNotifications(key, cursor.current || 0)),
    remove: (id) => change((key) => deleteNotification(key, id)),
  }}>{children}</Context.Provider>
}

export function useNotifications() { return useContext(Context) }
