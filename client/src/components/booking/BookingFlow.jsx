import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useBooking } from '../../context/BookingContext'
import { useAuth } from '../../context/AuthContext'
import { formatDate, formatINR, getBookingStatus, getPaymentStatus } from '../../utils/adminHelpers'
import { displayPrices } from '../../utils/packagePrices'
import { paymentPageUrl } from '../../utils/paymentLinks'
import { PACKAGE_DETAILS } from '../../utils/travelGuide'
import '../../styles/booking-flow.css'

const BOOKING_STAGES = ['Package', 'Trip details', 'Payment']

function BookingDialog({ children, title, stage }) {
  const { closeFlow, busy, error } = useBooking()
  const ref = useRef(null)

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog ref={ref} className="booking-dialog" aria-labelledby="booking-dialog-title" onCancel={(event) => {
      event.preventDefault()
      closeFlow()
    }}>
      <div className="booking-dialog-header">
        <h2 id="booking-dialog-title">{title}</h2>
        <button className="booking-dialog-close" type="button" aria-label="Close booking" onClick={closeFlow} disabled={busy}>×</button>
      </div>
      <div className="booking-stage" style={{ '--booking-progress': (stage + 1) / BOOKING_STAGES.length }}>
        <ol aria-label="Booking steps">
          {BOOKING_STAGES.map((label, index) => <li key={label} aria-current={index === stage ? 'step' : undefined}
            className={index < stage ? 'booking-stage-done' : undefined}>
            <span aria-hidden="true">{index < stage ? '✓' : index + 1}</span>{label}
          </li>)}
        </ol>
      </div>
      {error && <p className="booking-error" role="alert">{error}</p>}
      <div className="booking-dialog-body">{children}</div>
    </dialog>
  )
}

function ResumePayment() {
  const { recentPayment, resumePayment, busy } = useBooking()
  if (!recentPayment) return null
  return <button type="button" className="booking-secondary" onClick={resumePayment} disabled={busy}>Check a recent payment</button>
}

function SelectPlan() {
  const { startBooking, config, configFailed, loadConfig } = useBooking()
  const prices = config?.packages ?? displayPrices
  return (
    <BookingDialog title="Choose your package" stage={0}>
      <div className="booking-plan-grid">
        {PACKAGE_DETAILS.map(({ key, features }) => (
          <article className="booking-package-choice" key={key}>
            <h3>{key}</h3><p>{formatINR(prices[key] ?? displayPrices[key])} per person</p>
            <ul>{features.map(({ label }) => <li key={label}>{label}</li>)}</ul>
            <button type="button" onClick={() => startBooking(key)}>Choose {key}</button>
          </article>
        ))}
      </div>
      {!config && (configFailed
        ? <button type="button" className="booking-secondary" onClick={loadConfig}>Retry loading packages</button>
        : <p role="status">Loading packages…</p>)}
      <ResumePayment />
    </BookingDialog>
  )
}

