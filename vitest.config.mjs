import { defineConfig } from 'vitest/config';

// Two suites, one runner:
//   test/   — the app's own tests (written by whoever builds a story)
//   evals/  — the acceptance evals from the Ground Truth (06-eval-suite); black-box over HTTP
export default defineConfig({
  test: {
    include: ['test/**/*.test.js', 'evals/**/*.eval.test.js'],
    environment: 'node',
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
});
