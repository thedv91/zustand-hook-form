import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "compat/index": "src/compat/index.ts",
    "cascade/index": "src/cascade/index.ts",
    "zod/index": "src/zod/index.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  sourcemap: true,
  treeshake: true,
  external: ["react", "zustand", "immer"],
});
