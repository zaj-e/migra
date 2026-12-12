import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['engine/**/*.test.ts', 'app/**/*.test.ts', 'checks/**/*.test.mjs'], environment: 'node' },
});
