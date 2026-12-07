// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { NotificationProvider, useNotifications } from './NotificationContext'

const mocks = vi.hoisted(() => ({ auth: {}, latestNotifications: vi.fn(), showToast: vi.fn() }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => mocks.auth }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.showToast }) }))
vi.mock('./api', () => ({ latestNotifications: mocks.latestNotifications }))

function UnreadCount() {
  const { unread } = useNotifications()
  return <output aria-label="Unread count">{unread}</output>
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

test('polls only for a visible customer session and announces each new unread notification once', async () => {
  vi.useFakeTimers()
  mocks.auth = { currentUser: null, getToken: () => 'fixture', logout: vi.fn() }
  let hidden = true
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  const app = () => <MemoryRouter><NotificationProvider><UnreadCount /></NotificationProvider></MemoryRouter>
  const view = render(app())
  const advance = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  const setVisibility = (value) => act(async () => {
    hidden = value
    document.dispatchEvent(new Event('visibilitychange'))
  })

  await setVisibility(false)
  expect(mocks.latestNotifications).not.toHaveBeenCalled()
  await setVisibility(true)
  mocks.auth.currentUser = { id: 'customer' }
  view.rerender(app())
  await advance(120000)
  expect(mocks.latestNotifications).not.toHaveBeenCalled()

  const first = { id: 4, title: 'Welcome', read_at: null }
  const next = { id: 5, title: 'Your receipt is ready', read_at: null }
  mocks.latestNotifications
    .mockResolvedValueOnce({ items: [first], unread: 1, newUnread: 1 })
    .mockResolvedValueOnce({ items: [next, first], unread: 2, newUnread: 1 })
    .mockResolvedValue({ items: [next, first], unread: 2, newUnread: 0 })
  await setVisibility(false)
  expect(screen.getByLabelText('Unread count').textContent).toBe('1')
  expect(mocks.showToast).not.toHaveBeenCalled()
  await advance(60000)
  expect(mocks.latestNotifications).toHaveBeenLastCalledWith('fixture', 4, expect.any(AbortSignal))
  expect(screen.getByLabelText('Unread count').textContent).toBe('2')
  expect(mocks.showToast).toHaveBeenCalledWith(next.title)
  await advance(60000)
  expect(mocks.showToast).toHaveBeenCalledTimes(1)
  await setVisibility(true)
  await advance(120000)
  expect(mocks.latestNotifications).toHaveBeenCalledTimes(3)
})
