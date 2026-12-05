/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa';

// BASE_PATH lets the same build run at "/" (local preview, Cloudflare) or "/<repo>/" (GitHub Pages).
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0') },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'widget-sw.js', 'widgets/*'],
      manifest: {
        name: 'LifeTrack',
        short_name: 'LifeTrack',
        description: 'Private, offline-first habits, finance, wedding planning and groceries.',
        id: base,
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b0b0f',
        theme_color: '#0b0b0f',
        categories: ['productivity', 'lifestyle', 'finance'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // App shortcuts: long-press the icon on Android (Chrome/Samsung), right-click on desktop.
        shortcuts: [
          { name: "Today's habits & budget", short_name: 'Today', url: `${base}#/today`, icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Life timeline', short_name: 'Timeline', url: `${base}#/timeline`, icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Shagun network', short_name: 'Shagun', url: `${base}#/shagun`, icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
        // PWA widgets (Windows 11 Widgets Board via Microsoft Edge). Other platforms ignore this member.
        widgets: [
          {
            name: "Today's habits",
            short_name: 'Habits',
            description: "Today's habits and how many are done.",
            tag: 'habits-today',
            template: 'habits-today',
            ms_ac_template: 'widgets/habits-template.json',
            data: 'widget-data.json',
            type: 'application/json',
            auth: false,
            update: 900,
            icons: [{ src: 'icon-192.png', sizes: '192x192' }],
            screenshots: [{ src: 'widgets/habits-screenshot.png', sizes: '600x400', label: "Today's habits widget" }],
          },
          {
            name: 'Budget status',
            short_name: 'Budget',
            description: "This month's spending against your budgets.",
            tag: 'budget-status',
            template: 'budget-status',
            ms_ac_template: 'widgets/budget-template.json',
            data: 'widget-data.json',
            type: 'application/json',
            auth: false,
            update: 900,
            icons: [{ src: 'icon-192.png', sizes: '192x192' }],
            screenshots: [{ src: 'widgets/budget-screenshot.png', sizes: '600x400', label: 'Budget status widget' }],
          },
        ],
      } as Partial<ManifestOptions>,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // No runtime caching of third-party origins: the app makes no third-party requests.
        runtimeCaching: [],
        // Widget rendering for the Windows 11 Widgets Board; reads only local Cache Storage.
        importScripts: ['widget-sw.js'],
      },
    }),
  ],
  build: { target: 'es2022', sourcemap: false },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'],
    setupFiles: ['tests/setup.ts'],
  },
});
