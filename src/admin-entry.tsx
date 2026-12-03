import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/admin-tokens.css'
import './index.css'
import './styles/admin-patterns.css'
import '@hallelujahhomechurch/ui/styles.css'
import App from './App'
import { initObservability, reportReactError } from './observability'

initObservability()

createRoot(document.getElementById('root')!, { onCaughtError: reportReactError }).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