function Details() {
  const { selectedPlan, initialTravellers, config, busy, submitDetails } = useBooking()
  const { currentUser } = useAuth()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const price = config?.packages?.[selectedPlan] ?? displayPrices[selectedPlan]
  const paymentsDisabled = config?.paymentMode === 'disabled'
  const [peopleCount, setPeopleCount] = useState(String(initialTravellers))
  const travellers = Number(peopleCount)
  const estimate = Number.isInteger(travellers) && travellers >= 1 && travellers <= 10 ? travellers * price : null
  const selectedPackage = PACKAGE_DETAILS.find(({ key }) => key === selectedPlan)

  function handleSubmit(event) {
    event.preventDefault()
    const details = Object.fromEntries(new FormData(event.currentTarget))
    submitDetails(details)
  }

  if (!currentUser) return null

  return (
    <BookingDialog title={`Book the ${selectedPlan} package`} stage={1}>
      {price && <div className="booking-package-overview">
        <div><span>Per person</span><strong>{formatINR(price)}</strong></div>
        <div><span>Estimated package total</span><div aria-live="polite"><strong key={estimate ?? 'empty'} className="booking-total-value">
          {estimate === null ? '—' : formatINR(estimate)}
        </strong></div></div>
      </div>}
      {selectedPackage && <details className="booking-package-inclusions"><summary>What’s included</summary>
        <ul>{selectedPackage.features.map(({ label }) => <li key={label}>{label}</li>)}</ul>
      </details>}
      <form className="booking-fields" onSubmit={handleSubmit}>
        <label>Full name<input value={`${currentUser.firstName} ${currentUser.lastName}`} readOnly /></label>
        <label>Mobile number<input type="tel" value={currentUser.phone} readOnly /></label>
        <label>Email address<input type="email" value={currentUser.email} readOnly /></label>
        <div className="booking-field-row">
          <label>Travel date<input name="travelDate" type="date" min={today} required /></label>
          <label>Travellers<input name="peopleCount" type="number" min={1} max={10} value={peopleCount}
            onChange={(event) => setPeopleCount(event.target.value)} required /></label>
        </div>
        <p>Booking contact details come from your account. <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy details</a></p>
        {paymentsDisabled ? <p>Online checkout is unavailable. <a href="/#contact">Contact MokshaYatra</a> for booking help.</p>
          : <button disabled={busy}>{busy ? 'Saving…' : 'Continue to payment'}</button>}
      </form>
      <ResumePayment />
    </BookingDialog>
  )
}

function BookingSummary({ booking }) {
  const paymentStatus = getPaymentStatus(booking).text
  return (
    <dl className="booking-summary">
      <dt>Booking reference</dt><dd>{booking.bookingId}</dd>
      <dt>Package</dt><dd>{booking.package.type} · {booking.peopleCount} traveller(s)</dd>
      <dt>Requested date</dt><dd>{formatDate(booking.travelDate)}</dd>
      <dt>Total</dt><dd>{formatINR(booking.package.price)}</dd>
      <dt>Verified payment</dt><dd>{formatINR(booking.payment.paidAmount)}</dd>
      <dt>Balance</dt><dd>{formatINR(booking.payment.remainingAmount)}</dd>
      <dt>Booking status</dt><dd>{getBookingStatus(booking).text}</dd>
      <dt>Payment status</dt><dd>{paymentStatus}</dd>
    </dl>
  )
}

function Payment() {
  const { checkout, busy, reportTransfer } = useBooking()
  return (
    <BookingDialog title={checkout?.data.checkout ? 'Pay for your tour' : checkout?.data.tourismStage ? 'Pay for your approved tour' : checkout?.data.payment.paidAmount > 0 ? 'Pay your balance' : 'Pay a booking advance'} stage={2}>
      {checkout ? <TransferForm key={checkout.data.bookingId} checkout={checkout} busy={busy} reportTransfer={reportTransfer} />
        : busy && <p role="status">Loading payment details…</p>}
    </BookingDialog>
  )
}

