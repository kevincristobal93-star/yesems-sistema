import { defineConfig } from 'vite';

// Compila la escena 3D del panel admin (Three.js) en un solo módulo que se publica tal cual.
export default defineConfig({
  publicDir: false,
  build: {
    lib: { entry: 'src/admin-3d.js', formats: ['es'], fileName: () => 'admin-3d.js' },
    outDir: 'vendor',
    emptyOutDir: false,
    minify: true,
    sourcemap: false,
  },
});
