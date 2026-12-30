import { describe, expect, it } from "vitest";
import { STORAGE_LIMIT_BYTES, attention, storedBytes } from "./attention";

const now = Date.parse("2026-12-30T12:00:00Z");
const file = (over: Partial<Parameters<typeof attention>[0]["files"][number]>) => ({
  id: "f",
  kind: "still",
  series_id: "s1",
  season_id: "se1",
  episode_id: null,
  original_name: "a.jpg",
  size_bytes: 1000,
  status: "ready",
  reject_reason: null,
  created_at: "2026-12-30T11:00:00Z",
  ...over,
});
const base = { series: [{ id: "s1", title: "Test Upload" }], seasons: [{ id: "se1", series_id: "s1", number: 1 }] };

describe("attention", () => {
  it("is empty when everything is fine", () => {
    expect(attention({ ...base, files: [file({})] }, now)).toEqual([]);
  });
  it("flags uploads stuck for an hour, not ones still running", () => {
    const items = attention(
      {
        ...base,
        files: [
          file({ id: "old", status: "uploading", created_at: "2026-12-30T10:59:00Z" }),
          file({ id: "new", status: "uploading", created_at: "2026-12-30T11:30:00Z" }),
        ],
      },
      now,
    );
    expect(items).toEqual([{ type: "stuck", fileId: "old", name: "a.jpg" }]);
  });
  it("flags refused files with their reason", () => {
    const items = attention({ ...base, files: [file({ status: "rejected", reject_reason: "Not a video." })] }, now);
    expect(items).toEqual([{ type: "rejected", fileId: "f", name: "a.jpg", reason: "Not a video." }]);
  });
  it("warns at 80% storage and turns red at 95%", () => {
    const at = (fraction: number) =>
      attention({ ...base, files: [file({ size_bytes: Math.ceil(STORAGE_LIMIT_BYTES * fraction) })] }, now);
    expect(at(0.79)).toEqual([]);
    expect(at(0.8)[0]).toMatchObject({ type: "storage", level: "low" });
    expect(at(0.95)[0]).toMatchObject({ type: "storage", level: "full" });
  });
  it("flags a season with episodes but no script, unless a series-wide script exists", () => {
    const episode = file({ id: "e", kind: "episode", episode_id: "ep1" });
    expect(attention({ ...base, files: [episode] }, now)).toEqual([
      { type: "noScript", seriesId: "s1", seasonId: "se1", label: "Test Upload, Season 1" },
    ]);
    expect(attention({ ...base, files: [episode, file({ kind: "script", season_id: "se1" })] }, now)).toEqual([]);
    expect(attention({ ...base, files: [episode, file({ kind: "script", season_id: null })] }, now)).toEqual([]);
    // A refused script doesn't count.
    expect(attention({ ...base, files: [episode, file({ kind: "script", status: "rejected" })] }, now)).toHaveLength(2);
  });
  it("flags an episode filed without a number", () => {
    const items = attention(
      { ...base, files: [file({ id: "e", kind: "episode", original_name: "Dax.mp4" }), file({ kind: "script" })] },
      now,
    );
    expect(items).toEqual([{ type: "noNumber", fileId: "e", name: "Dax.mp4", seasonLabel: "Test Upload, Season 1" }]);
  });
});

describe("storedBytes", () => {
  it("leaves out refused files, which are removed from storage", () => {
    expect(storedBytes([file({ size_bytes: 5 }), file({ size_bytes: 7, status: "rejected" })])).toBe(5);
  });
});
