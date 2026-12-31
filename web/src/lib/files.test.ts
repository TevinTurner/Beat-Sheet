import { describe, expect, it } from "vitest";
import {
  cleanText,
  guessEpisode,
  guessKind,
  guessSeason,
  isAllowed,
  mimeFromName,
  renamedFile,
  safeName,
  signedUploadEndpoint,
  sniff,
  storagePath,
  viewAs,
} from "./files";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe("sniff: recognising files by their bytes", () => {
  it("knows videos", () => {
    expect(sniff(bytes([0, 0, 0, 0x20], "ftypisom", [0, 0, 0, 0]))).toBe("mp4");
    expect(sniff(bytes([0, 0, 0, 0x14], "ftypqt  ", [0, 0, 0, 0]))).toBe("mov");
    expect(sniff(bytes([0, 0, 0, 0x20], "ftypM4A ", [0, 0, 0, 0]))).toBe("m4a");
  });

  it("knows images", () => {
    expect(sniff(bytes([0xff, 0xd8, 0xff, 0xe0], "0000000000000"))).toBe("jpeg");
    expect(sniff(bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a], "00000000"))).toBe("png");
    expect(sniff(bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 "))).toBe("webp");
  });

  it("knows audio", () => {
    expect(sniff(bytes("ID3", [4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("mp3");
    expect(sniff(bytes([0xff, 0xfb, 0x90, 0x44], "000000000000"))).toBe("mp3");
    expect(sniff(bytes([0xff, 0xf1, 0x50, 0x80], "000000000000"))).toBe("aac");
    expect(sniff(bytes("RIFF", [1, 2, 3, 4], "WAVEfmt "))).toBe("wav");
  });

  it("knows a plain-text script, including accented letters", () => {
    expect(sniff(new TextEncoder().encode("INT. EDITING ROOM - NIGHT\n\nNoémie leans in."))).toBe("text");
  });

  it("refuses a program or anything unrecognised", () => {
    expect(sniff(bytes("MZ", [0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff, 0, 0]))).toBe("unknown");
    expect(sniff(bytes([0x7f], "ELF", [2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("unknown");
    expect(sniff(new Uint8Array())).toBe("unknown");
  });
});

describe("isAllowed: each kind takes only its own types", () => {
  it("accepts the right types", () => {
    expect(isAllowed("episode", "mp4")).toBe(true);
    expect(isAllowed("logo", "png")).toBe(true);
    expect(isAllowed("script", "text")).toBe(true);
  });

  it("refuses a mismatch, such as an image renamed .mp4", () => {
    expect(isAllowed("episode", "jpeg")).toBe(false);
    expect(isAllowed("logo", "jpeg")).toBe(false);
    expect(isAllowed("song", "unknown")).toBe(false);
  });
});

describe("filing from the file name", () => {
  it("guesses the kind", () => {
    expect(guessKind("Episode 3.mp4")).toBe("episode");
    expect(guessKind("still-04.jpg")).toBe("still");
    expect(guessKind("small-hours-logo.png")).toBe("still"); // logos go in Settings → Watermarks
    expect(guessKind("season-one.fountain")).toBe("script");
    expect(guessKind("song.mp3")).toBe("song");
    expect(guessKind("setup.exe")).toBeNull();
  });

  it("guesses the episode number", () => {
    expect(guessEpisode("Production001_S01E03_final.mp4")).toBe(3);
    expect(guessEpisode("Ep 12.mov")).toBe(12);
    expect(guessEpisode("episode-4.mp4")).toBe(4);
    expect(guessEpisode("ep07.mp4")).toBe(7);
    expect(guessEpisode("E5.mp4")).toBe(5);
    expect(guessEpisode("trailer.mp4")).toBeNull();
  });

  it("guesses the season number", () => {
    expect(guessSeason("S02E01.mp4")).toBe(2);
    expect(guessSeason("Season 3 script.fountain")).toBe(3);
    expect(guessSeason("Ep 3.mp4")).toBeNull();
  });

  it("gives the content type from the extension", () => {
    expect(mimeFromName("a.MOV")).toBe("video/quicktime");
    expect(mimeFromName("a.fountain")).toBe("text/plain");
    expect(mimeFromName("a.exe")).toBeNull();
  });
});

describe("safe storage paths", () => {
  it("cleans names", () => {
    expect(safeName("Épisode 3 (final!).mp4")).toBe("Episode-3-final.mp4");
    expect(safeName("../../etc/passwd")).toBe("etc-passwd");
    expect(safeName("....mp4")).toBe("file.mp4");
  });

  it("puts every file under the owner's folder", () => {
    expect(storagePath("u1", "f1", "../x.mp4")).toBe("u1/f1/x.mp4");
  });
});

describe("signedUploadEndpoint", () => {
  it("sends signed uploads to the /sign route on the direct storage host", () => {
    expect(signedUploadEndpoint("https://abcd.supabase.co")).toBe(
      "https://abcd.storage.supabase.co/storage/v1/upload/resumable/sign",
    );
  });
  it("ignores a trailing slash", () => {
    expect(signedUploadEndpoint("https://abcd.supabase.co/")).toBe(
      "https://abcd.storage.supabase.co/storage/v1/upload/resumable/sign",
    );
  });
});

describe("viewAs", () => {
  it("shows each kind the right way", () => {
    expect(viewAs("still", "a.jpg")).toBe("image");
    expect(viewAs("logo", "logo.png")).toBe("image");
    expect(viewAs("episode", "ep1.mov")).toBe("video");
    expect(viewAs("song", "track.mp3")).toBe("audio");
    expect(viewAs("script", "season1.fountain")).toBe("text");
  });
  it("falls back to the file type", () => {
    expect(viewAs("other", "clip.mp4")).toBe("video");
    expect(viewAs("other", "mystery.bin")).toBeNull();
  });
});

describe("cleanText", () => {
  it("trims, turns empty into null and refuses what's too long", () => {
    expect(cleanText("  hi \r\n there ", 20)).toBe("hi \n there");
    expect(cleanText("   ", 20)).toBeNull();
    expect(cleanText(null, 20)).toBeNull();
    expect(cleanText("x".repeat(21), 20)).toBeUndefined();
    expect(cleanText(5, 20)).toBeUndefined();
  });
});

describe("renamedFile", () => {
  it("keeps the extension and refuses unsafe names", () => {
    expect(renamedFile("Dax Stone Video - Preggo.mp4", " Episode 1 - The Call.mp4 ")).toBe("Episode 1 - The Call.mp4");
    expect(renamedFile("a.MP4", "b.mp4")).toBe("b.mp4");
    expect(renamedFile("a.mp4", "b.mov")).toBeNull();
    expect(renamedFile("a.mp4", "b")).toBeNull();
    expect(renamedFile("a.mp4", ".mp4")).toBeNull();
    expect(renamedFile("a.mp4", "../b.mp4")).toBeNull();
    expect(renamedFile("a.mp4", "")).toBeNull();
  });
});

describe("what belongs to the whole series", () => {
  it("is the script and songs, never an episode's video or stills", async () => {
    const { isSeriesWide } = await import("./files");
    expect(["script", "song"].every(isSeriesWide)).toBe(true);
    expect(["episode", "still", "logo"].some(isSeriesWide)).toBe(false);
  });
});
