import { defineConfig } from 'vite';

// three + astronomy-engine make one ~650 kB bundle (~170 kB gzipped); that's expected.
export default defineConfig({
  build: {
    chunkSizeWarningLimit: 900,
    // Two pages: the 3D tracker, and the phone camera view (which leaves out three.js).
    rollupOptions: { input: ['index.html', 'point.html'] },
  },
});
