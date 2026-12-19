import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The design's fonts, bundled with the app (not loaded from Google), so they work offline and
// opening the app contacts no one. Only the weights the styles use, in the Latin character set.
import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-500.css'
import '@fontsource/dm-sans/latin-600.css'
import '@fontsource/dm-sans/latin-700.css'
import '@fontsource/manrope/latin-500.css'
import '@fontsource/manrope/latin-600.css'
import '@fontsource/manrope/latin-700.css'
import '@fontsource/manrope/latin-800.css'
import './index.css'
import App from './App.tsx'
import { listenForInstall } from './install.ts'

listenForInstall()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
