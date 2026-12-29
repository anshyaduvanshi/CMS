import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Never load .env.local (or inherit browser credentials) in the local suite.
export default defineConfig({
  plugins: [react()],
  envFile: false,
  define: {
    'import.meta.env.VITE_PUBLIC_WORKSPACE_SLUG': JSON.stringify(''),
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(''),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(''),
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{js,jsx}'],
    setupFiles: ['./src/test/setup.js'],
  },
});
