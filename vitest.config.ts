import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.{test,spec}.ts"],
    setupFiles: ["./tests/setup/vitest.setup.ts"],
    globals: true,
  },
});
