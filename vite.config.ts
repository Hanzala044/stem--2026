import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({mode}) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'local-supabase-config',
        transformIndexHtml(html, {path}) {
          if (mode !== 'offline' || path !== '/index.html') return;
          return [{tag: 'script', attrs: {src: '/local-config.js'}, injectTo: 'head-prepend'}];
        },
      },
      {
        name: 'static-route-entries',
        apply: 'build',
        writeBundle({dir}) {
          if (!dir) return;
          // Direct visits also work on static hosts that only serve existing files.
          for (const route of ['play', 'register', 'projector', 'admin', 'testing', 'robo-ignite', 'gravity-rush', 'mars-rover-crew', 'lapdoku', 'triple-threat', 'slop-shift', 'apex-formula', 'bomb-pass']) {
            const routeDir = path.join(dir, route);
            fs.mkdirSync(routeDir, {recursive: true});
            fs.copyFileSync(path.join(dir, 'index.html'), path.join(routeDir, 'index.html'));
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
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
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': import.meta.dirname,
      },
    },
    build: {
      rollupOptions: {
        input: ['index.html', 'games/apex-formula.html', 'games/lapdoku.html', 'games/slop-shift.html'],
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
