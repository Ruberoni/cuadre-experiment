import { describe, expect, it } from "vitest";
import {
  addDaysToIsoDate,
  compareIsoDates,
  isValidIsoDate,
  todayVenezuelaIsoDate,
} from "./date.ts";

describe("date utilities", () => {
  it("validates real calendar dates and rejects impossible ones", () => {
    expect(isValidIsoDate("2026-01-31")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("26-01-01")).toBe(false);
    expect(isValidIsoDate("2026/01/01")).toBe(false);
  });

  it("adds and subtracts days across month and year boundaries", () => {
    expect(addDaysToIsoDate("2026-01-28", 7)).toBe("2026-02-04");
    expect(addDaysToIsoDate("2026-12-30", 5)).toBe("2027-01-04");
    expect(addDaysToIsoDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysToIsoDate("2024-03-01", -1)).toBe("2024-02-29");
  });

  it("compares ISO dates accurately", () => {
    expect(compareIsoDates("2026-01-01", "2026-01-02")).toBe(-1);
    expect(compareIsoDates("2026-01-02", "2026-01-02")).toBe(0);
    expect(compareIsoDates("2026-02-01", "2026-01-31")).toBe(1);
  });

  it("computes Venezuela date (UTC-4)", () => {
    // 2026-05-02 02:30:00 UTC is 2026-05-01 22:30:00 in Caracas (UTC-4)
    expect(todayVenezuelaIsoDate(new Date("2026-05-02T02:30:00.000Z"))).toBe("2026-05-01");
    // 2026-05-02 04:00:00 UTC is 2026-05-02 00:00:00 in Caracas (UTC-4)
    expect(todayVenezuelaIsoDate(new Date("2026-05-02T04:00:00.000Z"))).toBe("2026-05-02");
  });
});
