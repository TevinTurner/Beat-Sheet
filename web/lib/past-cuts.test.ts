import { describe, expect, it } from "vitest";
import type { DailiesItem } from "./dailies";
import { matchFootage, missingClips, relink, SavedCutRowSchema, type SavedCut } from "./past-cuts";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function item(
  id: string,
  name: string,
  size: number,
  duration: number,
  status: DailiesItem["status"] = "ready",
): DailiesItem {
  return {
    id,
    name,
    kind: "video",
    mime: "video/mp4",
    size,
    url: `blob:${id}`,
    duration,
    thumbnail: null,
    width: 1080,
    height: 1920,
    status,
    file: new File([], name),
  };
}

function cut(clips: SavedCut["edl_json"]["clips"]): SavedCut {
  const row = SavedCutRowSchema.parse({
    id: "c1",
    title: "T",
    aspect_ratio: "9:16",
    cut_format: "15s Suspense Trailer",
    genre_trope: "BL / Slow-Burn",
    director_note: null,
    created_at: "2027-01-01T20:00:00Z",
    edl_json: {
      edl: [
        {
          id: "b01",
          roleLabel: "01 // HOOK",
          sourceClipId: A,
          trimStartSec: 0,
          trimEndSec: 2,
          speedMultiplier: 1,
          smoothSloMo: false,
          transitionIn: "cut",
          cameraMotion: "static",
          doodleOverlay: "none",
          textStyle: "none",
          audioOnlyJCutSec: 0,
          blackoutVoiceover: false,
        },
      ],
      colorLut: "golden_hour_35mm",
      musicDuckingDb: -14,
      clips,
    },
    poster_plan_json: {
      seriesTitle: "X",
      tagline: "Y",
      episodeBadge: "EP. 01",
      themePreset: "bl_golden_hour",
      keyFrameClipId: A,
      keyFrameTimestampSec: 1,
    },
    seo_copy_json: {
      instagramReels: { hookLine: "h", caption: "c", hashtags: [] },
      instagramStory: { stickerPrompt: "s", shortTeaserText: "t" },
      youtube: { seoTitle: "y", description: "d", tags: [] },
    },
  });
  return { ...row, costUsd: 0.05 };
}

describe("past cuts", () => {
  const saved = cut([
    {
      id: A,
      label: "CLIP 01",
      durationSec: 15.04,
      name: "ep1.mp4",
      size: 100,
      hasAudio: true,
      energyPeaksSec: [1],
      dialogue: [{ start: 0, end: 1, text: "Hi." }],
    },
    { id: B, label: "CLIP 02", durationSec: 8, name: null, size: null },
  ]);

  it("match by name and size, then by length, and wait for clips still being read", () => {
    const items = [
      item("n1", "other.mp4", 5, 8),
      item("n2", "ep1.mp4", 100, 15.04),
      item("n3", "late.mp4", 1, 8, "reading"),
    ];
    const m = matchFootage(saved.edl_json.clips, items);
    expect(m.get(A)).toBe("n2");
    expect(m.get(B)).toBe("n1");
  });

  it("relink gives tray clips the saved ids, what was heard and the saved order", () => {
    const items = [item("n1", "other.mp4", 5, 8), item("n2", "ep1.mp4", 100, 15.04)];
    const next = relink(saved, items);
    expect(next.map((i) => i.id)).toEqual([A, B]);
    expect(next[0]?.hearing?.dialogue[0]?.text).toBe("Hi.");
    expect(next[1]?.hearing).toBeUndefined();
    expect(missingClips(saved, next)).toEqual([]);
    expect(relink(saved, next)).toBe(next);
  });

  it("list what's still missing", () => {
    expect(missingClips(saved, [item("n9", "x.mp4", 1, 3)]).map((c) => c.label)).toEqual(["CLIP 01", "CLIP 02"]);
  });
});
