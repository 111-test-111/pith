import React from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import App from './App'
import { initAccent } from './lib/accent'
import { initCornerStyle } from './lib/corner-style'
import { initFonts } from './lib/fonts'
import { initFontSizes } from './lib/typography'
import { initReduceMotion } from './lib/reduce-motion'
import { initCompactTools } from './lib/compact-tools'
import { initUsageStats } from './lib/usage-stats-store'
import { isLocale } from './i18n'
import './styles.css'

document.documentElement.dataset.platform = window.pi.platform
initUsageStats()

// Seed the same class next-themes manages before even the startup page paints.
let mode: string | null = null
try { mode = window.localStorage.getItem('theme') } catch { /* use the system preference */ }
const dark = mode === 'dark' || (mode !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
document.documentElement.classList.add(dark ? 'dark' : 'light')
document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
initAccent()
initCornerStyle()

// Same for the interface/monospace typefaces (Settings → Appearance).
initFonts()
initFontSizes()

// Same for reduced motion: motion reads the flag when an animation is created, so
// setting it before the first render is what keeps the boot free of entrance
// animations.
initReduceMotion()

// Same for compact tool-call display: the transcript's row spacing is styled off
// this attribute, so setting it before the first render avoids a re-spacing
// flash on an opened session.
initCompactTools()

// Same for the interface language on <html lang>.
try {
  const locale = window.localStorage.getItem('pi-app:locale')
  if (isLocale(locale)) document.documentElement.lang = locale
} catch { /* keep the document language */ }

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <App />
    </ThemeProvider>
  </React.StrictMode>
)
