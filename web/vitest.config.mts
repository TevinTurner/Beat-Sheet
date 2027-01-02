import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The same "@/" the app uses, so server code and routes can be tested too.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
