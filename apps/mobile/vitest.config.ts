import { defineConfig } from "vitest/config";

// Unit tests for pure helpers only (no React Native in these files).
export default defineConfig({ test: { include: ["src/**/*.test.ts"] } });
