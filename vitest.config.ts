import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    exclude: ['**/node_modules/**', '**/e2e/**'],
    // El cliente de Prisma carga `.env` al importarse (sin pisar lo ya definido). Fijamos valores
    // de prueba para que los tests nunca usen el JWT_SECRET real ni la base de producción.
    env: {
      JWT_SECRET: '',
      DATABASE_URL: 'mysql://test:test@127.0.0.1:1/vitest_sin_base',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
  },
});
