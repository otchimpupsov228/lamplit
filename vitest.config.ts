import { defineConfig } from 'vitest/config';

// Kept apart from vite.config.ts so tests don't start the Worker dev server.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], testTimeout: 20000, hookTimeout: 30000 } });
