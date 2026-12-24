/// <reference types="vitest/config" />
import { availableParallelism } from 'node:os'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'

const buildSourceMaps = process.env.SENTRY_BUILD_SOURCEMAPS === 'true'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'hhc-release-marker',
      transformIndexHtml() {
        const release = process.env.VITE_APP_RELEASE_ID
        return release && /^[a-zA-Z0-9_-]{8,100}$/.test(release)
          ? [{tag: 'meta', attrs: {name: 'hhc-app-release', content: release}, injectTo: 'head'}]
          : []
      },
    },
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
    // Bound concurrent jsdom and V8 work without adding workers on small runners.
    maxWorkers: Math.min(2, Math.max(1, availableParallelism() - 1)),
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
