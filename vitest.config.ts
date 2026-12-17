import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Recipes import the package by name, as the docs show them; tests run them against src.
    alias: [
      {
        find: /^zustand-hook-form(\/.*)?$/,
        replacement: `${decodeURIComponent(new URL('./src', import.meta.url).pathname)}$1`,
      },
    ],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
