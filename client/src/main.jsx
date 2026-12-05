import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'

// Global stylesheets - imported in the same cascade order as the original
// mokshayatra-website/index.html to preserve the exact visual design.
import './styles/_reset.css'
import './styles/style.css'
import './styles/navbar.css'
import './styles/hero.css'
import './styles/about.css'
import './styles/packages.css'
import './styles/pilgrim-sections.css'
import './styles/ritual.css'
import './styles/history.css'
import './styles/celebrity.css'
import './styles/gallery.css'
import './styles/testimonials.css'
import './styles/contact.css'
import './styles/footer.css'
import './styles/responsive.css'
import './styles/dark-mode.css'
import './styles/auth.css'
import './styles/payment.css'
import './styles/public-motion.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
