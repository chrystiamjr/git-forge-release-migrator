import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    reporters: process.env.GFRM_TEST_REPORT === 'json' ? [['json', { stdout: true }]] : undefined,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    globals: true,
    include: ['./test/**/*.test.ts?(x)'],
  },
  resolve: {
    alias: {
      '@site': import.meta.dirname,
      '@theme': path.resolve(import.meta.dirname, 'src/theme'),
      '@docusaurus': path.resolve(import.meta.dirname, 'test/mocks/docusaurus'),
    },
  },
});
