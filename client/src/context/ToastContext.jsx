import React, { createContext, useCallback, useContext, useRef, useState } from 'react'

// Replicates the original main.js showToast()/#toast element behavior.
const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toast, setToast] = useState({ message: '', type: 'success', visible: false })
  const timerRef = useRef(null)

  const showToast = useCallback((message, type = 'success') => {
    clearTimeout(timerRef.current)
    setToast({ message, type, visible: true })
    timerRef.current = setTimeout(() => {
      setToast((t) => ({ ...t, visible: false }))
    }, 3000)
  }, [])

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className={`toast ${toast.type} ${toast.visible ? 'show' : ''}`} id="toast"
        role={toast.type === 'error' ? 'alert' : 'status'} aria-atomic="true">
        {toast.visible ? toast.message : ''}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
