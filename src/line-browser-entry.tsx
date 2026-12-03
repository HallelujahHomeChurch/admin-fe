import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { LineBrowserHandoff } from './components/LineBrowserHandoff'
import { LocaleProvider } from './preferences/locale-context'
import './styles/admin-tokens.css'
import './index.css'
import './styles/admin-patterns.css'
import '@hallelujahhomechurch/ui/styles.css'

createRoot(document.getElementById('root')!).render(<StrictMode><LocaleProvider><LineBrowserHandoff /></LocaleProvider></StrictMode>)
