import { describe, expect, it } from "vitest";
import { currentFiles, isHash, newestVersions, storageLevel, STORAGE_LIMIT_BYTES } from "./versions";

const row = (id: string, extra: object = {}) => ({
  id,
  status: "ready",
  replaces_id: null as string | null,
  source_file_id: null as string | null,
  deleted_at: null as string | null,
  created_at: `2026-12-3${id.length}T00:00:00Z`,
  ...extra,
});

describe("versions", () => {
  it("follows a chain of versions to the newest", () => {
    const files = [row("a"), row("bb", { replaces_id: "a" }), row("ccc", { replaces_id: "bb" })];
    expect(newestVersions(files)).toEqual(
      new Map([
        ["a", "ccc"],
        ["bb", "ccc"],
      ]),
    );
  });
  it("ignores a newer version that is deleted or not ready yet", () => {
    expect(newestVersions([row("a"), row("bb", { replaces_id: "a", deleted_at: "2026-12-31" })]).size).toBe(0);
    expect(newestVersions([row("a"), row("bb", { replaces_id: "a", status: "uploading" })]).size).toBe(0);
  });
  it("shows only current files, with old copies moved under the newest and marked out of date", () => {
    const { files, earlier } = currentFiles([
      row("a"),
      row("bb", { replaces_id: "a" }),
      row("c", { source_file_id: "a" }),
      row("dd", { source_file_id: "bb" }),
    ]);
    expect(files.map((f) => f.id)).toEqual(["bb", "c", "dd"]);
    expect(files.find((f) => f.id === "c")).toMatchObject({ source_file_id: "bb", outdated: true });
    expect(files.find((f) => f.id === "dd")?.outdated).toBeUndefined();
    expect(files.find((f) => f.id === "bb")?.version).toBe(2);
    expect(earlier.bb.map((f) => f.id)).toEqual(["a"]);
  });
  it("survives a loop", () => {
    expect(() => newestVersions([row("a", { replaces_id: "bb" }), row("bb", { replaces_id: "a" })])).not.toThrow();
  });
  it("checks hashes and storage levels", () => {
    expect(isHash("a".repeat(64))).toBe(true);
    expect(isHash("A".repeat(64))).toBe(false);
    expect(storageLevel(0)).toBe("ok");
    expect(storageLevel(STORAGE_LIMIT_BYTES * 0.85)).toBe("warn");
    expect(storageLevel(STORAGE_LIMIT_BYTES)).toBe("full");
  });
});
