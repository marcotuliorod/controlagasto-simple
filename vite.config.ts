import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
  },
  optimizeDeps: {
    include: ['next-themes'],
  },
  ssr: {
    noExternal: ['next-themes'],
  },
  test: {
    globals: true,
    environment: 'jsdom',
    // services/** roda em Node com config própria e supabase/functions/** roda
    // em Deno (`deno test`). Nenhum dos dois funciona com o setup jsdom daqui.
    exclude: [
      '**/node_modules/**',
      'e2e/**',
      '.claude/**',
      '.agents/**',
      '.planning/**',
      'services/**',
      'supabase/**',
    ],
    setupFiles: ['./src/test/setup.ts'],
  },
  plugins: [
    react(),
    // Bundle analyzer - run with ANALYZE=true npm run build
    process.env.ANALYZE === 'true' && visualizer({
      open: true,
      filename: 'dist/stats.html',
      gzipSize: true,
      brotliSize: true,
    }),
    VitePWA({
      // O shell antigo seguia servindo funcionalidade removida ate o usuario
      // aceitar o prompt de atualizacao. Com 'autoUpdate' o service worker
      // novo assume sozinho -- public/sw.js ja chama skipWaiting() e
      // clientsClaim(), que e o que a estrategia injectManifest exige.
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'public',
      filename: 'sw.js',
      injectManifest: {
        swSrc: 'public/sw.js',
        swDest: 'dist/sw.js',
        globDirectory: 'dist',
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        // O xlsx (~430 kB) só é usado ao exportar planilha, que exige rede de
        // qualquer jeito. Fora do precache, o service worker deixa de baixá-lo
        // em segundo plano para todo mundo na instalação.
        globIgnores: ['**/xlsx-*.js'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5MB
      },
      includeAssets: ['icon-192.png', 'icon-512.png', 'splash-640x1136.png'],
      manifest: {
        id: '/',
        name: 'Entenda seus Gastos',
        short_name: 'Meus Gastos',
        description: 'Controle suas finanças pessoais de forma inteligente com notificações',
        lang: 'pt-BR',
        dir: 'ltr',
        theme_color: '#F2F2F7',
        background_color: '#F2F2F7',
        display: 'standalone',
        orientation: 'portrait-primary',
        scope: '/',
        start_url: '/?source=pwa',
        prefer_related_applications: false,
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ],
        categories: ['finance', 'productivity'],
        screenshots: [],
      },
      devOptions: {
        enabled: true,
        type: 'module',
        navigateFallback: 'index.html',
      }
    })
  ].filter(Boolean),
  build: {
    // Lido por scripts/check-bundle.mjs (orçamento de bundle no CI).
    manifest: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
