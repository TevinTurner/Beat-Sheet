import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DirectorRequest } from "../agents/creativeDirectorAgent";
import type { CutRow } from "./cut-data";
import { FakeDb } from "./fake-db";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const sent: { job: string; request: DirectorRequest }[] = [];
let reachable = true;
vi.mock("./worker", () => ({
  workerReady: () => true,
  requestDirector: async (job: string, request: DirectorRequest) => {
    if (reachable) sent.push({ job, request });
    return reachable;
  },
}));
const { collect, readVariantsInput, startCaptions, startFrames, startResearch, startTrope, startVariants } = await import("./director-run");
const { loadDirector, loadPlaybooks, loadSet } = await import("./director-data");
const { keepOut, loadRelease, makeRound, pickOne, setWords } = await import("./key-art-data");
const { attachStill, saveMerge } = await import("./soul-merges");

const V = "11111111-1111-4111-8111-111111111111";
const S1 = "22222222-2222-4222-8222-222222222222";
const INSPO = "33333333-3333-4333-8333-333333333333";
const shots = Array.from({ length: 40 }, (_, i) => ({ start: i * 4, end: i * 4 + 4 }));
const pool = shots.map((s, i) => ({
  id: `1.sh${i + 1}`, file: V, shot: `sh${i + 1}`, episode: 1, ...s, safe: i < 30, why: null,
  action: "They look", characters: ["Ash"], charge: 3, line: null,
}));
const RUNNING = ["working", "answered", "checking"];

function setup(settings: object = {}) {
  sent.length = 0;
  reachable = true;
  const db = new FakeDb(
    {
      cuts: [{ id: "cut", series_id: "s", title: "Teaser", mode: "teaser", episode_ids: ["e1"], song_file_id: null, reveal: "episode", platform: "tiktok", angle: null, pool }],
      series: [{ id: "s", title: "The Spare Key" }],
      episodes: [{ id: "e1", number: 1 }],
      files: [
        { id: V, kind: "episode", episode_id: "e1", series_id: "s", status: "ready", original_name: "e1.mp4", mime_type: "video/mp4" },
        { id: S1, kind: "song", series_id: "s", status: "ready", original_name: "song.mp3", mime_type: "audio/mpeg", source_site: "pixabay" },
        { id: INSPO, kind: "inspo", series_id: "s", status: "ready", original_name: "ref.mp4", mime_type: "video/mp4" },
      ],
      media_readings: [
        { file_id: V, status: "done", result: { shots, duration: 160 } },
        { file_id: S1, status: "done", result: { duration: 90, beats: Array.from({ length: 180 }, (_, i) => i / 2), downbeats: [0, 2, 4, 6, 8, 10] } },
      ],
      shot_notes: [{ file_id: V, status: "done", notes: { shots: shots.map((s, i) => ({ shot: `sh${i + 1}`, ...s, checked: true, reveals: false })), beats: [], ending_at: 120, strong_lines: [] } }],
      transcripts: [{ file_id: V, status: "done", result: { lines: [{ start: 4.5, end: 6, text: "Stay." }] } }],
      spoiler_marks: [],
      settings: [{ data: settings }],
    },
    (table, rows, row) => table === "director_jobs" && RUNNING.includes(String(row.status ?? "working")) && rows.some((r) => RUNNING.includes(String(r.status ?? "working"))),
  );
  const cut = db.rows("cuts")[0] as unknown as CutRow;
  const client = db as never;
  const jobs = () => db.rows("director_jobs");
  /** The worker's part: leaves an answer on the running job. */
  const reply = (data: unknown, extra: object = {}) => {
    const job = jobs().find((j) => j.status === "working" || j.status === undefined)!;
    Object.assign(job, { status: "answered", answer: { data, sources: [], measured: null, ...extra } });
    return collect(client, cut);
  };
  return { db, cut, client, jobs, reply };
}
// The database's own defaults for a new job.
const defaults = (db: FakeDb) => {
  const add = db.add.bind(db);
  db.add = (table, row) => add(table, table === "director_jobs" ? { status: "working", attempt: 0, result: null, answer: null, error: null, ...row } : row);
};

