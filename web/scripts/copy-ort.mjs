// Copies the ONNX runtime's WebAssembly files into public/ort so the in-browser transcriber loads
// them from this app (no third-party scripts). Runs before dev and build; the copies aren't committed.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The copy transformers.js depends on, nested if npm nested it, else the hoisted one.
const root = fileURLToPath(new URL("../node_modules/", import.meta.url));
const dist = [`${root}@huggingface/transformers/node_modules/onnxruntime-web/dist/`, `${root}onnxruntime-web/dist/`].find(
  (d) => existsSync(d),
);
if (!dist) throw new Error("onnxruntime-web is not installed");
const out = new URL("../public/ort/", import.meta.url);
mkdirSync(out, { recursive: true });
for (const f of ["ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"]) {
  copyFileSync(dist + f, new URL(f, out));
}
console.log("copied ONNX runtime files to public/ort");
