/// <reference lib="webworker" />
/**
 * Whisper, running in a Web Worker in the owner's own browser. The model (about 75 MB) downloads
 * from Hugging Face once and is kept in the browser's cache; audio never leaves the machine.
 */
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

const MODEL = "onnx-community/whisper-base";

// The ONNX runtime's WebAssembly files are served by this app (copied by scripts/copy-ort.mjs),
// so no script comes from a CDN. Models come from the Hugging Face hub only.
env.allowLocalModels = false;
env.useWasmCache = false;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = {
    mjs: "/ort/ort-wasm-simd-threaded.asyncify.mjs",
    wasm: "/ort/ort-wasm-simd-threaded.asyncify.wasm",
  };
  env.backends.onnx.wasm.numThreads = 1;
}

export type WorkerRequest = { id: string; samples: Float32Array };
export type WorkerMessage =
  | { type: "loading"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "result"; id: string; segments: { start: number; end: number; text: string }[] }
  | { type: "error"; id: string | null; error: string };

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

function load(): Promise<AutomaticSpeechRecognitionPipeline> {
  asr ??= pipeline("automatic-speech-recognition", MODEL, {
    device: "wasm",
    dtype: "q8",
    progress_callback: (p) => {
      if (p.status === "progress_total") post({ type: "loading", loaded: p.loaded, total: p.total });
    },
  }).then((p) => {
    post({ type: "ready" });
    return p as AutomaticSpeechRecognitionPipeline;
  });
  asr.catch(() => {
    asr = null;
  });
  return asr;
}

function post(message: WorkerMessage) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message);
}

/** Sound labels Whisper writes for music and noise instead of speech. */
const SOUND_TAGS =
  /^(music|applause|laughter|laughs|silence|background music|instrumental|upbeat music|dramatic music|sighs?|no speech)\.?$/i;

/** Drop silence markers, sound labels and empty lines. */
function keep(text: string): boolean {
  const t = text.trim().replace(/^[♪\s]+|[♪\s]+$/g, "");
  return t.length > 0 && !/^[\W_]*$/.test(t) && !/^[[(*].*[\])*]$/.test(t) && !SOUND_TAGS.test(t);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, samples } = event.data;
  try {
    const transcriber = await load();
    const output = await transcriber(samples, {
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
      language: "english",
      task: "transcribe",
    });
    const result = (Array.isArray(output) ? output[0] : output) as
      | { chunks?: { timestamp: [number, number | null]; text: string }[] }
      | undefined;
    const chunks = result?.chunks ?? [];
    const duration = samples.length / 16_000;
    const segments = chunks
      .map((c) => {
        const [start = 0, end] = c.timestamp;
        return {
          start: Math.max(0, Math.round(start * 100) / 100),
          end: Math.round(Math.min(duration, end ?? duration) * 100) / 100,
          text: c.text.trim().slice(0, 400),
        };
      })
      .filter((s) => keep(s.text) && s.end > s.start);
    post({ type: "result", id, segments });
  } catch (err) {
    post({ type: "error", id, error: err instanceof Error ? err.message : "Transcription failed." });
  }
};
