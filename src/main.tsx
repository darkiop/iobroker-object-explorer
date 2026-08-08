// Must stay first: react-dom reads the gate this flips while its own module is
// being evaluated. See the file for what it costs and how to turn it back on.
import './reactDevTiming'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './pwa'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
