import { describe, expect, it } from "vitest";
import { daysLeft, readBulk, withCopies } from "./bulk";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("readBulk", () => {
  it("reads delete, restore and purge", () => {
    expect(readBulk({ action: "delete", ids: [A, B, A] })).toEqual({ ok: { action: "delete", ids: [A, B] } });
    expect(readBulk({ action: "purge", ids: [A] })).toEqual({ ok: { action: "purge", ids: [A] } });
  });
  it("refuses odd ids, no ids and unknown actions", () => {
    expect(readBulk({ action: "delete", ids: [A, "x"] })).toHaveProperty("error");
    expect(readBulk({ action: "delete", ids: [] })).toHaveProperty("error");
    expect(readBulk({ action: "explode", ids: [A] })).toHaveProperty("error");
    expect(readBulk(null)).toHaveProperty("error");
  });
  it("reads every destination", () => {
    for (const to of [
      { type: "series", seriesId: A },
      { type: "season", seasonId: A },
      { type: "episode", episodeId: A },
      { type: "newSeason", seriesId: A, number: 2 },
      { type: "newEpisode", seasonId: A, number: 12 },
    ])
      expect(readBulk({ action: "move", ids: [A], to })).toEqual({ ok: { action: "move", ids: [A], to } });
  });
  it("reads adding to and taking out of a collection", () => {
    expect(readBulk({ action: "collect", ids: [A], collectionId: A })).toEqual({
      ok: { action: "collect", ids: [A], collectionId: A },
    });
    expect(readBulk({ action: "uncollect", ids: [A], collectionId: A })).toHaveProperty("ok");
    expect(readBulk({ action: "collect", ids: [A], collectionId: "x" })).toHaveProperty("error");
    expect(readBulk({ action: "move", ids: [A], to: { type: "folder", folderId: A } })).toHaveProperty("error");
  });
  it("refuses a bad destination", () => {
    expect(readBulk({ action: "move", ids: [A], to: { type: "newEpisode", seasonId: A, number: 0 } })).toHaveProperty(
      "error",
    );
    expect(readBulk({ action: "move", ids: [A], to: { type: "series", seriesId: "x" } })).toHaveProperty("error");
    expect(readBulk({ action: "move", ids: [A] })).toHaveProperty("error");
  });
  it("caps the batch", () => {
    const many = Array.from({ length: 501 }, (_, i) => `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`);
    expect(readBulk({ action: "delete", ids: many })).toEqual({ error: "Up to 500 files at a time." });
  });
});

describe("withCopies", () => {
  it("adds copies made from the chosen originals, once", () => {
    const rows = [
      { id: "c1", source_file_id: A },
      { id: "c2", source_file_id: B },
      { id: "c3", source_file_id: null },
    ];
    expect(withCopies([A, "c1"], rows)).toEqual([A, "c1"]);
    expect(withCopies([A, B], rows)).toEqual([A, B, "c1", "c2"]);
  });
});

describe("daysLeft", () => {
  it("counts down from 30 and stops at 0", () => {
    const now = new Date("2027-01-10T12:00:00Z").getTime();
    expect(daysLeft("2027-01-10T12:00:00Z", now)).toBe(30);
    expect(daysLeft("2027-01-01T12:00:00Z", now)).toBe(21);
    expect(daysLeft("2026-11-01T00:00:00Z", now)).toBe(0);
  });
});
