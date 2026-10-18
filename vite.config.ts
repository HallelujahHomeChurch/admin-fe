/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'

const uploadSourceMaps = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT,
)

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    uploadSourceMaps && sentryVitePlugin({
      authToken: process.env.SENTRY_AUTH_TOKEN,
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      release: { name: process.env.VITE_SENTRY_RELEASE },
      sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
      errorHandler: (error) => { throw error },
    }),
  ],
  build: { sourcemap: uploadSourceMaps ? 'hidden' : false },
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
})
