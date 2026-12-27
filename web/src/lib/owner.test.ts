import { describe, expect, it } from "vitest";
import { isOwnerEmail } from "./owner";

describe("isOwnerEmail", () => {
  it("lets the owner in, whatever the letter case", () => {
    expect(isOwnerEmail("Owner@Example.com", "owner@example.com")).toBe(true);
    expect(isOwnerEmail(" owner@example.com ", "OWNER@example.com")).toBe(true);
  });

  it("refuses any other address", () => {
    expect(isOwnerEmail("someone@example.com", "owner@example.com")).toBe(false);
    expect(isOwnerEmail("owner@example.com.evil.test", "owner@example.com")).toBe(false);
  });

  it("refuses everyone when the setting is missing", () => {
    expect(isOwnerEmail("owner@example.com", undefined)).toBe(false);
    expect(isOwnerEmail("owner@example.com", "  ")).toBe(false);
  });

  it("refuses a missing email", () => {
    expect(isOwnerEmail(undefined, "owner@example.com")).toBe(false);
  });
});
