import tailwindcss from '@tailwindcss/vite'
import { existsSync } from 'node:fs'
import { loadEnv } from 'vite'
import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const buildSourceMaps = process.env.SENTRY_BUILD_SOURCEMAPS === 'true'

// https://vite.dev/config/
function transferAlias(mode: string) {
  const hasTransferSdk = existsSync('node_modules/@hallelujahhomechurch/operations-client/dist/secure-transfer/index.js')
  const env = loadEnv(mode, process.cwd(), 'VITE_SECURE_TRANSFER_')
  if (!hasTransferSdk && env.VITE_SECURE_TRANSFER_ENABLED === 'true') {
    throw new Error('Secure transfer requires a published Operations SDK with secure-transfer support.')
  }
  return hasTransferSdk ? undefined : {
    '@hallelujahhomechurch/operations-client/secure-transfer': new URL('./src/features/secure-transfer/disabled.ts', import.meta.url).pathname,
  }
}

export default defineConfig(({ mode }) => ({
  resolve: { alias: transferAlias(mode) },
  plugins: [
    react(),
    tailwindcss(),
  ],
  build: { sourcemap: buildSourceMaps ? 'hidden' : false },
  server: {
    proxy: {
      '/assets/weekly/': process.env.HHC_BULLETIN_ASSET_ORIGIN ?? 'http://127.0.0.1:3000',
      '/api/account': 'http://127.0.0.1:8080',
			'/api/admin': {
				target: 'http://127.0.0.1:8082',
				headers: {
					'X-HHC-User-ID': 'local-admin',
					'X-HHC-Auth-Provider': 'account-api',
					'X-HHC-Scopes': 'cms:pages:* cms:news:* cms:bulletins:* bulletin:trace assets:* campaigns:* operations:* memberships:* audit:read',
				},
			},
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'node', environment: 'node', include: ['**/*.node.test.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'browser',
          environment: 'jsdom',
          setupFiles: './src/test/setup.ts',
          exclude: [...configDefaults.exclude, '**/*.node.test.ts'],
        },
      },
    ],
  },
}))
