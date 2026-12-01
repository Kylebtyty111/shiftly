import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const segments = (process.env.VITE_BASE_PATH || '/').split('/').filter(Boolean)
const base = segments.length ? `/${segments.join('/')}/` : '/'
export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'local-dev-csp',
      apply: 'serve',
      transformIndexHtml(html) {
        return html
          .replace("script-src 'self';", "script-src 'self' 'unsafe-inline';")
          .replace("connect-src 'self';", "connect-src 'self' ws://127.0.0.1:* ws://localhost:*;")
      },
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'branding/*.png'],
      manifest: {
        id: base,
        name: 'Shiftly — смены и заработок',
        short_name: 'Shiftly',
        lang: 'ru',
        description: 'Личный учёт смен и заработка. Все данные остаются на устройстве.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#F7F5F0',
        background_color: '#F7F5F0',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 4000000,
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: false,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/_/],
        runtimeCaching: [],
      },
    }),
  ],
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/')) {
            if (/\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id))
              return 'react'
            if (/\/(motion|framer-motion|motion-dom|motion-utils)\//.test(id)) return 'motion'
            if (id.includes('/zod/')) return 'validation'
            if (/\/(dexie|dexie-react-hooks)\//.test(id)) return 'database'
          }
        },
      },
    },
  },
})
