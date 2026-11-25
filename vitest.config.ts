import { defineConfig } from "vitest/config";
import os from "os";
import path from "path";

const templateRoot = path.resolve(import.meta.dirname);

export default defineConfig({
  root: templateRoot,
  resolve: {
    alias: {
      "@": path.resolve(templateRoot, "client", "src"),
      "@shared": path.resolve(templateRoot, "shared"),
      "@assets": path.resolve(templateRoot, "attached_assets"),
    },
  },
  test: {
    environment: "node",
    // Tests create and wipe local orders; keep them in a throwaway temp folder, never the project's .curio-local-data.
    env: { CURIO_LOCAL_DATA_DIR: path.join(os.tmpdir(), "curio-test-local-data") },
    // Local fallback tests intentionally share one JSON file; run test files in order to avoid cross-file cleanup races.
    fileParallelism: false,
    include: ["server/**/*.test.ts", "server/**/*.spec.ts", "client/**/*.test.ts", "client/**/*.spec.ts"],
  },
});
