import { describe, expect, it } from "vitest";
import { PUBLIC_ENV, SERVER_ENV, isBrowserSafe, missingEnv } from "./env";

describe("missingEnv", () => {
  it("lists names that are missing or blank", () => {
    expect(missingEnv(["A", "B", "C"], { A: "x", B: "  " })).toEqual(["B", "C"]);
  });

  it("returns nothing when every name is set", () => {
    expect(missingEnv(["A"], { A: "x" })).toEqual([]);
  });
});

describe("which settings may reach the browser", () => {
  it("allows only the public Supabase settings", () => {
    for (const name of PUBLIC_ENV) expect(isBrowserSafe(name)).toBe(true);
  });

  it("keeps every server setting out of the browser", () => {
    for (const name of SERVER_ENV) expect(isBrowserSafe(name)).toBe(false);
  });

  it("refuses a public-looking name that carries a secret", () => {
    expect(isBrowserSafe("NEXT_PUBLIC_SUPABASE_SECRET_KEY")).toBe(false);
  });
});
