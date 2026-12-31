import { describe, expect, it } from "vitest";
import { episodeProgress, nextStepHref, passed, postedDate, postedWhere } from "./stages";

const ep = { id: "e1", ready_at: null, posted_on: null };
const f = (id: string, kind: string, extra: object = {}) => ({ id, kind, episode_id: "e1", status: "ready", ...extra });

describe("episodeProgress", () => {
  it("starts at Upload with no files", () => {
    expect(episodeProgress(ep, []).at).toBe("upload");
  });
  it("needs a still after the video", () => {
    expect(episodeProgress(ep, [f("v", "episode")]).at).toBe("gather");
  });
  it("needs a watermarked copy of the video, and an out-of-date copy doesn't count", () => {
    const files = [f("v", "episode"), f("s", "still")];
    expect(episodeProgress(ep, files).at).toBe("watermark");
    expect(episodeProgress(ep, [...files, f("c", "episode", { source_file_id: "v", outdated: true })]).at).toBe(
      "watermark",
    );
    expect(episodeProgress(ep, [...files, f("c", "episode", { source_file_id: "v" })]).at).toBe("ready");
  });
  it("ignores unfinished uploads, other episodes and watermarked stills as the still", () => {
    const files = [
      f("v", "episode", { status: "uploading" }),
      f("x", "episode", { episode_id: "e2" }),
      f("s", "still", { source_file_id: "y" }),
    ];
    expect(episodeProgress(ep, files).at).toBe("upload");
  });
  it("moves to Posted once ticked ready, and is done once posted", () => {
    expect(episodeProgress({ ...ep, ready_at: "2026-12-30T00:00:00Z" }, []).at).toBe("posted");
    const p = episodeProgress({ ...ep, posted_on: "2026-12-30" }, []);
    expect(p.at).toBe("done");
    expect(passed(p, "upload")).toBe(true);
  });
  it("shows stages behind the current one as passed", () => {
    const p = episodeProgress(ep, [f("v", "episode")]);
    expect(passed(p, "upload")).toBe(true);
    expect(passed(p, "gather")).toBe(false);
  });
});

describe("postedDate", () => {
  const today = new Date("2026-12-30T12:00:00Z");
  it("takes real days up to tomorrow", () => {
    expect(postedDate("2026-12-29", today)).toBe("2026-12-29");
    expect(postedDate("2026-12-31", today)).toBe("2026-12-31");
  });
  it("refuses bad or far-off dates", () => {
    expect(postedDate("2026-02-30", today)).toBeNull();
    expect(postedDate("2027-01-05", today)).toBeNull();
    expect(postedDate("30/12/2026", today)).toBeNull();
    expect(postedDate(42, today)).toBeNull();
  });
});

it("names where it was posted", () => {
  expect(postedWhere(true, true)).toBe("TikTok and Instagram");
  expect(postedWhere(false, true)).toBe("Instagram");
});

describe("where Up next goes", () => {
  const ep = { id: "e1" };
  const video = { id: "v1", kind: "episode", episode_id: "e1", status: "ready" };
  const still = { id: "s1", kind: "still", episode_id: "e1", status: "ready" };
  it("opens the Watermark tab with the video chosen when that's the step", () => {
    expect(nextStepHref("e1", episodeProgress(ep, [video, still]))).toBe("/watermark?files=v1");
  });
  it("opens the episode page for every other step", () => {
    expect(nextStepHref("e1", episodeProgress(ep, [video]))).toBe("/library?episode=e1");
    expect(nextStepHref("e1", episodeProgress(ep, []))).toBe("/library?episode=e1");
  });
});