const PLAYBOOK = {
  hookBySec: 1, averageShotSec: 2, hookPacing: "Opens on a look.", audioDropAt: 0.6, audioDropTiming: "On the touch.",
  visualTrends: ["gold"], musicMoods: ["indie pop"],
  stylePresets: ["One", "Two", "Three"].map((label) => ({ label, allowHeartstopperOverlays: false, lutGrade: "moody_noir", pacingStyle: "sharp_banter" })),
};
const SOURCES = [{ url: "https://a.example/x", title: "A" }];
const picks = (first = [1, 11, 21]) => ({
  variants: ["A_cold_open_hook", "B_emotional_overlay_cut", "C_cliffhanger_teaser"].map((variantId, v) => ({
    variantId, label: "Cut",
    clips: Array.from({ length: 9 }, (_, i) => ({
      shot: `1.sh${first[v] + i}`, startOffsetSec: 0, seconds: 2, shotScale: "medium", transitionIn: "hard_cut", audioOverlapSec: 0,
      eyelineDirection: "center_camera", posterSafe: false, startsClimax: i === 5, cliffhangerLine: false, overlay: null,
    })),
  })),
});
const input = { format: "teaser" as const, trope: "first_spark" as const, presetId: "first_spark_1", songIds: [S1], inspo: null };

let x: ReturnType<typeof setup>;
beforeEach(() => {
  x = setup();
  defaults(x.db);
});
const withPlaybook = async () => {
  await startResearch(x.client, "cut", "first_spark");
  await x.reply(PLAYBOOK, { sources: SOURCES });
};

