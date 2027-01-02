import { describe, expect, it } from "vitest";
import type { TropePlaybook } from "../schemas/creativeDirector";
import { captionsRequest, checkCaptions, checkFrames, copyParts, framesRequest } from "./keyArtAgent";

const wanted = [{ file: "still", at: null }, { file: "v", at: 1.5 }, { file: "v", at: 3 }];
const said = (id: string) => ({
  id, role: "reaction_medium", sharp: true, words: false, eyeline: "left", focusX: 1.4, focusY: 0.3,
  fit: { A_classic_editorial: 9, B_sky_negative_space: 1, C_dramatic_split: 2, D_minimalist_festival: 3 },
});
const size = { width: 1080, height: 1920, blurry: false, faces: [] };

describe("looking at frames", () => {
  it("names each picture, stills and moments alike", () => {
    expect(framesRequest(wanted).frames).toEqual([
      { file: "still", at: 0, label: "f1", still: true }, { file: "v", at: 1.5, label: "f2" }, { file: "v", at: 3, label: "f3" },
    ]);
  });

  it("keeps measured sizes, clamps scores, marks blur unusable and leaves skipped ones for next time", () => {
    const got = checkFrames({ frames: [said("f1"), said("f2")] }, wanted, { frames: [size, { ...size, blurry: true }, size] });
    if (!("ok" in got)) throw new Error("issues");
    expect(got.ok).toHaveLength(2);
    expect(got.ok[0]).toMatchObject({ at: null, width: 1080, reading: { focus: { x: 1, y: 0.3 }, fit: { A_classic_editorial: 5 } } });
    expect(got.ok[1]).toMatchObject({ at: 1.5, reading: null });
    expect(checkFrames({ frames: [] }, wanted, { frames: [size] })).toHaveProperty("issues");
    expect(checkFrames({}, wanted, null)).toHaveProperty("issues");
  });
});

const pack = (over: object = {}) => ({
  hookLine: "She kept his key.", captionBody: "So why does it still fit?", hashtags: ["#shortdrama", "queer romance", "ShortDrama", "2027"], keywords: ["enemies to lovers", "slow burn"], ...over,
});
const packs = (over: object = {}) => ({ A_cliffhanger_hook: pack(), B_trope_search_seo: pack(), C_youtube_ctr_pack: pack(), ...over });

describe("caption packs", () => {
  const playbook = { trope: "first_spark", hookPacing: "Opens on a look.", visualTrends: ["gold"], musicMoods: ["indie"] } as unknown as TropePlaybook;
  const shot = (id: string, safe: boolean, action: string) => ({ id, file: "v", shot: id, episode: 1, start: 0, end: 2, safe, why: null, action, characters: [], charge: 3, line: null });

  it("are written from the playbook and safe shots only", () => {
    const { prompt } = captionsRequest({ seriesTitle: "MP", episodeTag: "Episode 1", angle: null, pool: [shot("a", true, "They meet"), shot("b", false, "He dies")], playbook });
    expect(prompt).toContain("Opens on a look.");
    expect(prompt).toContain("They meet");
    expect(prompt).not.toContain("He dies");
  });

  it("come back as one each of A, B and C, tidied for copying", () => {
    const got = checkCaptions(packs());
    if (!("ok" in got)) throw new Error("issues");
    expect(got.ok.map((p) => [p.variantId, p.platform])).toEqual([
      ["A_cliffhanger_hook", "tiktok_reels"], ["B_trope_search_seo", "instagram_feed"], ["C_youtube_ctr_pack", "youtube_shorts_or_ep"],
    ]);
    expect(got.ok[0].hashtagsAndKeywords).toEqual(["#ShortDrama", "#queerromance"]);
    expect(copyParts(got.ok[0])).toEqual([{ label: "Caption", text: "She kept his key.\n\nSo why does it still fit?\n\n#ShortDrama #queerromance" }]);
    expect(copyParts(got.ok[2]).map((p) => p.label)).toEqual(["Title", "Description", "Tags"]);
    expect(copyParts(got.ok[2])[2].text).toBe("enemies to lovers, slow burn");
  });

  it("hold YouTube's limits: a long title goes back, tags stop at 500 characters", () => {
    expect(checkCaptions(packs({ C_youtube_ctr_pack: pack({ hookLine: "x".repeat(101) }) }))).toMatchObject({ issues: [expect.stringMatching(/C_youtube_ctr_pack.hookLine/)] });
    expect(checkCaptions(packs({ B_trope_search_seo: pack({ keywords: [] }) }))).toHaveProperty("issues");
    const long = checkCaptions(packs({ C_youtube_ctr_pack: pack({ keywords: Array.from({ length: 12 }, (_, i) => `${i} ${"word ".repeat(15)}`) }) }));
    if (!("ok" in long)) throw new Error("issues");
    expect(copyParts(long.ok[2])[2].text.length).toBeLessThanOrEqual(500);
  });
});
