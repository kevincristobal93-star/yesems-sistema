import { defineConfig } from 'vite';

// Compila las escenas 3D (panel admin y portada de cursos) (Three.js) en un solo módulo que se publica tal cual.
export default defineConfig({
  publicDir: false,
  build: {
    lib: { entry: 'src/scene-3d.js', formats: ['es'], fileName: () => 'scene-3d.js' },
    outDir: 'vendor',
    emptyOutDir: false,
    minify: true,
    sourcemap: false,
  },
});
