import { describe, expect, it } from "vitest";
import { pieceCount } from "./pieces";

describe("counting pieces", () => {
  it("counts an original and its watermarked copies once", () => {
    expect(pieceCount([{ id: "a" }, { id: "b", source_file_id: "a" }, { id: "c", source_file_id: "a" }])).toBe(1);
  });
  it("counts a copy on its own when its original isn't there", () => {
    expect(pieceCount([{ id: "b", source_file_id: "a" }, { id: "x" }])).toBe(2);
  });
  it("counts nothing in an empty set", () => {
    expect(pieceCount([])).toBe(0);
  });
});