describe("the creative director's steps", () => {
  it("names the trope, researches it once, and never pays for it again", async () => {
    expect(await startTrope(x.client, x.cut)).toEqual({ ok: true });
    await x.reply({ trope: "first_spark", why: "They keep looking." });
    expect(sent.map((s) => s.request.kind)).toEqual(["trope", "research"]);
    await x.reply(PLAYBOOK, { sources: SOURCES });
    expect((await loadPlaybooks(x.client)).first_spark).toMatchObject({ sources: SOURCES, playbook: { trope: "first_spark" } });
    expect(await startResearch(x.client, "cut", "first_spark")).toEqual({ ok: true, cached: true });
    expect(sent).toHaveLength(2);
    expect(await startResearch(x.client, "cut", "first_spark", true)).toEqual({ ok: true });
    expect(sent).toHaveLength(3);
  });

  it("makes and keeps the set, with the Pixabay song routed and marked", async () => {
    await withPlaybook();
    expect(await startVariants(x.client, x.cut, input)).toEqual({ ok: true });
    await x.reply(picks());
    const made = await loadSet(x.client, "cut");
    expect(made?.set.videoVariants).toHaveLength(3);
    expect(made?.set.videoVariants[0].audioTracks[0]).toMatchObject({ fileId: S1, source: "pixabay_royalty_free" });
    const page = await loadDirector(x.client, "cut");
    expect(page?.job).toMatchObject({ kind: "variants", status: "done" });
    expect(page?.formats.trailer_90s.problem).toBeNull();
    expect(page?.formats.teaser.ceiling).toBeGreaterThan(0);
  });

  it("sends a failed check back with the reasons, twice at most, then says why", async () => {
    await withPlaybook();
    await startVariants(x.client, x.cut, input);
    const short = { variants: picks().variants.map((v) => ({ ...v, clips: v.clips.slice(0, 1) })) };
    await x.reply(short);
    await x.reply(short);
    expect(sent.slice(-1)[0].request.prompt).toMatch(/Fix every one of these/);
    expect(sent.slice(-1)[0].request.frames).toBeUndefined();
    expect(x.jobs().at(-1)).toMatchObject({ status: "working", attempt: 2 });
    await x.reply(short);
    expect(sent).toHaveLength(4);
    expect(x.jobs().at(-1)).toMatchObject({ status: "failed", error: expect.stringMatching(/didn't pass the checks/) });
    expect(await loadSet(x.client, "cut")).toBeNull();
  });

  it("holds back a shot the owner hid, and the ending they moved, after the first cut", async () => {
    await withPlaybook();
    x.db.rows("spoiler_marks").push({ file_id: V, turn_at: null, ending_at: 90, shots: { sh2: "hide" } });
    await startVariants(x.client, x.cut, input);
    const { prompt } = sent.at(-1)!.request;
    expect(prompt).not.toContain("[1.sh2]");
    expect(prompt).not.toContain("[1.sh24]");
    await x.reply(picks([1, 8, 14]));
    const used = (await loadSet(x.client, "cut"))!.set.videoVariants.flatMap((v) => v.clips.flatMap((c) => (c.type === "shot" ? [c] : [])));
    expect(used.some((c) => c.sourceShotId === "sh2")).toBe(false);
    expect(Math.max(...used.map((c) => c.outPointSec))).toBeLessThanOrEqual(90);
  });

  it("reads inspiration once, then makes the cuts from it", async () => {
    await withPlaybook();
    const read = await readVariantsInput(x.client, x.cut, { ...input, inspo: { fileId: INSPO } });
    const wanted = "ok" in read ? read.ok : null;
    expect(wanted?.inspo).toEqual({ fileId: INSPO, video: true });
    await startVariants(x.client, x.cut, wanted!);
    expect(sent.at(-1)!.request).toMatchObject({ kind: "inspo", inspoFile: INSPO });
    const said = { averageShotSec: null, hookBySec: null, pacing: "Quick", layout: "Low", look: "Warm" };
    await x.reply(said, { measured: { averageShotSec: 1.1, firstCutSec: 0.7, cutsInFirst3Sec: 3 } });
    expect(sent.at(-1)!.request.kind).toBe("variants");
    expect(sent.at(-1)!.request.prompt).toContain('"averageShotSec": 1.1');
    await x.reply(picks());
    await startVariants(x.client, x.cut, wanted!);
    expect(sent.at(-1)!.request.kind).toBe("variants");
  });

  it("runs one step at a time, checks an answer once, and frees a stuck cut", async () => {
    await startResearch(x.client, "cut", "first_spark");
    expect(await startResearch(x.client, "cut", "queer_joy")).toMatchObject({ status: 409 });
    Object.assign(x.jobs()[0], { status: "answered", answer: { data: PLAYBOOK, sources: [] } });
    await Promise.all([collect(x.client, x.cut), collect(x.client, x.cut)]);
    expect(x.db.rows("trope_playbooks")).toHaveLength(1);
    await startResearch(x.client, "cut", "queer_joy");
    Object.assign(x.jobs()[1], { updated_at: new Date(Date.now() - 17 * 60_000).toISOString() });
    expect(await startResearch(x.client, "cut", "queer_joy")).toEqual({ ok: true });
    expect(x.jobs()[1]).toMatchObject({ status: "failed" });
  });

  it("stops before spending when the cap has no room, the worker is away, or the song isn't ready", async () => {
    await withPlaybook();
    const count = sent.length;
    x.db.rows("ai_usage").push({ status: "done", cost_usd: 9.95, estimate_usd: 0 });
    expect(await startVariants(x.client, x.cut, input)).toMatchObject({ status: 409, error: expect.stringMatching(/cap/) });
    x.db.tables.ai_usage = [];
    x.db.rows("media_readings")[1].status = "working";
    expect(await startVariants(x.client, x.cut, input)).toMatchObject({ error: expect.stringMatching(/song\.mp3: Its beats are being found/) });
    reachable = false;
    expect(await startResearch(x.client, "cut", "queer_joy")).toMatchObject({ status: 502 });
    expect(x.jobs().at(-1)).toMatchObject({ status: "failed" });
    expect(sent).toHaveLength(count);
  });

  it("refuses made-up settings", async () => {
    for (const bad of [{ format: "feature" }, { trope: "x" }, { songIds: ["nope"] }, { songIds: [S1, S1] }, { inspo: { url: "http://10.0.0.1" } }, { inspo: { fileId: V } }])
      expect(await readVariantsInput(x.client, x.cut, { ...input, ...bad })).toHaveProperty("error");
  });
});

describe("key art, from looking at frames to the Release page", () => {
  const OWNER = "99999999-9999-4999-8999-999999999999";
  const still = (id: string) => ({ id, kind: "still", series_id: "s", status: "ready", original_name: `${id}.jpg`, storage_path: `${OWNER}/${id}/x.jpg`, deleted_at: null });
  const look = async (skip: string[] = []) => {
    expect(await startFrames(x.client, x.cut)).toEqual({ ok: true });
    x.jobs().at(-1)!.owner_id = OWNER;
    const asked = sent.at(-1)!.request.frames!;
    const roles = ["kinetic_wide", "extreme_eye_closeup", "silhouette_anchor", "detail_insert", "reaction_medium"];
    await x.reply(
      {
        frames: asked.filter((f) => !skip.includes(f.label)).map((f, i) => ({
          id: f.label, role: roles[i % 5], sharp: true, words: false, eyeline: "left", focusX: 0.5, focusY: 0.3,
          fit: { A_classic_editorial: i % 6, B_sky_negative_space: 3, C_dramatic_split: 2, D_minimalist_festival: 1 },
        })),
      },
      { measured: { frames: asked.map(() => ({ width: 1080, height: 1920, blurry: false, faces: [] })) } },
    );
    return asked;
  };
  beforeEach(() => {
    Object.assign(x.db, { storage: { from: () => ({ createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://x.example/${path}` })) }) }) } });
  });
  const page = async () => (await loadRelease(x.client, "cut"))!;

  it("looks at each frame once, keeps what was found, and makes four and four more for free", async () => {
    const asked = await look(["f1"]);
    expect(asked.every((f) => f.at < 120)).toBe(true);
    const calls = sent.length;
    expect((await page()).frames).toHaveLength(asked.length - 1);
    expect((await page()).frames[0].url).toMatch(new RegExp(`${OWNER}/keyart/${V}/\\d+\\.jpg$`));
    for (const kind of ["posters", "posters", "collages", "collages"] as const) expect(await makeRound(x.client, x.cut, kind)).toEqual({ ok: true });
    expect(sent).toHaveLength(calls);
    const { posters, collages } = await page();
    expect(new Set(posters.flatMap((r) => r.items.map((p) => p.sourceAssetId))).size).toBe(8);
    expect(collages.flatMap((r) => r.items)).toHaveLength(8);
    expect(posters[0].items[0]).toMatchObject({ titleText: "The Spare Key", subtitleOrEpisodeTag: "Episode 1" });
  });

  it("drops every frame past the ending the moment it's moved, and stops using one left out", async () => {
    await look();
    x.db.rows("spoiler_marks").push({ file_id: V, turn_at: null, ending_at: 30, shots: {} });
    const { frames } = await page();
    expect(frames.length).toBeGreaterThan(3);
    expect(frames.every((f) => f.at! < 30)).toBe(true);
    await makeRound(x.client, x.cut, "posters");
    const used = (await page()).posters[0].items;
    expect(used.every((p) => p.frameTimestampSec! < 30)).toBe(true);
    await keepOut(x.client, frames[0].id, true);
    expect((await page()).frames.find((f) => f.id === frames[0].id)?.keptOut).toBe(true);
  });

  it("offers a finished Soul Cinema still, linked to its saved prompt, and puts it on a poster", async () => {
    x.db.rows("files").push(still("a"), still("b"), still("made"));
    const merge = await saveMerge(
      x.client,
      { characterAStillId: "a", characterBStillId: "b", location: "Rooftop", wardrobeMode: "keep_original_outfits", customWardrobeDescription: "", facialExpressionAndBlocking: "Close" },
      null,
    );
    if (!("ok" in merge)) throw new Error("not saved");
    await attachStill(x.client, merge.ok.mergeId, "made");
    const asked = await look();
    expect(asked[0]).toMatchObject({ file: "made", still: true });
    const mine = (await page()).frames.find((f) => f.file === "made")!;
    expect(mine).toMatchObject({ made: true, at: null, url: `https://x.example/${OWNER}/made/x.jpg` });
    Object.assign((x.db.rows("key_art_frames").find((r) => r.id === mine.id)!.reading as { fit: object }).fit, { B_sky_negative_space: 5 });
    await makeRound(x.client, x.cut, "posters");
    expect((await page()).posters[0].items[1].sourceAssetId).toBe(mine.id);
  });

  it("keeps one choice at a time, and new words on every poster", async () => {
    await look();
    await makeRound(x.client, x.cut, "posters");
    await makeRound(x.client, x.cut, "posters");
    const [b, a] = (await page()).posters;
    await pickOne(x.client, "cut", a.id, a.items[2].variationId);
    await pickOne(x.client, "cut", b.id, b.items[1].variationId);
    expect((await page()).posters.map((r) => r.picked)).toEqual([b.items[1].variationId, null]);
    expect(await pickOne(x.client, "cut", b.id, "nope")).toMatchObject({ status: 404 });
    expect(await setWords(x.client, "cut", "  ", "")).toMatchObject({ status: 400 });
    await setWords(x.client, "cut", "Spare", "Out Friday");
    expect((await page()).posters.flatMap((r) => r.items).every((p) => p.titleText === "Spare")).toBe(true);
  });

  it("writes captions only once the trope is researched, and leaves the A, B and C page's own steps alone", async () => {
    expect(await startCaptions(x.client, x.cut, "first_spark")).toMatchObject({ status: 409 });
    await withPlaybook();
    await startCaptions(x.client, x.cut, "first_spark");
    const pack = { hookLine: "She kept his key.", captionBody: "Why does it fit?", hashtags: ["shortdrama"], keywords: ["slow burn"] };
    await x.reply({ A_cliffhanger_hook: pack, B_trope_search_seo: pack, C_youtube_ctr_pack: pack });
    expect((await page()).captions?.packs).toHaveLength(3);
    expect((await loadDirector(x.client, "cut"))?.job?.kind).toBe("research");
  });
});
