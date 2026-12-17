import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  let buildAssetsForServiceWorker: string[] = [];
  return {
    // Relative asset URLs keep the PWA functional both at the domain root and
    // under project paths such as https://owner.github.io/Hesab/.
    base: './',
    plugins: [
      react(),
      tailwindcss(),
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'inject-build-assets-into-service-worker',
        apply: 'build',
        generateBundle(_options, bundle): void {
          buildAssetsForServiceWorker = Object.values(bundle)
            .filter((item) => item.type === 'chunk' ||
              (item.type === 'asset' && item.fileName.endsWith('.css')))
            .map((item) => item.fileName);
        },
        closeBundle(): void {
          const serviceWorkerPath = path.resolve(__dirname, 'dist/sw.js');
          if (!fs.existsSync(serviceWorkerPath)) {
            throw new Error('Expected public/sw.js in the production output.');
          }
          const serviceWorker = fs.readFileSync(serviceWorkerPath, 'utf8');
          const buildAssets = JSON.stringify(buildAssetsForServiceWorker);
          if (!serviceWorker.includes('const BUILD_ASSETS = [];')) {
            throw new Error('Service worker build-assets injection marker is missing.');
          }
          fs.writeFileSync(
            serviceWorkerPath,
            serviceWorker.replace('const BUILD_ASSETS = [];', 'const BUILD_ASSETS = ' + buildAssets + ';'),
            'utf8',
          );
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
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
