import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: true,
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: false,
        drop_debugger: true
      }
    },
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['pixi.js', 'tone']
        }
      }
    }
  },
  server: {
    port: 3000,
    open: true
  },
  define: {
    'import.meta.env.GAME_VERSION': JSON.stringify(process.env.npm_package_version || '1.0.0'),
    'import.meta.env.BUILD_TIME': JSON.stringify(new Date().toISOString())
  }
});