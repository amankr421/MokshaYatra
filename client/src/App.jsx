import React, { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { AdminAuthProvider } from './context/AdminAuthContext'
import { ToastProvider } from './context/ToastContext'
import { BookingProvider, useBooking } from './context/BookingContext'
import { SiteContentProvider } from './context/SiteContentContext'
import Navbar from './components/common/Navbar'
import Footer from './components/common/Footer'
import BackToTop from './components/common/BackToTop'
import Loader from './components/common/Loader'
import ProtectedRoute from './components/common/ProtectedRoute'
import ProtectedAdminRoute from './components/common/ProtectedAdminRoute'
import BookingFlow from './components/booking/BookingFlow'
import ChatWidget from './components/chatbot/ChatWidget'
import Home from './pages/Home'
import Login from './pages/Login'
import Register from './pages/Register'
import { ForgotPassword, ResetPassword } from './pages/PasswordRecovery'
import Dashboard from './pages/Dashboard'
import AdminLogin from './pages/admin/AdminLogin'
import AdminDashboard from './pages/admin/AdminDashboard'
import Policies from './pages/Policies'
import PaymentPage from './pages/PaymentPage'
import BookingEntry from './pages/BookingEntry'
import TravellerBooking from './pages/TravellerBooking'
import { NotificationProvider } from './notifications/NotificationContext'
import { AllNotifications } from './notifications/CustomerNotifications'

const Destinations = lazy(() => import('./tourism/Destinations'))
const TravelPackages = lazy(() => import('./tourism/TravelPackages'))
const Licenses = lazy(() => import('./tourism/Licenses'))

function SiteLayout({ children, showFooter = true }) {
  const { config, startBooking } = useBooking()
  return (
    <>
      <Navbar />
      {children}
      {showFooter && <Footer />}
      <BackToTop />
      <BookingFlow />
      <ChatWidget liveEnabled={config?.aiEnabled === true} localPackageGuide={config?.aiProvider === 'cloudflare'}
        prices={config?.packages} onBookPackage={startBooking} />
    </>
  )
}

function AppRoutes() {
  const { pathname, hash, key } = useLocation()
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!hash) window.scrollTo(0, 0)
      else document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname, hash, key])

  return (
    <>
    {pathname === '/' && <Loader />}
    <Routes>
      <Route path="/" element={<SiteLayout><Home /></SiteLayout>} />
      <Route path="/licenses" element={<SiteLayout><Suspense fallback={<main className="site-info-page" role="status">Loading licenses…</main>}><Licenses /></Suspense></SiteLayout>} />
      <Route path="/destinations/photo-credits" element={<Navigate to={`/licenses${hash}`} replace />} />
      <Route path="/destinations/:slug?" element={<SiteLayout><Suspense fallback={<main className="site-info-page" role="status">Loading destinations…</main>}><Destinations /></Suspense></SiteLayout>} />
      <Route path="/travel-packages/:slug?" element={<SiteLayout><Suspense fallback={<main className="site-info-page" role="status">Loading travel packages…</main>}><TravelPackages /></Suspense></SiteLayout>} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/book" element={<ProtectedRoute><SiteLayout><BookingEntry /></SiteLayout></ProtectedRoute>} />
      <Route path="/dashboard" element={<ProtectedRoute><SiteLayout showFooter={false}><Dashboard /></SiteLayout></ProtectedRoute>} />
      <Route path="/dashboard/notifications" element={<ProtectedRoute><SiteLayout showFooter={false}><AllNotifications /></SiteLayout></ProtectedRoute>} />
      <Route path="/dashboard/bookings/:bookingId" element={<ProtectedRoute><SiteLayout showFooter={false}><TravellerBooking /></SiteLayout></ProtectedRoute>} />
      <Route path="/payment" element={<SiteLayout><PaymentPage /></SiteLayout>} />
      <Route path="/privacy" element={<SiteLayout><Policies kind="privacy" /></SiteLayout>} />
      <Route path="/terms" element={<SiteLayout><Policies kind="terms" /></SiteLayout>} />
      <Route path="/booking-policy" element={<SiteLayout><Policies kind="booking" /></SiteLayout>} />
      <Route element={<AdminAuthProvider><Outlet /></AdminAuthProvider>}>
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin/dashboard" element={<ProtectedAdminRoute><AdminDashboard /></ProtectedAdminRoute>} />
      </Route>
      <Route path="*" element={<main className="site-info-page"><h1>Page not found</h1><Link to="/">Back to MokshaYatra</Link></main>} />
    </Routes>
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <BookingProvider>
            <SiteContentProvider><NotificationProvider><AppRoutes /></NotificationProvider></SiteContentProvider>
          </BookingProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
