import { defineConfig } from 'vite';

export default defineConfig({
  base: '/luffy-3d-grand-line-brawler/',
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    rollupOptions: {
      output: {
        // DECISION: keep Three.js in its own vendor chunk so game code can be cached separately.
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          return undefined;
        },
      },
    },
  },
});
