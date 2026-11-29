import { describe, expect, it } from "vitest";

import {
  addDays,
  differenceInDays,
  eachDayOfRange,
  getTodayLocal,
  getWeekday,
  getWeekRange,
  isLocalDate,
} from "@/lib/domain/dates";

// Focused checks for the trickiest rules only; the exhaustive suite is M1.2.
describe("dates", () => {
  it("getTodayLocal uses the zone's calendar day, including across DST changes", () => {
    // 2026-03-29 00:30 in Budapest (still CET, UTC+1) is 2026-03-28 23:30 UTC.
    expect(getTodayLocal("Europe/Budapest", new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-29");
    // 2026-10-25 00:30 in Budapest (still CEST, UTC+2) is 2026-10-24 22:30 UTC.
    expect(getTodayLocal("Europe/Budapest", new Date("2026-10-24T22:30:00Z"))).toBe("2026-10-25");
    // Same instant is still the previous day in Los Angeles.
    expect(getTodayLocal("America/Los_Angeles", new Date("2026-11-29T05:00:00Z"))).toBe("2026-11-28");
    expect(() => getTodayLocal("Not/AZone")).toThrow(RangeError);
  });

  it("day arithmetic neither drops nor duplicates DST days", () => {
    expect(eachDayOfRange("2026-03-28", "2026-03-30")).toEqual(["2026-03-28", "2026-03-29", "2026-03-30"]);
    expect(eachDayOfRange("2026-10-24", "2026-10-26")).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(differenceInDays("2026-10-26", "2026-03-28")).toBe(212);
  });

  it("weekdays use 0 = Sunday and weeks respect weekStartsOn", () => {
    expect(getWeekday("2026-11-29")).toBe(0); // Sunday
    expect(getWeekRange("2026-11-29", 1)).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(getWeekRange("2026-11-29", 0)).toEqual({ start: "2026-11-29", end: "2026-12-05" });
  });

  it("rejects malformed and overflowing dates", () => {
    expect(isLocalDate("2026-02-30")).toBe(false);
    expect(isLocalDate("2026-2-3")).toBe(false);
    expect(isLocalDate("2026-11-29T00:00:00Z")).toBe(false);
    expect(() => addDays("2026-13-01", 1)).toThrow(RangeError);
  });
});
