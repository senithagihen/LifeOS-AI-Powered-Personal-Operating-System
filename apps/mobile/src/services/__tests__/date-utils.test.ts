import { describe, expect, it } from "vitest";
import {
  buildWeekDates,
  formatLocalDateInTimezone,
  getDayBoundsIso,
  getGreetingForTimezone,
} from "../date-utils";

describe("mobile date-utils", () => {
  it("formats local dates in YYYY-MM-DD format even for fallback timezones", () => {
    expect(formatLocalDateInTimezone("UTC")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(formatLocalDateInTimezone("Invalid/Timezone")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(getGreetingForTimezone("UTC")).toMatch(/^Good (morning|afternoon|evening)$/);
  });

  it("builds a 7-day Monday-to-Sunday week containing the anchor date", () => {
    const week = buildWeekDates("2026-12-23"); // Wednesday
    expect(week).toEqual([
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
    ]);
  });

  it("computes ISO start and end bounds for a date", () => {
    const bounds = getDayBoundsIso("2026-12-23");
    expect(new Date(bounds.startAt).getTime()).toBeLessThan(new Date(bounds.endAt).getTime());
  });
});
