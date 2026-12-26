import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // src/update.ts registers it, so an open app can move to a new version.
      injectRegister: false,
      includeAssets: ['icon.svg'],
      // Pages that aren't the app (like the privacy policy) must open as themselves, not as the app.
      // The swing reader is 11 MB, so it's fetched when a swing is added rather than saved on every phone.
      // skipWaiting and clientsClaim let a new version take over straight away.
      workbox: { skipWaiting: true, clientsClaim: true, globPatterns: ['**/*.{js,css,html,jpg}'], navigateFallbackDenylist: [/^\/privacy\.html$/], globIgnores: ['**/node_modules/**/*', '**/vision_wasm*'] },
      manifest: {
        name: 'Golf Scorer',
        short_name: 'Golf',
        description: 'Scores, stats and side games for your golf group',
        theme_color: '#DCE5DC',
        background_color: '#DCE5DC',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
