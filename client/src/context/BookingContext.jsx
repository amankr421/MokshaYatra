import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createBooking, fetchBookingConfig, fetchPaymentSummary, submitTransfer } from '../services/api'
import { useAuth } from './AuthContext'

const BookingContext = createContext(null)
const SAVED_PAYMENT = 'mokshayatra_recent_payment'

function newRequestKey() {
  const random = globalThis.crypto
  if (random.randomUUID) return random.randomUUID()
  const bytes = random.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

function lastPayment() {
  try {
    return JSON.parse(sessionStorage.getItem(SAVED_PAYMENT))
  } catch {
    return null
  }
}

export function BookingProvider({ children }) {
  const { getToken, currentUser } = useAuth()
  const navigate = useNavigate()
  const [config, setConfig] = useState(null)
  const [configFailed, setConfigFailed] = useState(false)
  const [step, setStep] = useState(null)
  const [selectedPlan, setSelectedPlan] = useState(null)
  const [initialTravellers, setInitialTravellers] = useState(1)
  const [checkout, setCheckout] = useState(null)
  const [recentPayment, setRecentPayment] = useState(lastPayment)
  const [busy, setBusy] = useState(false)
  const [bookingRevision, setBookingRevision] = useState(0)
  const [error, setError] = useState('')
  const requestKey = useRef(null)
  const inFlight = useRef(false)
  const previousUserId = useRef(null)

  async function loadConfig() {
    try {
      const settings = await fetchBookingConfig()
      setConfig(settings)
      setConfigFailed(false)
    } catch {
      setConfigFailed(true)
    }
  }

  useEffect(() => { loadConfig() }, [])
  useEffect(() => {
    const id = currentUser?.id
    if (previousUserId.current && id !== previousUserId.current) {
      setStep(null)
      setCheckout(null)
      setRecentPayment(null)
      try { sessionStorage.removeItem(SAVED_PAYMENT) } catch { /* storage is optional */ }
    }
    previousUserId.current = id
  }, [currentUser?.id])

  function openPlanSelection() {
    if (!currentUser) return navigate('/book')
    setError('')
    setStep('plan-select')
  }

  function startBooking(plan, travellers = 1) {
    if (!currentUser) return navigate('/book?' + new URLSearchParams({ package: plan, travellers }))
    setError('')
    requestKey.current = newRequestKey()
    setSelectedPlan(plan)
    setInitialTravellers(travellers)
    setStep('details')
  }

  function rememberPayment(data, bookingAccess) {
    const saved = { bookingId: data.bookingId, bookingAccess, userId: bookingAccess ? null : currentUser?.id }
    setRecentPayment(saved)
    try {
      sessionStorage.setItem(SAVED_PAYMENT, JSON.stringify(saved))
    } catch {
      // The current tab can still use the access token held in memory.
    }
  }

  async function perform(action) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reach the booking server. Your details are still here. Please try again.')
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }

  function submitDetails(details) {
    const token = getToken()
    if (!token) return navigate('/book?' + new URLSearchParams({ package: selectedPlan, travellers: details.peopleCount }))
    return perform(async () => {
      const result = await createBooking({
        ...details, peopleCount: Number(details.peopleCount), packageType: selectedPlan,
        requestKey: requestKey.current, payByTransfer: true,
      }, token)
      setCheckout(result)
      setBookingRevision((value) => value + 1)
      if (result.payment) rememberPayment(result.data, result.bookingAccess)
      setStep(result.payment ? 'payment' : 'received')
    })
  }

  function resumePayment() {
    if (recentPayment && (recentPayment.bookingAccess || recentPayment.userId === currentUser?.id)) {
      openPayment(recentPayment.bookingId, recentPayment.bookingAccess)
    }
  }

  function openPayment(bookingId, bookingAccess) {
    setStep('payment')
    setCheckout(null)
    return perform(async () => {
      const result = await fetchPaymentSummary(bookingId, bookingAccess, getToken())
      setCheckout(result)
      if (result.payment) rememberPayment(result.data, result.bookingAccess)
    })
  }

  function reportTransfer(reference, amountPaise, method) {
    return perform(async () => {
      const result = await submitTransfer(checkout.data.bookingId, { reference, amountPaise, method }, checkout.bookingAccess, getToken())
      setCheckout({ ...checkout, data: result.data })
      setBookingRevision((value) => value + 1)
      setStep('received')
    })
  }

  function closeFlow() {
    if (inFlight.current) return
    setStep(null)
    setError('')
    setCheckout(null)
  }

  function bookingClosed(bookingId) {
    if (lastPayment()?.bookingId === bookingId) {
      try { sessionStorage.removeItem(SAVED_PAYMENT) } catch { /* storage is optional */ }
    }
    setRecentPayment((current) => current?.bookingId === bookingId ? null : current)
    if (checkout?.data?.bookingId === bookingId) closeFlow()
    setBookingRevision((value) => value + 1)
  }

  return (
    <BookingContext.Provider value={{
      config, configFailed, loadConfig, step, selectedPlan, initialTravellers, checkout,
      recentPayment: recentPayment?.userId === currentUser?.id || recentPayment?.bookingAccess ? recentPayment : null,
      busy, error, bookingRevision,
      openPlanSelection, startBooking, submitDetails, resumePayment, openPayment, reportTransfer, closeFlow, bookingClosed,
    }}>
      {children}
    </BookingContext.Provider>
  )
}

export function useBooking() {
  const context = useContext(BookingContext)
  if (!context) throw new Error('useBooking must be used within BookingProvider')
  return context
}
