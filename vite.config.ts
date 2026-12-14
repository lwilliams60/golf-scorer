import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      // Pages that aren't the app (like the privacy policy) must open as themselves, not as the app.
      workbox: { navigateFallbackDenylist: [/^\/privacy\.html$/] },
      manifest: {
        name: 'Golf Scorer',
        short_name: 'Golf',
        description: 'Scores, stats and side games for your golf group',
        theme_color: '#132A1F',
        background_color: '#132A1F',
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
