/**
 * Vitest configuration for @webull/openapi-sdk
 *
 * Uses vitest with native TypeScript support (via esbuild transform)
 * and v8 coverage provider for fast, accurate code coverage reporting.
 *
 * Key choices:
 * - v8 coverage: Faster than istanbul, native Node.js coverage
 * - include src/: Only measure coverage for source files, not tests
 * - globals: false: Explicit imports keep test files self-documenting
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // ─── Test Discovery ───────────────────────────────────────────────
    // Look for test files matching these patterns in the src/ directory.
    include: ['src/**/*.{test,spec}.ts'],

    // ─── Environment ──────────────────────────────────────────────────
    // Use Node.js environment since this is a server-side SDK.
    environment: 'node',

    // ─── Coverage ─────────────────────────────────────────────────────
    coverage: {
      // v8 provider uses Node.js built-in coverage, faster than istanbul
      provider: 'v8',

      // Only measure coverage for source files
      include: ['src/**/*.ts'],

      // Exclude test files and type-only files from coverage
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.spec.ts',
        'src/**/types.ts',
        'src/**/index.ts',
      ],

      // Generate multiple report formats:
      // - text: Console output for CI
      // - lcov: For coverage visualization tools
      // - json-summary: For programmatic access
      reporter: ['text', 'lcov', 'json-summary'],

      // Coverage thresholds — enforce minimum coverage levels
      thresholds: {
        branches: 80,
        functions: 80,
        lines: 80,
        statements: 80,
      },
    },

    // ─── Timeouts ─────────────────────────────────────────────────────
    // Property-based tests may need more time due to many iterations.
    testTimeout: 30000,
  },
});
