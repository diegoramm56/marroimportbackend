import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '**/dist/**'],
    env: {
      NODE_ENV: 'test',
      AUTH_TOKEN_SECRET:
        'test-only-session-secret-not-valid-for-production-000000000000000000000000',
    },
  },
})
