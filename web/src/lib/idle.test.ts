import { describe, expect, it } from "vitest";
import { IDLE_MS, WARN_MS, countdown, idleState, readStamp } from "./idle";

describe("idleState", () => {
  const t = 1_000_000_000;
  it("is active until the warning window", () => {
    expect(idleState(t, t)).toEqual({ phase: "active" });
    expect(idleState(t, t + IDLE_MS - WARN_MS - 1)).toEqual({ phase: "active" });
  });
  it("warns for the last two minutes, with the time left", () => {
    expect(idleState(t, t + IDLE_MS - WARN_MS)).toEqual({ phase: "warn", msLeft: WARN_MS });
    expect(idleState(t, t + IDLE_MS - 1000)).toEqual({ phase: "warn", msLeft: 1000 });
  });
  it("expires after 30 minutes, including after a laptop sleeps for hours", () => {
    expect(IDLE_MS).toBe(30 * 60 * 1000);
    expect(idleState(t, t + IDLE_MS)).toEqual({ phase: "expired" });
    expect(idleState(t, t + 8 * 60 * 60 * 1000)).toEqual({ phase: "expired" });
  });
});

describe("readStamp", () => {
  it("reads good stamps and refuses junk", () => {
    expect(readStamp("1700000000000")).toBe(1700000000000);
    expect(readStamp(null)).toBeNull();
    expect(readStamp("abc")).toBeNull();
    expect(readStamp("-5")).toBeNull();
  });
});

describe("countdown", () => {
  it("formats minutes and seconds, rounding up", () => {
    expect(countdown(120_000)).toBe("2:00");
    expect(countdown(65_000)).toBe("1:05");
    expect(countdown(400)).toBe("0:01");
    expect(countdown(-5)).toBe("0:00");
  });
});
