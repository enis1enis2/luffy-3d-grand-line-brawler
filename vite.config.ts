import { defineConfig } from 'vite';

export default defineConfig({
  root: 'luffy-app',
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Keep Three.js in its own vendor chunk so game code can be cached separately.
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          return undefined;
        },
      },
    },
  },
});
