import { describe, expect, it } from "vitest";
import { capFrom, counted, formatUsd, monthSpend, monthStart, parseCap, type AiUsageRow } from "./ai-usage";

const row = (status: string, estimate: number, cost: number): AiUsageRow => ({
  id: "x",
  created_at: "2026-12-31T00:00:00Z",
  purpose: "story_notes",
  label: "Story notes",
  batch: false,
  status,
  estimate_usd: estimate,
  cost_usd: cost,
});

describe("the cap", () => {
  it("defaults to $10", () => {
    expect(capFrom({})).toBe(10);
    expect(capFrom(null)).toBe(10);
    expect(capFrom({ ai_cap_usd: "12" })).toBe(10);
  });
  it("is read from settings, never above $50", () => {
    expect(capFrom({ ai_cap_usd: 12 })).toBe(12);
    expect(capFrom({ ai_cap_usd: 500 })).toBe(50);
    expect(capFrom({ ai_cap_usd: -3 })).toBe(0);
  });
  it("accepts whole dollars from 1 to 50 only", () => {
    expect(parseCap(10)).toBe(10);
    expect(parseCap(" 25 ")).toBe(25);
    expect(parseCap(0)).toBeNull();
    expect(parseCap(51)).toBeNull();
    expect(parseCap(2.5)).toBeNull();
    expect(parseCap("ten")).toBeNull();
    expect(parseCap(null)).toBeNull();
  });
});

describe("the month's spend", () => {
  it("counts waiting calls at their estimate and settled ones at their cost", () => {
    expect(counted(row("reserved", 0.3, 0))).toBe(0.3);
    expect(counted(row("done", 0.3, 0.12))).toBe(0.12);
    expect(counted(row("failed", 0.3, 0))).toBe(0);
    expect(
      monthSpend([row("reserved", 0.3, 0), row("done", 0.5, 0.25), { ...row("done", 0, 0), cost_usd: "0.05" }]),
    ).toBeCloseTo(0.6);
  });
  it("starts at midnight UTC on the first", () => {
    expect(monthStart(new Date("2026-12-31T23:30:00-08:00"))).toBe("2027-01-01T00:00:00.000Z");
    expect(monthStart(new Date("2026-12-15T12:00:00Z"))).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("money", () => {
  it("reads plainly", () => {
    expect(formatUsd(0)).toBe("0¢");
    expect(formatUsd(0.004)).toBe("under 1¢");
    expect(formatUsd(0.31)).toBe("31¢");
    expect(formatUsd(1.244)).toBe("$1.24");
    expect(formatUsd(10)).toBe("$10.00");
  });
});
