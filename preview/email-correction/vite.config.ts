import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const fixture = (name: string) => fileURLToPath(new URL(name, import.meta.url))
export default defineConfig(({ command }) => {
  if (command !== 'serve') throw new Error('Email correction fixtures are development-only')
  return {
    plugins: [{
      name: 'isolated-email-correction-fixtures', enforce: 'pre',
      resolveId(source) { if (source.endsWith('/auth/auth-context')) return fixture('auth.ts') },
      transform(code, id) {
        if (!id.endsWith('/src/components/AppLayout.tsx')) return
        return code.replace("import { AccountMenu,", "import { emailCorrectionMessages } from '../features/email-correction/messages'\nimport { AccountMenu,")
          .replace("{ label: 'accountAccess', collapsible: true, items: [", "{ label: 'accountAccess', collapsible: true, items: [\n    { to: '/data-requests', label: 'users', icon: FileText, globalOnly: true },")
          .replaceAll('const { messages } = useLocale()', 'const { locale, messages } = useLocale()')
          .replace('messages[item.label]', "item.to === '/data-requests' ? emailCorrectionMessages[locale].adminTitle : messages[item.label]")
      },
      configureServer(server) {
        server.middlewares.use(async (request, response, next) => {
          if (request.url?.startsWith('/api/')) { response.statusCode = 403; response.end('No API in fixture preview'); return }
          if (request.url?.split('?')[0] !== '/__email-correction-preview') { next(); return }
          response.setHeader('Content-Type', 'text/html')
          response.setHeader('Referrer-Policy', 'no-referrer')
          response.setHeader('Content-Security-Policy', "connect-src 'self' ws://127.0.0.1:*; form-action 'none'; frame-src 'none'")
          response.end(await server.transformIndexHtml(request.url!, '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"></head><body><div id="root"></div><script type="module" src="/preview/email-correction/main.tsx"></script></body></html>'))
        })
      },
    }, react(), tailwindcss()],
    server: { host: '127.0.0.1', port: 59586, strictPort: true },
  }
})
