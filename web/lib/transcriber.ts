"use client";

import type { DialogueSegment } from "./edl-schema";
import type { WorkerMessage } from "./transcribe.worker";

type Pending = { resolve: (s: DialogueSegment[]) => void; reject: (e: Error) => void };

let worker: Worker | null = null;
const pending = new Map<string, Pending>();
let onLoading: ((loaded: number, total: number) => void) | null = null;

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./transcribe.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
    const m = event.data;
    if (m.type === "loading") onLoading?.(m.loaded, m.total);
    else if (m.type === "result") {
      pending.get(m.id)?.resolve(m.segments);
      pending.delete(m.id);
    } else if (m.type === "error") {
      if (m.id) {
        pending.get(m.id)?.reject(new Error(m.error));
        pending.delete(m.id);
      }
    }
  };
  worker.onerror = () => {
    for (const p of pending.values()) p.reject(new Error("The transcriber stopped."));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/**
 * Transcribe 16 kHz mono samples in the browser. `loading` reports the one-time model download.
 * The samples are transferred to the worker, so the caller's copy is emptied.
 */
export function transcribe(
  id: string,
  samples: Float32Array,
  loading?: (loaded: number, total: number) => void,
): Promise<DialogueSegment[]> {
  onLoading = loading ?? null;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, samples }, [samples.buffer]);
  });
}
