import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import App from './App'
import { api } from './services/api'

vi.mock('./services/api', async (importOriginal) => {
  const original = await importOriginal()
  return { ...original, fetchBookingConfig: vi.fn().mockRejectedValue(new Error('Backend unavailable')) }
})

vi.mock('./services/aiService', () => ({ sendChatMessage: vi.fn() }))

test('keeps public homepage features visible and redirects a guest to sign in before booking', async () => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  render(<App />)
  const user = userEvent.setup()
  expect(screen.queryByRole('link', { name: 'Sign In' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Open navigation' }))
  const menu = within(screen.getByRole('dialog', { name: 'Menu' }))
  expect(menu.getByRole('link', { name: 'My Account · Sign In' })).toHaveAttribute('href', '/login')
  expect(menu.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'location')
  await user.click(menu.getByRole('button', { name: 'Close navigation' }))
  expect(screen.getByRole('link', { name: 'Admin Login' })).toHaveAttribute('href', '/admin/login')
  expect(screen.getByRole('link', { name: 'Explore Travel Packages' })).toHaveAttribute('href', '/travel-packages')
  expect(screen.getByRole('heading', { name: 'Notable Devotees & Visitors' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Pilgrims Speak' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'MokshaYatra AI chat' })).toBeInTheDocument()

  await user.click(screen.getAllByRole('button', { name: 'Select Plan' })[1])
  expect(await screen.findByText('Sign in to continue your booking.')).toBeInTheDocument()
  expect(window.history.state.usr.returnTo).toBe('/book?package=Gold&travellers=1')
  expect(screen.queryByRole('button', { name: 'Continue to payment' })).not.toBeInTheDocument()
})

test('keeps the homepage mounted when the host serves the app shell at API URLs', async () => {
  const originalAdapter = api.defaults.adapter
  api.defaults.adapter = async (config) => ({
    config,
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'text/html; charset=utf-8' },
    data: '<!doctype html><html><div id="root"></div></html>',
  })
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  try {
    window.history.replaceState(null, '', '/')
    render(<App />)
    expect(await screen.findByText('Could not load reviews.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Gaya Ji, the Land of Gyan and Moksha' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pilgrims Speak' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'MokshaYatra AI chat' })).toBeInTheDocument()
  } finally {
    play.mockRestore()
    api.defaults.adapter = originalAdapter
  }
})
