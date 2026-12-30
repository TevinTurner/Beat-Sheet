import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { requestFaces, requestThumbnail, requestWatermark, workerReady } = await import("./worker");

const ID = "22222222-2222-4222-8222-222222222222";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("requestThumbnail", () => {
  it("does nothing until the worker is set up", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    vi.stubEnv("WORKER_URL", "");
    vi.stubEnv("WORKER_SHARED_SECRET", "");
    await requestThumbnail(ID);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sends the file id with the shared secret in a header", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    vi.stubEnv("WORKER_URL", "https://worker.example/");
    vi.stubEnv("WORKER_SHARED_SECRET", "s".repeat(40));
    await requestThumbnail(ID);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://worker.example/thumbnail");
    expect(init.headers["x-worker-secret"]).toBe("s".repeat(40));
    expect(JSON.parse(init.body)).toEqual({ fileId: ID });
  });

  it("never throws when the worker is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    vi.stubEnv("WORKER_URL", "https://worker.example");
    vi.stubEnv("WORKER_SHARED_SECRET", "s".repeat(40));
    await expect(requestThumbnail(ID)).resolves.toBeUndefined();
  });
});

describe("requestWatermark", () => {
  it("sends the job id and reports whether the worker took it", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    vi.stubEnv("WORKER_URL", "https://worker.example");
    vi.stubEnv("WORKER_SHARED_SECRET", "s".repeat(40));
    expect(workerReady()).toBe(true);
    await expect(requestWatermark(ID)).resolves.toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe("https://worker.example/watermark");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ jobId: ID });
  });

  it("says no when the worker isn't set up or refuses", async () => {
    vi.stubEnv("WORKER_URL", "");
    expect(workerReady()).toBe(false);
    await expect(requestWatermark(ID)).resolves.toBe(false);
    vi.stubEnv("WORKER_URL", "https://worker.example");
    vi.stubEnv("WORKER_SHARED_SECRET", "s".repeat(40));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 401 })));
    await expect(requestWatermark(ID)).resolves.toBe(false);
  });
});

describe("requestFaces", () => {
  it("sends the job id to /faces", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    vi.stubEnv("WORKER_URL", "https://worker.example");
    vi.stubEnv("WORKER_SHARED_SECRET", "s".repeat(40));
    await expect(requestFaces(ID)).resolves.toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe("https://worker.example/faces");
  });
});