function TransferForm({ checkout, busy, reportTransfer }) {
  const { data, payment } = checkout
  const [method, setMethod] = useState(payment?.methods[0])
  const [now, setNow] = useState(Date.now)
  const holdDeadline = data.checkout && !data.payment.paidAmount && data.payment.status !== 'pending'
    ? data.checkout.expires * 1000 : null
  useEffect(() => {
    if (!holdDeadline) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [holdDeadline])
  const expired = data.checkout?.expired || (holdDeadline && now >= holdDeadline)
  const canSubmit = !expired && payment?.methods.length > 0 && data.payment.remainingAmount > 0 && data.payment.status !== 'pending'

  function handleSubmit(event) {
    event.preventDefault()
    const { reference, amount } = Object.fromEntries(new FormData(event.currentTarget))
    reportTransfer(reference, Math.round(Number(amount) * 100), method)
  }

  return (
    <>
      <BookingSummary booking={data} />
      {data.payment.mode === 'demo' && <p className="payment-demo">Demo payment. Use a sample transaction reference. Do not transfer money.</p>}
      {data.checkout && canSubmit && <p><strong>Amount to transfer · {formatINR(data.checkout.dueNow)}</strong></p>}
      {holdDeadline && canSubmit && <p>Submit the transaction reference by <strong>{new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit',
      }).format(holdDeadline)} IST</strong> to keep this reservation.</p>}
      {canSubmit ? (
        <>
          <p>{data.checkout ? 'Use the exact amount shown. We confirm your tour after we verify the required payment.'
            : data.tourismStage ? 'Pay the full balance shown above. Your tour is confirmed when the team verifies your transfer.'
            : 'Pay any amount from ₹1 up to the balance shown above. Your booking is confirmed after the team verifies your first payment.'}</p>
          <div className="payment-methods" aria-label="Payment method">
            {payment.methods.map((option) => <button type="button" className="booking-secondary" key={option} aria-pressed={method === option}
              onClick={() => setMethod(option)}>{option === 'upi' ? 'UPI / QR' : 'Bank transfer'}</button>)}
          </div>
          {method === 'upi' && <div className="payment-instructions">
            <img src={payment.qr} width={160} height={160} alt={payment.demo ? 'Demo QR code' : 'Scan to pay MokshaYatra via UPI'} />
            <div><strong>{payment.upi}</strong>{payment.paymentUrl && <p><a href={payment.paymentUrl}>Open UPI app</a></p>}</div>
          </div>}
          {method === 'bank' && <dl className="booking-summary">
            <dt>Beneficiary</dt><dd>{payment.bank.beneficiary}</dd>
            <dt>Bank</dt><dd>{payment.bank.name}</dd>
            <dt>Account number</dt><dd>{payment.bank.account}</dd>
            <dt>IFSC</dt><dd>{payment.bank.ifsc}</dd>
          </dl>}
          <form className="booking-fields" onSubmit={handleSubmit}>
            <label>{method === 'bank' ? 'Bank reference (UTR)' : 'UPI reference (UTR)'}<input name="reference" pattern="[A-Za-z0-9]{8,35}" minLength={8} maxLength={35} autoComplete="off" required /></label>
            <label>{payment.demo ? 'Sample amount (₹)' : 'Amount transferred (₹)'}<input name="amount" type="number" min="1" max={data.payment.remainingAmount} step="0.01"
              defaultValue={data.checkout?.dueNow ?? (data.tourismStage ? data.payment.remainingAmount : undefined)} readOnly={!!data.tourismStage} required /></label>
            <button disabled={busy}>{busy ? 'Submitting…' : 'Submit for verification'}</button>
          </form>
        </>
      ) : <p>{data.payment.status === 'pending'
        ? data.checkout ? 'Payment submitted — verification pending.' : 'Your transfer is awaiting review. Check back here before submitting another payment.'
        : expired ? 'Your reservation hold expired. Contact support if you already transferred money.'
        : data.payment.remainingAmount === 0 ? 'No balance is due.' : 'Keep your booking reference and contact the team for help with payment.'}</p>}
    </>
  )
}

function Received() {
  const { checkout, closeFlow } = useBooking()
  const { data, bookingAccess } = checkout
  return (
    <BookingDialog title={data.payment.status === 'pending' ? data.checkout ? 'Payment submitted — verification pending' : 'Payment submitted for verification' : 'Booking request received'} stage={2}>
      <BookingSummary booking={data} />
      {bookingAccess ? <>
        <p>Keep your private <a href={paymentPageUrl(data.bookingId, bookingAccess)}>payment link</a> to track the balance.</p>
        <button type="button" onClick={closeFlow}>Done</button>
      </> : <>
        <p>Track this booking and check your trip details from your dashboard.</p>
        <Link className="booking-dashboard-link" to={data.service === 'tourism' ? '/dashboard#my-tour-bookings' : '/dashboard'} onClick={closeFlow}>Go to My Bookings</Link>
      </>}
    </BookingDialog>
  )
}

export default function BookingFlow() {
  const { step, selectedPlan, initialTravellers } = useBooking()
  if (step === 'plan-select') return <SelectPlan />
  if (step === 'details') return <Details key={selectedPlan + ':' + initialTravellers} />
  if (step === 'payment') return <Payment />
  if (step === 'received') return <Received />
  return null
}
