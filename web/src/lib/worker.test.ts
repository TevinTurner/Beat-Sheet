import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { requestThumbnail } = await import("./worker");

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
