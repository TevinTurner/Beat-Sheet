import { describe, expect, it, vi } from "vitest";
import { FakeDb } from "./fake-db";
import type { MergeBrief } from "./soul-cinema";

vi.mock("server-only", () => ({}));
const { attachStill, loadMerges, readBrief, saveMerge } = await import("./soul-merges");

const still = (id: string, over: object = {}) => ({ id, kind: "still", status: "ready", series_id: "s1", deleted_at: null, ...over });
const setup = (files = [still("a"), still("b"), still("made")]) => {
  const db = new FakeDb({ files });
  return { db, client: db as never };
};
const brief: MergeBrief = {
  characterAStillId: "a",
  characterBStillId: "b",
  location: "Golden-hour rooftop",
  wardrobeMode: "keep_original_outfits",
  customWardrobeDescription: "",
  facialExpressionAndBlocking: "Forehead to forehead",
};
const saved = async (client: never, b = brief, id: string | null = null) => {
  const got = await saveMerge(client, b, id);
  if ("error" in got) throw new Error(got.error);
  return got.ok;
};

describe("saved Soul Cinema prompts", () => {
  it("are still there, compiled and identity-locked, when the page is opened again", async () => {
    const { client } = setup();
    const made = await saved(client);
    const [again] = await loadMerges(client);
    expect(again).toEqual(made);
    expect(again).toMatchObject({ location: "Golden-hour rooftop", lockFacialIdentity: true, lockSoulCinemaVibe: true, seriesId: "s1" });
    expect(again.compiledSoulCinemaPrompt).toMatch(/35mm/);
    expect(again.compiledSoulCinemaPrompt).toMatch(/Keep both faces/);
  });

  it("change in place, and keep the finished still", async () => {
    const { client } = setup();
    const made = await saved(client);
    await saved(client, { ...brief, wardrobeMode: "custom_coordinated_swap", customWardrobeDescription: "linen suits" }, made.mergeId);
    expect(await attachStill(client, made.mergeId, "made")).toHaveProperty("ok");
    const all = await loadMerges(client);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ mergeId: made.mergeId, uploadedStillFileId: "made", customWardrobeDescription: "linen suits" });
    expect(all[0].compiledSoulCinemaPrompt).toContain("linen suits");
  });

  it("can be deleted without touching the finished still", async () => {
    const { db, client } = setup();
    const made = await saved(client);
    await attachStill(client, made.mergeId, "made");
    await db.from("soul_merges").delete().eq("id", made.mergeId);
    expect(await loadMerges(client)).toEqual([]);
    expect(db.rows("files").map((f) => f.id)).toContain("made");
  });

  it("refuse stills that are gone, in another series, or not stills", async () => {
    for (const b of [still("b", { deleted_at: "x" }), still("b", { series_id: "s2" }), still("b", { kind: "song" })]) {
      const { db, client } = setup([still("a"), b]);
      expect(await saveMerge(client, brief, null)).toMatchObject({ status: 404 });
      expect(db.rows("soul_merges")).toHaveLength(0);
    }
    const { client } = setup();
    expect(await saveMerge(client, brief, "gone")).toMatchObject({ status: 404 });
    expect(await attachStill(client, "x", "nope")).toMatchObject({ status: 404 });
  });

  it("only take a finished form, and never a prompt from the browser", () => {
    expect(readBrief({ ...brief, compiledSoulCinemaPrompt: "mine" })).toEqual({ ok: brief });
    expect(readBrief({ ...brief, characterBStillId: "a" })).toHaveProperty("error");
    expect(readBrief({ ...brief, location: "x".repeat(301) })).toHaveProperty("error");
    expect(readBrief({ ...brief, wardrobeMode: "none" })).toHaveProperty("error");
    expect(readBrief(null)).toHaveProperty("error");
  });
});
