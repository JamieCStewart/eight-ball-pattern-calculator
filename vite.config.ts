import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // ARC-2: relative asset paths, so the build works at a domain root or in a sub-folder.
  base: './',
  plugins: [react()],
  test: { include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'] },
});
