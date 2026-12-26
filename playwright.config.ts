import { defineConfig } from '@playwright/test'
import type { Phone } from './screens/phone'

// Opens every screen as an iPhone shows it. Run with: npm run screens
const signIn = 'node_modules/.tmp/screens-sign-in'
const serve = (port: number, dir: string) => `npx vite build --outDir ${dir} --emptyOutDir && npx vite preview --outDir ${dir} --port ${port} --strictPort`

export default defineConfig<{ phone: Phone }>({
  testDir: 'screens',
  testMatch: '*.check.ts',
  outputDir: 'screens-report',
  fullyParallel: true,
  timeout: 60_000,
  reporter: 'list',
  use: {
    serviceWorkers: 'block',
    permissions: ['camera', 'microphone'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  projects: [
    { name: 'iPhone 15', use: { phone: { width: 393, height: 852, top: 59, bottom: 34 } } },
    { name: 'iPhone SE', use: { phone: { width: 375, height: 667, top: 20, bottom: 0 } } },
  ],
  webServer: [
    { command: serve(4301, 'node_modules/.tmp/screens-app'), port: 4301, timeout: 90_000 },
    // The sign-in screen only shows when a server is set, so it has its own build with a made-up one.
    { command: serve(4302, signIn), port: 4302, timeout: 90_000, env: { VITE_SUPABASE_URL: 'http://server.test', VITE_SUPABASE_ANON_KEY: 'none', VITE_SIGNIN: 'email,phone' } },
  ],
})
