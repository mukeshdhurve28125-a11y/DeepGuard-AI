
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),

      // Copies src/assets into dist/ for production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }

          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');

          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {
              recursive: true,
              force: true,
            });
          }
        },
      },
    ],

    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },

    // Pre-bundle react-is to fix Recharts named export resolution.
    optimizeDeps: {
      noDiscovery: true,
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react-is',
    'eventemitter3',
    'decimal.js-light',
    'recharts',
        'react-redux',
        'use-sync-external-store/with-selector.js',
      'use-sync-external-store/shim/with-selector',
      ],
    },
    server: {
      proxy:
        process.env.VITE_STANDALONE === 'true'
          ? {
              '/api': {
                target: 'http://127.0.0.1:3000',
                changeOrigin: true,
              },
            }
          : undefined,

      // HMR configuration
      hmr: process.env.DISABLE_HMR !== 'true',

      // Ignore large dataset, training, venv, and backup directories
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: [
                '**/dataset/**',
                '**/training/**',
                '**/.venv/**',
                '**/backups/**',
                '**/backup_before_frontend_cleanup/**',
                '**/dist/**',
              ],
            },
    },
  };
});





