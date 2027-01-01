import { describe, expect, it } from "vitest";
import {
  cleanGoogleFamily,
  familyFromFileName,
  fontFace,
  fontFormatFromName,
  fontPath,
  fontUrlFromCss,
  googleCssUrl,
  sniffFont,
} from "./fonts";

const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0]);
const text = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

describe("series fonts", () => {
  it("recognises a font by its first bytes", () => {
    expect(sniffFont(bytes(0, 1, 0, 0))).toBe("ttf");
    expect(sniffFont(text("true...."))).toBe("ttf");
    expect(sniffFont(text("OTTO...."))).toBe("otf");
    expect(sniffFont(text("wOF2...."))).toBe("woff2");
    expect(sniffFont(text("wOFF...."))).toBeNull();
    expect(sniffFont(bytes(0x89, 0x50, 0x4e, 0x47))).toBeNull();
    expect(sniffFont(new Uint8Array([0, 1]))).toBeNull();
  });

  it("reads the format and a family name from a file name", () => {
    expect(fontFormatFromName("Title.WOFF2")).toBe("woff2");
    expect(fontFormatFromName("Title.woff")).toBeNull();
    expect(fontFormatFromName("fonts.zip")).toBeNull();
    expect(familyFromFileName("PlayfairDisplay-Bold.woff2")).toBe("Playfair Display Bold");
    expect(familyFromFileName("my_font.ttf")).toBe("my font");
  });

  it("only takes plain family names for Google Fonts", () => {
    expect(cleanGoogleFamily("  Playfair   Display ")).toBe("Playfair Display");
    expect(cleanGoogleFamily("Source Serif 4")).toBe("Source Serif 4");
    expect(cleanGoogleFamily("Inter&display=swap")).toBeNull();
    expect(cleanGoogleFamily("../../etc")).toBeNull();
    expect(cleanGoogleFamily("")).toBeNull();
    expect(cleanGoogleFamily(12)).toBeNull();
    expect(googleCssUrl("Playfair Display", 700)).toBe(
      "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700",
    );
    expect(googleCssUrl("Anton", 400)).toBe("https://fonts.googleapis.com/css2?family=Anton");
  });

  it("takes the font file only from Google's font host", () => {
    const css =
      "@font-face {\n  src: url(https://fonts.gstatic.com/s/anton/v27/1Ptgg87LROyAm0K0.ttf) format('truetype');\n}";
    expect(fontUrlFromCss(css)).toBe("https://fonts.gstatic.com/s/anton/v27/1Ptgg87LROyAm0K0.ttf");
    expect(fontUrlFromCss("src: url(https://evil.example/x.ttf)")).toBeNull();
    expect(fontUrlFromCss("src: url(https://fonts.gstatic.com/s/x.woff2)")).toBeNull();
  });

  it("keeps each font in the owner's fonts folder, with its own face name", () => {
    const owner = "11111111-2222-3333-4444-555555555555";
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    expect(fontPath(owner, id, "ttf")).toBe(`${owner}/fonts/${id}.ttf`);
    expect(fontPath(owner, id, "ttf")).toMatch(/^[0-9a-f-]{36}\/fonts\/[0-9a-f-]{36}\.(ttf|otf|woff2)$/);
    expect(fontFace(id)).toBe("bs-font-aaaaaaaabbbb");
  });
});
